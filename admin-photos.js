(function () {
  const $ = id => document.getElementById(id);
  const box = document.createElement('div'); box.className = 'box'; box.dataset.tab = 'ph'; box.id = 'ph-box';
  box.innerHTML = '<h3>Student photos</h3><p style="font-size:13px;color:var(--muted);margin:4px 0 10px">Galat photo mile to "Photo hatao" dabao. Student ke profile se photo hat jayegi.</p><div class="row"><button class="btn-s ghost" id="ph-re" type="button">Refresh</button><span id="ph-n"></span></div><div id="ph-list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:12px;margin-top:10px">Loading...</div>';
  $('main').appendChild(box);
  async function load() {
    const { data, error } = await sb.from('profiles').select('id,name,avatar_url').not('avatar_url', 'is', null).order('name').limit(300);
    const el = $('ph-list'); if (error) { el.textContent = 'Error: ' + error.message; return; }
    $('ph-n').textContent = (data || []).length + ' photos';
    el.innerHTML = (data || []).map(p => '<div style="text-align:center"><img src="' + esc(p.avatar_url) + '" alt="" loading="lazy" style="width:96px;height:96px;border-radius:50%;object-fit:cover;background:var(--line)"><div style="font-size:12px;margin:4px 0;word-break:break-word">' + esc(p.name || 'Student') + '</div><button class="btn-s red" type="button" data-u="' + esc(p.id) + '">Photo hatao</button></div>').join('') || 'Abhi kisi ne photo nahi lagayi';
    el.querySelectorAll('button[data-u]').forEach(b => b.onclick = async () => {
      if (!confirm('Is student ki photo hata dein?')) return;
      const { error: e2 } = await sb.rpc('admin_clear_avatar', { p_user: b.dataset.u });
      if (e2) return alert(e2.message); load();
    });
  }
  $('ph-re').onclick = load; load();
})();
