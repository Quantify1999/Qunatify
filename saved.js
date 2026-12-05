(async () => {
  if (!await requireAuth()) return;
  const app = $('app');
  const { data, error } = await sb.from('saved_questions').select('*').order('created_at', { ascending: false });
  if (error) { app.textContent = 'Saved questions load nahi hue. Dobara try karo.'; return; }

  const draw = rows => {
    $('ttl').textContent = 'Saved Questions (' + rows.length + ')';
    if (!rows.length) { app.innerHTML = '<p style="color:var(--muted)">Abhi koi question save nahi hai. Solutions me ☆ dabake save karo.</p>'; return; }
    const g = {};
    rows.forEach(r => (g[r.test_id] = g[r.test_id] || { t: r.test_title || 'Test', r: [] }).r.push(r));
    Object.values(g).forEach(x => x.r.sort((a, b) => (a.q_no || 0) - (b.q_no || 0)));
    app.innerHTML = Object.keys(g).map(k => `<div class="svg"><h4>${esc(g[k].t)}</h4>${g[k].r.map(r =>
      `<div class="svi"><a href="solution.html?t=${encodeURIComponent(r.test_id)}&qid=${encodeURIComponent(r.question_id)}"><b>Q${esc(r.q_no || '')}</b><span>${esc(r.snippet || 'Question dekhne ke liye tap karo')}</span></a><button type="button" data-q="${esc(r.question_id)}" aria-label="Remove">✕</button></div>`).join('')}</div>`).join('');
    app.querySelectorAll('.svi button').forEach(b => b.onclick = async () => {
      const { error: e2 } = await sb.from('saved_questions').delete().eq('question_id', b.dataset.q);
      if (!e2) { rows = rows.filter(r => String(r.question_id) !== b.dataset.q); draw(rows); }
    });
  };
  draw(data || []);
})();
