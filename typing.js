(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = $('app');
  const DEF = { target: 2000, sec: 900, limit: 5 };
  const qs = new URLSearchParams(location.search);
  const LIB = window.TYPING_PASSAGES || [];
  const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const r1 = n => Math.round(n * 10) / 10;
  let uid = null;

  /*A*/
  // ---------- scoring (SSC style) ----------
  // full mistake: galat word, chhoota word, extra word | half mistake: sirf capital/punctuation ka fark
  // 2 half = 1 full. Easy mode me half mistakes ginti hi nahi.
  const norm = w => w.toLowerCase().replace(/[^a-z0-9]/g, '');
  function analyze(passage, typed, mode, elapsed, limit, target) {
    const P = passage.trim().split(/\s+/), T = typed.trim() ? typed.trim().split(/\s+/) : [];
    const m = T.length, n = P.length, easy = mode === 'easy';
    const dp = Array.from({ length: m + 1 }, () => new Float64Array(n + 1));
    const bt = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1));
    for (let j = 1; j <= n; j++) { dp[0][j] = j; bt[0][j] = 3; }
    for (let i = 1; i <= m; i++) {
      dp[i][0] = i; bt[i][0] = 2;
      for (let j = 1; j <= n; j++) {
        const a = T[i - 1], b = P[j - 1], na = norm(a);
        const c = a === b ? 0 : (na && na === norm(b) ? (easy ? 0 : 0.4) : 1);
        const d = dp[i - 1][j - 1] + c, u = dp[i - 1][j] + 1, l = dp[i][j - 1] + 1;
        if (d <= u && d <= l) { dp[i][j] = d; bt[i][j] = 1; } else if (u <= l) { dp[i][j] = u; bt[i][j] = 2; } else { dp[i][j] = l; bt[i][j] = 3; }
      }
    }
    let jEnd = 0, best = Infinity;
    for (let j = 0; j <= n; j++) if (dp[m][j] <= best) { best = dp[m][j]; jEnd = j; }
    const ops = []; let i = m, j = jEnd;
    while (i > 0 || j > 0) {
      const b = (i > 0 && j > 0) ? bt[i][j] : (i > 0 ? 2 : 3);
      if (b === 1) {
        const a = T[i - 1], p = P[j - 1];
        ops.push({ t: a === p ? 'ok' : (norm(a) === norm(p) && norm(a) ? (easy ? 'ok' : 'half') : 'wrong'), p, w: a }); i--; j--;
      } else if (b === 2) { ops.push({ t: 'extra', w: T[i - 1] }); i--; } else { ops.push({ t: 'skip', p: P[j - 1] }); j--; }
    }
    ops.reverse();
    for (let k = jEnd; k < n; k++) ops.push({ t: 'rest', p: P[k] });
    const c = { ok: 0, half: 0, wrong: 0, skip: 0, extra: 0 };
    ops.forEach(o => { if (c[o.t] !== undefined) c[o.t]++; });
    const full = c.wrong + c.skip + c.extra, weighted = full + c.half * 0.5;
    const kd = typed.length, minutes = Math.max(elapsed, 1) / 60;
    const gross = kd / 5 / minutes, net = Math.max(0, gross - weighted / minutes);
    const pct = weighted / Math.max(1, m) * 100, acc = Math.max(0, 100 - pct);
    const bad = {};
    ops.forEach(o => { if ((o.t === 'wrong' || o.t === 'half') && o.p) { const k = o.p.replace(/[^A-Za-z0-9'-]/g, '').toLowerCase(); if (k) bad[k] = (bad[k] || 0) + 1; } });
    return { ops, counts: c, full, weighted, kd, gross, net, pct, acc, words: m, passed: kd >= target && pct <= limit,
      badWords: Object.entries(bad).sort((x, y) => y[1] - x[1]).slice(0, 8) };
  }
  function pickPassages(list, targetKd) {
    const pool = list.slice().sort(() => Math.random() - 0.5), out = []; let acc = 0;
    for (const p of pool) { out.push(p); acc += p.text.length + 1; if (acc >= targetKd) break; }
    return out;
  }
  /*B*/

  function warn(t) { app.insertAdjacentHTML('afterbegin', '<div class="ty-warn">' + esc(t) + '</div>'); }

  // ---------- home ----------
  async function home() {
    let tests = [], hist = [], err = null;
    try {
      const [t, h] = await Promise.all([
        sb.from('typing_tests').select('*').eq('published', true).order('created_at', { ascending: false }),
        sb.from('typing_attempts').select('id,test_id,passage_key,net_wpm,accuracy,kd_typed,passed,created_at,target_kd').order('created_at', { ascending: false }).limit(60)
      ]);
      if (t.error) err = t.error.message; else tests = t.data || [];
      hist = (h.data || []);
    } catch (e) { err = e.message; }
    const bestBy = {}; hist.forEach(a => { const k = a.test_id || a.passage_key; if (k && (!bestBy[k] || a.net_wpm > bestBy[k])) bestBy[k] = +a.net_wpm; });
    let html = '<h2>Typing test (English)</h2><div class="ty-sub">CGL pattern: ' + DEF.target + ' key depressions in ' + (DEF.sec / 60) + ' minutes</div>';
    if (err && !LIB.length) html += '<div class="ty-warn">Typing system abhi setup nahi hua: ' + esc(err) + '. Supabase me typing_setup.sql chalao.</div>';
    html += '<div class="ty-card"><h3>Quick practice</h3><div class="ty-meta">Har baar naya random passage mix. Ranking me nahi ginta.</div><a class="ty-btn" href="typing.html?p=1">Practice shuru karo</a></div>';
    if (LIB.length) {
      html += '<h3 style="margin:18px 0 6px">Typing tests (' + LIB.length + ')</h3><div class="ty-chips" id="lvl">' + [['all', 'Sab'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']].map(x => '<button type="button" class="ty-chip2' + (x[0] === 'all' ? ' on' : '') + '" data-l="' + x[0] + '">' + x[1] + '</button>').join('') + '</div><div class="ty-nums" id="nums"></div>';
    }
    if (tests.length) {
      html += '<h3 style="margin:18px 0 8px">Tests</h3><div class="ty-grid">' + tests.map(t => '<div class="ty-card" style="margin:0"><h4>' + esc(t.title) + '</h4><div class="ty-meta">' + t.target_kd + ' key depressions · ' + fmt(t.duration_sec) + ' min' + (bestBy[t.id] ? ' · Best ' + r1(bestBy[t.id]) + ' WPM' : '') + '</div><div class="ty-row"><a class="ty-btn" href="typing.html?t=' + t.id + '">Start</a><a class="ty-btn ghost" href="typing.html?lb=' + t.id + '">Leaderboard</a></div></div>').join('') + '</div>';
    }
    if (hist.length) {
      html += '<h3 style="margin:18px 0 8px">Tumhare recent attempts</h3><div class="ty-card"><table class="ty-tab"><tr><th>Date</th><th>Net WPM</th><th>Accuracy</th><th>Key dep.</th><th></th></tr>' + hist.slice(0, 10).map(a => '<tr><td>' + new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</td><td><b>' + r1(+a.net_wpm) + '</b></td><td>' + r1(+a.accuracy) + '%</td><td>' + a.kd_typed + '</td><td><a href="typing.html?a=' + a.id + '">Analysis</a></td></tr>').join('') + '</table></div>';
    }
    app.innerHTML = html;
    if (LIB.length) {
      const draw = l => { $('nums').innerHTML = LIB.filter(p => l === 'all' || p.d === l).map(p => '<a class="ty-num' + (bestBy[p.k] ? ' done' : '') + '" href="typing.html?k=' + p.k + '">' + parseInt(p.k.slice(1), 10) + '<small>' + (bestBy[p.k] ? r1(bestBy[p.k]) + ' WPM' : p.d) + '</small></a>').join(''); };
      draw('all');
      $('lvl').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('lvl').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(b.dataset.l); };
    }
  }

  // ---------- leaderboard ----------
  async function board(id, isKey) {
    const lp = isKey ? LIB.find(p => p.k === id) : null;
    const [{ data: t }, { data, error }] = await Promise.all([
      isKey ? Promise.resolve({ data: lp ? { title: 'Typing Test ' + parseInt(id.slice(1), 10) + ' (' + lp.d + ')' } : null }) : sb.from('typing_tests').select('title').eq('id', id).single(),
      isKey ? sb.rpc('typing_leaderboard_key', { k: id }) : sb.rpc('typing_leaderboard', { t: id })
    ]);
    let h = '<h2>Leaderboard</h2><div class="ty-sub">' + esc(t ? t.title : '') + ' · best attempt, Net WPM ke hisaab se</div>';
    if (error) h += '<div class="ty-warn">' + esc(error.message) + '</div>';
    h += '<div class="ty-card"><table class="ty-tab"><tr><th>#</th><th>Name</th><th>Net WPM</th><th>Accuracy</th><th>Key dep.</th></tr>' + (data || []).map((x, i) => {
      const face = x.avatar_url ? '<img class="ty-av" src="' + esc(x.avatar_url) + '" alt="" loading="lazy">' : '<span class="ty-in-av">' + esc((x.name || 'S').trim().charAt(0).toUpperCase() || 'S') + '</span>';
      return '<tr class="' + (x.user_id === uid ? 'me' : '') + '"><td>' + (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1) + '</td><td>' + face + esc(x.name || 'Student') + (x.user_id === uid ? ' (You)' : '') + '</td><td><b>' + r1(+x.net_wpm) + '</b></td><td>' + r1(+x.accuracy) + '%</td><td>' + x.kd_typed + '</td></tr>';
    }).join('') + '</table>' + ((data || []).length ? '' : '<p style="color:var(--muted)">Abhi kisi ne test nahi diya.</p>') + '</div><a class="ty-btn ghost" href="typing.html">← Typing home</a>';
    app.innerHTML = h;
  }

  // ---------- start screen ----------
  async function intro(test) {
    if (test && test.embedded) { test.target_kd = DEF.target; test.duration_sec = DEF.sec; test.max_mistake_pct = DEF.limit; }
    const cfg = test ? { target: test.target_kd, sec: test.duration_sec, limit: +test.max_mistake_pct, title: test.title } : { target: DEF.target, sec: DEF.sec, limit: DEF.limit, title: 'Quick practice' };
    app.innerHTML = '<h2>' + esc(cfg.title) + '</h2><div class="ty-sub">English typing</div>' +
      '<div class="ty-card"><div class="ty-tiles" style="margin:0 0 12px"><div class="ty-tile"><small>Target</small><b>' + cfg.target + '</b><em>key depressions</em></div><div class="ty-tile"><small>Time</small><b>' + fmt(cfg.sec) + '</b><em>minutes</em></div><div class="ty-tile"><small>Speed chahiye</small><b>' + r1(cfg.target / 5 / (cfg.sec / 60)) + '</b><em>WPM (lagbhag)</em></div><div class="ty-tile"><small>Max galti</small><b>' + cfg.limit + '%</b><em>words me</em></div></div>' +
      '<div class="ty-meta">Timer pehla akshar type karte hi shuru hoga. Passage pura type hone par test band nahi hota: tum recheck karke galtiyan theek kar sakte ho. Speed us time se judegi jab tumne pura type kiya. Paste band hai.</div>' +
      '<label class="ty-lbl"><input type="radio" name="md" value="ssc" checked> SSC style: capital letter aur punctuation ki galti bhi ginti hai</label>' +
      '<label class="ty-lbl"><input type="radio" name="md" value="easy"> Easy mode: sirf spelling aur word ki galti ginti hai</label>' +
      '<div style="margin-top:12px"><button class="ty-btn" id="go" type="button">Test shuru karo</button> <a class="ty-btn ghost" href="typing.html">Wapas</a></div></div>';
    $('go').onclick = async () => {
      $('go').disabled = true; $('go').textContent = 'Passage la raha hu...';
      const mode = document.querySelector('input[name=md]:checked').value;
      try {
        let rows;
        if (test && test.embedded) {
          rows = [{ text: test.text }];
        } else if (!test && LIB.length) {
          rows = pickPassages(LIB.map(p => ({ id: p.k, text: p.t })), cfg.target);
        } else if (test) {
          const { data, error } = await sb.from('typing_passages').select('id,text').in('id', test.passage_ids || []);
          if (error) throw error;
          const by = {}; (data || []).forEach(p => by[p.id] = p);
          rows = (test.passage_ids || []).map(i => by[i]).filter(Boolean);
        } else {
          const { data, error } = await sb.from('typing_passages').select('id,text').eq('active', true);
          if (error) throw error;
          rows = pickPassages(data || [], cfg.target);
        }
        if (!rows.length) throw new Error('Abhi passages nahi hain. Admin se passages upload karwao.');
        run(test, cfg, mode, rows.map(r => r.text.trim()).join(' '));
      } catch (e) { app.insertAdjacentHTML('afterbegin', '<div class="ty-warn">' + esc(e.message || e) + '</div>'); $('go').disabled = false; $('go').textContent = 'Test shuru karo'; }
    };
  }

  // ---------- test runner ----------
  function run(test, cfg, mode, passage) {
    const words = passage.split(/\s+/);
    app.innerHTML = '<div class="ty-head"><div><small>Time</small><b id="tm">' + fmt(cfg.sec) + '</b></div><div style="flex:1"><small>Key depressions <span id="kdn">0</span> / ' + cfg.target + '</small><div class="ty-bar"><i id="kdb" style="width:0"></i></div></div><button class="ty-btn ghost" id="sub" type="button">Submit</button></div>' +
      '<div class="ty-pbox" id="pb">' + words.map((w, i) => '<span data-i="' + i + '">' + esc(w) + '</span>').join(' ') + '</div>' +
      '<div class="ty-warn" id="dn" style="display:none;background:rgba(22,163,74,.12);border-color:rgba(22,163,74,.5)"></div><textarea class="ty-in" id="tin" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Yahan type karo. Timer pehle akshar se shuru hoga."></textarea>';
    const tin = $('tin'), spans = app.querySelectorAll('#pb span'), pb = $('pb');
    let t0 = 0, timer = null, done = false, tDone = 0, lastTick = 0, lastKey = 0, back = 0, pauses = 0, pauseSec = 0, tabs = 0;
    const series = []; let cur = -1;
    tin.focus();
    ['paste', 'copy', 'cut', 'drop', 'contextmenu'].forEach(ev => tin.addEventListener(ev, e => e.preventDefault()));
    tin.addEventListener('keydown', e => {
      if (e.key === 'Enter') e.preventDefault();
      if (!t0) return;
      const now = performance.now();
      if (e.key === 'Backspace') back++;
      if (lastKey && now - lastKey > 2000) { pauses++; pauseSec += (now - lastKey) / 1000; }
      lastKey = now;
    });
    function mark() {
      const v = tin.value, tk = v.trim() ? v.trim().split(/\s+/).length : 0;
      const c = (!tk || /\s$/.test(v)) ? tk : tk - 1;
      if (c !== cur) {
        if (spans[cur]) spans[cur].classList.remove('cur');
        if (spans[c]) { spans[c].classList.add('cur'); const top = spans[c].offsetTop; if (top < pb.scrollTop || top > pb.scrollTop + pb.clientHeight - 40) pb.scrollTop = Math.max(0, top - pb.clientHeight / 3); }
        cur = c;
      }
      $('kdn').textContent = v.length; $('kdb').style.width = Math.min(100, v.length / cfg.target * 100) + '%';
    }
    mark();
    tin.addEventListener('input', () => {
      if (done) return;
      if (!t0 && tin.value) { t0 = performance.now(); timer = setInterval(tick, 200); }
      mark();
      if (!tDone && tin.value.length >= passage.length) {
        tDone = (performance.now() - t0) / 1000;
        const d = $('dn'); d.style.display = ''; d.textContent = 'Passage pura type ho gaya (' + fmt(tDone) + '). Ab recheck karo aur galtiyan theek karo. Jab ho jaye Submit dabao, warna time khatam hone par apne aap submit ho jayega.';
      }
    });
    function tick() {
      const el = (performance.now() - t0) / 1000;
      while (Math.floor(el / 10) > series.length) series.push(tin.value.length);
      $('tm').textContent = fmt(cfg.sec - el);
      if (el >= cfg.sec) finish();
    }
    document.addEventListener('visibilitychange', () => { if (t0 && !done && document.hidden) { tabs++; } });
    const bye = e => { if (t0 && !done) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', bye);
    $('sub').onclick = () => { if (!t0) return alert('Pehle type karo'); if (confirm('Test submit karein?')) finish(); };

    async function finish() {
      if (done) return; done = true; clearInterval(timer); removeEventListener('beforeunload', bye);
      tin.disabled = true;
      const total = Math.min(cfg.sec, (performance.now() - t0) / 1000), elapsed = tDone ? Math.min(tDone, total) : total, typed = tin.value;
      series.push(typed.length);
      const a = analyze(passage, typed, mode, elapsed, cfg.limit, cfg.target);
      const row = { test_id: test && test.id ? test.id : null, passage_key: test && test.key ? test.key : null, mode, target_kd: cfg.target, duration_sec: cfg.sec, elapsed_sec: r1(elapsed), max_mistake_pct: cfg.limit,
        kd_typed: a.kd, gross_wpm: r1(a.gross), net_wpm: r1(a.net), accuracy: r1(a.acc), full_mistakes: a.full, half_mistakes: a.counts.half,
        backspaces: back, pauses, pause_sec: r1(pauseSec), tab_switches: tabs, passed: a.passed, passage_text: passage, typed_text: typed, series };
      let saved = null, err = null;
      try { const r = await sb.from('typing_attempts').insert(row).select('id').single(); if (r.error) err = r.error.message; else saved = r.data; } catch (e) { err = e.message; }
      if (saved) history.replaceState({}, '', 'typing.html?a=' + saved.id);
      result(row, [], err);
    }
  }

  // ---------- result / analysis ----------
  function graph(series, sec, target) {
    if (!series || series.length < 2) return '<p style="color:var(--muted);font-size:13px">Graph ke liye test thoda lamba chalna chahiye.</p>';
    const pts = series.map((v, i) => Math.max(0, (v - (i ? series[i - 1] : 0)) / 5 * 6));
    const tw = target / 5 / (sec / 60), top = Math.max(tw * 1.4, ...pts) * 1.1, W = 320, H = 120, L = 28;
    const x = i => L + i * (W - L - 6) / Math.max(1, pts.length - 1), y = v => H - 18 - v / top * (H - 30);
    const line = pts.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Speed graph"><line x1="' + L + '" y1="' + y(0) + '" x2="' + (W - 6) + '" y2="' + y(0) + '" stroke="var(--line)"/><line x1="' + L + '" y1="' + y(tw) + '" x2="' + (W - 6) + '" y2="' + y(tw) + '" stroke="#F59E0B" stroke-dasharray="4 4"/><text x="' + (W - 6) + '" y="' + (y(tw) - 4) + '" text-anchor="end" font-size="10" fill="var(--muted)">Target ' + r1(tw) + '</text><path d="' + line + '" fill="none" stroke="var(--brand)" stroke-width="2" stroke-linejoin="round"/><text x="' + L + '" y="' + (H - 4) + '" font-size="10" fill="var(--muted)">0:00</text><text x="' + (W - 6) + '" y="' + (H - 4) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + fmt(pts.length * 10) + '</text><text x="2" y="' + (y(top) + 10) + '" font-size="10" fill="var(--muted)">' + Math.round(top) + '</text></svg><div class="ty-meta" style="margin:0">Har 10 second ki speed (WPM)</div>';
  }
  async function loadAttempt(id) {
    const { data, error } = await sb.from('typing_attempts').select('*').eq('id', id).single();
    if (error || !data) { app.innerHTML = '<div class="ty-warn">Attempt nahi mila.</div><a class="ty-btn ghost" href="typing.html">← Typing home</a>'; return; }
    let hist = [];
    try { const h = await sb.from('typing_attempts').select('id,net_wpm,created_at').order('created_at', { ascending: false }).limit(10); hist = (h.data || []).reverse(); } catch (e) { }
    result(data, hist, null);
  }
  function result(a, hist, err) {
    const an = analyze(a.passage_text, a.typed_text, a.mode, +a.elapsed_sec, +a.max_mistake_pct, +a.target_kd);
    const c = an.counts, short = a.target_kd - an.kd;
    let h = '';
    if (err) h += '<div class="ty-warn">Result save nahi hua (' + esc(err) + '). typing_setup.sql chalaya hai?</div>';
    h += '<div class="ty-row" style="justify-content:space-between"><h2 style="margin:0">Typing result</h2><span class="ty-chip ' + (an.passed ? 'ok' : 'bad') + '">' + (an.passed ? 'PASS' : 'FAIL') + '</span></div>';
    h += '<div class="ty-sub">' + (a.mode === 'easy' ? 'Easy mode' : 'SSC style') + ' · Typing time ' + fmt(+a.elapsed_sec) + ' min</div>';
    h += '<div class="ty-tiles"><div class="ty-tile"><small>Net WPM</small><b>' + r1(an.net) + '</b><em>Gross ' + r1(an.gross) + '</em></div><div class="ty-tile"><small>Accuracy</small><b>' + r1(an.acc) + '%</b><em>Galti ' + r1(an.pct) + '% (limit ' + a.max_mistake_pct + '%)</em></div><div class="ty-tile"><small>Key depressions</small><b>' + an.kd + '</b><em>Target ' + a.target_kd + '</em><div class="ty-bar"><i style="width:' + Math.min(100, an.kd / a.target_kd * 100) + '%"></i></div></div><div class="ty-tile"><small>Target se</small><b>' + (short > 0 ? '-' + short : 'Poora') + '</b><em>' + (short > 0 ? 'key depressions kam' : 'target pura hua') + '</em></div></div>';
    const why = [];
    if (an.kd < a.target_kd) why.push('Key depressions target (' + a.target_kd + ') se ' + short + ' kam rahe');
    if (an.pct > +a.max_mistake_pct) why.push('Galti ' + r1(an.pct) + '% hui, limit ' + a.max_mistake_pct + '% thi');
    if (!an.passed) h += '<div class="ty-warn">' + why.map(esc).join('. ') + '.</div>';
    h += '<div class="ty-card"><h4>Galtiyan</h4><div class="ty-meta" style="margin:0">Full mistakes: <b>' + an.full + '</b> (galat word ' + c.wrong + ', chhoote ' + c.skip + ', extra ' + c.extra + ') · Half mistakes: <b>' + c.half + '</b> (capital ya punctuation)</div>' + (an.badWords.length ? '<div class="ty-meta">Zyada galat hone wale words: ' + an.badWords.map(x => '<b>' + esc(x[0]) + '</b>' + (x[1] > 1 ? ' ×' + x[1] : '')).join(', ') + '</div>' : '') + '</div>';
    h += '<div class="ty-card"><h4>Speed</h4>' + graph(a.series, +a.duration_sec, +a.target_kd) + '<div class="ty-meta" style="margin:8px 0 0">Backspace: <b>' + (a.backspaces || 0) + '</b> · Ruke (2 sec se zyada): <b>' + (a.pauses || 0) + '</b> baar, kul ' + r1(+a.pause_sec || 0) + ' sec' + (a.tab_switches ? ' · Tab badla: <b>' + a.tab_switches + '</b> baar' : '') + '</div></div>';
    h += '<div class="ty-card"><h4>Passage review</h4><div class="ty-leg"><span style="color:#16A34A">sahi</span><span style="color:#B45309">half (capital/punctuation)</span><span style="color:#DC2626">galat: tumne <s>ye</s> likha, sahi <b>ye</b> tha</span><span style="border-bottom:2px solid #F59E0B">chhoota word</span><span style="color:#7C3AED"><s>extra word</s></span></div><div class="ty-rev">' + an.ops.map(o => {
      if (o.t === 'ok') return '<span class="w">' + esc(o.p) + '</span> ';
      if (o.t === 'half') return '<span class="w half" title="Tumne likha: ' + esc(o.w) + '">' + esc(o.p) + '</span> ';
      if (o.t === 'wrong') return '<span class="w bad"><s>' + esc(o.w) + '</s><b>' + esc(o.p) + '</b></span> ';
      if (o.t === 'skip') return '<span class="w skip" title="Chhoot gaya">' + esc(o.p) + '</span> ';
      if (o.t === 'extra') return '<span class="w extra">' + esc(o.w) + '</span> ';
      return '<span class="w rest">' + esc(o.p) + '</span> ';
    }).join('') + '</div></div>';
    if (hist && hist.length > 1) {
      const best = Math.max(...hist.map(x => +x.net_wpm));
      h += '<div class="ty-card"><h4>Tumhari progress</h4><div class="ty-meta">Pichhle ' + hist.length + ' attempts ka Net WPM · Best <b>' + r1(best) + '</b></div><div style="display:flex;align-items:flex-end;gap:6px;height:70px">' + hist.map(x => '<div title="' + r1(+x.net_wpm) + ' WPM" style="flex:1;background:' + (x.id === a.id ? 'var(--brand)' : 'var(--line)') + ';height:' + Math.max(4, +x.net_wpm / best * 100) + '%;border-radius:4px 4px 0 0"></div>').join('') + '</div></div>';
    }
    h += '<div class="ty-row"><a class="ty-btn" href="' + (a.passage_key ? 'typing.html?k=' + a.passage_key : a.test_id ? 'typing.html?t=' + a.test_id : 'typing.html?p=1') + '">Dobara try karo</a>' + (a.passage_key ? '<a class="ty-btn ghost" href="typing.html?lbk=' + a.passage_key + '">Leaderboard</a>' : a.test_id ? '<a class="ty-btn ghost" href="typing.html?lb=' + a.test_id + '">Leaderboard</a>' : '') + '<a class="ty-btn ghost" href="typing.html">Typing home</a></div>';
    app.innerHTML = h;
    scrollTo(0, 0);
  }

  // ---------- boot ----------
  (async () => {
    if (typeof sb === 'undefined' || typeof requireAuth !== 'function') { app.textContent = 'supabase.js load nahi hui'; return; }
    const s = await requireAuth(); if (!s) return;
    uid = s.user.id;
    try {
      if (qs.get('a')) return await loadAttempt(qs.get('a'));
      if (qs.get('lb')) return await board(qs.get('lb'));
      if (qs.get('lbk')) return await board(qs.get('lbk'), true);
      if (qs.get('k')) {
        const p = LIB.find(x => x.k === qs.get('k'));
        if (!p) { app.innerHTML = '<div class="ty-warn">Ye test nahi mila.</div><a class="ty-btn ghost" href="typing.html">← Typing home</a>'; return; }
        return await intro({ embedded: true, key: p.k, text: p.t, title: 'Typing Test ' + parseInt(p.k.slice(1), 10) + ' (' + p.d[0].toUpperCase() + p.d.slice(1) + ')' });
      }
      if (qs.get('p')) return await intro(null);
      if (qs.get('t')) {
        const { data, error } = await sb.from('typing_tests').select('*').eq('id', qs.get('t')).single();
        if (error || !data) { app.innerHTML = '<div class="ty-warn">Test nahi mila.</div><a class="ty-btn ghost" href="typing.html">← Typing home</a>'; return; }
        return await intro(data);
      }
      await home();
    } catch (e) { app.innerHTML = '<div class="ty-warn">Error: ' + esc(e.message || e) + '</div>'; }
  })();
})();
