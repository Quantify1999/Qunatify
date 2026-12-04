/* Dashboard look & feel helpers. Display only: dashboard.js (modules, payment, admin, logout) is not touched. */
(function () {
  var view = document.getElementById('view'), hi = document.getElementById('hi');
  var svg = function (p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; };
  var IC = {
    'dashboard.html': svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
    'settings.html': svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
    'rating.html': svg('<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z"/>'),
    'admin.html': svg('<path d="M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
    'out': svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>')
  };
  // 1) line icons instead of emoji (only the fixed menu items; items added from the database keep their own icon)
  document.querySelectorAll('.rail .ri, .bnav .ri').forEach(function (el) {
    var key = el.classList.contains('out') ? 'out' : el.getAttribute('href');
    var i = el.querySelector('.i');
    if (i && IC[key]) i.innerHTML = IC[key];
  });

  function fix() {
    // 2) "Hi anshul bansal" -> "Hi Anshul Bansal"
    if (hi && /^Hi\s/.test(hi.textContent)) {
      var t = hi.textContent.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
      if (t !== hi.textContent) hi.textContent = t;
    }
    if (!view) return;
    // 3) "8" -> "8 modules" / "2 sections"
    view.querySelectorAll('.mhead').forEach(function (m) {
      var h = m.querySelector('h3'), s = m.querySelector('small');
      if (h && s && /^\d+$/.test(s.textContent.trim())) s.textContent = s.textContent.trim() + (h.textContent.trim() === 'Modules' ? ' modules' : ' sections');
    });
    // 4) Telegram / external-link cards move out of the modules grid into a slim strip on top
    var g = view.querySelector('.mgrid');
    if (g && !view.querySelector('.promo-strip')) {
      var links = g.querySelectorAll('.mc .mlink');
      if (links.length) {
        var strip = document.createElement('div'); strip.className = 'promo-strip';
        links.forEach(function (l) {
          var b = l.closest('.mc'), pt = document.createElement('span'), t = document.createElement('b'), s = document.createElement('small');
          pt.className = 'pt'; t.textContent = b.getAttribute('aria-label') || 'Join us'; s.textContent = 'Tap to open'; pt.appendChild(t); pt.appendChild(s);
          b.appendChild(pt); strip.appendChild(b);
        });
        var head = g.previousElementSibling;
        (head && head.classList.contains('mhead') ? head : g).parentNode.insertBefore(strip, head && head.classList.contains('mhead') ? head : g);
        if (!g.children.length) { g.remove(); if (head && head.classList.contains('mhead')) head.remove(); }
      }
    }
  }
  if (view) new MutationObserver(fix).observe(view, { childList: true, subtree: true });
  if (hi) new MutationObserver(fix).observe(hi, { childList: true, characterData: true, subtree: true });
  fix();
})();
