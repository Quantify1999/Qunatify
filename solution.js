const T = qp('t');
let showAns = localStorage.getItem('q-showans') !== '0';
let test, sols = [], atts = [], cur = null, idx = 0, stats = {}, lang = localStorage.getItem('q-lang') || 'en';
const saved = new Set();
const mk = n => Number.isInteger(n * 10) ? Number(n).toFixed(1) : Number(n).toFixed(2);
const tfmt = s => { s = Math.max(0, Math.round(s)); return s < 60 ? s + 'sec' : mmss(s); };

// ---- naye (image wale) tests: question image + 4 option images ----
const PKU = /^(.*\/)(\d+)([sf])-en\.webp(\?.*)?$/;
function pkImgs(q, l) {
  const m = (q.image_url || '').match(PKU); if (!m) return null;
  const t = (l === 'hi' && q.q_text_hi) ? 'hi' : 'en', b = m[1] + m[2];
  return { stem: `${b}${m[3]}-${t}.webp`, full: m[3] === 'f', opts: ['a', 'b', 'c', 'd'].map(c => `${b}${c}-${t}.webp`) };
}
const pre = new Set();
function preload(u) { if (!pre.has(u)) { pre.add(u); const im = new Image(); im.src = u; } }
function scaleOpts() {
  const st = document.querySelector('.qimg'); if (!st || !st.naturalWidth) return;
  const k = st.clientWidth / st.naturalWidth;
  document.querySelectorAll('.oimg').forEach(o => { if (o.naturalWidth) { o.style.width = (o.naturalWidth * k) + 'px'; o.style.visibility = 'visible'; } });
}
addEventListener('resize', scaleOpts);
(function () { const s = document.createElement('style'); s.textContent = '.qimg{display:block;width:100%;height:auto;margin:0;border:0;border-radius:0}.oimg{display:block;height:auto;max-width:100%;visibility:hidden}.opt.pk{align-items:center}'; document.head.appendChild(s); })();

(async () => {
  if (!await requireAuth()) return;
  if (!T) { location.href = 'dashboard.html'; return; }
  const [{ data: t }, { data: at }, { data: s }, st] = await Promise.all([
    sb.from('tests').select('title,pos_marks,neg_marks,key_release_at').eq('id', T).single(),
    sb.from('attempts').select('id,attempt_no,answers,q_times').eq('test_id', T).eq('status', 'submitted').order('attempt_no'),
    sb.rpc('get_solutions', { t: T }),
    sb.rpc('question_stats', { t: T })
  ]);
  if (!at || !at.length || !s || !s.length) { alert('Solutions test submit karne ke baad milte hain'); location.href = 'dashboard.html'; return; }
  if (t && t.key_release_at && new Date(t.key_release_at) > Date.now()) { alert('Answer key ' + new Date(t.key_release_at).toLocaleString('en-GB') + ' ko khulegi'); location.href = 'dashboard.html'; return; }
  test = t; atts = at; sols = s;
  ((st && st.data) || []).forEach(x => stats[x.qid] = x);
  cur = atts.find(x => x.id === qp('a')) || atts[0];
  try { const { data: sv } = await sb.from('saved_questions').select('question_id').eq('test_id', String(T)); (sv || []).forEach(x => saved.add(String(x.question_id))); } catch (e) { }
  const qid = qp('qid'), fi = qid ? sols.findIndex(x => String(x.id) === qid) : -1;
  idx = fi >= 0 ? fi : Math.min(Math.max((+qp('q') || 1) - 1, 0), sols.length - 1);
  $('ttl').textContent = test ? test.title : '';
  $('showans').checked = showAns;
  if (sols.some(x => x.q_text_hi)) { $('lang').style.display = ''; $('langsel').dataset.on = '1'; $('langsel').value = lang; }
  render();
})();

const status = q => { const v = (cur.answers || {})[q.id]; return v === undefined ? 'skip' : (v === q.correct_option ? 'ok' : 'bad'); };

