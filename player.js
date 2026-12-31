/* ============================================================
   مشغل فيديوهات موقع مستر شفيق عمر
   بيدعم: يوتيوب · جوجل درايف · mp4/webm مباشر · HLS (.m3u8) · DASH (.mpd)
   كل التحكم جوه إطار الفيديو: تشغيل/إيقاف، شريط تقدم بالوقت،
   زرار إعدادات فيه الجودة والسرعة. الشكل بألوان الموقع (أخضر وكريمي).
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

  /* ================= الشكل ================= */
  var STYLE_ID = 'sov-player-style';
  var CSS = [
    '.sov{position:absolute;inset:0;background:#000;overflow:hidden;user-select:none;-webkit-tap-highlight-color:transparent;font-family:inherit}',
    '.sov video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;display:block}',
    '.sov-big{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;border:0;background:transparent;cursor:pointer;padding:0}',
    '.sov-big{color:#F3ECDC}','.sov-big svg{width:62px;height:62px;stroke:#F3ECDC;stroke-width:1.7;filter:drop-shadow(0 3px 10px rgba(0,0,0,.8));transition:transform .15s ease}',
    '.sov-big:active svg{transform:scale(.94)}',
    '.sov.sov-playing .sov-big{display:none}',
    '.sov-ctrls{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:6px;padding:10px;direction:ltr;background:none;transition:opacity .22s ease,transform .22s ease}',
    '.sov.sov-idle .sov-ctrls{opacity:0;transform:translateY(8px);pointer-events:none}',
    '.sov.sov-idle{cursor:none}',
    '.sov-btn{appearance:none;border:0;background:rgba(9,32,27,.62);color:#F3ECDC;width:38px;height:38px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;flex:0 0 auto;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.35)}',
    '.sov-btn:hover{background:rgba(9,32,27,.78);color:#F3ECDC}',
    '.sov-btn:active{background:rgba(9,32,27,.9);color:#F3ECDC}',
    '.sov-btn svg{width:21px;height:21px;display:block}',
    '.sov-time{color:#F3ECDC;font-size:12.5px;font-variant-numeric:tabular-nums;min-width:40px;text-align:center;flex:0 0 auto;letter-spacing:.2px;background:rgba(9,32,27,.62);border-radius:99px;padding:5px 7px;line-height:1}',
    '.sov-seek{position:relative;flex:1 1 auto;height:30px;display:flex;align-items:center;cursor:pointer;touch-action:none;margin:0 4px}',
    '.sov-seek i{position:absolute;left:0;right:0;height:5px;border-radius:99px;background:rgba(9,32,27,.62);display:block;box-shadow:0 1px 3px rgba(0,0,0,.45)}',
    '.sov-seek i.sov-buf{background:rgba(243,236,220,.42)}',
    '.sov-seek i.sov-fill{right:auto;width:0;background:#F3ECDC}',
    '.sov-knob{position:absolute;width:15px;height:15px;border-radius:50%;background:#F3ECDC;border:0;box-shadow:0 1px 5px rgba(0,0,0,.55);transform:translateX(-50%);left:0;pointer-events:none}',
    '.sov-menu{position:absolute;right:8px;bottom:56px;min-width:172px;max-width:calc(100% - 16px);max-height:calc(100% - 64px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:rgba(9,32,27,.98);border:1px solid rgba(243,236,220,.2);border-radius:14px;padding:6px;color:#F3ECDC;font-size:13px;direction:rtl;box-shadow:0 16px 34px rgba(0,0,0,.42);z-index:3}',
'.sov-menu::-webkit-scrollbar{width:6px}',
'.sov-menu::-webkit-scrollbar-thumb{background:rgba(243,236,220,.3);border-radius:99px}',
    '.sov-menu[hidden]{display:none}',
    '.sov-mi{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;background:transparent;border:0;color:inherit;font:inherit;padding:8px 9px;border-radius:9px;cursor:pointer;text-align:right;line-height:1.5}',
    '.sov-mi:hover{background:rgba(243,236,220,.12)}',
    '.sov-mi span{opacity:.7;font-size:12px}',
    '.sov-mi.is-on{background:rgba(243,236,220,.16)}',
    '.sov-tick{width:15px;height:15px;fill:#9FD3B8;opacity:0;flex:0 0 auto}',
    '.sov-mi.is-on .sov-tick{opacity:1}',
    '.sov-head{padding:6px 10px 4px;font-size:12px;opacity:.6}',
    '.sov-btn,.sov-mi{-webkit-tap-highlight-color:transparent;transition:transform .1s ease}',
    '.sov-btn:active,.sov-mi:active,.sov-big:active{transform:scale(.93)}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 5.6 18.6 12 8.5 18.4Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9.2 5.8v12.4M14.8 5.8v12.4"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.1"/><circle cx="12" cy="12" r="6.4"/><path d="M18.4 12H21M16.53 16.53l1.83 1.83M12 18.4V21M7.47 16.53l-1.83 1.83M5.6 12H3M7.47 7.47L5.64 5.64M12 5.6V3M16.53 7.47l1.83-1.83"/></svg>',
    full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4.6h4.6M15.4 4.6H20V9M20 15v4.4h-4.6M8.6 19.4H4V15"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6 8.5 12l6 6"/></svg>'
  };

  function fmtTime(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var s = Math.floor(t % 60), m = Math.floor((t / 60) % 60), h = Math.floor(t / 3600);
    var mm = (h ? (m < 10 ? '0' + m : m) : m) + ':' + (s < 10 ? '0' + s : s);
    return h ? h + ':' + mm : mm;
  }

  /* ================= المشغل ================= */
  var current = null;

  function Skin(container, video) {
    ensureStyle();
    var self = this;
    this.wrap = document.createElement('div');
    this.wrap.className = 'sov sov-idle';

    this.big = document.createElement('button');
    this.big.type = 'button';
    this.big.className = 'sov-big';
    this.big.setAttribute('aria-label', 'تشغيل');
    this.big.innerHTML = ICON.play;

    this.ctrls = document.createElement('div');
    this.ctrls.className = 'sov-ctrls';
    this.ctrls.innerHTML =
      '<button type="button" class="sov-btn sov-play" aria-label="تشغيل/إيقاف">' + ICON.play + '</button>' +
      '<span class="sov-time sov-cur">0:00</span>' +
      '<div class="sov-seek" role="slider" aria-label="شريط التقدم" tabindex="0">' +
        '<i class="sov-track"></i><i class="sov-buf"></i><i class="sov-fill"></i><span class="sov-knob"></span>' +
      '</div>' +
      '<span class="sov-time sov-dur">0:00</span>' +
      '<button type="button" class="sov-btn sov-gear" aria-label="الإعدادات">' + ICON.gear + '</button>' +
      '<button type="button" class="sov-btn sov-full" aria-label="ملء الشاشة">' + ICON.full + '</button>';

    this.menu = document.createElement('div');
    this.menu.className = 'sov-menu';
    this.menu.hidden = true;
    this.menu.innerHTML = '<div class="sov-menu-root"></div><div class="sov-menu-q" hidden></div><div class="sov-menu-s" hidden></div>';

    this.wrap.appendChild(video);
    this.wrap.appendChild(this.big);
    this.wrap.appendChild(this.ctrls);
    this.wrap.appendChild(this.menu);
    container.appendChild(this.wrap);

    this.video = video;
    this.levels = null;
    this.onPick = null;
    this.qualityLabel = 'تلقائي';
    this.speed = 1;

    var playBtn = this.ctrls.querySelector('.sov-play');
    var seek = this.ctrls.querySelector('.sov-seek');
    var fill = seek.querySelector('.sov-fill');
    var buf = seek.querySelector('.sov-buf');
    var knob = seek.querySelector('.sov-knob');
    var cur = this.ctrls.querySelector('.sov-cur');
    var dur = this.ctrls.querySelector('.sov-dur');

    function paint() {
      var d = video.duration || 0, t = video.currentTime || 0;
      var p = d ? Math.min(100, (t / d) * 100) : 0;
      fill.style.width = p + '%';
      knob.style.left = p + '%';
      cur.textContent = fmtTime(t);
      dur.textContent = d ? fmtTime(d) : '0:00';
      try {
        if (video.buffered && video.buffered.length) {
          var end = video.buffered.end(video.buffered.length - 1);
          buf.style.width = (d ? Math.min(100, (end / d) * 100) : 0) + '%';
        }
      } catch (e) {}
    }
    this.paint = paint;

    function setPlayingUI(playing) {
      self.wrap.classList.toggle('sov-playing', !!playing);
      playBtn.innerHTML = playing ? ICON.pause : ICON.play;
      playBtn.setAttribute('aria-label', playing ? 'إيقاف' : 'تشغيل');
    }

    var hideTimer = null;
    function scheduleHide() {
      clearTimeout(hideTimer);
      if (video.paused) return;
      hideTimer = setTimeout(function () {
        if (!self.menu.hidden) return;
        self.wrap.classList.add('sov-idle');
      }, 2800);
    }
    this.show = function () {
      self.wrap.classList.remove('sov-idle');
      scheduleHide();
    };

    playBtn.addEventListener('click', function () { video.paused ? video.play() : video.pause(); self.show(); });
    self.big.addEventListener('click', function () { video.play(); self.show(); });

    video.addEventListener('play', function () { setPlayingUI(true); scheduleHide(); });
    video.addEventListener('pause', function () { setPlayingUI(false); clearTimeout(hideTimer); self.wrap.classList.remove('sov-idle'); });
    video.addEventListener('timeupdate', paint);
    video.addEventListener('loadedmetadata', paint);
    video.addEventListener('progress', paint);
    video.addEventListener('ended', function () { setPlayingUI(false); self.wrap.classList.remove('sov-idle'); });

    /* السحب على شريط التقدم — بيشتغل باللمس والماوس */
    var dragging = false;
    function ratio(e) {
      var r = seek.getBoundingClientRect();
      var x = (e.clientX != null ? e.clientX : 0) - r.left;
      return Math.max(0, Math.min(1, r.width ? x / r.width : 0));
    }
    function seekTo(e) {
      if (!video.duration) return;
      video.currentTime = ratio(e) * video.duration;
      paint();
    }
    seek.addEventListener('pointerdown', function (e) {
      dragging = true;
      try { seek.setPointerCapture(e.pointerId); } catch (err) {}
      seekTo(e); self.show(); e.preventDefault();
    });
    seek.addEventListener('pointermove', function (e) { if (dragging) { seekTo(e); e.preventDefault(); } });
    function endDrag() { dragging = false; scheduleHide(); }
    seek.addEventListener('pointerup', endDrag);
    seek.addEventListener('pointercancel', endDrag);
    seek.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { video.currentTime = Math.min(video.duration || 0, video.currentTime + 5); }
      if (e.key === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - 5); }
    });

    /* ملء الشاشة */
    this.ctrls.querySelector('.sov-full').addEventListener('click', function () {
      var el = self.wrap;
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (el.requestFullscreen) el.requestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    });

    /* زرار الإعدادات */
    var gear = this.ctrls.querySelector('.sov-gear');
    var rootBox = this.menu.querySelector('.sov-menu-root');
    var qBox = this.menu.querySelector('.sov-menu-q');
    var sBox = this.menu.querySelector('.sov-menu-s');

    function closeMenu() { self.menu.hidden = true; scheduleHide(); }
    this.closeMenu = closeMenu;

    function showRoot() {
      qBox.hidden = true; sBox.hidden = true; rootBox.hidden = false;
      rootBox.innerHTML =
        (self.levels && self.levels.length > 1
          ? '<button type="button" class="sov-mi" data-go="q"><b>الجودة</b><span>' + self.qualityLabel + '</span></button>'
          : '') +
        '<button type="button" class="sov-mi" data-go="s"><b>السرعة</b><span>' + (self.speed === 1 ? 'عادي' : self.speed + '×') + '</span></button>';
      rootBox.querySelectorAll('[data-go]').forEach(function (b) {
        b.addEventListener('click', function () { b.dataset.go === 'q' ? showQuality() : showSpeed(); });
      });
    }

    function showQuality() {
      rootBox.hidden = true; sBox.hidden = true; qBox.hidden = false;
      var items = [{ label: 'تلقائي (حسب سرعة النت)', i: -1 }].concat(
        (self.levels || []).map(function (l, i) { return { label: l.label, i: i }; })
      );
      qBox.innerHTML = '<div class="sov-head">الجودة</div>' + items.map(function (it) {
        return '<button type="button" class="sov-mi' + (it.i === self.qualityIndex ? ' is-on' : '') + '" data-q="' + it.i + '">' +
          '<b>' + it.label + '</b><svg class="sov-tick" viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></button>';
      }).join('');
      qBox.querySelectorAll('[data-q]').forEach(function (b) {
        b.addEventListener('click', function () {
          var i = Number(b.dataset.q);
          self.qualityIndex = i;
          self.qualityLabel = i < 0 ? 'تلقائي' : (self.levels[i] ? self.levels[i].label : 'تلقائي');
          if (self.onPick) self.onPick(i < 0 ? 'auto' : i);
          showRoot();
        });
      });
    }

    function showSpeed() {
      rootBox.hidden = true; qBox.hidden = true; sBox.hidden = false;
      var speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
      sBox.innerHTML = '<div class="sov-head">السرعة</div>' + speeds.map(function (v) {
        return '<button type="button" class="sov-mi' + (v === self.speed ? ' is-on' : '') + '" data-s="' + v + '">' +
          '<b>' + (v === 1 ? 'عادي' : v + '×') + '</b><svg class="sov-tick" viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></button>';
      }).join('');
      sBox.querySelectorAll('[data-s]').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = Number(b.dataset.s);
          self.speed = v;
          video.playbackRate = v;
          showRoot();
        });
      });
    }

    gear.addEventListener('click', function (e) {
      e.stopPropagation();
      if (self.menu.hidden) { self.menu.hidden = false; showRoot(); self.wrap.classList.remove('sov-idle'); clearTimeout(hideTimer); }
      else closeMenu();
    });
    this.menu.addEventListener('click', function (e) { e.stopPropagation(); });

    /* نقرة على الفيديو: تظهر التحكم، ولو ظاهرة بتوقف/تشغل */
    this.wrap.addEventListener('click', function (e) {
      if (e.target.closest('.sov-ctrls') || e.target.closest('.sov-menu') || e.target.closest('.sov-big')) return;
      if (self.wrap.classList.contains('sov-idle')) { self.show(); return; }
      video.paused ? video.play() : video.pause();
      self.show();
    });
    this.wrap.addEventListener('pointermove', function () { self.show(); });

    setPlayingUI(false);
    paint();
  }

  Skin.prototype.setLevels = function (levels, onPick) {
    this.levels = levels || [];
    this.onPick = onPick || null;
    this.qualityIndex = -1;
    this.qualityLabel = 'تلقائي';
  };

  function destroy() {
    if (!current) return;
    try { if (current.hls) current.hls.destroy(); } catch (e) {}
    try { if (current.dash) current.dash.reset(); } catch (e) {}
    try { if (current.video) { current.video.pause(); current.video.removeAttribute('src'); current.video.load(); } } catch (e) {}
    current = null;
  }

  function mount(container, item, opts) {
    opts = opts || {};
    if (opts.qualityHost) { opts.qualityHost.hidden = true; opts.qualityHost.innerHTML = ''; }
    var info = detect(item.url, item.provider);
    destroy();
    container.innerHTML = '';

    if (info.type === 'youtube' || info.type === 'drive') {
      container.innerHTML = '<iframe src="' + info.src + '" title="' + escapeAttr(item.title || 'فيديو') +
        '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" ' +
        'allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
      current = { type: info.type };
      return { type: info.type, label: label(info.type) };
    }

    if (info.type === 'link') {
      container.innerHTML = '<div class="player-state"><b>' + escapeHtml(item.title || 'فيديو') +
        '</b><span>الفيديو ده متخزن على لينك خارجي مش ملف مباشر.</span>' +
        '<a class="btn btn-primary" href="' + escapeAttr(info.src) + '" target="_blank" rel="noopener">افتح الفيديو</a></div>';
      current = { type: 'link' };
      return { type: 'link', label: label('link') };
    }

    var video = document.createElement('video');
    video.controls = false;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'metadata';

    var skin = new Skin(container, video);

    if (info.type === 'file') {
      video.src = info.src;
      current = { type: 'file', video: video, skin: skin };
      return { type: 'file', label: label('file') };
    }

    if (info.type === 'hls') {
      // hls.js لو المتصفح بيدعم MSE (فيه اختيار جودة)، وإلا المشغل الأصلي على آيفون
      loadScript(HLS_CDN).then(function () {
        if (!global.Hls || !global.Hls.isSupported()) { video.src = info.src; return; }
        var hls = new global.Hls({ enableWorker: true, lowLatencyMode: false, capLevelToPlayerSize: false });
        hls.loadSource(info.src);
        hls.attachMedia(video);
        current = { type: 'hls', video: video, hls: hls, skin: skin };
        hls.on(global.Hls.Events.MANIFEST_PARSED, function () {
          var levels = levelLabels((hls.levels || []).map(function (l) {
            return { h: l.height || 0, b: Math.round((l.bitrate || 0) / 1000) };
          }));
          skin.setLevels(levels, function (pick) {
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
      }).catch(function () { video.src = info.src; });
      return { type: 'hls', label: label('hls') };
    }

    if (info.type === 'dash') {
      loadScript(DASH_CDN).then(function () {
        if (!global.dashjs) { video.src = info.src; return; }
        var player = global.dashjs.MediaPlayer().create();
        player.initialize(video, info.src, false);
        player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: true, audio: true } } } });
        current = { type: 'dash', video: video, dash: player, skin: skin };
        player.on(global.dashjs.MediaPlayer.events.STREAM_INITIALIZED, function () {
          var list = [];
          try { list = player.getBitrateInfoListFor('video') || []; } catch (e) { list = []; }
          var levels = levelLabels(list.map(function (b) {
            return { h: b.height || 0, b: Math.round((b.bitrate || 0) / 1000) };
          }));
          skin.setLevels(levels, function (pick) {
            if (pick === 'auto') {
              player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: true } } } });
              try { player.setAutoSwitchQualityFor('video', true); } catch (e) {}
            } else {
              player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: false } } } });
              try { player.setAutoSwitchQualityFor('video', false); player.setQualityFor('video', pick); } catch (e) {}
            }
          });
        });
      }).catch(function () { video.src = info.src; });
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
