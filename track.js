/* Claude 对讲机 site analytics → the portfolio analytics backend (same format as the portfolio's V357 script).
   Pages: ai-call-home (/) and ai-call-web (/call/). Reports visits, visible time, scroll depth and feature use;
   the share-link tag ?from=wx / ?from=x is kept for the whole visit so each platform's traffic can be told apart.
   Silent inside the home page's preview iframe, off the live domain, and for visitors who opted out. */
(function () {
  var isLegacy = location.origin === 'https://ai-call-b69.pages.dev';
  var isGhPages = location.origin === 'https://bill-fei.github.io' && /^\/ai-call(?:\/|$)/.test(location.pathname);
  if (!isLegacy && !isGhPages) return;
  if (window.top !== window) return;
  var TRACK_URL = 'https://bill-portfolio-analytics.pages.dev/track';
  var OPT_OUT_KEY = 'bill-analytics-optout', VISITOR_KEY = 'bill_analytics_visitor', SESSION_KEY = 'bill_analytics_session', FROM_KEY = 'ai_call_from';
  function store(fn) { try { return fn(window.localStorage); } catch (e) { return null; } }
  if (store(function (s) { return s.getItem(OPT_OUT_KEY) === 'true'; })) return;
  var page = /^\/(?:ai-call\/)?call(?:\/index\.html|\/)?$/.test(location.pathname) ? 'ai-call-web' : 'ai-call-home';
  var uid = function (p) { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : p + Math.random().toString(36).slice(2) + Date.now().toString(36); };
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  var session = store(function (s) { var o = JSON.parse(s.getItem(SESSION_KEY) || 'null'); return o && o.date === today() ? o : null; });
  if (!session) { session = { id: uid('s'), date: today() }; store(function (s) { s.setItem(SESSION_KEY, JSON.stringify(session)); }); }
  var visitor = store(function (s) { var v = s.getItem(VISITOR_KEY); return v && /^[a-zA-Z0-9-]{8,64}$/.test(v) ? v : null; });
  if (!visitor) { visitor = uid('v'); store(function (s) { s.setItem(VISITOR_KEY, visitor); }); }
  // ?from= in the link wins; otherwise keep the tag from earlier in this browser session (e.g. home → /call/).
  var fromParam = (new URLSearchParams(location.search).get('from') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
  var from = fromParam || (function () { try { return sessionStorage.getItem(FROM_KEY) || ''; } catch (e) { return ''; } })();
  if (fromParam) { try { sessionStorage.setItem(FROM_KEY, fromParam); } catch (e) {} }

  var visit = { id: uid('d') + ':1', ms: 0, scroll: 0, activeSince: document.hidden ? null : Date.now() };
  var path = location.pathname;
  function send(payload) {
    var body = JSON.stringify(Object.assign({ t: Date.now(), v: '357', env: 'prod', page: page, path: path, visit_id: visit.id, sid: session.id, vid: visitor }, payload));
    if (navigator.sendBeacon) { try { if (navigator.sendBeacon(TRACK_URL, new Blob([body], { type: 'text/plain' }))) return; } catch (e) {} }
    try { fetch(TRACK_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body, keepalive: true }).catch(function () {}); } catch (e) {}
  }
  function measureScroll() {
    var el = document.documentElement, h = Math.max(el.scrollHeight, document.body ? document.body.scrollHeight : 0);
    var pct = h ? Math.min(100, Math.round(((window.scrollY || el.scrollTop) + window.innerHeight) / h * 100)) : 0;
    if (pct > visit.scroll) visit.scroll = pct;
  }
  function snapshot(type) {
    var now = Date.now();
    if (visit.activeSince !== null) { visit.ms += Math.max(0, now - visit.activeSince); visit.activeSince = now; }
    measureScroll();
    send({ type: type, dur: Math.round(visit.ms / 1000), scroll: visit.scroll });
  }
  function pause() { if (visit.activeSince === null) return; snapshot('end'); visit.activeSince = null; }
  function resume() { if (!document.hidden && visit.activeSince === null) visit.activeSince = Date.now(); }
  function action(name) { send({ type: 'click', target: 'action:' + name }); }
  window.AiCallTrack = { action: action };

  send({ type: 'pageview', dur: 0, from: from, referrer: document.referrer ? (function () { try { var u = new URL(document.referrer); return u.origin + u.pathname; } catch (e) { return ''; } })() : '' });
  setInterval(function () { if (!document.hidden && visit.activeSince !== null) snapshot('heartbeat'); }, 15000);
  window.addEventListener('scroll', measureScroll, { passive: true });
  document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); else resume(); });
  window.addEventListener('pagehide', pause);

  // Links: on-page anchors are named by their section (nav vs. the big buttons); real links are sent as URLs.
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (a) {
      var href = a.getAttribute('href');
      if (href.charAt(0) === '#') { action((a.closest('nav') && !a.classList.contains('btn') ? 'nav:' : 'cta:') + href.slice(1)); return; }
      try { var u = new URL(a.href); send({ type: 'click', target: u.origin + u.pathname }); } catch (e) {}
      return;
    }
    var b = ev.target && ev.target.closest ? ev.target.closest('button[id]') : null;
    if (!b || page !== 'ai-call-web') return;
    // Capture phase runs before the page's own handler: a button without .on is about to be switched on.
    if (b.id === 'sound') action('sound:' + (b.classList.contains('on') ? 'off' : 'on'));
    else if (b.id === 'orb' || b.id === 'listen' || b.id === 'reset') action(b.id);
  }, true);
  // Web demo selects (voice / rate / model): which option was picked.
  document.addEventListener('change', function (ev) {
    var s = ev.target;
    if (s && s.tagName === 'SELECT' && /^(voice|rate|model)$/.test(s.id)) action(s.id + ':' + s.value);
  }, true);
  // The film: start and 25 / 50 / 75 / 100% watched, once each per visit.
  var seen = {};
  function film(mark) { if (!seen[mark]) { seen[mark] = 1; action('film:' + mark); } }
  document.addEventListener('play', function (ev) { if (ev.target.tagName === 'VIDEO' && ev.target.controls) film('play'); }, true);
  document.addEventListener('timeupdate', function (ev) {
    var v = ev.target; if (v.tagName !== 'VIDEO' || !v.controls || !v.duration) return;
    var p = v.currentTime / v.duration * 100; [25, 50, 75].forEach(function (m) { if (p >= m) film(String(m)); });
  }, true);
  document.addEventListener('ended', function (ev) { if (ev.target.tagName === 'VIDEO' && ev.target.controls) film('100'); }, true);
})();