function render() {
  const q = sols[idx], st = status(q), mine = (cur.answers || {})[q.id], L = lang === 'hi', sx = stats[q.id];
  const txt = (L && q.q_text_hi) || q.q_text, opts = (L && q.options_hi) || q.options, ex = (L && q.explanation_hi) || q.explanation;

  // header row (status + time + avg + marks) -- hamesha dikhta hai
  $('qno').textContent = idx + 1; $('qno').className = 'qn ' + st;
  $('qtime').textContent = tfmt((cur.q_times || {})[q.id] || 0);
  $('avg').textContent = sx && sx.avg_time !== null && sx.avg_time !== undefined ? 'Avg ' + tfmt(+sx.avg_time) : '';
  $('mks').innerHTML = `<span class="p">+${mk(+test.pos_marks)}</span><span class="n">−${mk(+test.neg_marks)}</span>`;
  $('chip').innerHTML = st === 'ok' ? '<span class="chip2 ok">Correct</span>' : st === 'bad' ? '<span class="chip2 bad">Wrong</span>' : '<span class="chip2 skip">Skipped</span>';

  const svb = $('sv'), isSv = saved.has(String(q.id));
  svb.textContent = isSv ? '★' : '☆'; svb.classList.toggle('on', isSv);
  const pk = pkImgs(q, lang);
  const cls = i => !showAns ? '' : (i === q.correct_option ? ' ok' : (i === mine ? ' bad' : ''));
  const tagOf = i => !showAns ? '' : (i === q.correct_option ? '<em>✔ Correct</em>' : (i === mine ? '<em>✘ Your answer</em>' : ''));
  if (pk) {
    $('qtext').innerHTML = `<img class="qimg" src="${pk.stem}" alt="question">`;
    $('qtext').querySelector('.qimg').onload = scaleOpts;
  } else {
    $('qtext').innerHTML = esc(txt) + (q.image_url ? `<img src="${q.image_url}" alt="diagram">` : '');
  }

  // options: Show Answer OFF => bilkul neutral (na apna answer, na sahi answer)
  if (pk && !pk.full) {
    $('opts').innerHTML = opts.map((o, i) => `<div class="opt pk${cls(i)}"><span class="no">${i + 1}.</span><img class="oimg" src="${pk.opts[i]}" alt="${esc(o)}">${tagOf(i)}</div>`).join('');
    document.querySelectorAll('.oimg').forEach(o => { o.onload = scaleOpts; });
    for (let j = 1; j <= 2; j++) { const nq = sols[idx + j]; const p = nq && pkImgs(nq, lang); if (p) { preload(p.stem); if (!p.full) p.opts.forEach(preload); } }
  } else {
    $('opts').innerHTML = opts.map((o, i) => `<div class="opt${cls(i)}"><span class="no">${i + 1}.</span><span>${esc(o)}</span>${tagOf(i)}</div>`).join('');
  }

  // % got this right (hamesha) + Correct option number (sirf Show Answer ON)
  const pct = sx && sx.pct_correct !== null && sx.pct_correct !== undefined ? `<b>${Math.max(0, Math.min(100, Math.round(sx.pct_correct)))}%</b> got this right` : '';
  $('stat').innerHTML = `<span>${showAns ? `Correct Answers Is: <b>${q.correct_option + 1}</b>` : ''}</span><span>${pct}</span>`;
  const exImg = q.explanation_image_url ? `<img src="${esc(q.explanation_image_url)}" alt="solution" style="max-width:100%;display:block;margin-top:8px;border-radius:8px">` : '';
  $('ex').innerHTML = (showAns && (ex || exImg)) ? `<div class="exb"><b>Solution</b>${ex ? '<br>' + esc(ex) : ''}${exImg}</div>` : '';

  // palette + top strip: correct/wrong/skipped hamesha
  const cnt = { ok: 0, bad: 0, skip: 0 }; sols.forEach(x => cnt[status(x)]++);
  $('leg').innerHTML = `<span><i class="a"></i>Correct (${cnt.ok})</span><span><i class="v"></i>Wrong (${cnt.bad})</span><span><i></i>Skipped (${cnt.skip})</span>`;
  $('pgrid').innerHTML = sols.map((x, i) => { const s = status(x); return `<button class="pb${s === 'ok' ? ' a' : s === 'bad' ? ' v' : ''}${i === idx ? ' cur' : ''}" data-i="${i}">${i + 1}</button>`; }).join('');
  document.querySelectorAll('.pb').forEach(b => b.onclick = () => { idx = +b.dataset.i; render(); closePal(); window.scrollTo(0, 0); });
  $('strip').innerHTML = sols.map((x, i) => `<button class="sc2 ${status(x)}${i === idx ? ' cur' : ''}" data-i="${i}">${i + 1}</button>`).join('');
  document.querySelectorAll('.sc2').forEach(b => b.onclick = () => { idx = +b.dataset.i; render(); window.scrollTo(0, 0); });
  const c = $('strip').querySelector('.cur'); if (c) c.scrollIntoView({ inline: 'center', block: 'nearest' });

  $('attw').innerHTML = atts.length > 1 ? `<select id="asel" style="width:100%;padding:9px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--text)">${atts.map(x => `<option value="${x.id}"${x.id === cur.id ? ' selected' : ''}>Attempt ${x.attempt_no}</option>`).join('')}</select>` : '';
  if ($('asel')) $('asel').onchange = e => { cur = atts.find(x => x.id === e.target.value); render(); };

  $('back').href = 'result.html?a=' + cur.id;
  $('toRes').href = 'result.html?a=' + cur.id;
  $('toLb').href = 'leaderboard.html?t=' + T + '&a=' + cur.id;
  $('prev').disabled = idx === 0; $('next').disabled = idx === sols.length - 1;
  $('prev').style.opacity = idx === 0 ? .45 : 1; $('next').style.opacity = idx === sols.length - 1 ? .45 : 1;
}

const go = d => { const n = idx + d; if (n < 0 || n >= sols.length) return; idx = n; render(); window.scrollTo(0, 0); };
$('prev').onclick = () => go(-1); $('next').onclick = () => go(1);
addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
function setLang(l) { lang = l; localStorage.setItem('q-lang', l); $('langsel').value = l; render(); }
$('lang').onclick = () => setLang(lang === 'en' ? 'hi' : 'en');
$('langsel').onchange = e => setLang(e.target.value);
$('showans').onchange = e => { showAns = e.target.checked; localStorage.setItem('q-showans', showAns ? '1' : '0'); render(); };

$('sv').onclick = async () => {
  const q = sols[idx], k = String(q.id), b = $('sv'); if (b.disabled) return; b.disabled = true;
  try {
    if (saved.has(k)) {
      const { error } = await sb.from('saved_questions').delete().eq('test_id', String(T)).eq('question_id', k);
      if (error) throw error; saved.delete(k);
    } else {
      const { error } = await sb.from('saved_questions').insert({ test_id: String(T), question_id: k, test_title: test ? test.title : '', q_no: idx + 1, snippet: String(q.q_text || '').replace(/\s+/g, ' ').slice(0, 140) });
      if (error) throw error; saved.add(k);
    }
  } catch (e) { alert('Save nahi hua. Dobara try karo.'); }
  b.disabled = false; render();
};
const openPal = () => { $('pal').classList.add('on'); $('bd').classList.add('on'); };
const closePal = () => { $('pal').classList.remove('on'); $('bd').classList.remove('on'); };
$('menu').onclick = openPal; $('pclose').onclick = closePal; $('bd').onclick = closePal;
                                                                      
