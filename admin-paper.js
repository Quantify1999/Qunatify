// paper-core.js : reads an SSC "candidate response sheet" style PDF in the browser.
// Every question is a table: stem row + 4 option rows, the correct option has a green cell.
// It returns, for each question, cropped images (stem + 4 options) and the answer key.
(function () {
  const PDFJS = ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'];
  const SCALE = 2.2;                     // render scale: right column becomes ~1100 px wide
  const FMT = 'image/webp', QUAL = 0.86;

  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  }
  async function ensurePdfJs() {
    if (window.pdfjsLib) return;
    const bases = window.PAPER_PDFJS_BASE ? [window.PAPER_PDFJS_BASE] : PDFJS;
    let err = null;
    for (const base of bases) {
      try { await loadScript(base + 'pdf.min.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js'; return; } catch (e) { err = e; }
    }
    throw err || new Error('Could not load the PDF reader');
  }
  const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));

  // text lines of a page: [{text, y (canvas px, baseline)}]
  function textLines(items, vp) {
    const rows = [];
    items.forEach(it => {
      if (!it.str || !it.str.trim()) return;
      const p = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      let r = rows.find(z => Math.abs(z.y - p[1]) < 4);
      if (!r) { r = { y: p[1], parts: [] }; rows.push(r); }
      r.parts.push({ x: p[0], s: it.str });
    });
    return rows.map(r => ({ y: r.y, text: r.parts.sort((a, b) => a.x - b.x).map(z => z.s).join('') })).sort((a, b) => a.y - b.y);
  }

  function analysePage(canvas) {
    const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, w, h).data, luma = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) luma[j] = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) | 0;
    // footer bar: saturated row across most of the width (blue/green gradient)
    let footer = h;
    for (let y = Math.floor(h * .8); y < h; y++) {
      let sat = 0; for (let x = 0; x < w; x += 3) { const k = (y * w + x) * 4, mx = Math.max(d[k], d[k + 1], d[k + 2]), mn = Math.min(d[k], d[k + 1], d[k + 2]); if (mx - mn > 90) sat++; }
      if (sat > w / 3 * .5) { footer = y - 2; break; }
    }
    // horizontal rules = long dark runs
    const raw = [];
    for (let y = 0; y < footer; y++) {
      let best = 0, bs = 0, run = 0, rs = 0;
      for (let x = 0; x < w; x++) {
        if (luma[y * w + x] < 205) { if (!run) rs = x; run++; if (run > best) { best = run; bs = rs; } } else run = 0;
      }
      if (best > w * .55) raw.push({ y, x0: bs, x1: bs + best });
    }
    const lines = [];
    raw.forEach(r => { const l = lines[lines.length - 1]; if (l && r.y - l.y1 <= 3) { l.y1 = r.y; l.x0 = Math.min(l.x0, r.x0); l.x1 = Math.max(l.x1, r.x1); } else lines.push({ y0: r.y, y1: r.y, x0: r.x0, x1: r.x1 }); });
    return { w, h, d, luma, footer, lines };
  }

  function findDivider(A, L, R) {
    let bestX = -1, bestRun = 0;
    const from = Math.round(L + (R - L) * .04), to = Math.round(L + (R - L) * .2);
    for (let x = from; x < to; x++) {
      let run = 0, best = 0;
      for (let y = 0; y < A.footer; y++) { if (A.luma[y * A.w + x] < 205) { run++; if (run > best) best = run; } else run = 0; }
      if (best > bestRun) { bestRun = best; bestX = x; }
    }
    return bestRun > 30 ? bestX : Math.round(L + (R - L) * .1);
  }

  function inkCount(A, x0, y0, x1, y1) {
    let n = 0;
    for (let y = Math.max(0, y0); y < Math.min(A.h, y1); y++) for (let x = x0; x < x1; x++) if (A.luma[y * A.w + x] < 150) { n++; if (n > 40) return n; }
    return n;
  }
  function greenShare(A, x0, y0, x1, y1) {
    let g = 0, t = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const k = (y * A.w + x) * 4, r = A.d[k], gr = A.d[k + 1], b = A.d[k + 2]; t++;
      if (gr > 90 && r < 90 && b < 90 && gr - r > 50) g++;
    }
    return t ? g / t : 0;
  }
  async function crop(canvas, x0, y0, x1, y1) {
    const c = document.createElement('canvas'); c.width = Math.max(1, x1 - x0); c.height = Math.max(1, y1 - y0);
    c.getContext('2d').drawImage(canvas, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    const b = await toBlob(c, FMT, QUAL);
    return { blob: b, w: c.width, h: c.height };
  }

  // main entry. onProgress(done, total)
  async function parse(buf, onProgress) {
    await ensurePdfJs();
    const pdf = await window.pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
    const warnings = [], qs = {}, parts = [];
    let cur = null, curPart = null, webpOk = true, title = '';
    try { const m = await pdf.getMetadata(); title = (m.info && m.info.Title) || ''; } catch (e) { }
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p), vp = page.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas'); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport: vp }).promise;
      const tl = textLines((await page.getTextContent()).items, vp);
      const A = analysePage(canvas);
      if (A.lines.length < 2) { onProgress && onProgress(p, pdf.numPages); continue; }
      const L = Math.round(A.lines.reduce((s, l) => s + l.x0, 0) / A.lines.length), R = Math.round(A.lines.reduce((s, l) => s + l.x1, 0) / A.lines.length);
      const div = findDivider(A, L, R);
      // rows = gaps between rules
      const edges = [{ y1: -1 }].concat(A.lines, [{ y0: A.footer }]);
      const rows = [];
      for (let i = 0; i < edges.length - 1; i++) {
        const g0 = edges[i].y1 + 2, g1 = edges[i + 1].y0 - 1;
        if (g1 - g0 < 14) continue;
        const row = { g0, g1, qno: 0, head: null };
        tl.forEach(t => {
          if (t.y < g0 - 2 || t.y > g1 + 4) return;
          const m = /Q\.?\s*No\s*:?\s*(\d+)/i.exec(t.text); if (m) row.qno = +m[1];
          const hm = /PART\s*-?\s*([A-D])\s*\((.+?)\)?\s*$/i.exec(t.text); if (hm) row.head = { code: hm[1].toUpperCase(), name: hm[2].replace(/\)\s*$/, '').trim() };
        });
        row.ink = inkCount(A, div + 4, g0 + 2, R - 4, g1 - 1) >= 25;
        rows.push(row);
      }
      for (const row of rows) {
        if (row.head) { curPart = row.head; if (!parts.some(z => z.code === curPart.code)) parts.push({ code: curPart.code, name: curPart.name, first: 0 }); if (cur && cur.opts.length < 4) warnings.push('Q' + cur.n + ' ended early (' + cur.opts.length + ' options)'); cur = null; continue; }
        if (row.qno) {
          if (cur && cur.opts.length < 4) warnings.push('Q' + cur.n + ' has only ' + cur.opts.length + ' options');
          cur = { n: row.qno, opts: [], ans: -1, part: curPart ? curPart.code : '' };
          if (qs[row.qno]) warnings.push('Q' + row.qno + ' found twice'); qs[row.qno] = cur;
          if (curPart) { const pr = parts.find(z => z.code === curPart.code); if (!pr.first || row.qno < pr.first) pr.first = row.qno; }
          cur.stem = await crop(canvas, div + 3, row.g0, R - 2, row.g1);
          if (cur.stem.blob && cur.stem.blob.type !== FMT) webpOk = false;
          continue;
        }
        if (cur && cur.opts.length < 4 && row.ink) {
          const i = cur.opts.length, gs = greenShare(A, L + 4, row.g0 + 2, div - 3, row.g1 - 1);
          if (gs > .35) { if (cur.ans >= 0) warnings.push('Q' + cur.n + ' has two green options'); cur.ans = i; }
          cur.opts.push(await crop(canvas, div + 3, row.g0, R - 2, row.g1));
        }
      }
      onProgress && onProgress(p, pdf.numPages);
    }
    const list = Object.keys(qs).map(Number).sort((a, b) => a - b).map(n => qs[n]);
    list.forEach(q => { if (q.opts.length < 4) warnings.push('Q' + q.n + ' has ' + q.opts.length + ' options'); if (q.ans < 0) warnings.push('Q' + q.n + ': green answer not found'); });
    // part ranges
    parts.sort((a, b) => a.first - b.first);
    parts.forEach((pr, i) => { pr.from = pr.first; pr.to = i + 1 < parts.length ? parts[i + 1].first - 1 : (list.length ? list[list.length - 1].n : pr.first); });
    if (!webpOk) warnings.push('This browser cannot create WebP images. Use Chrome or Edge.');
    return { title, questions: list, parts, warnings };
  }

  window.PaperCore = { parse, FMT };
})();
// ================= Admin UI: tests from a paper PDF =================
(function () {
  const $ = id => document.getElementById(id);
  const main = $('main'); if (!main) return;
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BUCKET = 'question-images', L4 = ['A', 'B', 'C', 'D'];
  let S = null;   // { en, hi, parts, slug }

  const box = document.createElement('div'); box.className = 'box'; box.dataset.tab = 'pp'; box.id = 'pp-box';
  box.innerHTML = '<h3>📄 Tests from a paper PDF</h3>' +
    '<p style="font-size:13px;color:var(--muted);margin:4px 0 10px">Upload the official <b>English</b> PDF (and the <b>Hindi</b> PDF if you have it). Every question is cut into images, the green answer is read automatically, and you can create <b>sectional tests</b> and one <b>full test</b> from it.</p>' +
    '<div class="row"><label style="flex:1;min-width:220px">English PDF<br><input type="file" id="pp-en" accept="application/pdf"></label>' +
    '<label style="flex:1;min-width:220px">Hindi PDF (optional)<br><input type="file" id="pp-hi" accept="application/pdf"></label></div>' +
    '<div class="row"><button class="btn-s" id="pp-read" type="button">Read PDF</button><span id="pp-msg" style="font-size:13px"></span></div>' +
    '<div id="pp-work" style="display:none"></div>';
  main.appendChild(box);

  const msg = t => { $('pp-msg').textContent = t; };
  const readBuf = f => f.arrayBuffer();

  $('pp-read').onclick = async () => {
    const fe = $('pp-en').files[0], fh = $('pp-hi').files[0];
    if (!fe) return alert('Choose the English PDF first');
    $('pp-read').disabled = true; $('pp-work').style.display = 'none';
    try {
      msg('Reading English PDF...');
      const en = await PaperCore.parse(await readBuf(fe), (d, t) => msg('English PDF: page ' + d + ' / ' + t));
      let hi = null;
      if (fh) { msg('Reading Hindi PDF...'); hi = await PaperCore.parse(await readBuf(fh), (d, t) => msg('Hindi PDF: page ' + d + ' / ' + t)); }
      if (!en.questions.length) throw new Error('No questions found. Is this the response-sheet style PDF?');
      const warn = en.warnings.map(w => 'English: ' + w);
      if (hi) {
        hi.warnings.forEach(w => warn.push('Hindi: ' + w));
        if (hi.questions.length !== en.questions.length) warn.push('Hindi PDF has ' + hi.questions.length + ' questions, English has ' + en.questions.length + '. Check the files.');
        else en.questions.forEach((q, i) => { if (hi.questions[i].n !== q.n || hi.questions[i].ans !== q.ans) warn.push('Q' + q.n + ': English and Hindi answers differ (' + L4[q.ans] + ' vs ' + L4[hi.questions[i].ans] + ')'); });
      }
      const slug = String(en.title || 'paper').replace(/official.*$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-' + Date.now().toString(36);
      S = { en, hi, warn, slug, title: String(en.title || '').replace(/\s*Official Question Paper.*$/i, '').trim() || fe.name.replace(/\.pdf$/i, '') };
      msg('✅ ' + en.questions.length + ' questions read' + (hi ? ' (English + Hindi)' : ''));
      renderWork();
    } catch (e) { msg(''); alert('Could not read the PDF: ' + (e.message || e)); }
    $('pp-read').disabled = false;
  };

  function folderOpts() { return '<option value="">— Folder —</option>' + secs.map(s => '<option value="' + s.id + '">' + E(s.name) + '</option>').join(''); }

  function renderWork() {
    const { en, hi, warn } = S, qs = en.questions;
    const parts = en.parts.length ? en.parts : [{ code: 'A', name: 'All questions', from: qs[0].n, to: qs[qs.length - 1].n }];
    S.parts = parts;
    const fo = folderOpts();
    const rows = parts.map((p, i) => {
      const cnt = qs.filter(q => q.n >= p.from && q.n <= p.to).length, mins = Math.max(1, Math.round(cnt * 0.6));
      return '<div class="trow" style="align-items:center;gap:8px">' +
        '<b style="min-width:70px">Part ' + E(p.code) + '<br><small style="color:var(--muted);font-weight:400">Q' + p.from + '–' + p.to + ' (' + cnt + ')</small></b>' +
        '<input type="text" id="pp-pn' + i + '" value="' + E(p.name) + '" style="flex:1;min-width:160px;width:auto" title="Section name">' +
        '<label>Time in full test (min) <input type="number" id="pp-fm' + i + '" value="' + mins + '" min="1" style="width:70px"></label></div>' +
        '<div class="trow" style="align-items:center;gap:8px;margin:-4px 0 10px 12px">' +
        '<label style="white-space:nowrap"><input type="checkbox" id="pp-sc' + i + '" checked style="width:auto"> Sectional test</label>' +
        '<input type="text" id="pp-st' + i + '" value="' + E(S.title + ' – ' + p.name) + '" style="flex:1;min-width:200px;width:auto">' +
        '<select id="pp-sf' + i + '" style="width:auto">' + fo + '</select>' +
        '<label>Time (min) <input type="number" id="pp-sm' + i + '" value="' + mins + '" min="1" style="width:70px"></label></div>';
    }).join('');
    const keyRows = qs.map(q => '<div class="trow" style="align-items:center;gap:8px"><b style="width:34px">' + q.n + '</b>' +
      '<img src="' + URL.createObjectURL(q.stem.blob) + '" alt="" loading="lazy" style="max-height:64px;max-width:48%;object-fit:contain;border:1px solid var(--line);border-radius:6px;background:#fff">' +
      '<span>' + L4.map((l, j) => '<label style="margin-right:8px;white-space:nowrap"><input type="radio" name="pp-k' + q.n + '" value="' + j + '"' + (q.ans === j ? ' checked' : '') + ' style="width:auto"> ' + l + '</label>').join('') + '</span></div>').join('');
    $('pp-work').innerHTML =
      (warn.length ? '<div style="background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.5);border-radius:10px;padding:10px;margin:10px 0;font-size:13px"><b>Please check:</b><br>' + warn.map(E).join('<br>') + '</div>' : '') +
      '<div style="font-size:14px;margin:10px 0"><b>' + qs.length + '</b> questions · <b>' + parts.length + '</b> parts' + (hi ? ' · Hindi images ready' : ' · English only') + '</div>' +
      '<details style="margin:8px 0"><summary style="cursor:pointer;font-weight:600">Check the answer key (read from the green cells)</summary><div style="max-height:360px;overflow:auto;margin-top:8px">' + keyRows + '</div></details>' +
      '<h4 style="margin:14px 0 6px">Paper</h4>' +
      '<div class="row"><input type="text" id="pp-title" value="' + E(S.title) + '" placeholder="Paper name"></div>' +
      '<div class="row"><label>Correct (+) <input type="number" id="pp-pos" value="2" step="0.25" style="width:80px"></label><label>Wrong (−) <input type="number" id="pp-neg" value="0.5" step="0.25" min="0" style="width:80px"></label>' +
      '<label><input type="checkbox" id="pp-free" style="width:auto"> Free</label><label><input type="checkbox" id="pp-pub" style="width:auto"> Publish</label></div>' +
      '<h4 style="margin:14px 0 6px">Sections (parts)</h4>' + rows +
      '<h4 style="margin:14px 0 6px">Full test</h4>' +
      '<div class="trow" style="align-items:center;gap:8px"><label style="white-space:nowrap"><input type="checkbox" id="pp-full" checked style="width:auto"> Create full test</label>' +
      '<input type="text" id="pp-ft" value="' + E(S.title + ' – Full Test') + '" style="flex:1;min-width:200px;width:auto"><select id="pp-ff" style="width:auto">' + fo + '</select>' +
      '<span id="pp-tot" style="white-space:nowrap;font-size:13px"></span></div>' +
      '<div class="row" style="margin-top:14px"><button class="btn-s" id="pp-go" type="button">Create tests</button><span id="pp-st" style="font-size:13px"></span></div>' +
      '<div id="pp-out" style="margin-top:10px;font-size:14px"></div>';
    $('pp-work').style.display = '';
    const sumMin = () => { let t = 0; parts.forEach((p, i) => t += +$('pp-fm' + i).value || 0); $('pp-tot').textContent = 'Total ' + t + ' min'; };
    parts.forEach((p, i) => { $('pp-fm' + i).oninput = sumMin; });
    $('pp-title').oninput = () => { const t = $('pp-title').value; parts.forEach((p, i) => { $('pp-st' + i).value = t + ' – ' + $('pp-pn' + i).value; }); $('pp-ft').value = t + ' – Full Test'; };
    sumMin();
    qs.forEach(q => document.querySelectorAll('input[name=pp-k' + q.n + ']').forEach(r => r.onchange = () => { q.ans = +r.value; if (S.hi) { const h = S.hi.questions.find(z => z.n === q.n); if (h) h.ans = q.ans; } }));
    $('pp-go').onclick = create;
  }

  const st = t => { const e = $('pp-st'); if (e) e.textContent = t; };
  const pub = p => sb.storage.from(BUCKET).getPublicUrl(p).data.publicUrl;

  async function uploadAll() {
    const jobs = [];
    const add = (qs, lang) => qs.forEach(q => {
      jobs.push([q.n + 's-' + lang + '.webp', q.stem.blob]);
      q.opts.forEach((o, j) => jobs.push([q.n + 'abcd'[j] + '-' + lang + '.webp', o.blob]));
    });
    add(S.en.questions, 'en'); if (S.hi) add(S.hi.questions, 'hi');
    let done = 0, next = 0, failed = null;
    const worker = async () => {
      while (!failed) {
        const i = next++; if (i >= jobs.length) return;
        const [name, blob] = jobs[i];
        let ok = false, err = null;
        for (let a = 0; a < 3 && !ok; a++) {
          const r = await sb.storage.from(BUCKET).upload('packs/' + S.slug + '/' + name, blob, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
          if (r.error) err = r.error; else ok = true;
        }
        if (!ok) { failed = err; return; }
        done++; if (done % 10 === 0 || done === jobs.length) st('Uploading images ' + done + ' / ' + jobs.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    if (failed) throw new Error('Image upload failed: ' + (failed.message || failed));
  }

  async function insertTest(row) {
    let r = await sb.from('tests').insert(row).select('id').single();
    if (r.error && row.parts && /parts/i.test(r.error.message)) {
      const r2 = await sb.from('tests').insert({ ...row, parts: undefined }).select('id').single();
      if (!r2.error) { S.noParts = true; return r2.data.id; } r = r2;
    }
    if (r.error) throw new Error(r.error.message);
    return r.data.id;
  }
  async function insertQs(rows) {
    for (let i = 0; i < rows.length; i += 100) {
      let chunk = rows.slice(i, i + 100), r = await sb.from('questions').insert(chunk);
      if (r.error && /topic|column/i.test(r.error.message)) r = await sb.from('questions').insert(chunk.map(x => { const y = { ...x }; delete y.topic; return y; }));
      if (r.error) throw new Error(r.error.message);
    }
  }

  async function create() {
    const parts = S.parts, qs = S.en.questions, pos = +$('pp-pos').value, neg = Math.abs(+$('pp-neg').value || 0);
    const free = $('pp-free').checked, published = $('pp-pub').checked;
    const plan = [];
    if ($('pp-full').checked) {
      const title = $('pp-ft').value.trim(), sec = $('pp-ff').value;
      if (!title) return alert('Enter the full test title');
      if (secs.length && !sec) return alert('Choose a folder for the full test');
      const posOf = n => qs.findIndex(q => q.n >= n) + 1, posTo = n => { let k = 0; qs.forEach((q, j) => { if (q.n <= n) k = j + 1; }); return k; };
      const pp = parts.map((p, i) => ({ name: $('pp-pn' + i).value.trim() || p.name, from: posOf(p.from), to: posTo(p.to), min: Math.max(1, +$('pp-fm' + i).value || 1) }));
      plan.push({ kind: 'full', title, sec, min: pp.reduce((s, x) => s + x.min, 0), parts: pp, from: qs[0].n, to: qs[qs.length - 1].n });
    }
    parts.forEach((p, i) => {
      if (!$('pp-sc' + i).checked) return;
      const title = $('pp-st' + i).value.trim(), sec = $('pp-sf' + i).value;
      if (!title) { plan.error = 'Enter the title of Part ' + p.code; return; }
      if (secs.length && !sec) { plan.error = 'Choose a folder for Part ' + p.code; return; }
      plan.push({ kind: 'sec', title, sec, min: Math.max(1, +$('pp-sm' + i).value || 1), name: $('pp-pn' + i).value.trim() || p.name, from: p.from, to: p.to });
    });
    if (plan.error) return alert(plan.error);
    if (!plan.length) return alert('Tick at least one test to create');
    if (!confirm('Create ' + plan.length + ' test' + (plan.length > 1 ? 's' : '') + ' (' + (published ? 'published' : 'not published yet') + ')?\n\n' + plan.map(x => '• ' + x.title + ' (' + x.min + ' min)').join('\n'))) return;
    $('pp-go').disabled = true; $('pp-out').innerHTML = '';
    try {
      await uploadAll();
      const partOf = n => { const p = (S.parts.find(z => n >= z.from && n <= z.to)); return p ? ($('pp-pn' + S.parts.indexOf(p)).value.trim() || p.name) : ''; };
      const made = [];
      for (const t of plan) {
        st('Creating: ' + t.title);
        const row = { title: t.title, section_id: t.sec || null, duration_min: t.min, pos_marks: pos, neg_marks: neg, is_free: free, published };
        if (t.kind === 'full') row.parts = t.parts;
        const id = await insertTest(row);
        const list = qs.filter(q => q.n >= t.from && q.n <= t.to);
        await insertQs(list.map((q, i) => ({
          test_id: id, position: i + 1, q_text: partOf(q.n) + ' – Q' + q.n, q_text_hi: S.hi ? 'Hindi' : null,
          options: L4.slice(), options_hi: null, correct_option: q.ans, has_diagram: false,
          image_url: pub('packs/' + S.slug + '/' + q.n + 's-en.webp'), topic: partOf(q.n)
        })));
        made.push(t.title + ' (' + list.length + ' questions, ' + t.min + ' min)');
      }
      st('');
      $('pp-out').innerHTML = '<div style="background:rgba(22,163,74,.1);border:1px solid rgba(22,163,74,.5);border-radius:10px;padding:10px"><b>✅ Done</b><br>' + made.map(E).join('<br>') +
        (S.noParts ? '<br><br>⚠ The full test was created without the section timings because the database has no <code>parts</code> column yet. Run <code>paper_setup.sql</code> in Supabase and create the full test again.' : '') + '</div>';
      if (typeof loadTests === 'function') loadTests();
    } catch (e) { st(''); alert('Stopped: ' + (e.message || e)); }
    $('pp-go').disabled = false;
  }
})();
