// Get the app — the seed vault.
//
// The APKs on this site are sealed (AES-256-GCM) with a key made from the
// download PIN, so the files in the repo are useless without it and the PIN
// is nowhere in this page. The farmer plants the PIN as seeds in four beds,
// on the site's own pad; if it is right, the seeds sprout, the sealed file
// grows in as a plant, and the browser unseals it and saves the APK named for
// its processor (…-ARM64.apk). The file picked first is the one that suits
// this device best — and the others are one tap away.
(() => {
  'use strict';
  const MANIFEST = 'downloads/app.json';
  const COLORS = { arm64: '#b9f26a', armv7: '#e9c47c', x86_64: '#7fb0ff', universal: '#ff9a2e' };
  const DIGITS = '1234567890'.split('');
  const PIN_LEN = 4;
  const enc = new TextEncoder();
  const $ = (s, r = document) => r.querySelector(s);
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} };

  let man = null, dev = null, sel = null, key = null;
  let pin = '', mode = 'abc', busy = false, fails = 0, lockUntil = 0, lockTimer = 0, last = null, showAll = false;
  const narrow = matchMedia('(max-width: 520px), (max-height: 720px) and (max-aspect-ratio: 17/20)');

  // ── which file suits this device ─────────────────────────────────────────
  // Android browsers hide the processor in the user agent now, but they still
  // tell it in navigator.platform ("Linux aarch64", "Linux armv8l", ...) and,
  // in Chrome, through client hints (architecture + bitness). armv8l is a
  // 32-bit browser on a 64-bit-capable chip: the phone is 64-bit unless it is
  // a tiny Android Go phone, so memory decides. When nothing is certain, the
  // universal file installs everywhere.
  async function detect() {
    const ua = navigator.userAgent || '', plat = (navigator.platform || '').toLowerCase();
    const android = /android/i.test(ua);
    const ios = /iphone|ipad|ipod/i.test(ua) || (plat === 'macintel' && navigator.maxTouchPoints > 1);
    const ver = (ua.match(/Android\s([\d.]+)/i) || [])[1];
    let arch = '', bits = '', model = '';
    try {
      if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
        const v = await navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model']);
        arch = (v.architecture || '').toLowerCase(); bits = v.bitness || ''; model = v.model || '';
      }
    } catch (_) {}
    const mem = navigator.deviceMemory || 0;
    const os = android ? 'Android' + (ver ? ' ' + ver : '') : ios ? 'iPhone / iPad' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : /cros/i.test(ua) ? 'ChromeOS' : 'Computer';
    const out = (id, chip, sure, kind = 'android') => ({ id, chip, sure, kind, os, model });
    if (ios) return out('arm64', 'Apple chip', false, 'ios');
    if (!android) {
      if (/cros/i.test(ua) && /x86|x64|amd64|intel/.test(plat + ' ' + arch)) return out('x86_64', 'x86-64', true, 'android');
      return out('arm64', plat.includes('arm') ? 'ARM' : 'x86-64', false, 'desktop');
    }
    if (/aarch64|arm64/.test(plat) || (arch === 'arm' && bits === '64')) return out('arm64', '64-bit ARM', true);
    if (/x86_64|x86-64|amd64/.test(plat) || (arch === 'x86' && bits === '64')) return out('x86_64', 'x86-64', true);
    if (/i686|i386|x86/.test(plat) || arch === 'x86') return out('universal', '32-bit x86', true);
    if (/armv8/.test(plat)) return mem && mem < 3 ? out('armv7', 'ARMv8 · 32-bit OS likely', false) : out('arm64', '64-bit ARM', false);
    if (/armv7|armv6|arm/.test(plat) || arch === 'arm') return out('armv7', '32-bit ARM', true);
    return out('universal', 'Unknown chip', false);
  }

  // ── the sheet ────────────────────────────────────────────────────────────
  const root = h('div', 'ga');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'gaTitle');
  root.innerHTML = `
    <div class="ga-scrim" data-close></div>
    <div class="ga-card">
      <i class="ga-vf tl"></i><i class="ga-vf tr"></i><i class="ga-vf bl"></i><i class="ga-vf br"></i>
      <i class="ga-scan"></i>
      <button class="ga-x" data-close aria-label="Close"><span></span><span></span></button>
      <section class="ga-l">
        <p class="ga-k mono"><i></i><span id="gaVer">Fasal Sathi app</span></p>
        <h2 id="gaTitle">Get the <em>app</em><span class="hi">ऐप पाएँ</span></h2>
        <div class="ga-dev">
          <svg class="ga-phone" viewBox="0 0 40 64" aria-hidden="true">
            <rect x="2" y="2" width="36" height="60" rx="7"/><rect class="scr" x="6" y="9" width="28" height="44" rx="2"/>
            <rect class="chip" x="12" y="22" width="16" height="16" rx="2"/>
            <path class="pins" d="M15 19v3M20 19v3M25 19v3M15 38v3M20 38v3M25 38v3M9 25h3M9 30h3M9 35h3M28 25h3M28 30h3M28 35h3"/>
          </svg>
          <div><p class="mono dim">This device</p><p class="ga-devt" id="gaDev">Looking…</p><p class="ga-devs mono" id="gaDevS"></p></div>
        </div>
        <div class="ga-files" id="gaFiles" role="radiogroup" aria-label="APK file"></div>
      </section>
      <section class="ga-r">
        <div class="ga-pinhead">
          <p class="mono dim">Plant the PIN</p><p class="hi">पिन बोइए</p>
        </div>
        <div class="ga-beds" id="gaBeds" aria-live="polite"></div>
        <p class="ga-msg" id="gaMsg">&nbsp;</p>
        <div class="ga-padwrap" id="gaPadWrap">
          <div class="ga-tabs" role="tablist"><i></i><button role="tab" data-mode="abc">ABC</button><button role="tab" data-mode="123">123</button></div>
          <div class="ga-pad" id="gaPad"></div>
        </div>
        <div class="ga-grow" id="gaGrow" hidden>
          <svg class="ga-plant" viewBox="0 0 120 170" aria-hidden="true">
            <defs><linearGradient id="gaSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3a22"/><stop offset="1" stop-color="#2a1a0e"/></linearGradient></defs>
            <path class="roots" d="M60 140 C58 150 50 156 44 166 M60 140 C62 152 70 158 76 166 M60 142 V168"/>
            <rect class="soil" x="4" y="138" width="112" height="32" rx="6" fill="url(#gaSoil)"/>
            <path class="stem" d="M60 140 C60 110 54 90 60 64 C64 46 60 30 60 14" pathLength="100"/>
            <path class="leaf a" d="M59 112 C44 110 34 98 34 86 C48 88 57 98 59 112 Z"/>
            <path class="leaf b" d="M60 90 C74 84 88 86 94 96 C82 102 68 100 60 90 Z"/>
            <path class="leaf c" d="M59 62 C46 56 40 44 42 34 C54 38 60 50 59 62 Z"/>
            <path class="leaf d" d="M60 40 C70 32 82 32 88 40 C80 47 68 47 60 40 Z"/>
            <circle class="bloom" cx="60" cy="14" r="7"/>
          </svg>
          <div class="ga-growt">
            <p class="mono dim" id="gaStage">Fetching the sealed file</p>
            <p class="ga-pct"><b id="gaPct">0</b><span>%</span></p>
            <p class="mono" id="gaBytes">0 / 0 MB</p>
            <div class="ga-done" id="gaDone" hidden>
              <p class="ga-saved" id="gaSaved"></p>
              <p class="ga-tip">Open it from <b>Downloads</b> to install. If Android asks, allow <b>Install unknown apps</b> for your browser.</p>
              <div class="ga-acts"><button class="ga-btn" id="gaAgain">Save again</button><button class="ga-btn ghost" id="gaOther">Another file</button></div>
            </div>
            <button class="ga-btn" id="gaRetry" hidden>Try again</button>
          </div>
        </div>
      </section>
    </div>`;
  document.body.append(root);
  const card = $('.ga-card', root), beds = $('#gaBeds', root), msg = $('#gaMsg', root), pad = $('#gaPad', root);
  const padWrap = $('#gaPadWrap', root), grow = $('#gaGrow', root), tabs = $('.ga-tabs', root);

  for (let i = 0; i < PIN_LEN; i++) {
    const b = h('div', 'bed', `<span class="ch"></span><i class="seed"></i>
      <svg class="sprout" viewBox="0 0 40 40" aria-hidden="true"><path class="st" d="M20 40 V18"/><path class="lf l" d="M20 26 C13 25 9 20 9 15 C15 16 19 20 20 26 Z"/><path class="lf r" d="M20 20 C27 17 31 13 31 8 C25 9 21 14 20 20 Z"/></svg>
      <i class="soil"></i>`);
    b.style.setProperty('--i', i);
    beds.append(b);
  }

  function key_(label, cls, act, aria) {
    const k = h('button', 'key ' + (cls || ''), label);
    k.type = 'button';
    k.dataset.act = act;
    if (aria) k.setAttribute('aria-label', aria);
    return k;
  }
  function drawPad() {
    pad.innerHTML = '';
    pad.className = 'ga-pad ' + mode;
    const bs = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5m0-5l-5 5"/></svg>`;
    if (mode === '123') {
      '123456789'.split('').forEach((d) => pad.append(key_(d, 'n', d)));
      pad.append(key_('ABC', 'sw', 'mode', 'Letters'), key_('0', 'n', '0'), key_(bs, 'bs', 'back', 'Delete'));
    } else {
      // QWERTY: the layout every phone keyboard has, so letters are where the thumb expects them
      ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].forEach((r, i) => {
        const row = h('div', 'ga-row r' + i);
        if (i === 2) row.append(key_('123', 'sw', 'mode', 'Numbers'));
        r.split('').forEach((c) => row.append(key_(c, 'a', c)));
        if (i === 2) row.append(key_(bs, 'bs', 'back', 'Delete'));
        pad.append(row);
      });
    }
    tabs.dataset.mode = mode;
  }
  drawPad();

  // ── files ─────────────────────────────────────────────────────────────────
  function drawFiles() {
    const box = $('#gaFiles', root);
    box.innerHTML = '';
    let order = [...man.files].sort((a, b) => (a.id === dev.id ? -1 : b.id === dev.id ? 1 : 0));
    // a phone shows the chosen file and folds the rest, so the pad fits
    const fold = narrow.matches && !showAll;
    if (fold) order = order.filter((f) => f === sel);
    order.forEach((f) => {
      const best = f.id === dev.id;
      const row = h('button', 'ga-file' + (sel === f ? ' on' : '') + (best ? ' best' : ''), `
        <span class="arch">${f.arch}</span>
        <span class="fn"><b>${f.name.replace(f.arch, `<em>${f.arch}</em>`)}</b><small>${f.note}</small></span>
        <span class="sz mono">${mb(f.size)}</span>
        ${best ? `<span class="tag mono">${dev.sure ? 'Best for this device' : dev.kind === 'android' ? 'Best guess' : 'Most phones'}</span>` : ''}`);
      row.type = 'button';
      row.style.setProperty('--c', COLORS[f.id] || '#fff');
      row.setAttribute('role', 'radio');
      row.setAttribute('aria-checked', sel === f ? 'true' : 'false');
      row.addEventListener('click', () => { if (busy) return; sel = f; showAll = false; buzz(8); drawFiles(); });
      box.append(row);
    });
    if (fold) {
      const more = h('button', 'ga-more mono', `Other files · ${man.files.length - 1} <i>▾</i>`);
      more.type = 'button';
      more.addEventListener('click', () => { showAll = true; buzz(6); drawFiles(); });
      box.append(more);
    }
  }
  narrow.addEventListener && narrow.addEventListener('change', () => man && drawFiles());

  function showDevice() {
    const t = $('#gaDev', root), s = $('#gaDevS', root);
    if (dev.kind === 'ios') { t.textContent = dev.os; s.textContent = 'The app is for Android phones'; root.classList.add('ios'); return; }
    if (dev.kind === 'desktop') { t.textContent = dev.os; s.textContent = 'Pick the file for the phone, then copy it across'; return; }
    t.textContent = (dev.model ? dev.model + ' · ' : '') + dev.os;
    s.textContent = dev.chip + (dev.sure ? '' : ' · best guess');
  }

  // ── PIN ───────────────────────────────────────────────────────────────────
  function drawBeds(state) {
    [...beds.children].forEach((b, i) => {
      const c = pin[i] || '';
      b.classList.toggle('full', !!c);
      b.classList.toggle('cur', i === pin.length && !state);
      $('.ch', b).textContent = c;
    });
    beds.className = 'ga-beds' + (state ? ' ' + state : '');
  }
  function say(t, tone) { msg.textContent = t || ' '; msg.className = 'ga-msg' + (tone ? ' ' + tone : ''); }

  function press(act) {
    if (busy || !man) return;
    if (Date.now() < lockUntil) return;
    if (act === 'mode') { mode = mode === 'abc' ? '123' : 'abc'; drawPad(); buzz(6); return; }
    if (act === 'back') { pin = pin.slice(0, -1); drawBeds(); say(''); buzz(6); return; }
    if (pin.length >= PIN_LEN) return;
    pin += act;
    buzz(10);
    drawBeds();
    if (pin.length === PIN_LEN) setTimeout(check, 260);
  }

  async function deriveKey(p) {
    const base = await crypto.subtle.importKey('raw', enc.encode(p.toUpperCase()), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(man.kdf.salt), iterations: man.kdf.iterations },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  }

  async function check() {
    if (!window.crypto || !crypto.subtle) { say('This browser cannot unseal the file. Open the page over https.', 'bad'); return; }
    busy = true;
    drawBeds('thinking');
    say('Checking…');
    let k = null;
    try {
      k = await deriveKey(pin);
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(man.check.iv), additionalData: enc.encode('check') }, k, b64(man.check.data));
    } catch (_) { k = null; }
    busy = false;
    if (!k) {
      fails++;
      buzz([60, 40, 60]);
      drawBeds('wilt');
      if (fails >= 5) { lock(30); } else say(`Wrong PIN · ${5 - fails} ${5 - fails === 1 ? 'try' : 'tries'} left before a short wait`, 'bad');
      setTimeout(() => { pin = ''; drawBeds(); }, 900);
      return;
    }
    key = k;
    fails = 0;
    buzz([20, 30, 20, 30, 60]);
    drawBeds('sprout');
    say('PIN accepted', 'good');
    setTimeout(() => download(sel), 1100);
  }

  function lock(s) {
    lockUntil = Date.now() + s * 1000;
    root.classList.add('locked');
    clearInterval(lockTimer);
    const tick = () => {
      const left = Math.ceil((lockUntil - Date.now()) / 1000);
      if (left <= 0) { clearInterval(lockTimer); root.classList.remove('locked'); fails = 3; say('Try again'); return; }
      say(`Too many tries · wait ${left} s`, 'bad');
    };
    tick();
    lockTimer = setInterval(tick, 500);
  }

  // ── fetch, unseal, save ────────────────────────────────────────────────────
  function ivFor(base, i) {
    const iv = new Uint8Array(base);
    const dv = new DataView(iv.buffer);
    dv.setUint32(8, (dv.getUint32(8) ^ i) >>> 0);
    return iv;
  }

  function setProgress(got, total, stage) {
    const f = total ? Math.min(1, got / total) : 0;
    grow.style.setProperty('--p', f.toFixed(4));
    $('#gaPct', root).textContent = Math.floor(f * 100);
    $('#gaBytes', root).textContent = `${mb(got)} / ${mb(total)}`;
    if (stage) $('#gaStage', root).textContent = stage;
  }

  async function download(f) {
    if (!f || !key) return;
    busy = true;
    root.classList.add('growing');
    padWrap.hidden = true;
    grow.hidden = false;
    $('#gaDone', root).hidden = true;
    $('#gaRetry', root).hidden = true;
    grow.classList.remove('done', 'fail');
    setProgress(0, f.encSize, 'Fetching the sealed file');
    const base = b64(f.iv), CH = man.chunk, parts = [];
    let i = 0, got = 0, pending = new Uint8Array(0);
    const need = (j) => Math.min(CH, f.size - j * CH) + 16;
    const open = async (bytes) => {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivFor(base, i), additionalData: enc.encode(`${f.id}:${i}/${f.chunks}`) }, key, bytes);
      parts.push(new Uint8Array(plain));
      i++;
    };
    try {
      const r = await fetch(f.url + '?v=' + encodeURIComponent(man.version), { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const feed = async (chunk) => {
        const merged = new Uint8Array(pending.length + chunk.length);
        merged.set(pending); merged.set(chunk, pending.length);
        pending = merged;
        while (i < f.chunks && pending.length >= need(i)) {
          const n = need(i);
          await open(pending.slice(0, n));
          pending = pending.slice(n);
        }
      };
      if (r.body && r.body.getReader) {
        const rd = r.body.getReader();
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          got += value.length;
          setProgress(got, f.encSize);
          await feed(value);
        }
      } else {
        const all = new Uint8Array(await r.arrayBuffer());
        got = all.length;
        setProgress(got, f.encSize);
        await feed(all);
      }
      if (i !== f.chunks || pending.length) throw new Error('incomplete');
      setProgress(f.encSize, f.encSize, 'Unsealed · saving');
      const blob = new Blob(parts, { type: 'application/vnd.android.package-archive' });
      last = { blob, name: f.name };
      save();
      grow.classList.add('done');
      $('#gaStage', root).textContent = 'Harvested';
      $('#gaSaved', root).innerHTML = `Saved <b>${f.name}</b>`;
      $('#gaDone', root).hidden = false;
      buzz([30, 40, 90]);
    } catch (e) {
      grow.classList.add('fail');
      $('#gaStage', root).textContent = /incomplete|operation|decrypt/i.test(String(e && (e.name + e.message))) ? 'The file arrived damaged' : 'No connection to the file';
      $('#gaRetry', root).hidden = false;
    }
    busy = false;
  }

  function save() {
    if (!last) return;
    const url = URL.createObjectURL(last.blob);
    const a = h('a');
    a.href = url;
    a.download = last.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  function backToPad() {
    root.classList.remove('growing');
    grow.hidden = true;
    padWrap.hidden = false;
    pin = '';
    drawBeds();
    say(key ? 'Pick a file, then plant the PIN again' : '');
    key = null;
  }

  // ── open / close ──────────────────────────────────────────────────────────
  let opener = null;
  async function openSheet(from) {
    opener = from || document.activeElement;
    root.hidden = false;
    document.documentElement.classList.add('ga-open');
    requestAnimationFrame(() => root.classList.add('in'));
    if (!man) {
      try {
        man = await (await fetch(MANIFEST, { cache: 'no-store' })).json();
      } catch (_) {
        say('Could not reach the app files. Check the connection.', 'bad');
        return;
      }
      dev = await detect();
      sel = man.files.find((f) => f.id === dev.id) || man.files[0];
      $('#gaVer', root).textContent = `Fasal Sathi app · v${man.version}`;
      showDevice();
      drawFiles();
    }
    drawBeds();
    $('.ga-x', root).focus({ preventScroll: true });
  }
  function closeSheet() {
    if (busy && root.classList.contains('growing')) return; // let a download finish
    root.classList.remove('in');
    document.documentElement.classList.remove('ga-open');
    setTimeout(() => { root.hidden = true; if (root.classList.contains('growing') && grow.classList.contains('done')) backToPad(); }, 420);
    if (opener && opener.focus) opener.focus({ preventScroll: true });
  }

  root.addEventListener('click', (e) => {
    const k = e.target.closest('.key');
    if (k) { k.classList.remove('hit'); void k.offsetWidth; k.classList.add('hit'); press(k.dataset.act); return; }
    const t = e.target.closest('[data-mode]');
    if (t && t.dataset.mode !== mode && !busy) { mode = t.dataset.mode; drawPad(); return; }
    if (e.target.closest('[data-close]')) closeSheet();
  });
  $('#gaAgain', root).addEventListener('click', save);
  $('#gaOther', root).addEventListener('click', backToPad);
  $('#gaRetry', root).addEventListener('click', () => (key ? download(sel) : backToPad()));
  addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key === 'Backspace') { e.preventDefault(); press('back'); return; }
    const c = e.key.length === 1 ? e.key.toUpperCase() : '';
    if (/^[A-Z]$/.test(c)) { if (mode !== 'abc') { mode = 'abc'; drawPad(); } press(c); }
    else if (/^[0-9]$/.test(c)) { if (mode !== '123') { mode = '123'; drawPad(); } press(c); }
  });
  // keep the wheel inside the sheet (the page's smooth scroll steps aside)
  card.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

  document.querySelectorAll('[data-getapp]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); openSheet(b); }));
  if (location.hash === '#app') openSheet();
  window.FasalGetApp = { open: openSheet, close: closeSheet, last: () => last };
})();
