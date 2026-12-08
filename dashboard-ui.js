/* Dashboard look & feel. Display only: dashboard.js (modules, payment, admin, logout) is not touched. */
/* ===== EDIT HERE ===== */
var DASH_CFG = {
  cleanTiles: true,          // true = clean quant tiles, false = show your uploaded banner images
  contact: "Quantifyi_admin_bot",  // Telegram username for "Contact admin" in the footer (empty = hide)
  support: "",               // optional email, e.g. "support@quantifyi.online"
  links: [],                 // e.g. [{t:"Terms",h:"terms.html"},{t:"Privacy",h:"privacy.html"}]
  overrides: {}              // e.g. {"Other":{title:"More Practice",sub:"Speed Maths & Practice Sets"}}
};
/* ===================== */
(function () {
  var C = DASH_CFG, view = document.getElementById('view'), hi = document.getElementById('hi'), av = document.getElementById('av');
  var svg = function (p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; };
  var IC = {
    'dashboard.html': svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
    'typing.html': svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    'settings.html': svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
    'saved.html': svg('<path d="M6 3h12v18l-6-4-6 4z"/>'),
    'rating.html': svg('<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z"/>'),
    'out': svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>')
  };
  document.querySelectorAll('.rail .ri, .bnav .ri').forEach(function (el) {
    var k = el.classList.contains('out') ? 'out' : el.getAttribute('href'), i = el.querySelector('.i');
    if (i && IC[k]) i.innerHTML = IC[k];
  });

  /* ---- sidebar order: Home, Free Tests, Paid Tests, (others), Settings, Rating, Logout. Admin lives in the avatar menu ---- */
  var ORDER = { 'Home': 0, 'Free Tests': 1, 'Paid Tests': 2, 'Typing': 2.5, 'Settings': 4, 'Saved': 4.5, 'Rating': 5, 'Logout': 6 };
  function nav() {
    document.querySelectorAll('.rail,.bnav').forEach(function (box) {
      [].slice.call(box.querySelectorAll('.ri')).filter(function (e) { return !e.classList.contains('adm'); })
        .sort(function (a, b) { var x = ORDER[a.textContent.trim()], y = ORDER[b.textContent.trim()]; return (x == null ? 3 : x) - (y == null ? 3 : y); })
        .forEach(function (e) { box.appendChild(e); });
    });
  }

  /* ---- avatar menu (Settings / Admin panel / Logout) ---- */
  var menu = document.createElement('div'); menu.className = 'umenu'; menu.hidden = true;
  menu.innerHTML = '<a href="settings.html">Settings</a><a class="am" href="admin.html" hidden>Admin panel</a><button type="button">Logout</button>';
  if (av) {
    av.parentNode.style.position = 'relative'; av.parentNode.appendChild(menu);
    av.addEventListener('click', function (e) { e.preventDefault(); menu.hidden = !menu.hidden; });
    document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target) && !av.contains(e.target)) menu.hidden = true; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu.hidden = true; });
    menu.querySelector('button').onclick = function () { var o = document.querySelector('.out'); if (o) o.click(); };
    var adm = document.querySelector('.rail .adm');
    var upd = function () { menu.querySelector('.am').hidden = !(adm && adm.style.display === ''); };
    if (adm) { new MutationObserver(upd).observe(adm, { attributes: true, attributeFilter: ['style'] }); upd(); }
  }

  /* ---- footer ---- */
  var f = document.getElementById('dfoot');
  if (f) {
    var l = (C.links || []).map(function (x) { return '<a href="' + x.h + '">' + x.t + '</a>'; }).join('');
    var ct = C.contact ? '<a href="https://t.me/' + C.contact + '" target="_blank" rel="noopener">Contact admin: @' + C.contact + '</a>' : '';
    f.innerHTML = '<span><b>Quantify</b> &middot; Online mock tests for SSC aspirants</span><span>' + ct + (C.support ? 'Support: <a href="mailto:' + C.support + '">' + C.support + '</a>' : '') + l + '<span style="margin-left:16px">&copy; ' + new Date().getFullYear() + ' Quantify</span></span>';
  }

  /* ---- module tiles ---- */
  var PAL = [['#0B2545', '#1558D6'], ['#0B3B3C', '#0F8B8D'], ['#2B2F77', '#5B5BD6'], ['#1F2A44', '#3E5C9A'], ['#0F3D2E', '#2E9E6B']];
  var SYM = ['\u2211', '\u03C0', '\u222B', '\u221A', '%', '\u25B3'];
  var hash = function (s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  var GRID = svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>');
  function tile(b) {
    if (b.dataset.t || !C.cleanTiles) return; b.dataset.t = 1;
    var id = b.dataset.id, name = (b.getAttribute('aria-label') || (b.querySelector('.mcn') || {}).textContent || '').trim(), t = name, tag = '', sub = '';
    if (/\blive\b/i.test(t)) tag = 'LIVE'; else if (/\bpyq\b/i.test(t)) tag = 'PYQ'; else if (/\bfree\b/i.test(t)) tag = 'FREE';
    t = t.replace(/[\s,\-\u2013]*\bfree\b\s*$/i, '');
    var q = t.match(/[\s,\-\u2013]*quant(?:itative)?(?:\s+aptitude)?(?:\s*module)?\s*$/i);
    if (q) { t = t.replace(q[0], ''); sub = 'Quantitative Aptitude Module'; }
    else if (tag === 'PYQ') sub = 'Previous Year Questions'; else if (tag === 'LIVE') sub = 'Live exam-pattern tests'; else sub = 'Practice tests';
    if (tag === 'PYQ') t = t.replace(/^\s*pyq\s*[-:]?\s*/i, '');
    if (tag === 'LIVE') t = t.replace(/[\s,\-\u2013]*\blive\b\s*$/i, '');
    var other = id === 'other'; if (other) { t = 'Other'; sub = 'Speed Maths & Practice Sets'; }
    var o = C.overrides[name] || {}; t = o.title || t; sub = o.sub || sub;
    var p = PAL[/chsl/i.test(name) ? 1 : /pyq/i.test(name) ? 2 : /cgl/i.test(name) ? 0 : hash(name) % PAL.length];
    b.className = 'mc t'; b.style.background = 'linear-gradient(135deg,' + p[0] + ',' + p[1] + ')'; b.innerHTML = '';
    var mk = function (c, h) { var e = document.createElement('span'); e.className = c; if (h != null) e.innerHTML = h; return e; };
    var sy = mk('sy'); if (other) { sy.className = 'ti'; sy.innerHTML = GRID; } else sy.textContent = SYM[hash(name) % SYM.length];
    b.appendChild(sy);
    if (tag) { var g = mk('tg ' + tag.toLowerCase()); g.textContent = tag; b.appendChild(g); }
    var tb = mk('tb'), bb = document.createElement('b'), sm = document.createElement('small'), em = document.createElement('em');
    bb.textContent = t.trim(); sm.textContent = sub; em.className = 'meta'; tb.appendChild(bb); tb.appendChild(sm); tb.appendChild(em); b.appendChild(tb);
  }

  /* ---- metadata: tests, questions, bilingual (same tables dashboard.js already reads) ---- */
  var DATA;
  function load() {
    if (DATA || typeof sb === 'undefined') return DATA;
    DATA = Promise.all([
      sb.from('tests').select('id,section_id,is_free').eq('published', true).is('deleted_at', null),
      sb.from('test_stats').select('test_id,q_count,has_hi'),
      sb.from('sections').select('id,parent_id,name,position').order('position')
    ]).then(function (r) {
      var T = r[0].data || [], S = {}, P = {}, A = {}, L = r[2].data || [];
      (r[1].data || []).forEach(function (x) { S[x.test_id] = x; }); L.forEach(function (x) { P[x.id] = x.parent_id; });
      T.forEach(function (t) {
        var sid = (t.section_id && (t.section_id in P)) ? t.section_id : 'other', st = S[t.id] || {}, seen = 0;
        while (sid && seen++ < 5) { var a = A[sid] = A[sid] || { n: 0, free: 0, q: 0, hi: 0 }; a.n++; a.free += t.is_free ? 1 : 0; a.q += st.q_count || 0; a.hi += st.has_hi ? 1 : 0; sid = P[sid]; }
      });
      return { A: A, L: L };
    }).catch(function () { return null; });
    return DATA;
  }
  function meta() {
    var d = load(); if (!d) return;
    d.then(function (D) {
      if (!D) return;
      view.querySelectorAll('.mc.t').forEach(function (b) {
        if (b.closest('.grp-grid')) return;
        var a = D.A[b.dataset.id], em = b.querySelector('.meta'); if (!em || !a) return;
        var txt = a.n + (a.n === 1 ? ' test' : ' tests') + (a.q ? ' \u00B7 ' + a.q.toLocaleString('en-IN') + ' Qs' : '') + (a.hi ? ' \u00B7 Bilingual' : '');
        if (em.textContent !== txt) em.textContent = txt;
        if (!b.querySelector('.tg') && a.n) { var g = document.createElement('span'); var k = a.free === a.n ? 'free' : a.free === 0 ? 'paid' : ''; if (k) { g.className = 'tg ' + k; g.textContent = k.toUpperCase(); b.appendChild(g); } }
      });
    });
  }

  /* ---- Free Tests / Paid Tests: show module cards first instead of one long list of every test ---- */
  function grp(v) {
    var tg = view.querySelector('.tgrid'); if (!tg) return;
    tg.style.visibility = 'hidden';
    var d = load(); if (!d) { tg.style.visibility = ''; return; }
    d.then(function (D) {
      if (new URLSearchParams(location.search).get('v') !== v || !view.contains(tg)) return;
      if (!D) { tg.style.visibility = ''; return; }
      var cnt = function (a) { return a ? (v === 'free' ? a.free : a.n - a.free) : 0; };
      var ids = D.L.filter(function (s) { return !s.parent_id; }).map(function (s) { return { id: s.id, name: s.name }; });
      ids.push({ id: 'other', name: 'Other' });
      var list = ids.filter(function (s) { return cnt(D.A[s.id]) > 0; });
      if (!list.length) { tg.style.visibility = ''; return; }
      view.innerHTML = '<div class="mhead"><h3>' + (v === 'free' ? 'Free' : 'Paid') + ' Tests</h3><small>' + list.length + ' modules</small></div><div class="mgrid grp-grid"></div>';
      var g = view.querySelector('.grp-grid');
      list.forEach(function (s) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'mc'; b.dataset.id = s.id; b.setAttribute('aria-label', s.name);
        var m = document.createElement('span'); m.className = 'mcn'; m.textContent = s.name; b.appendChild(m);
        b.onclick = function () { location.href = 'dashboard.html?s=' + encodeURIComponent(s.id) + '&f=' + v; };
        g.appendChild(b); tile(b);
        var em = b.querySelector('.meta'), n = cnt(D.A[s.id]); if (em) em.textContent = n + (v === 'free' ? ' free ' : ' paid ') + (n === 1 ? 'test' : 'tests');
      });
    });
  }
  /* inside a module opened from Free/Paid Tests (?s=..&f=free): show only that kind of test */
  function kindFilter() {
    var f = new URLSearchParams(location.search).get('f'), list = document.getElementById('list');
    if ((f !== 'free' && f !== 'paid') || !list) return;
    var n = 0;
    list.querySelectorAll('.tc').forEach(function (c) { var free = !!c.querySelector('.bg2.free'), ok = f === 'free' ? free : !free; c.style.display = ok ? '' : 'none'; if (ok) n++; });
    var sm = list.previousElementSibling && list.previousElementSibling.querySelector('small'), txt = n + (f === 'free' ? ' free ' : ' paid ') + (n === 1 ? 'test' : 'tests');
    if (sm && sm.textContent !== txt) sm.textContent = txt;
  }

  function fix() {
    if (hi && /^Hi\s/.test(hi.textContent)) { var t = hi.textContent.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); if (t !== hi.textContent) hi.textContent = t; }
    nav();
    if (!view) return;
    view.querySelectorAll('.mhead').forEach(function (m) {
      var h = m.querySelector('h3'), s = m.querySelector('small');
      if (h && s && /^\d+$/.test(s.textContent.trim())) s.textContent = s.textContent.trim() + (h.textContent.trim() === 'Modules' ? ' modules' : ' sections');
    });
    var g = view.querySelector('.mgrid');
    if (g && !view.querySelector('.promo-strip')) {
      var links = g.querySelectorAll('.mc .mlink');
      if (links.length) {
        var strip = document.createElement('div'); strip.className = 'promo-strip';
        links.forEach(function (l) {
          var b = l.closest('.mc'), lbl = b.getAttribute('aria-label') || '', tg = /telegram/i.test(lbl);
          b.innerHTML = '<span class="pe">' + svg('<path d="M21 3 3 10.5l6 2.5 2.5 6z"/><path d="m9 13 12-10"/>') + '</span><span class="pt"><b></b><small></small></span><span class="pb">' + (tg ? 'Join now' : 'Open') + ' \u2197</span>';
          b.querySelector('b').textContent = tg ? 'Join the Quantify Telegram channel' : (lbl || 'Open link');
          b.querySelector('small').textContent = tg ? 'Get daily practice sheets & test alerts on Telegram' : 'Tap to open';
          strip.appendChild(b);
        });
        var head = g.previousElementSibling, at = (head && head.classList.contains('mhead')) ? head : g;
        at.parentNode.insertBefore(strip, at);
        if (!g.children.length) { g.remove(); if (head && head.classList.contains('mhead')) head.remove(); }
      }
    }
    var v = new URLSearchParams(location.search).get('v');
    if ((v === 'free' || v === 'paid') && view.querySelector('.tgrid') && !view.querySelector('.grp-grid')) grp(v);
    kindFilter();
    view.querySelectorAll('.mgrid .mc').forEach(tile);
    if (view.querySelector('.mc.t')) meta();
  }
  if (view) new MutationObserver(fix).observe(view, { childList: true, subtree: true });
  if (hi) new MutationObserver(fix).observe(hi, { childList: true, characterData: true, subtree: true });
  nav(); fix();
})();
