(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let uid = null, avatar = null, pname = '';
  function show(id, type, t) { const m = $(id); m.className = 'msg ' + type; m.textContent = t; }
  function paint() {
    $('pav').innerHTML = avatar ? `<img src="${esc(avatar)}" alt="">` : esc((($('pname').value || pname || 'Q').trim().charAt(0) || 'Q').toUpperCase());
  }

  // koi bhi error ho to screen par dikhao
  window.addEventListener('error', e => show('pmsg', 'err', 'Error: ' + e.message));
  window.addEventListener('unhandledrejection', e => show('pmsg', 'err', 'Error: ' + ((e.reason && e.reason.message) || e.reason)));

  // ---- photo: koi bhi format -> chhoti JPEG, aur galat photo check ----
  const loadJs = src => new Promise((ok, no) => {
    if (document.querySelector('script[src="' + src + '"]')) return ok();
    const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = () => no(new Error('lib load nahi hui')); document.head.appendChild(x);
  });
  const isHeic = f => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
  async function decode(blob) {
    if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch (e) { } }
    return new Promise((ok, no) => {
      const u = URL.createObjectURL(blob), i = new Image();
      i.onload = () => { URL.revokeObjectURL(u); ok(i); };
      i.onerror = () => { URL.revokeObjectURL(u); no(new Error('decode')); };
      i.src = u;
    });
  }
  let nsfwModel = null;
  async function isSafe(canvas) {
    try {
      if (!nsfwModel) {
        await loadJs('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4/dist/tf.min.js');
        await loadJs('https://cdn.jsdelivr.net/npm/nsfwjs@4/dist/browser/nsfwjs.min.js');
        nsfwModel = await window.nsfwjs.load();
      }
      const p = await nsfwModel.classify(canvas), g = {};
      p.forEach(x => g[x.className] = x.probability);
      return !((g.Porn || 0) + (g.Hentai || 0) >= 0.4 || (g.Sexy || 0) >= 0.8);
    } catch (e) { return true; }
  }

  $('pfile').onchange = async e => {
    const inp = e.target, f = inp.files[0]; if (!f) return;
    try {
      if (!uid) return show('pmsg', 'err', 'Login check ho raha hai, thodi der baad try karo');
      if (!(f.type.startsWith('image/') || isHeic(f))) return show('pmsg', 'err', 'Sirf photo chuno');
      if (f.size > 20 * 1024 * 1024) return show('pmsg', 'err', 'Photo bahut badi hai (20 MB se kam rakho)');
      show('pmsg', 'ok', 'Photo taiyaar ho rahi hai...');
      let blob = f;
      if (isHeic(f)) {
        await loadJs('https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js');
        const r = await window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 });
        blob = Array.isArray(r) ? r[0] : r;
      }
      let src;
      try { src = await decode(blob); } catch (er) { return show('pmsg', 'err', 'Ye photo khul nahi paayi. Doosri photo chuno ya screenshot lo.'); }
      const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(1, 512 / Math.max(w, h));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(src, 0, 0, c.width, c.height);
      if (src.close) src.close();
      show('pmsg', 'ok', 'Photo check ho rahi hai...');
      if (!await isSafe(c)) return show('pmsg', 'err', 'Ye photo allowed nahi hai. Koi normal photo lagao.');
      const jpg = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
      if (!jpg) return show('pmsg', 'err', 'Photo convert nahi hui. Doosri photo try karo.');
      show('pmsg', 'ok', 'Upload ho raha hai...');
      const path = `avatars/${uid}/${Date.now()}.jpg`;
      const { error } = await sb.storage.from('assets').upload(path, jpg, { contentType: 'image/jpeg' });
      if (error) return show('pmsg', 'err', 'Upload fail: ' + error.message);
      avatar = sb.storage.from('assets').getPublicUrl(path).data.publicUrl;
      paint(); show('pmsg', 'ok', 'Photo upload ho gayi. Ab Save Profile dabao.');
    } catch (err) {
      show('pmsg', 'err', 'Photo nahi lag paayi: ' + (err.message || err));
    } finally { inp.value = ''; }
  };

  $('pname').oninput = () => { if (!avatar) paint(); };

  $('psave').onclick = async () => {
    const name = $('pname').value.trim();
    if (!name) return show('pmsg', 'err', 'Naam khaali nahi ho sakta');
    $('psave').disabled = true;
    const { error } = await sb.rpc('update_my_profile', { p_name: name, p_avatar: avatar });
    $('psave').disabled = false;
    if (error) return show('pmsg', 'err', 'Save fail: ' + error.message);
    pname = name; show('pmsg', 'ok', 'Profile save ho gayi ✅');
  };

  $('psave2').onclick = async () => {
    const a = $('np').value, b = $('np2').value;
    if (a.length < 6) return show('pmsg2', 'err', 'Password kam se kam 6 character ka rakho');
    if (a !== b) return show('pmsg2', 'err', 'Dono password match nahi kar rahe');
    $('psave2').disabled = true;
    const { error } = await sb.auth.updateUser({ password: a });
    $('psave2').disabled = false;
    if (error) return show('pmsg2', 'err', error.message);
    $('np').value = ''; $('np2').value = ''; show('pmsg2', 'ok', 'Password change ho gaya ✅');
  };

  (async () => {
    if (typeof sb === 'undefined' || typeof requireAuth !== 'function') return show('pmsg', 'err', 'supabase.js load nahi hui');
    const s = await requireAuth(); if (!s) return;
    uid = s.user.id;
    const { data, error } = await sb.from('profiles').select('name,avatar_url').eq('id', uid).single();
    if (error) return show('pmsg', 'err', 'Profile load fail: ' + error.message);
    pname = (data && data.name) || ''; avatar = data && data.avatar_url;
    $('pname').value = pname; paint();
  })();
})();
