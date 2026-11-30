/* Watch it work: the demo film plays on the site, in a floating card (css/watch.css).
   Any [data-watch] link opens it: the card pops out of the button with a slight tilt that settles,
   the film starts at once, and its own colours light the space around the card (an ambient glow
   drawn from tiny copies of the current frame). One close button, Esc or a tap outside closes it,
   and the card flies back into the button. Four controls (play, progress, sound, full screen) hide
   while the film plays. Captions (off by default, CC button) come from video/demo.vtt; it remembers where you stopped.
   The links keep a plain href to the video file, so without this script the film still opens. */
(() => {
  const links = document.querySelectorAll('[data-watch]');
  if (!links.length) return;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // phones and tablets: the glow comes from the poster once (copying video frames into a canvas can stall
  // Android's hardware decoder) and the border ring holds still
  const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const CHAPTERS = [0, 17.1, 28.2, 41.0, 57.2, 67.9, 81.8];   // speech times + 0.81 s (the voice starts 0.81 s into the film)       // where the film changes subject: small gaps on the bar
  const KEY = 'fs.demo.t';
  const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const I = {
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>',
    vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
    mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    full: '<svg viewBox="0 0 24 24"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  };
  // The film is served in 4-second pieces (HLS, video/hls/): a 720p and a 1080p set and an index.
  // GitHub Pages stalled for 40 s on the single 33 MB file after each site update; small pieces don't.
  // hls.js (vendor/hls, Apache-2.0) plays them in Chrome, Edge, Firefox and Android; Safari and iPhones
  // play the index natively; anything else gets the one 720p file.
  const MASTER = 'video/hls/master.m3u8', FALLBACK = 'video/demo-720.mp4';
  let hlsLib = null, hls = null, attached = false;
  const loadHls = () => hlsLib || (hlsLib = new Promise((res) => {
    if (window.Hls) { res(window.Hls); return; }
    const s = document.createElement('script'); s.src = 'vendor/hls/hls.light.min.js';
    s.onload = () => res(window.Hls || null); s.onerror = () => res(null); document.head.append(s);
  }));

  let d, v, card, glow, gctx, bar, fill, buf, knob, tip, dur = 94.7, opener = null, raf = 0, built = false, closing = false, dragging = false, idleT = 0, lastGlow = 0;

  function build() {
    if (built) return; built = true;
    d = document.createElement('dialog');
    d.className = 'wv' + (TOUCH ? ' touch' : ''); d.setAttribute('aria-label', 'Fasal Sathi: watch it work');
    d.innerHTML = `
      <div class="wv-glow" aria-hidden="true"><canvas width="32" height="18"></canvas></div>
      <div class="wv-card">
        <button class="wv-x" type="button" aria-label="Close the video">${I.x}</button>
        <div class="wv-screen">
          <video playsinline preload="none" poster="video/demo-poster.jpg"><track kind="captions" srclang="en" label="English" src="video/demo.vtt"></video>
          <div class="wv-cap" aria-hidden="true"></div>
          <i class="wv-wait" aria-hidden="true"></i>
          <div class="wv-slow" role="status"><span>The connection is slow.</span><a href="video/demo-720.mp4" target="_blank" rel="noopener">Open the video</a></div>
          <button class="wv-cc" type="button" aria-label="Captions" aria-pressed="false">
            <svg viewBox="0 0 30 20" aria-hidden="true">
              <defs><mask id="wvccHole"><rect width="30" height="20" rx="4.5" fill="#fff"/>
                <path d="M13.3 7.3A4.1 4.1 0 1 0 13.3 12.7M23.3 7.3A4.1 4.1 0 1 0 23.3 12.7" stroke="#000" stroke-width="2.3" fill="none" stroke-linecap="round"/></mask></defs>
              <rect class="on" width="30" height="20" rx="4.5" fill="#fff" mask="url(#wvccHole)"/>
              <g class="off" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"><rect x=".8" y=".8" width="28.4" height="18.4" rx="4"/>
                <path d="M13.3 7.3A4.1 4.1 0 1 0 13.3 12.7M23.3 7.3A4.1 4.1 0 1 0 23.3 12.7" stroke-width="2"/></g>
            </svg></button>
          <button class="wv-big" type="button" aria-label="Play">${I.play}</button>
          <div class="wv-toast"><span></span><button type="button">Start over</button></div>
          <div class="wv-end"><b>Helping hands that <em>feed India.</em></b>
            <div><button type="button" class="wv-again">Watch again</button><a class="wv-app" href="#app">Get the app</a></div></div>
          <div class="wv-ctrl">
            <button class="wv-ic wv-pp" type="button" aria-label="Pause">${I.pause}</button>
            <div class="wv-bar" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="95" aria-valuenow="0">
              <div class="wv-rail"><i class="wv-buf"></i><i class="wv-fill"></i></div><i class="wv-knob"></i><span class="wv-tip"></span></div>
            <span class="wv-time">0:00 / 1:35</span>
            <button class="wv-ic wv-snd" type="button" aria-label="Mute">${I.vol}</button>
            <button class="wv-ic wv-fs" type="button" aria-label="Full screen">${I.full}</button>
          </div>
        </div>
        <div class="wv-meta"><b>Watch it work</b><span>Fasal Sathi · 1 min 35 s</span></div>
      </div>`;
    document.body.append(d);
    const $ = (s) => d.querySelector(s);
    card = $('.wv-card'); v = $('video'); glow = $('.wv-glow'); gctx = $('.wv-glow canvas').getContext('2d', { willReadFrequently: false });
    bar = $('.wv-bar'); fill = $('.wv-fill'); buf = $('.wv-buf'); knob = $('.wv-knob'); tip = $('.wv-tip');
    CHAPTERS.slice(1).forEach((t) => { const k = document.createElement('i'); k.className = 'wv-tick'; k.style.left = (t / dur * 100) + '%'; $('.wv-rail').append(k); });

    // captions, drawn by us from the track
    const tt = v.textTracks[0]; tt.mode = 'hidden';
    const cap = $('.wv-cap'), ccBtn = $('.wv-cc');
    let ccOn = localStorage.getItem('fs.demo.cc2') === '1';   // off by default everywhere; on only if chosen (new key, so earlier saved 'on' resets)
    const drawCap = () => {
      const c = tt.activeCues && tt.activeCues[0]; cap.innerHTML = '';
      if (ccOn && c) { const s = document.createElement('span'); s.textContent = c.text; cap.append(s); }
    };
    tt.addEventListener('cuechange', drawCap);
    const showCC = () => { ccBtn.setAttribute('aria-pressed', ccOn); ccBtn.setAttribute('aria-label', ccOn ? 'Turn captions off' : 'Turn captions on'); drawCap(); };
    ccBtn.onclick = (e) => { e.stopPropagation(); ccOn = !ccOn; localStorage.setItem('fs.demo.cc2', ccOn ? '1' : '0'); showCC(); wake(); };
    showCC();

    const toggle = () => (v.paused || v.ended ? play() : v.pause());
    $('.wv-pp').onclick = toggle; $('.wv-big').onclick = toggle;
    v.addEventListener('click', () => { if (d.classList.contains('idle')) wake(); else toggle(); });
    v.addEventListener('dblclick', () => $('.wv-fs').click());
    const snd = $('.wv-snd');
    snd.onclick = () => { v.muted = !v.muted; };
    v.addEventListener('volumechange', () => { snd.innerHTML = v.muted ? I.mute : I.vol; snd.setAttribute('aria-label', v.muted ? 'Unmute' : 'Mute'); });
    $('.wv-fs').onclick = () => {
      const scr = $('.wv-screen');
      if (document.fullscreenElement) document.exitFullscreen(); else (scr.requestFullscreen || scr.webkitRequestFullscreen || (() => {})).call(scr);
    };
    v.addEventListener('play', () => { d.classList.add('playing'); d.classList.remove('ended'); setPP(); wake(); });
    v.addEventListener('pause', () => { d.classList.remove('playing', 'idle'); setPP(); save(); });
    v.addEventListener('ended', () => { d.classList.remove('playing', 'idle'); d.classList.add('ended'); localStorage.removeItem(KEY); setPP(); });
    v.addEventListener('loadedmetadata', () => { if (v.duration) dur = v.duration; });
    // waiting: spinner after a moment; no progress for 8 s while it should play: offer the file itself
    let waitT = 0, lastT = -1, stuckSince = 0;
    v.addEventListener('waiting', () => { clearTimeout(waitT); waitT = setTimeout(() => d.classList.add('waiting'), 500); });
    ['playing', 'pause', 'seeked', 'ended'].forEach((t) => v.addEventListener(t, () => { clearTimeout(waitT); d.classList.remove('waiting'); }));
    setInterval(() => {
      if (!d.open || v.paused || v.ended) { stuckSince = 0; d.classList.remove('slow'); return; }
      if (v.currentTime !== lastT) { lastT = v.currentTime; stuckSince = 0; d.classList.remove('slow'); return; }
      stuckSince = stuckSince || performance.now();
      if (performance.now() - stuckSince > 8000) d.classList.add('slow');
    }, 1000);
    // the glow on touch screens: the poster, drawn once
    if (TOUCH) { const im = new Image(); im.onload = () => gctx.drawImage(im, 0, 0, 32, 18); im.src = 'video/demo-poster.jpg'; }
    $('.wv-again').onclick = () => { seek(0); play(); };
    $('.wv-app').onclick = (e) => { e.preventDefault(); close(() => { const g = document.querySelector('[data-getapp]'); g && g.click(); }); };
    $('.wv-toast button').onclick = () => { seek(0); $('.wv-toast').classList.remove('on'); };
    $('.wv-x').onclick = () => close();

    // the bar: tap, drag, keys
    const at = (x) => { const r = bar.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)) * dur; };
    bar.addEventListener('pointermove', (e) => {
      const r = bar.getBoundingClientRect(); tip.style.left = (e.clientX - r.left) + 'px'; tip.textContent = fmt(at(e.clientX));
      if (dragging) seek(at(e.clientX));
    });
    bar.addEventListener('pointerdown', (e) => { dragging = true; bar.classList.add('drag'); bar.setPointerCapture(e.pointerId); seek(at(e.clientX)); });
    const up = () => { dragging = false; bar.classList.remove('drag'); };
    bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);

    // controls come back on any movement, and hide again 2.5 s later while playing
    d.addEventListener('pointermove', wake); d.addEventListener('pointerdown', wake);
    d.addEventListener('keydown', (e) => {
      wake();
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') { e.preventDefault(); toggle(); }
      else if (k === 'arrowright' || k === 'l') { e.preventDefault(); seek(v.currentTime + 5); }
      else if (k === 'arrowleft' || k === 'j') { e.preventDefault(); seek(v.currentTime - 5); }
      else if (k === 'm') v.muted = !v.muted;
      else if (k === 'f') $('.wv-fs').click();
      else if (k === 'c') $('.wv-cc').click();
    });
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });              // Esc
    d.addEventListener('click', (e) => { if (e.target === d || e.target === glow) close(); });   // a tap outside the card
    // the page's own smooth scrolling must not move the page behind
    ['wheel', 'touchstart', 'touchmove'].forEach((t) => d.addEventListener(t, (e) => e.stopPropagation(), { passive: true }));
  }

  function wake() {
    d.classList.remove('idle'); clearTimeout(idleT);
    if (!v.paused && !v.ended && !dragging) idleT = setTimeout(() => { if (!v.paused && !dragging) d.classList.add('idle'); }, 2500);
  }
  function setPP() {
    const pp = d.querySelector('.wv-pp'), on = !v.paused && !v.ended;
    pp.innerHTML = on ? I.pause : I.play; pp.setAttribute('aria-label', on ? 'Pause' : 'Play');
  }
  function seek(t) { v.currentTime = Math.min(Math.max(0, t), dur - 0.05); paint(); }
  function play() { const p = v.play(); if (p && p.catch) p.catch(() => { d.classList.remove('playing'); setPP(); }); }
  function save() { if (v.currentTime > 3 && v.currentTime < dur - 4) localStorage.setItem(KEY, v.currentTime.toFixed(1)); }

  function paint() {
    const t = v.currentTime || 0, f = Math.min(1, t / dur);
    fill.style.transform = `scaleX(${f.toFixed(4)})`; knob.style.left = (f * 100) + '%';
    if (v.buffered.length) buf.style.transform = `scaleX(${Math.min(1, v.buffered.end(v.buffered.length - 1) / dur).toFixed(4)})`;
    d.querySelector('.wv-time').textContent = `${fmt(t)} / ${fmt(dur)}`;
    bar.setAttribute('aria-valuenow', Math.round(t)); bar.setAttribute('aria-valuetext', fmt(t));
  }
  // the glow: the current frame shrunk to 32 x 18 pixels, blown up and blurred behind the card
  function glowFrame(now) {
    if (TOUCH || now - lastGlow < 500 || v.readyState < 2 || v.paused) return;
    lastGlow = now;
    try { gctx.drawImage(v, 0, 0, 32, 18); } catch (e) { /* not ready */ }
  }
  const loop = (now) => { paint(); glowFrame(now || performance.now()); raf = requestAnimationFrame(loop); };

  // the card pops out of the button (and back): transform only, so it stays smooth
  function pop(back, done) {
    const from = opener && opener.isConnected ? opener.getBoundingClientRect() : null;
    if (STILL || !from) { done(); return; }
    const r = card.getBoundingClientRect();
    const dx = (from.left + from.width / 2) - (r.left + r.width / 2), dy = (from.top + from.height / 2) - (r.top + r.height / 2);
    const s = Math.max(0.06, from.width / r.width);
    const small = { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotateX(18deg)`, opacity: 0 };
    const mid = { transform: 'translate(0, 0) scale(1.015) rotateX(-2deg)', opacity: 1, offset: 0.72 };
    const big = { transform: 'none', opacity: 1 };
    const a = card.animate(back ? [big, small] : [small, mid, big],
      { duration: back ? 380 : 720, easing: back ? 'cubic-bezier(.6, 0, .4, 1)' : 'cubic-bezier(.16, 1, .3, 1)', fill: back ? 'forwards' : 'none' });
    a.onfinish = () => { done(); if (back) a.cancel(); };
  }

  async function attach() {
    if (attached) return; attached = true; v.preload = 'auto';
    const H = await loadHls();
    if (H && H.isSupported()) {
      hls = new H({ capLevelToPlayerSize: true, maxBufferLength: 24 });   // picks 720p or 1080p by screen and speed
      hls.on(H.Events.ERROR, (e, data) => { if (data.fatal) { hls.destroy(); hls = null; v.src = FALLBACK; play(); } });
      hls.loadSource(MASTER); hls.attachMedia(v);
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) v.src = MASTER;
    else v.src = FALLBACK;
  }

  function open(btn) {
    build(); opener = btn; closing = false;
    d.classList.remove('out', 'ended', 'idle', 'live'); d.classList.add('in');
    d.showModal(); document.documentElement.classList.add('wt-open');
    const cr = card.getBoundingClientRect(); glow.style.width = (cr.width + 160) + 'px'; glow.style.aspectRatio = `${cr.width + 160} / ${cr.height + 140}`;
    const resumeAt = +(localStorage.getItem(KEY) || 0), resume = resumeAt > 3 && resumeAt < dur - 4;
    const atStart = () => {
      if (!resume) return;
      seek(resumeAt);
      const t = d.querySelector('.wv-toast'); t.querySelector('span').textContent = 'Resumed at ' + fmt(resumeAt);
      t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 4500);
    };
    // the click still counts as the viewer's go-ahead for sound when play() runs a moment later
    attach().then(() => { if (v.readyState >= 1) atStart(); else v.addEventListener('loadedmetadata', atStart, { once: true }); play(); });
    raf = requestAnimationFrame(loop);
    pop(false, () => d.classList.add('live'));
    setTimeout(() => d.classList.add('live'), 200);
  }

  function close(after) {
    if (closing || !d || !d.open) return; closing = true;
    v.pause(); save(); d.classList.remove('live', 'in'); d.classList.add('out');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    pop(true, () => {
      cancelAnimationFrame(raf); d.close(); d.classList.remove('out');
      document.documentElement.classList.remove('wt-open');
      if (opener && opener.focus) opener.focus({ preventScroll: true });
      if (after) after();
    });
  }

  links.forEach((a) => {
    a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); open(a); });
    a.addEventListener('pointerenter', () => { build(); loadHls(); }, { once: true });   // ready ahead on hover so the click is instant
  });
})();
