/* Admin add-ons (loaded after the other admin scripts; nothing in them is changed)
   1) Tests list: checkbox on every test + "Select all" + "Delete selected"
   2) Sidebar tab: create sidebar items of any type (Section / Link / Free / Paid) */
(function () {
  var $ = function (i) { return document.getElementById(i); };

  /* ---------- 1) bulk select + delete ---------- */
  var list = $('t-list');
  if (list) {
    var bar = document.createElement('div'); bar.className = 'row';
    bar.style.cssText = 'position:sticky;top:64px;z-index:10;background:var(--card,#fff);padding:8px 0;border-bottom:1px solid var(--line,#ddd);margin-bottom:6px';
    bar.innerHTML = '<label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="bk-all" style="width:auto"> Select all</label>' +
      '<span id="bk-n" style="color:var(--muted,#667);font-size:13px">0 selected</span>' +
      '<button class="btn-s red" id="bk-del" type="button" disabled>Delete selected</button>';
    list.parentNode.insertBefore(bar, list);
    var rows = function () { return [].slice.call(list.querySelectorAll('.trow')); };
    var idOf = function (r) { var s = r.querySelector('select[id^="s-"]'); return s ? s.id.slice(2) : null; };
    var picked = function () { return rows().filter(function (r) { var c = r.querySelector('.bk'); return c && c.checked; }).map(idOf); };
    var upd = function () {
      var p = picked(), all = rows().filter(function (r) { return r.querySelector('.bk'); }).length;
      $('bk-n').textContent = p.length + ' selected'; $('bk-del').disabled = !p.length; $('bk-all').checked = all > 0 && p.length === all;
    };
    var deco = function () {
      rows().forEach(function (r) {
        if (r.querySelector('.bk') || !idOf(r)) return;
        var c = document.createElement('input'); c.type = 'checkbox'; c.className = 'bk'; c.style.cssText = 'width:auto;flex:none'; c.onchange = upd;
        r.insertBefore(c, r.firstChild);
      });
      upd();
    };
    $('bk-all').onchange = function () { var on = this.checked; rows().forEach(function (r) { var c = r.querySelector('.bk'); if (c) c.checked = on; }); upd(); };
    $('bk-del').onclick = async function () {
      var ids = picked(); if (!ids.length) return;
      if (!confirm(ids.length + ' test(s) delete honge (questions aur attempts bhi). Pakka?')) return;
      var oc = window.confirm, fail = 0; window.confirm = function () { return true; };   // one confirmation for the whole batch
      try { for (var i = 0; i < ids.length; i++) { try { await window.delTest(ids[i]); } catch (e) { fail++; } } } finally { window.confirm = oc; }
      if (typeof window.loadTests === 'function') window.loadTests();
      alert((ids.length - fail) + ' test delete hue' + (fail ? ', ' + fail + ' fail hue' : '') + '.');
    };
    new MutationObserver(deco).observe(list, { childList: true }); deco();
  }

  /* ---------- 2) create sidebar items of any type ---------- */
  var main = $('main'); if (!main || typeof sb === 'undefined') return;
  var box = document.createElement('div'); box.className = 'box'; box.id = 'nx-box'; box.dataset.tab = 'nav';
  box.innerHTML = '<h3>Naya sidebar item banao</h3>' +
    '<p style="font-size:13px;color:var(--muted,#667);margin:4px 0 10px">Free/Paid ke alawa kisi section ka seedha button, ya koi bhi page/link (Telegram, rating.html, etc.) sidebar mein daalo.</p>' +
    '<div class="row"><label>Type <select id="nx-kind"><option value="section">Section (dashboard ka card)</option><option value="link">Link / Page</option><option value="free">Free Tests</option><option value="paid">Paid Tests</option></select></label>' +
    '<input type="text" id="nx-label" placeholder="Naam (e.g. CGL Maths)"><input type="text" id="nx-icon" placeholder="Icon (emoji)" style="max-width:130px"></div>' +
    '<div class="row"><label id="nx-secw">Section <select id="nx-sec"></select></label><input type="text" id="nx-url" placeholder="Link (https://t.me/... ya rating.html)" style="display:none">' +
    '<label>Order <input type="number" id="nx-pos" value="10" style="width:80px"></label><button class="btn-s" id="nx-add" type="button">Sidebar mein add karo</button></div>' +
    '<div id="nx-msg" style="font-size:13px;margin-top:8px"></div>';
  main.appendChild(box);
  var kind = $('nx-kind'), say = function (t, bad) { var m = $('nx-msg'); m.textContent = t; m.style.color = bad ? 'var(--bad,#dc2626)' : 'var(--ok,#16a34a)'; };
  var show = function () { var k = kind.value; $('nx-secw').style.display = k === 'section' ? '' : 'none'; $('nx-url').style.display = k === 'link' ? '' : 'none'; };
  kind.onchange = show; show();
  sb.from('sections').select('id,name').order('position').then(function (r) {
    $('nx-sec').innerHTML = (r.data || []).map(function (s) { return '<option value="' + s.id + '">' + String(s.name).replace(/[&<>"]/g, '') + '</option>'; }).join('') || '<option value="">(pehle section banao)</option>';
  });
  $('nx-add').onclick = async function () {
    var k = kind.value, label = $('nx-label').value.trim(), target = null;
    if (!label) return say('Naam daalo', true);
    if (k === 'section') { target = $('nx-sec').value; if (!target) return say('Section chuno', true); }
    if (k === 'link') { target = $('nx-url').value.trim(); if (!target || /^\s*javascript:/i.test(target)) return say('Sahi link daalo', true); }
    var res = await sb.from('nav_items').insert({ label: label, icon: $('nx-icon').value.trim() || (k === 'link' ? '🔗' : '📘'), kind: k, target: target, position: +$('nx-pos').value || 10, visible: true });
    if (res.error) return say(res.error.message, true);
    say('Add ho gaya \u2705. Dashboard kholke dekho (admin ki Sidebar list dekhne ke liye page reload karo).');
    $('nx-label').value = '';
  };
})();
