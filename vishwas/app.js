/* The icon page of the Unified Vishwas Portal: keeps the app's address, shows the app full screen, asks the phone for face login. */
(function () {
  'use strict';
  const KEY = 'epfVishwasAppUrl', SHARED = 'epf-shared-vishwas';
  const el = function (id) { return document.getElementById(id); };
  const keep = function (key, value) { try { if (value === undefined) return localStorage.getItem(key); if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) {} return null; };

  // Only the address of a Google Apps Script web app is taken, always in the form that asks for no Google sign-in.
  const appUrl = function (text) {
    const m = String(text || '').trim().replace(/[?#].*$/, '').match(/^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/([A-Za-z0-9_-]{20,200})\/exec$/);
    return m ? 'https://script.google.com/macros/s/' + m[1] + '/exec' : '';
  };
  const params = new URLSearchParams(location.search), given = appUrl(params.get('app'));
  // An address already kept stays: a link from somewhere else cannot change by itself which app the icon opens.
  const kept = appUrl(keep(KEY)), APP_URL = kept || given, other = given && given !== APP_URL ? given : '';
  if (!kept && given) keep(KEY, given);
  const APP_ID = APP_URL ? APP_URL.split('/')[5] : '';
  const iPhone = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const appWindow = ['fullscreen', 'standalone', 'minimal-ui'].some(function (m) { return matchMedia('(display-mode: ' + m + ')').matches; }) || navigator.standalone === true;

  /* ---------- face login: the phone's own face, finger or screen lock check ---------- */
  const enc = new TextEncoder(), sha = function (bytes) { return crypto.subtle.digest('SHA-256', bytes); };
  const b64 = function (buffer) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const un64 = function (text) { return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); };
  const HAS = 'epfVishwasFace:' + APP_ID, keyIds = function () { return String(keep(HAS) || '').split(' ').filter(Boolean); };
  const deviceName = function () {
    const u = navigator.userAgent;
    return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || iPhone ? 'iPad' : /Android/.test(u) ? 'Android phone' : /Windows/.test(u) ? 'Windows PC' : /Mac/.test(u) ? 'Mac' : 'Device';
  };
  const canFace = function () {
    return window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable
      ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; }) : Promise.resolve(false);
  };
  // What is signed holds the address of the app opened here, so the answer is of no use to any other app.
  const faceMake = function (m) {
    return Promise.all([sha(enc.encode(m.number + '|' + APP_ID)), sha(enc.encode(m.user + '|' + APP_ID))]).then(function (h) {
      return navigator.credentials.create({ publicKey: {
        challenge: h[0], rp: { name: 'Unified Vishwas Portal' }, user: { id: h[1], name: String(m.account || 'Member'), displayName: String(m.name || 'Member') },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }], timeout: 90000, attestation: 'none',
        excludeCredentials: [], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }
      } });
    }).then(function (c) {
      return { answer: { number: m.number, app: APP_ID, client: b64(c.response.clientDataJSON), data: b64(c.response.getAuthenticatorData()), device: deviceName() }, id: b64(c.rawId) };
    });
  };
  const faceGet = function (m) {
    return sha(enc.encode(m.number + '|' + APP_ID)).then(function (challenge) {
      return navigator.credentials.get({ publicKey: { challenge: challenge, timeout: 90000, userVerification: 'required', allowCredentials: keyIds().map(function (id) { return { type: 'public-key', id: un64(id), transports: ['internal'] }; }) } });
    }).then(function (c) {
      return { answer: { number: m.number, app: APP_ID, key: b64(c.rawId), client: b64(c.response.clientDataJSON), data: b64(c.response.authenticatorData), sign: b64(c.response.signature) } };
    });
  };
  // Phones open their check only after a press on this page itself; without one, one large button asks for it.
  let asking = null;
  const askFace = function (m, reply) {
    if (asking) asking();
    const make = m.type === 'epf-face-make', box = document.createElement('div');
    let over = false;
    const end = function (ok, value) { if (over) return; over = true; asking = null; box.remove(); reply(ok, value); };
    asking = function () { end(false, 'Another face check was started.'); };
    const run = function () {
      (make ? faceMake(m) : faceGet(m)).then(function (r) { if (r.id && !over) keep(HAS, r.id); end(true, r.answer); }, function (e) {
        if (e && e.name === 'InvalidStateError') return end(false, 'Face login is already on for this phone.');
        show('Your face was not confirmed', 'The phone stopped the check, or it took too long.', 'Try again');
      });
    };
    const show = function (title, text, press) {
      if (over) return;
      box.id = 'ask'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'askTitle');
      box.innerHTML = '<div><h2 id="askTitle" tabindex="-1"></h2><p></p><button class="btn" type="button"></button><button class="btn two" type="button">Cancel</button></div>';
      box.querySelector('h2').textContent = title; box.querySelector('p').textContent = text;
      const b = box.querySelectorAll('button'); b[0].textContent = press;
      b[0].onclick = run; b[1].onclick = function () { end(false, 'The check was cancelled.'); };
      document.body.appendChild(box); box.querySelector('h2').focus();
    };
    if (navigator.userActivation && navigator.userActivation.isActive) run();
    else show(make ? 'Turn on face login' : 'Open with your face', 'Your phone now checks your face or finger, as when you unlock it.', 'Look at my face');
  };

  /* ---------- the app and this page talk to each other ---------- */
  const listen = function (frame) {
    window.addEventListener('message', function (e) {
      const m = e.data;
      if (!m || !e.source || !/^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(e.origin)) return;
      const say = function (x) { e.source.postMessage(x, e.origin); };
      const state = function () { canFace().then(function (can) { say({ type: 'epf-face-state', can: can, has: keyIds().length > 0 }); }); };
      if (m.type === 'epf-face-ready') return state();
      if (m.type === 'epf-face-drop') { keep(HAS, null); return state(); }
      if (m.type === 'epf-face-get' || m.type === 'epf-face-make') {
        const number = String(m.number || ''), id = String(m.id || '');
        if (!/^[0-9a-f]{64}$/.test(number)) return say({ type: 'epf-face-answer', id: id, ok: false, message: 'Please try once more.' });
        return askFace(m, function (ok, v) { say(ok ? { type: 'epf-face-answer', id: id, ok: true, answer: v } : { type: 'epf-face-answer', id: id, ok: false, message: v }); frame.focus(); });
      }
      // A receipt shared from another app: kept by sw.js on this phone, given to the app once, gone after 30 minutes.
      if (!window.caches) return;
      if (m.type === 'epf-share-used') { caches.delete(SHARED); return; }
      if (m.type !== 'epf-share-ready') return;
      caches.open(SHARED).then(function (c) { return c.match('shared-receipt'); }).then(function (r) {
        if (!r) return null;
        if (Date.now() - Number(r.headers.get('X-At')) > 30 * 60000) return caches.delete(SHARED);
        return r.blob().then(function (file) { say({ type: 'epf-shared-receipt', name: decodeURIComponent(r.headers.get('X-Name') || 'receipt'), file: file }); });
      }).catch(function () {});
    });
  };
  const runApp = function () {
    document.documentElement.classList.add('is-app');
    const splash = document.createElement('div'), frame = document.createElement('iframe'), off = function () { splash.classList.add('off'); setTimeout(function () { splash.remove(); }, 400); };
    splash.id = 'appSplash'; splash.innerHTML = '<img src="icons/icon-192.png" alt="">';
    frame.id = 'appFrame'; frame.title = 'Unified Vishwas Portal'; frame.src = APP_URL + '?simple=1';
    frame.setAttribute('allow', 'camera; clipboard-read; clipboard-write; fullscreen; web-share');
    frame.addEventListener('load', off); setTimeout(off, 15000);
    listen(frame);
    document.body.append(frame, splash);
  };

  /* ---------- the page itself ---------- */
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  if (navigator.onLine === false) { el('offline').hidden = false; window.addEventListener('online', function () { location.reload(); }); }
  else if (APP_URL && (appWindow || !other && params.get('launch') === '1')) return runApp();

  const steps = iPhone ? ['Put the icon on your iPhone', ['Open this page in Safari.', 'Press Share, the square with an arrow.', 'Press Add to Home Screen, then Add.', 'Open the app from the new icon.']]
    : /Android/.test(navigator.userAgent) ? ['Put the icon on your phone', ['Open this page in Chrome.', 'Press ⋮ at the top right.', 'Press Install app, or Add to Home screen.', 'Open the app from the new icon.']]
      : ['Put the icon on your computer', ['Open this page in Chrome or Edge.', 'Press the install sign at the right end of the address bar.', 'Press Install.', 'Open the app from the new icon.']];
  el('stepsTitle').textContent = steps[0];
  steps[1].forEach(function (s) { const li = document.createElement('li'); li.textContent = s; el('stepList').appendChild(li); });
  if (!APP_URL) {
    el('nolink').hidden = false; el('steps').hidden = true;
    el('linkSave').addEventListener('click', function () {
      const url = appUrl(el('linkBox').value);
      if (!url) { el('linkMsg').textContent = 'This is not the link of the app. It starts with https://script.google.com/ and ends in /exec.'; return; }
      location.replace(location.pathname + '?app=' + encodeURIComponent(url));
    });
    return;
  }
  if (other) {
    el('change').hidden = false;
    el('changeYes').addEventListener('click', function () { keep(KEY, other); location.replace(location.pathname + '?app=' + encodeURIComponent(other)); });
    el('changeNo').addEventListener('click', function () { location.replace(location.pathname); });
    el('steps').hidden = true;
    return;
  }
  el('ready').hidden = false; el('changeWrap').hidden = false;
  el('openApp').href = '?launch=1';
  el('changeLink').addEventListener('click', function (e) { e.preventDefault(); keep(KEY, null); location.replace(location.pathname); });
  // Not on an iPhone: there the address on screen must go with the icon, not the start address of the manifest.
  if (!iPhone) { const link = document.createElement('link'); link.rel = 'manifest'; link.href = 'manifest.webmanifest'; document.head.appendChild(link); }
  // An iPhone keeps the address on screen with the icon, and the icon does not share this page's memory: the app's address stays in it.
  if (iPhone) history.replaceState(null, '', location.pathname + '?launch=1&app=' + encodeURIComponent(APP_URL));
  let offer = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); offer = e; el('install').hidden = false; });
  window.addEventListener('appinstalled', function () { el('install').hidden = true; });
  el('install').addEventListener('click', function () { if (offer) { offer.prompt(); offer.userChoice.then(function () { offer = null; el('install').hidden = true; }); } });
})();
