/* Watch it work: the demo film plays on the site.
   Any [data-watch] link opens it. A black box flies out of the button and becomes the film frame,
   viewfinder corners snap on, a slate card wipes away, and the film starts. Chapters come from what
   is said in the film; captions come from video/demo.vtt. It remembers where you stopped. Closing
   flies the frame back into the button it came from.
   The links keep a plain href to the video file, so without this script the film still opens. */
(() => {
  const links = document.querySelectorAll('[data-watch]');
  if (!links.length) return;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CHAPTERS = [[0, 'Namaste'], [16.3, 'The problem'], [27.4, 'One button'], [40.2, 'The camera'],
                    [56.4, 'In Hindi'], [67.1, 'Tested'], [81, 'The promise']];
  const KEY = 'fs.demo.t', CCKEY = 'fs.demo.cc';
  const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const I = {
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4.2" height="16"/><rect x="13.8" y="4" width="4.2" height="16"/></svg>',
    vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
    mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" stroke-width="1.8"/></svg>',
    full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  };
  const source = () => (Math.min(screen.width, screen.height) < 900 || (navigator.connection && navigator.connection.saveData)
    ? 'video/demo-720.mp4' : 'video/demo-1080.mp4');

  let d, v, stage, track, segs = [], dur = 94.7, opener = null, raf = 0, built = false, closing = false, dragging = false;

  function build() {
    if (built) return; built = true;
    d = document.createElement('dialog');
    d.className = 'wt'; d.setAttribute('aria-label', 'Fasal Sathi: watch it work');
    d.innerHTML = `
      <div class="wt-stage">
        <i class="wt-c tl"></i><i class="wt-c tr"></i><i class="wt-c bl"></i><i class="wt-c br"></i>
        <div class="wt-top"><span class="wt-rec"><i></i>Rec</span><span class="wt-title">Fasal Sathi · watch it work</span>
          <span class="wt-tc">T+00:00 / 01:35</span><button class="wt-x" type="button" aria-label="Close">Close <span aria-hidden="true">✕</span></button></div>
        <div class="wt-screen">
          <video playsinline preload="none" poster="video/demo-poster.jpg"><track kind="captions" srclang="en" label="English" src="video/demo.vtt"></video>
          <div class="wt-cap" aria-hidden="true"></div>
          <button class="wt-big" type="button" aria-label="Play">${I.play}</button>
          <div class="wt-resume"><span></span><button type="button">Start over</button></div>
          <div class="wt-slate" aria-hidden="true"><b>Fasal <em>Sathi</em></b><small><span>Demo</span><i>Take 01</i><span>01:35</span></small><div class="bar"></div></div>
          <div class="wt-end"><b>Helping hands that <em>feed India.</em></b>
            <div class="wt-acts"><button type="button" class="wt-again">Watch again</button><a class="wt-app" href="#app">Get the app</a><a class="wt-rover" href="rover/">Meet the Rover</a></div></div>
        </div>
        <div class="wt-bar">
          <button class="wt-ic pp" type="button" aria-label="Play">${I.play}</button>
          <div class="wt-track" role="slider" aria-label="Seek" aria-valuemin="0" aria-valuemax="95" aria-valuenow="0" tabindex="0"><span class="wt-tip"></span></div>
          <span class="wt-time">00:00 / 01:35</span>
          <button class="wt-ic cc" type="button" aria-label="Captions" aria-pressed="true">CC</button>
          <button class="wt-ic snd" type="button" aria-label="Mute">${I.vol}</button>
          <button class="wt-ic fs" type="button" aria-label="Full screen">${I.full}</button>
          <div class="wt-chapnow"></div>
        </div>
        <div class="wt-list"></div>
      </div>`;
    document.body.append(d);
    const $ = (s) => d.querySelector(s);
    stage = $('.wt-stage'); v = $('video'); track = $('.wt-track');

    // chapters: one segment each, widths by length; and the phone list
    CHAPTERS.forEach(([t, name], i) => {
      const end = i + 1 < CHAPTERS.length ? CHAPTERS[i + 1][0] : dur;
      const s = document.createElement('span'); s.className = 'wt-seg'; s.style.flex = String(end - t); s.innerHTML = '<i></i>';
      track.append(s); segs.push({ el: s, fill: s.firstChild, t, end, name });
      const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<small>${fmt(t)}</small>${name}`;
      b.onclick = () => seek(t + 0.05, true); $('.wt-list').append(b); segs[i].li = b;
    });

    // captions: drawn by us, from the track's cues
    const tt = v.textTracks[0]; tt.mode = 'hidden';
    let ccOn = localStorage.getItem(CCKEY) !== '0';
    const cap = $('.wt-cap'), ccBtn = $('.cc');
    const drawCap = () => {
      const c = tt.activeCues && tt.activeCues[0];
      cap.innerHTML = ''; if (!ccOn || !c) return;
      const sp = document.createElement('span'); sp.textContent = c.text; cap.append(sp);
    };
    tt.addEventListener('cuechange', drawCap);
    const showCC = () => { ccBtn.setAttribute('aria-pressed', ccOn); drawCap(); };
    ccBtn.onclick = () => { ccOn = !ccOn; localStorage.setItem(CCKEY, ccOn ? '1' : '0'); showCC(); };
    showCC();

    // controls
    const toggle = () => (v.paused || v.ended ? play() : v.pause());
    $('.pp').onclick = toggle; $('.wt-big').onclick = toggle;
    v.addEventListener('click', toggle);
    const snd = $('.snd');
    snd.onclick = () => { v.muted = !v.muted; };
    v.addEventListener('volumechange', () => { snd.innerHTML = v.muted ? I.mute : I.vol; snd.setAttribute('aria-label', v.muted ? 'Unmute' : 'Mute'); });
    $('.fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : (stage.requestFullscreen || stage.webkitRequestFullscreen || (() => {})).call(stage));
    v.addEventListener('play', () => { d.classList.add('playing'); d.classList.remove('ended'); setPP(); });
    v.addEventListener('pause', () => { d.classList.remove('playing'); setPP(); save(); });
    v.addEventListener('ended', () => { d.classList.remove('playing'); d.classList.add('ended'); localStorage.removeItem(KEY); setPP(); });
    v.addEventListener('loadedmetadata', () => { if (v.duration) dur = v.duration; });
    $('.wt-again').onclick = () => { seek(0); play(); };
    $('.wt-app').onclick = (e) => { e.preventDefault(); close(() => { const g = document.querySelector('[data-getapp]'); g && g.click(); }); };
    $('.wt-resume button').onclick = () => { seek(0); $('.wt-resume').classList.remove('on'); };
    $('.wt-x').onclick = () => close();

    // seeking by the track: tap, drag, keys
    const at = (x) => { const r = track.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)) * dur; };
    const tip = $('.wt-tip');
    track.addEventListener('pointermove', (e) => {
      const t = at(e.clientX), r = track.getBoundingClientRect();
      tip.style.left = (e.clientX - r.left) + 'px'; tip.textContent = fmt(t) + ' · ' + chapterAt(t).name;
      if (dragging) seek(t);
    });
    track.addEventListener('pointerdown', (e) => { dragging = true; track.classList.add('drag'); track.setPointerCapture(e.pointerId); seek(at(e.clientX)); });
    const up = () => { dragging = false; track.classList.remove('drag'); };
    track.addEventListener('pointerup', up); track.addEventListener('pointercancel', up);
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { seek(v.currentTime + 5); e.preventDefault(); } if (e.key === 'ArrowLeft') { seek(v.currentTime - 5); e.preventDefault(); } });

    // keys for the whole player
    d.addEventListener('keydown', (e) => {
      if (e.target.closest('.wt-track')) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') { e.preventDefault(); toggle(); }
      else if (k === 'arrowright' || k === 'l') seek(v.currentTime + 5);
      else if (k === 'arrowleft' || k === 'j') seek(v.currentTime - 5);
      else if (k === 'm') v.muted = !v.muted;
      else if (k === 'c') ccBtn.click();
      else if (k === 'f') $('.fs').click();
    });
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });                  // Esc
    d.addEventListener('click', (e) => { if (e.target === d) close(); });                    // the dark around it
    // the page's own smooth scrolling must not move the page behind
    ['wheel', 'touchstart', 'touchmove'].forEach((t) => d.addEventListener(t, (e) => e.stopPropagation(), { passive: true }));
  }

  function setPP() {
    const pp = d.querySelector('.pp'), on = !v.paused && !v.ended;
    pp.innerHTML = on ? I.pause : I.play; pp.setAttribute('aria-label', on ? 'Pause' : 'Play');
  }
  const chapterAt = (t) => segs.reduce((a, s) => (t >= s.t ? s : a), segs[0]);
  function seek(t, go) { v.currentTime = Math.min(Math.max(0, t), dur - 0.05); paint(); if (go && v.paused) play(); }
  function play() { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
  function save() { if (v.currentTime > 3 && v.currentTime < dur - 4) localStorage.setItem(KEY, v.currentTime.toFixed(1)); }

  function paint() {
    const t = v.currentTime || 0, now = chapterAt(t);
    segs.forEach((s) => {
      s.fill.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - s.t) / (s.end - s.t))).toFixed(4)})`;
      s.el.classList.toggle('now', s === now); s.li.classList.toggle('on', s === now);
    });
    d.querySelector('.wt-tc').textContent = `T+${fmt(t)} / ${fmt(dur)}`;
    d.querySelector('.wt-time').textContent = `${fmt(t)} / ${fmt(dur)}`;
    d.querySelector('.wt-chapnow').innerHTML = `Chapter ${segs.indexOf(now) + 1} of ${segs.length} · <b>${now.name}</b>`;
    track.setAttribute('aria-valuenow', Math.round(t)); track.setAttribute('aria-valuetext', `${fmt(t)}, ${now.name}`);
  }
  const loop = () => { paint(); raf = requestAnimationFrame(loop); };

  // the flight: a black box between the button and the frame
  function fly(from, to, back, done) {
    if (STILL || !from) { done(); return; }
    const g = document.createElement('div'); g.className = 'wt-ghost'; d.append(g);
    // starts with the button's own pill corners (half its height), squares off as it grows
    const box = (r, round) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: round ? (from.height / 2) + 'px' : '0px' });
    const a = g.animate([box(back ? to : from, !back), box(back ? from : to, back)],
      { duration: back ? 420 : 560, easing: back ? 'cubic-bezier(.6, 0, .4, 1)' : 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' });
    a.onfinish = () => { done(); requestAnimationFrame(() => g.remove()); };
  }

  function open(btn) {
    build(); opener = btn; closing = false;
    if (!v.src) { v.src = source(); v.preload = 'auto'; }
    d.classList.remove('out', 'live', 'ended'); d.classList.add('in');
    const slate = d.querySelector('.wt-slate'); slate.classList.remove('gone');
    d.showModal(); document.documentElement.classList.add('wt-open');
    const resumeAt = +(localStorage.getItem(KEY) || 0);
    const from = btn && btn.getBoundingClientRect(), to = stage.getBoundingClientRect();
    fly(from, to, false, () => {
      d.classList.add('live');
      loop();
      // the slate holds for a beat, then wipes away and the film runs
      setTimeout(() => {
        slate.classList.add('gone');
        if (resumeAt > 3 && resumeAt < dur - 4) {
          seek(resumeAt);
          const r = d.querySelector('.wt-resume'); r.querySelector('span').textContent = 'Resumed at ' + fmt(resumeAt);
          r.classList.add('on'); setTimeout(() => r.classList.remove('on'), 4200);
        }
        play();
      }, STILL ? 0 : 950);
    });
    play(); v.pause();   // unlock sound inside the click itself (some phones need this), then wait for the slate
  }

  function close(after) {
    if (closing || !d || !d.open) return; closing = true;
    v.pause(); save();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const to = stage.getBoundingClientRect(), from = opener && opener.isConnected ? opener.getBoundingClientRect() : null;
    d.classList.remove('live', 'in'); d.classList.add('out');
    fly(from, to, true, () => {
      cancelAnimationFrame(raf); d.close(); d.classList.remove('out');
      document.documentElement.classList.remove('wt-open');
      if (opener && opener.focus) opener.focus({ preventScroll: true });
      if (after) after();
    });
  }

  links.forEach((a) => {
    a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); open(a); });
    a.addEventListener('pointerenter', build, { once: true });   // build ahead on hover so the click is instant
  });
})();
