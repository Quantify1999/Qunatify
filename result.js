(async () => {
  if (!await requireAuth()) return;
  const a = qp('a'); if (!a) { location.href = 'dashboard.html'; return; }
  const { data: at } = await sb.from('attempts').select('*').eq('id', a).single();
  if (!at || at.status !== 'submitted') { location.href = 'dashboard.html'; return; }
  const [{ data: test }, { data: st }, { data: rs }, { data: all }, { data: ss }] = await Promise.all([
    sb.from('tests').select('*').eq('id', at.test_id).single(),
    sb.from('test_stats').select('*').eq('test_id', at.test_id).single(),
    sb.rpc('result_stats', { a }),
    sb.from('attempts').select('id,attempt_no,status').eq('test_id', at.test_id).order('attempt_no'),
    sb.rpc('section_stats', { a })
  ]);
  const r = (rs && rs[0]) || {};
  const first = (all || []).find(x => x.attempt_no === 1);
  $('ttl').textContent = test.title;
  tabs('a', at.test_id, a);

  const sc = +at.score, tot = st.q_count * test.pos_marks;
  const attempted = at.correct + at.wrong;
  const acc = attempted ? at.correct / attempted * 100 : 0;
  const canRe = (all || []).length === 1 && at.attempt_no === 1;
  const pct = tot > 0 ? Math.max(0, Math.min(100, sc / tot * 100)) : 0;
  const line = (ico, cls, lbl, val) => `<div class="ln"><span class="ico ${cls}">${ico}</span><b>${lbl}</b><span class="v" style="font-size:17px">${val}</span></div>`;


  // ---------- Sectional Summary (section-wise cards) ----------
  (function () {
    const st = document.createElement('style');
    st.textContent = '.ssw{display:flex;gap:12px;overflow-x:auto;padding:2px 0 14px;scroll-snap-type:x mandatory;scrollbar-width:none}.ssw::-webkit-scrollbar{display:none}' +
      '.ssc{flex:none;width:250px;scroll-snap-align:start;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}' +
      '.ssc .hd{color:#fff;font-weight:700;font-size:15px;text-align:center;padding:14px 10px}' +
      '.ssc .rg{position:relative;width:104px;height:104px;margin:16px auto 8px}.ssc .rg svg{width:100%;height:100%;transform:rotate(-90deg)}' +
      '.ssc .rg div{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:12px;color:var(--muted);line-height:1.3}.ssc .rg b{font-size:17px;color:var(--text)}' +
      '.ssc .g3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 4px;padding:8px 10px 16px;text-align:center}.ssc .g3 span{display:block;font-size:12px;color:var(--muted);margin-bottom:2px}.ssc .g3 b{font-size:14px;font-weight:700}.ssc .g3 small{display:block;font-size:11px;color:var(--muted);font-weight:500}.ssc .w{color:var(--bad,#dc2626)}';
    document.head.appendChild(st);
  })();
  const E = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f2 = v => (Number.isFinite(+v) ? (+v).toFixed(2) : '-');
  const tfmt = s => { s = Math.max(0, Math.round(+s || 0)); return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
  const COLS = [['#1ea7e1', '#2bb7e8'], ['#12b886', '#27c99a'], ['#12b886', '#27c99a'], ['#3b82f6', '#5b9bf8']];
  const ring = (cor, n, col) => { const R = 44, C = 2 * Math.PI * R, f = n ? Math.min(1, cor / n) : 0; return `<svg viewBox="0 0 104 104"><circle cx="52" cy="52" r="${R}" fill="none" stroke="${col}22" stroke-width="9"/><circle cx="52" cy="52" r="${R}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}"/></svg>`; };
  const secCards = (() => {
    const arr = Array.isArray(ss) ? ss : [];
    if (arr.length < 2) return '';
    const cards = arr.map((x, i) => {
      const isTot = x.idx === 0, c = isTot ? ['#1d5fd1', '#3b82f6'] : COLS[i % COLS.length];
      const rank = isTot && r.rnk != null ? r.rnk : x.rank, pc = isTot && r.percentile != null ? r.percentile : x.percentile;
      const time = isTot ? at.time_taken : x.time;
      return `<div class="ssc"><div class="hd" style="background:linear-gradient(135deg,${c[0]},${c[1]})">${E(x.name)}</div>
        <div class="rg">${ring(x.correct, x.n, c[0])}<div>Correct<b>${x.correct}/${x.n}</b></div></div>
        <div class="g3">
          <div><span>Attempted</span><b>${x.attempted}/${x.n}</b></div>
          <div><span>C/W</span><b>${x.correct}/<i class="w" style="font-style:normal">${x.wrong}</i></b></div>
          <div><span>Score</span><b>${f2(x.score)}</b></div>
          <div><span>Rank</span><b>${rank}</b><small>(${f2(pc)})</small></div>
          <div><span>Top Score</span><b>${f2(x.top)}</b></div>
          <div><span>Time</span><b>${tfmt(time)}</b></div>
        </div></div>`;
    }).join('');
    return `<div class="qsh">SECTIONAL SUMMARY</div><div class="ssw">${cards}</div>`;
  })();

  $('app').innerHTML = `
    ${canRe ? `<a class="reat" href="test.html?id=${test.id}" onclick="return confirm('Reattempt sirf 1 baar milta hai. Shuru karein?')">Reattempt Test ➜</a>` : ''}
    ${at.attempt_no === 2 ? `<div class="note">Ye aapka reattempt hai. Rank, percentile, average aur best score <b>original attempt</b> par based hain. <a href="result.html?a=${first.id}">Original result dekho</a></div>` : ''}
    <div class="qsh">QUICK SUMMARY</div>
    <div class="c1"><span class="ico r">🏁</span><b>Rank</b><span class="v">${r.rnk ?? '-'}<small>/${r.total ?? st.participants}</small></span></div>
    <div class="c2">
      <div class="r1"><span class="ico">🏆</span><b>Score</b><span class="v">${num(sc)}<small>/${num(tot)}</small></span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="r2"><span>Average Score: <b>${num(r.avg_score)}</b></span><span>Best Score: <b>${num(r.best_score)}</b></span></div>
    </div>
    <div class="c3">
      ${line('📊', '', 'Percentile', num(r.percentile) + ' %')}
      ${line('🎯', 'g', 'Accuracy', num(acc) + ' %')}
      ${line('📝', 'b', 'Qs. Attempted', `${attempted}<small>/${st.q_count}</small>`)}
    </div>
    ${secCards}
    <div class="qsh">DETAILED BREAKDOWN</div>
    <div class="c3">
      ${line('✅', 'g', 'Correct', at.correct)}
      ${line('❌', 'r', 'Wrong', at.wrong)}
      ${line('⏭', 'o', 'Unattempted', at.unattempted)}
      ${line('⏱', 'b', 'Time Taken', `${mmss(at.time_taken)}<small> / ${test.duration_min}:00 min</small>`)}
    </div>
    <p style="font-size:12px;color:var(--muted);text-align:center">Marking: +${num(test.pos_marks)} sahi, −${num(test.neg_marks)} galat</p>`;
})();
