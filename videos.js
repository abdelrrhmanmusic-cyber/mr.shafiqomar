/* redeploy 2026-12-31: pick up new ADMIN_PASSWORD env value */
/* ============================================================
   مشغل فيديوهات موقع مستر شفيق عمر
   بيدعم: يوتيوب · جوجل درايف · mp4/webm مباشر · HLS (.m3u8) · DASH (.mpd)
   HLS/DASH بيتظبطوا بجودة تلقائية حسب سرعة النت + اختيار جودة يدوي.
   ============================================================ */
(function (global) {
  'use strict';

  var HLS_CDN = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
  var DASH_CDN = 'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js';

  var scripts = {};
  function loadScript(src) {
    if (scripts[src]) return scripts[src];
    scripts[src] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(true); };
      s.onerror = function () { scripts[src] = null; reject(new Error('load_failed')); };
      document.head.appendChild(s);
    });
    return scripts[src];
  }

  function detect(url, provider) {
    var u = String(url || '').trim();
    var yt = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{6,})/);
    if (yt) return { type: 'youtube', src: 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?rel=0&modestbranding=1&playsinline=1' };
    var dr = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([A-Za-z0-9_-]{10,})/);
    if (dr) return { type: 'drive', src: 'https://drive.google.com/file/d/' + dr[1] + '/preview' };
    if (/\.m3u8(\?|#|$)/i.test(u)) return { type: 'hls', src: u };
    if (/\.mpd(\?|#|$)/i.test(u)) return { type: 'dash', src: u };
    if (/\.(mp4|webm|m4v|mov|ogv)(\?|#|$)/i.test(u)) return { type: 'file', src: u };
    if (provider === 'hls') return { type: 'hls', src: u };
    if (provider === 'dash') return { type: 'dash', src: u };
    if (provider === 'file') return { type: 'file', src: u };
    return { type: 'link', src: u };
  }

  function levelLabels(raw) {
    var counts = {};
    raw.forEach(function (r) { counts[r.h] = (counts[r.h] || 0) + 1; });
    return raw.map(function (r) {
      var base = r.h ? r.h + 'p' : '—';
      if (counts[r.h] > 1 && r.b) base += ' · ' + (r.b >= 1000 ? (r.b / 1000).toFixed(1) + 'M' : r.b + 'k');
      return { label: base };
    });
  }

  function label(type) {
    return { youtube: 'يوتيوب', drive: 'جوجل درايف', file: 'ملف فيديو', hls: 'HLS', dash: 'DASH', link: 'لينك' }[type] || 'لينك';
  }

  var current = null; // { type, hls, dash, video }

  function destroy() {
    if (!current) return;
    try { if (current.hls) current.hls.destroy(); } catch (e) {}
    try { if (current.dash) current.dash.reset(); } catch (e) {}
    try { if (current.video) { current.video.pause(); current.video.removeAttribute('src'); current.video.load(); } } catch (e) {}
    current = null;
  }

  /* ===== واجهة اختيار الجودة ===== */
  function QualityBar(host) {
    this.host = host;
    this.render([]);
  }
  QualityBar.prototype.render = function (levels, activeIndex, onPick) {
    if (!this.host) return;
    if (!levels || levels.length < 2) { this.host.hidden = true; this.host.innerHTML = ''; return; }
    this.host.hidden = false;
    var self = this;
    this.host.innerHTML =
      '<span class="qbar-label">الجودة</span>' +
      '<select class="qbar-select" aria-label="اختيار جودة الفيديو">' +
      '<option value="auto">تلقائي (حسب سرعة النت)</option>' +
      levels.map(function (l, i) {
        return '<option value="' + i + '"' + (activeIndex === i ? ' selected' : '') + '>' + l.label + '</option>';
      }).join('') +
      '</select>';
    this.host.querySelector('select').addEventListener('change', function (e) {
      var v = e.target.value;
      onPick(v === 'auto' ? 'auto' : Number(v));
    });
  };

  /* ===== التشغيل ===== */
  function mount(container, item, opts) {
    opts = opts || {};
    var qbar = new QualityBar(opts.qualityHost || null);
    var info = detect(item.url, item.provider);
    destroy();
    container.innerHTML = '';

    if (info.type === 'youtube' || info.type === 'drive') {
      // يوتيوب/درايف عندهم مشغلهم بجوداتهم التلقائية
      container.innerHTML = '<iframe src="' + info.src + '" title="' + escapeAttr(item.title || 'فيديو') +
        '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" ' +
        'allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
      qbar.render([]);
      current = { type: info.type };
      return { type: info.type, label: label(info.type) };
    }

    if (info.type === 'link') {
      container.innerHTML = '<div class="player-state"><b>' + escapeHtml(item.title || 'فيديو') +
        '</b><span>الفيديو ده متخزن على لينك خارجي مش ملف مباشر.</span>' +
        '<a class="btn btn-primary" href="' + escapeAttr(info.src) + '" target="_blank" rel="noopener">افتح الفيديو</a></div>';
      qbar.render([]);
      current = { type: 'link' };
      return { type: 'link', label: label('link') };
    }

    // فيديو مباشر / HLS / DASH
    var video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'metadata';
    container.appendChild(video);

    if (info.type === 'file') {
      video.src = info.src;
      current = { type: 'file', video: video };
      qbar.render([]); // جودة واحدة → مفيش اختيار
      return { type: 'file', label: label('file') };
    }

    if (info.type === 'hls') {
      // بنفضّل hls.js لو المتصفح بيدعم MSE، لأنه اللي بيوفر اختيار الجودة والتبديل التلقائي.
      // على سفاري/آيفون (مفيش MSE) بنسيب المشغل الأصلي يشتغل، وهو بيدير الجودات بنفسه.
      loadScript(HLS_CDN).then(function () {
        if (!global.Hls || !global.Hls.isSupported()) { video.src = info.src; return; }
        var hls = new global.Hls({ enableWorker: true, lowLatencyMode: false, capLevelToPlayerSize: false });
        hls.loadSource(info.src);
        hls.attachMedia(video);
        current = { type: 'hls', video: video, hls: hls };
        hls.on(global.Hls.Events.MANIFEST_PARSED, function () {
          var levels = levelLabels((hls.levels || []).map(function (l) {
            return { h: l.height || 0, b: Math.round((l.bitrate || 0) / 1000) };
          }));
          qbar.render(levels, -1, function (pick) {
            if (pick === 'auto') { hls.currentLevel = -1; hls.nextLevel = -1; }
            else { hls.currentLevel = pick; }
          });
        });
        hls.on(global.Hls.Events.ERROR, function (e, data) {
          if (data && data.fatal) {
            if (data.type === 'networkError') hls.startLoad();
            else if (data.type === 'mediaError') hls.recoverMediaError();
          }
        });
      }).catch(function () {
        video.src = info.src;
      });
      return { type: 'hls', label: label('hls') };
    }

    if (info.type === 'dash') {
      loadScript(DASH_CDN).then(function () {
        if (!global.dashjs) { video.src = info.src; return; }
        var player = global.dashjs.MediaPlayer().create();
        player.initialize(video, info.src, false);
        player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: true, audio: true } } } });
        current = { type: 'dash', video: video, dash: player };
        player.on(global.dashjs.MediaPlayer.events.STREAM_INITIALIZED, function () {
          var list = [];
          try { list = player.getBitrateInfoListFor('video') || []; } catch (e) { list = []; }
          var levels = levelLabels(list.map(function (b) {
            return { h: b.height || 0, b: Math.round((b.bitrate || 0) / 1000) };
          }));
          qbar.render(levels, -1, function (pick) {
            if (pick === 'auto') {
              player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: true } } } });
              try { player.setAutoSwitchQualityFor('video', true); } catch (e) {}
            } else {
              player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: false } } } });
              try { player.setAutoSwitchQualityFor('video', false); player.setQualityFor('video', pick); } catch (e) {}
            }
          });
        });
      }).catch(function () {
        video.src = info.src;
      });
      return { type: 'dash', label: label('dash') };
    }

    return { type: info.type, label: label(info.type) };
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function escapeAttr(s) { return escapeHtml(s); }

  global.SOVideo = { mount: mount, destroy: destroy, detect: detect, label: label };
})(window);
