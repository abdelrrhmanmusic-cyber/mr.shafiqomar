#!/usr/bin/env bash
# يرمّز فيديوهات الحصص المرفوعة كملف واحد إلى ٤ جودات HLS ويرفعها على R2
# ويحدّث لينك الحصة في الموقع للـ master.m3u8
set -uo pipefail

SITE="${SITE:-https://mrshafiqomar.vercel.app}"
API="$SITE/api"
PW="${ADMIN_PASSWORD:-}"

if [ -z "$PW" ]; then
  echo "ADMIN_PASSWORD is missing"
  exit 1
fi

TOKEN=$(curl -sS -X POST "$API/admin-login" -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg p "$PW" '{password:$p}')" | jq -r '.token // empty')

if [ -z "$TOKEN" ]; then
  echo "admin login failed"
  exit 1
fi

AUTH="Authorization: Bearer $TOKEN"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

COURSES="$WORK/courses.txt"
curl -sS "$API/courses" | jq -r '.courses[]? | .id' > "$COURSES" || true
echo "courses: $(wc -l < "$COURSES")"

encode_one() {
  local cid="$1" vid="$2" title="$3" url="$4"
  local dir="$WORK/$vid"
  mkdir -p "$dir/out"

  echo "=== $vid — $title"
  echo "source: $url"
  curl -sS -L --retry 3 --retry-delay 3 -o "$dir/source" "$url" || { echo "download failed"; return 1; }
  echo "size: $(stat -c %s "$dir/source") bytes"

  local h
  h=$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$dir/source" 2>/dev/null | head -1)
  h=${h:-720}
  echo "source height: $h"

  local -a use=()
  local r
  for r in 360 480 720 1080; do
    if [ "$r" -le "$h" ]; then use+=("$r"); fi
  done
  if [ ${#use[@]} -eq 0 ]; then use=(360); fi
  echo "renditions: ${use[*]}"

  local W H BR MAX
  for r in "${use[@]}"; do
    case $r in
      360)  W=640;  H=360;  BR=800;  MAX=900;;
      480)  W=854;  H=480;  BR=1400; MAX=1600;;
      720)  W=1280; H=720;  BR=2800; MAX=3200;;
      1080) W=1920; H=1080; BR=5000; MAX=5600;;
    esac
    mkdir -p "$dir/out/${r}p"
    ffmpeg -hide_banner -loglevel error -y -i "$dir/source" \
      -vf "scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1" \
      -c:v libx264 -preset veryfast -profile:v main -pix_fmt yuv420p \
      -b:v ${BR}k -maxrate ${MAX}k -bufsize $((MAX * 2))k \
      -g 48 -keyint_min 48 -sc_threshold 0 \
      -c:a aac -b:a 128k -ac 2 \
      -f hls -hls_time 6 -hls_playlist_type vod -hls_flags independent_segments \
      -hls_segment_filename "$dir/out/${r}p/seg_%05d.ts" "$dir/out/${r}p/index.m3u8" \
      || { echo "ffmpeg failed at ${r}p"; return 1; }
    echo "encoded ${r}p"
  done

  {
    echo '#EXTM3U'
    echo '#EXT-X-VERSION:3'
    for r in "${use[@]}"; do
      case $r in
        360)  W=640;  H=360;  BW=1000000;;
        480)  W=854;  H=480;  BW=1700000;;
        720)  W=1280; H=720;  BW=3300000;;
        1080) W=1920; H=1080; BW=5800000;;
      esac
      echo "#EXT-X-STREAM-INF:BANDWIDTH=$BW,RESOLUTION=${W}x${H},CODECS=\"avc1.4d401f,mp4a.40.2\""
      echo "${r}p/index.m3u8"
    done
  } > "$dir/out/master.m3u8"

  local batch
  batch=$(printf '%s' "$url" | sed -E 's#.*/videos/[^/]+/([^/]+)/.*#\1#')
  if [ -z "$batch" ] || [ "$batch" = "$url" ]; then
    echo "cannot read batch from url"
    return 1
  fi

  local -a files=()
  mapfile -t files < <(cd "$dir/out" && find . -type f | sed 's|^\./||' | sort)
  echo "files to upload: ${#files[@]}"

  local i=0 n=${#files[@]} master_url=""
  while [ "$i" -lt "$n" ]; do
    local -a chunk=("${files[@]:i:200}")
    local paths_json resp
    paths_json=$(printf '%s\n' "${chunk[@]}" | jq -R . | jq -s 'map("hls/" + .)')
    resp=$(jq -nc --arg cid "$cid" --arg batch "$batch" --argjson paths "$paths_json" \
      '{courseId:$cid,batch:$batch,paths:$paths}' \
      | curl -sS -X POST "$API/admin-videos?action=sign-batch" -H "$AUTH" \
          -H 'Content-Type: application/json' --data @-)
    if ! printf '%s' "$resp" | jq -e '.items | length > 0' > /dev/null 2>&1; then
      echo "sign failed: $(printf '%s' "$resp" | head -c 300)"
      return 1
    fi
    printf '%s' "$resp" | jq -r '.items[] | [.rel, .uploadUrl, .contentType, .publicUrl] | @tsv' > "$WORK/urls.tsv"
    local rel up ct pub code
    while IFS=$'\t' read -r rel up ct pub; do
      code=$(curl -sS -X PUT -H "Content-Type: $ct" --data-binary "@$dir/out/${rel#hls/}" "$up" -o /dev/null -w '%{http_code}')
      if [ "${code:0:1}" != "2" ]; then
        echo "upload failed ($code): $rel"
        return 1
      fi
      if [ "$rel" = "hls/master.m3u8" ]; then master_url="$pub"; fi
    done < "$WORK/urls.tsv"
    i=$((i + 200))
  done

  if [ -z "$master_url" ]; then
    echo "master url missing"
    return 1
  fi

  if ! jq -nc --arg id "$vid" --arg t "$title" --arg u "$master_url" '{id:$id,title:$t,url:$u}' \
      | curl -sS -X POST "$API/admin-videos?action=update-video" -H "$AUTH" \
          -H 'Content-Type: application/json' --data @- | jq -e '.ok == true' > /dev/null; then
    echo "update video failed"
    return 1
  fi

  echo "done: $master_url"
  rm -rf "$dir"
  return 0
}

found=0
failed=0

while read -r cid; do
  [ -z "$cid" ] && continue
  vids=$(curl -sS "$API/admin-videos?course=$cid" -H "$AUTH")
  printf '%s' "$vids" | jq -r '.videos[]? | select((.files.encode.state // "") == "pending") | [.id, .title, .url] | @tsv' > "$WORK/pending.tsv"
  while IFS=$'\t' read -r vid title url; do
    [ -z "${vid:-}" ] && continue
    found=$((found + 1))
    if ! encode_one "$cid" "$vid" "$title" "$url"; then
      echo "!!! failed $vid"
      failed=$((failed + 1))
    fi
  done < "$WORK/pending.tsv"
done < "$COURSES"

echo "pending found: $found, failed: $failed"
exit 0
