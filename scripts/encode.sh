#!/usr/bin/env bash
# يرمّز فيديوهات الحصص المرفوعة كملف واحد إلى ٤ جودات HLS ويرفعها على R2
# ويحدّث لينك الحصة في الموقع للـ master.m3u8، مع كتابة نسبة التقدم
set -uo pipefail

SITE="${SITE:-https://mrshafiqomar.vercel.app}"
API="$SITE/api"
KEY="${ENCODE_KEY:-}"

if [ -z "$KEY" ]; then
  echo "ENCODE_KEY is missing"
  exit 1
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

QUEUE="$WORK/queue.json"
code=$(curl -sS -o "$QUEUE" -w '%{http_code}' -H "x-encode-key: $KEY" "$API/admin-videos?encode=queue")
if [ "$code" != "200" ]; then
  echo "queue request failed ($code): $(head -c 200 "$QUEUE")"
  exit 1
fi

count=$(jq -r '.pending | length' "$QUEUE")
echo "pending videos: $count"
if [ "$count" = "0" ]; then
  exit 0
fi

post_json() {
  local action="$1" payload="$2"
  printf '%s' "$payload" | curl -sS -X POST "$API/admin-videos?action=$action" \
    -H "x-encode-key: $KEY" -H 'Content-Type: application/json' --data @- > /dev/null 2>&1 || true
}

post_progress() {
  local pct="$1"
  [ "$pct" -lt 0 ] && pct=0
  [ "$pct" -gt 99 ] && pct=99
  local last
  last=$(cat "$LASTF" 2>/dev/null || echo -1)
  if [ "$pct" -lt 90 ] && [ "$pct" -lt $((last + 3)) ]; then return 0; fi
  if [ "$pct" = "$last" ]; then return 0; fi
  echo "$pct" > "$LASTF"
  post_json "encode-progress" "$(jq -nc --arg id "$vid" --argjson pct "$pct" '{id:$id,pct:$pct}')"
}

encode_one() {
  local cid="$1" vid="$2" title="$3" url="$4"
  local dir="$WORK/$vid"
  mkdir -p "$dir/out"
  LASTF="$WORK/lastpct_$vid"
  echo -1 > "$LASTF"

  echo "=== $vid — $title"
  echo "source: $url"
  curl -sS -L --retry 3 --retry-delay 3 -o "$dir/source" "$url" || { echo "download failed"; return 1; }
  echo "size: $(stat -c %s "$dir/source") bytes"

  local h dur
  h=$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$dir/source" 2>/dev/null | head -1)
  h=${h:-720}
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$dir/source" 2>/dev/null | head -1)
  dur=${dur:-0}
  echo "source height: $h, duration: $dur"

  local -a use=()
  local r
  for r in 360 480 720 1080; do
    if [ "$r" -le "$h" ]; then use+=("$r"); fi
  done
  if [ ${#use[@]} -eq 0 ]; then use=(360); fi
  local n=${#use[@]}
  echo "renditions: ${use[*]}"

  local W H BR MAX ri=0 frac overall secs
  for r in "${use[@]}"; do
    ri=$((ri + 1))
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
      -progress pipe:1 -nostats 2>/dev/null | while IFS='=' read -r k val; do
        if [ "$k" = "out_time" ]; then
          secs=$(printf '%s' "$val" | awk -F: '{print ($1*3600)+($2*60)+$3}')
          [ -z "$secs" ] && continue
          frac=$(awk -v a="$secs" -v b="$dur" 'BEGIN{ if (b<=0) { print 0 } else { f=a/b; if (f>1) f=1; printf "%d", f*100 } }')
          overall=$(( ( ((ri - 1) * 100 + frac) * 90 ) / (n * 100) ))
          post_progress "$overall"
        fi
      done
    if [ "${PIPESTATUS[0]}" != "0" ]; then
      echo "ffmpeg failed at ${r}p"
      return 1
    fi
    echo "encoded ${r}p"
    post_progress $(( ri * 90 / n ))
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

  local i=0 total=${#files[@]} master_url=""
  post_progress 92
  while [ "$i" -lt "$total" ]; do
    local -a chunk=("${files[@]:i:200}")
    local paths_json resp
    paths_json=$(printf '%s\n' "${chunk[@]}" | jq -R . | jq -s 'map("hls/" + .)')
    resp=$(jq -nc --arg cid "$cid" --arg batch "$batch" --argjson paths "$paths_json" \
      '{courseId:$cid,batch:$batch,paths:$paths}' \
      | curl -sS -X POST "$API/admin-videos?action=sign-batch" -H "x-encode-key: $KEY" \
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
    post_progress $(( 92 + (i * 7 / total) ))
  done

  if [ -z "$master_url" ]; then
    echo "master url missing"
    return 1
  fi

  local done_resp
  done_resp=$(jq -nc --arg id "$vid" --arg u "$master_url" '{id:$id,url:$u}' \
    | curl -sS -X POST "$API/admin-videos?action=encode-done" -H "x-encode-key: $KEY" \
        -H 'Content-Type: application/json' --data @-)
  if ! printf '%s' "$done_resp" | jq -e '.ok == true' > /dev/null 2>&1; then
    echo "update video failed: $(printf '%s' "$done_resp" | head -c 200)"
    return 1
  fi

  echo "done: $master_url"
  rm -rf "$dir"
  return 0
}

found=0
failed=0

jq -r '.pending[] | [.courseId, .id, (.title // ""), .url] | @tsv' "$QUEUE" > "$WORK/pending.tsv"
while IFS=$'\t' read -r cid vid title url; do
  [ -z "${vid:-}" ] && continue
  found=$((found + 1))
  if ! encode_one "$cid" "$vid" "$title" "$url"; then
    echo "!!! failed $vid"
    failed=$((failed + 1))
    post_json "encode-failed" "$(jq -nc --arg id "$vid" --arg r "encode_error" '{id:$id,reason:$r}')"
  fi
done < "$WORK/pending.tsv"

echo "processed: $found, failed: $failed"
exit 0
