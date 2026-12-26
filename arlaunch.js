// The "View in AR" button: opens the phone's own AR (put the model on a table or floor).
// Used by the first page and by shared links. It never leaves the page, and it tells people clearly
// when their phone or browser cannot do AR, instead of failing silently.
(function (root) {
  var MESSAGES = {
    inapp: 'Open this page in Safari or Chrome to use AR.',
    iosbrowser: 'On iPhone, open this page in Safari to use AR.',
    androidbrowser: 'Open this page in Chrome to use AR.',
    androidno: 'This phone does not support AR.',
    desktop: 'Open this page on your phone to use AR.',
    model: 'This model could not be loaded.',
    slow: 'AR is not ready yet. Reload the page and try again.',
    usdz: 'This model cannot be opened in AR on iPhone.',
    failed: 'AR could not start. Try again.'
  };
  var NEEDS_COPY = { inapp: 1, iosbrowser: 1, androidbrowser: 1 };

  // What can this phone do? 'ios' | 'android' | 'off:<reason>'
  async function detectPhone(ua, nav) {
    var isIOS = /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    var iosOther = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);                                        // Chrome, Firefox, Edge, Opera, Google app on iPhone
    var inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok|MicroMessenger|Classroom|; wv\)/i.test(ua);   // browsers built into other apps
    if (inApp) return 'off:inapp';
    if (isIOS) return iosOther ? 'off:iosbrowser' : 'ios';                                           // only real Safari can open AR Quick Look
    if (/Android/i.test(ua)) {
      if (!nav.xr || !nav.xr.isSessionSupported) return 'off:androidbrowser';
      try { return (await nav.xr.isSessionSupported('immersive-ar')) ? 'android' : 'off:androidno'; }   // true only if Google's AR is installed and supported
      catch (e) { return 'off:androidno'; }
    }
    return 'off:desktop';
  }

  // o: { mv, button, note }  (+ optional ua, nav, mvWait, openMs for tests)
  function attach(o) {
    var mv = o.mv, go = o.button, note = o.note;
    var ua = o.ua || navigator.userAgent, nav = o.nav || navigator;
    var MV_WAIT = o.mvWait || 6000, OPEN_MS = o.openMs || 4000;
    var st = { phone: 'checking', mv: 'pending', ready: false, err: false, usdz: 'n/a', token: 0, generated: null, opening: false, failed: false };

    function mode() {
      if (st.phone === 'checking') return { m: 'wait' };
      if (st.phone.indexOf('off:') === 0) return { m: 'off', why: st.phone.slice(4) };
      if (st.err) return { m: 'off', why: 'model' };
      if (st.mv === 'no') return { m: 'off', why: 'slow' };
      if (st.mv === 'pending' || !st.ready) return { m: 'wait' };
      if (st.phone === 'ios') {
        if (st.usdz === 'fail') return { m: 'off', why: 'usdz' };
        if (st.usdz !== 'ok') return { m: 'wait' };
      }
      return { m: 'ready' };
    }

    function setNote(text, withCopy) {
      if (!note) return;
      note.textContent = text || '';
      if (text && withCopy) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy link'; b.className = 'copylink';
        b.onclick = async function () {
          try { await navigator.clipboard.writeText(location.href); b.textContent = 'Copied'; }
          catch (e) { prompt('Copy this link:', location.href); }
        };
        note.appendChild(document.createTextNode(' ')); note.appendChild(b);
      }
    }

    function render() {
      var d = mode();
      go.dataset.mode = d.m;
      go.disabled = d.m !== 'ready' || st.opening;
      go.textContent = st.opening ? 'Opening AR...' : (d.m === 'wait' ? 'Getting ready...' : 'View in AR');
      if (d.m === 'off') setNote(MESSAGES[d.why], NEEDS_COPY[d.why]);
      else setNote(st.failed ? MESSAGES.failed : '', false);
    }

    // iPhone: build the iPhone AR file in the background, so the tap can open AR at once
    function prepareIos() {
      if (st.phone !== 'ios') return;
      if (mv.getAttribute('ios-src') && !st.generated) { st.usdz = 'ok'; return; }   // the model brought its own iPhone file
      var token = ++st.token; st.usdz = 'pending';
      Promise.resolve().then(function () { return mv.prepareUSDZ(); }).then(function (url) {
        if (token !== st.token) { if (url) URL.revokeObjectURL(url); return; }
        if (!url) throw new Error('empty');
        st.generated = url; mv.setAttribute('ios-src', url); st.usdz = 'ok'; render();
      }).catch(function () { if (token === st.token) { st.usdz = 'fail'; render(); } });
    }

    function startPolling() {
      var t0 = Date.now();
      (function tick() {
        if (mv.canActivateAR === true) { st.mv = 'ok'; render(); return; }
        if (Date.now() - t0 >= MV_WAIT) { st.mv = 'no'; render(); return; }
        setTimeout(tick, 250);
      })();
    }

    mv.addEventListener('load', function () {
      st.ready = true; st.err = false;
      if (st.mv === 'no' && mv.canActivateAR === true) st.mv = 'ok';                 // it was only slow
      prepareIos(); render();
    });
    mv.addEventListener('error', function () { st.err = true; render(); });
    mv.addEventListener('ar-status', function (e) {
      if (e.detail && e.detail.status === 'failed') { st.failed = true; st.opening = false; render(); }
    });

    go.addEventListener('click', function (e) {
      e.preventDefault();
      if (mode().m !== 'ready' || st.opening) return;
      st.opening = true; st.failed = false;
      try { mv.activateAR(); }                       // must run right inside the tap
      catch (err) { st.opening = false; st.failed = true; }
      render();
      setTimeout(function () { st.opening = false; render(); }, OPEN_MS);
    });

    render();
    detectPhone(ua, nav).then(function (p) { st.phone = p; if (p === 'ios' || p === 'android') startPolling(); render(); });

    return {
      state: st,
      // call this BEFORE you change the model's src / ios-src
      modelChanged: function () {
        st.ready = false; st.err = false; st.usdz = 'n/a'; st.token++; st.failed = false; st.opening = false;
        if (st.generated) { var old = st.generated; st.generated = null; if (mv.getAttribute('ios-src') === old) mv.removeAttribute('ios-src'); URL.revokeObjectURL(old); }
        render();
      }
    };
  }

  root.ArLaunch = { attach: attach, detectPhone: detectPhone, MESSAGES: MESSAGES };
  if (typeof module !== 'undefined') module.exports = root.ArLaunch;
})(typeof window !== 'undefined' ? window : globalThis);
