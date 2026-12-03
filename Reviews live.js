// Approved student reviews (same source as admin.html: sb.rpc('public_reviews')) -> auto-scrolling strip
(function () {
  function run() {
    var sec = document.getElementById('reviews'), track = document.getElementById('track');
    if (!sec || !track || typeof sb === 'undefined') return;
    sb.rpc('public_reviews').then(function (res) {
      var d = res && res.data;
      if (!d || !d.length) return;
      var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
      var card = function (r) {
        var n = Math.max(0, Math.min(5, +r.stars || 0)), nm = String(r.name || 'Student').trim();
        var body = r.feedback ? esc(r.feedback) : '<span style="color:#9FB0C9">Rated ' + n + ' out of 5</span>';
        return '<article class="t"><div class="rs">' + '\u2605'.repeat(n) + '<i>' + '\u2605'.repeat(5 - n) + '</i></div><p>' + body + '</p>' +
          '<div class="who"><div class="av">' + esc(nm.charAt(0).toUpperCase()) + '</div><div><b>' + esc(nm) + '</b><small>Quantify student</small></div></div></article>';
      };
      var one = d.map(card).join(''), half = '';
      for (var i = 0; i < Math.max(1, Math.ceil(6 / d.length)); i++) half += one;
      track.innerHTML = half + half;
      sec.hidden = false;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
