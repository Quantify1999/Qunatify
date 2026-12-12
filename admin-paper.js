// paper-core.js : reads an SSC "candidate response sheet" style PDF in the browser.
// Every question is a table: stem row + 4 option rows, the correct option has a green cell.
// It returns, for each question, cropped images (stem + 4 options) and the answer key.
// v2: HD crops (separate hi-res render), watermark clean-up, and compilation (many papers in one PDF) support.
(function () {
  const PDFJS = ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'];
  const SCALE = 2.2;                     // detection only: row/line thresholds below are tuned for this scale, do not change
  const HI_SCALE = 3.5;                  // crops are cut from a second, sharper render at this scale
  const K = HI_SCALE / SCALE;
  const FMT = 'image/webp', QUAL = 0.95;
  const LV_LO = 90, LV_HI = 175;         // watermark clean-up (levels). Lower LV_HI = stronger clean-up. Set LV_HI = 255 and LV_LO = 0 to switch off.
  const HI_ANNOTATIONS = true;           // set false if the watermark is a PDF annotation
  const DETECT_YELLOW = true;            // PDFs that mark the correct option with a light-yellow background: read the answer from it AND remove the yellow from that option's image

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

  // text lines of a page: [{text, y (canvas px, baseline), h (font px)}]. Giant watermark text (> 30 pt) is ignored.
  function textLines(items, vp, tol) {
    tol = tol || 4;
    const rows = [], sc = vp.scale || 1;
    items.forEach(it => {
      if (!it.str) return;
      if (it.height && it.height > 30) return;
      const p = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      let r = rows.find(z => Math.abs(z.y - p[1]) < tol);
      if (!it.str.trim()) { if (r) r.parts.push({ x: p[0], s: it.str }); return; }   // a lone space only joins a row that already has text
      if (!r) { r = { y: p[1], h: 0, parts: [] }; rows.push(r); }
      r.h = Math.max(r.h, (it.height || 0) * sc);
      r.parts.push({ x: p[0], s: it.str });
    });
    return rows.map(r => ({ y: r.y, h: r.h, text: r.parts.sort((a, b) => a.x - b.x).map(z => z.s).join('') })).sort((a, b) => a.y - b.y);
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
  function yellowShare(A, x0, y0, x1, y1) {
    let g = 0, t = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const k = (y * A.w + x) * 4, r = A.d[k], gr = A.d[k + 1], b = A.d[k + 2]; t++;
      if (r > 200 && gr > 190 && r - b > 25 && Math.abs(r - gr) < 40) g++;
    }
    return t ? g / t : 0;
  }
  function greenShare(A, x0, y0, x1, y1) {
    let g = 0, t = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const k = (y * A.w + x) * 4, r = A.d[k], gr = A.d[k + 1], b = A.d[k + 2]; t++;
      if (gr > 90 && r < 90 && b < 90 && gr - r > 50) g++;
    }
    return t ? g / t : 0;
  }

  // watermark clean-up: levels curve. Light/mid grey background -> white, dark text -> darker.
  // o.untint: 'yellow'  = sheet PDFs with a yellow highlight: yellowish pixels -> grey/white
  //           'any'     = card PDFs (green highlight): every coloured pixel -> grey, near-white -> pure white
  // o.lo / o.hi override the levels for this crop
  function whiten(ctx, w, h, o) {
    o = o || {};
    const lo = o.lo != null ? o.lo : LV_LO, hiL = o.hi != null ? o.hi : LV_HI, off = lo <= 0 && hiL >= 255;
    if (!o.untint && off) return;
    const im = ctx.getImageData(0, 0, w, h), d = im.data, k = 255 / (hiL - lo);
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (o.untint === 'yellow') {
        if (r - b > 8 && g - b > 8) { const y = (r * 0.3 + g * 0.59 + b * 0.11) | 0, v = y > 200 ? 255 : y; r = g = b = v; }
      } else if (o.untint === 'any') {
        if (Math.max(r, g, b) - Math.min(r, g, b) > 18) { const y = (r * 0.3 + g * 0.59 + b * 0.11) | 0; r = g = b = y; }
        if (r * 0.3 + g * 0.59 + b * 0.11 > 215) r = g = b = 255;
      }
      if (!off) {
        r = (r - lo) * k; g = (g - lo) * k; b = (b - lo) * k;
        r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b;
      }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    ctx.putImageData(im, 0, 0);
  }

  // x0..y1 are in detection-canvas pixels (SCALE); the crop is cut from the hi-res canvas
  // o.corners = paint the 4 rounded-box corners white; o.wipeX = paint everything right of this x white (removes the tick icon)
  async function crop(hi, x0, y0, x1, y1, o) {
    o = o || {};
    const sx = Math.max(0, Math.round(x0 * K)), sy = Math.max(0, Math.round(y0 * K));
    const sw = Math.max(1, Math.min(hi.width, Math.round(x1 * K)) - sx), sh = Math.max(1, Math.min(hi.height, Math.round(y1 * K)) - sy);
    const c = document.createElement('canvas'); c.width = sw; c.height = sh;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(hi, sx, sy, sw, sh, 0, 0, sw, sh);
    cx.fillStyle = '#fff';
    if (o.corners) { const cs = Math.round(8 * K); [[0, 0], [sw - cs, 0], [0, sh - cs], [sw - cs, sh - cs]].forEach(q => cx.fillRect(q[0], q[1], cs, cs)); }
    if (o.wipeX != null) { const wx = Math.max(0, Math.round(o.wipeX * K) - sx); cx.fillRect(wx, 0, sw - wx, sh); }
    whiten(cx, sw, sh, o);
    const b = await toBlob(c, FMT, QUAL);
    c.width = c.height = 0;
    return { blob: b, w: sw, h: sh };
  }

  async function renderHi(page) {
    const vp = page.getViewport({ scale: HI_SCALE });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: HI_ANNOTATIONS ? 1 : 0 }).promise;
    return c;
  }

  // parse pages from..to (1-based, inclusive) of an open pdf.js document. onProgress(done, total)
  async function parseRange(pdf, from, to, onProgress) {
    const warnings = [], qs = {}, parts = [], total = to - from + 1;
    let cur = null, curPart = null, webpOk = true;
    for (let p = from; p <= to; p++) {
      const page = await pdf.getPage(p), vp = page.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas'); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport: vp }).promise;
      const tl = textLines((await page.getTextContent()).items, vp);
      const A = analysePage(canvas);
      if (A.lines.length < 2) { page.cleanup(); canvas.width = canvas.height = 0; onProgress && onProgress(p - from + 1, total); continue; }
      let hi = null; const getHi = async () => hi || (hi = await renderHi(page));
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
          cur.stem = await crop(await getHi(), div + 3, row.g0, R - 2, row.g1);
          if (cur.stem.blob && cur.stem.blob.type !== FMT) webpOk = false;
          continue;
        }
        if (cur && cur.opts.length < 4 && row.ink) {
          const i = cur.opts.length, gs = greenShare(A, L + 4, row.g0 + 2, div - 3, row.g1 - 1);
          const yel = DETECT_YELLOW && yellowShare(A, div + 4, row.g0 + 2, R - 4, row.g1 - 1) > .3;
          if (gs > .35 || yel) { if (cur.ans >= 0) warnings.push('Q' + cur.n + ' has two highlighted options'); cur.ans = i; }
          cur.opts.push(await crop(await getHi(), div + 3, row.g0, R - 2, row.g1, { untint: yel ? 'yellow' : false }));
        }
      }
      if (hi) hi.width = hi.height = 0;
      canvas.width = canvas.height = 0; page.cleanup();
      onProgress && onProgress(p - from + 1, total);
    }
    const list = Object.keys(qs).map(Number).sort((a, b) => a - b).map(n => qs[n]);
    list.forEach(q => { if (q.opts.length < 4) warnings.push('Q' + q.n + ' has ' + q.opts.length + ' options'); if (q.ans < 0) warnings.push('Q' + q.n + ': green answer not found'); });
    // part ranges
    parts.sort((a, b) => a.first - b.first);
    parts.forEach((pr, i) => { pr.from = pr.first; pr.to = i + 1 < parts.length ? parts[i + 1].first - 1 : (list.length ? list[list.length - 1].n : pr.first); });
    if (!webpOk) warnings.push('This browser cannot create WebP images. Use Chrome or Edge.');
    return { title: '', questions: list, parts, warnings };
  }

  // ================= "card" PDFs (typed paper: rounded question cards, correct option highlighted green with a tick) =================
  const CARD_LV = { lo: 70, hi: 232 };
  const Q_HEAD = /^Q\s*(\d{1,3})(?!\d)/;

  // "Q" and its number can come out as two separate rows (Hindi pages)
  function mergeQ(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], n = rows[i + 1];
      if (r.text === 'Q' && n && Math.abs(n.y - r.y) < 20 && /^\d/.test(n.text)) { out.push({ y: n.y, h: Math.max(r.h, n.h), text: 'Q' + n.text }); i++; } else out.push(r);
    }
    return out;
  }

  // x of the inner left / right border of the option boxes (columns that stay dark over 9 rows)
  function findBorders(A, y) {
    const W = A.w, H = A.h;
    const cols = (a, b) => {
      const hit = [];
      for (let x = Math.floor(a); x <= Math.floor(b); x++) {
        let n = 0;
        for (let dy = -4; dy <= 4; dy++) { const yy = y + dy; if (yy >= 0 && yy < H && A.luma[yy * W + x] < 236) n++; }
        if (n >= 8) hit.push(x);
      }
      return hit;
    };
    const L = cols(W * .044, W * .058), R = cols(W * .945, W * .960), mid = a => a.reduce((s, v) => s + v, 0) / a.length;
    return { xl: L.length ? Math.round(mid(L)) : Math.round(W * .051), xr: R.length ? Math.round(mid(R)) : Math.round(W * .9496), ok: !!(L.length && R.length) };
  }
  // vertical extent of the option box that contains the label baseline y (scan the blank padding column just inside the left border)
  function findBox(A, y, xl) {
    const W = A.w, H = A.h, x = xl + 7, y0 = Math.max(0, Math.min(H - 1, Math.round(y - 3)));
    let top = -1, bot = -1;
    for (let yy = y0; yy > Math.max(0, y0 - 140); yy--) if (A.luma[yy * W + x] < 236) { top = yy; break; }
    for (let yy = y0; yy < Math.min(H, y0 + 400); yy++) if (A.luma[yy * W + x] < 236) { bot = yy; break; }
    return top >= 0 && bot > top ? { top, bot } : null;
  }
  // first y below the "Q1 Section name" header text (skips the header's own descenders)
  function stemTopY(A, hy, x0, x1) {
    const ink = yy => { for (let x = x0; x < x1; x += 2) if (A.luma[yy * A.w + x] < 200) return true; return false; };
    let y = Math.round(hy), k = 0;
    while (k < 14 && y < A.h - 1 && ink(y)) { y++; k++; }
    return y + 2;
  }
  // last A,B,C,D chain of option-label rows: labs = [{L:'A', j:rowIndex}, ...]
  function findChain(labs) {
    for (let a = labs.length - 1; a >= 0; a--) {
      if (labs[a].L !== 'A') continue;
      const out = [labs[a].j]; let want = 'B';
      for (let i = a + 1; i < labs.length && want; i++) if (labs[i].L === want) { out.push(labs[i].j); want = want === 'B' ? 'C' : want === 'C' ? 'D' : ''; }
      if (out.length === 4) return out;
    }
    return null;
  }
  // fallback when the tick is not real text: strongly green pixels at the right end of the option box
  function tickByColor(A, xr, b) {
    let n = 0;
    for (let y = b.top + 4; y < b.bot - 3; y += 2) for (let x = xr - 60; x < xr - 6; x += 2) {
      const k = (y * A.w + x) * 4, r = A.d[k], g = A.d[k + 1], bl = A.d[k + 2];
      if (g > 110 && r < 90 && bl < 130 && g - r > 50) n++;
    }
    return n >= 12;
  }
  // "AnswerKey1B2A3C..." -> {1:1, 2:0, 3:2, ...}
  function keyFromText(t) {
    const out = {}, s = String(t || '').replace(/\s+/g, '').replace(/^.*?answerkey/i, ''), re = /(\d{1,3})([A-D])/g;
    let m; while ((m = re.exec(s))) out[+m[1]] = 'ABCD'.indexOf(m[2]);
    return out;
  }

  async function parseCards(pdf, from, to, onProgress) {
    const warnings = [], qs = {}, keys = [], total = to - from + 1;
    let webpOk = true;
    for (let p = from; p <= to; p++) {
      const page = await pdf.getPage(p), vp = page.getViewport({ scale: SCALE });
      const items = (await page.getTextContent()).items, rows = mergeQ(textLines(items, vp, 7));
      const flat = rows.map(r => r.text).join('').replace(/\s+/g, '');
      if (/answerkey/i.test(flat) && /\d+[A-D]\d+[A-D]/.test(flat)) keys.push(flat);
      const heads = []; rows.forEach((r, i) => { if (Q_HEAD.test(r.text)) heads.push(i); });
      if (!heads.length) { page.cleanup(); onProgress && onProgress(p - from + 1, total); continue; }
      const ticks = items.filter(it => /[\u2713\u2714]/.test(it.str || '')).map(it => vp.convertToViewportPoint(it.transform[4], it.transform[5])[1]);
      const canvas = document.createElement('canvas'); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport: vp }).promise;
      const A = analysePage(canvas);
      let hi = null; const getHi = async () => hi || (hi = await renderHi(page));
      let B = null;
      for (let hn = 0; hn < heads.length; hn++) {
        const hr = heads[hn], end = hn + 1 < heads.length ? heads[hn + 1] : rows.length, head = rows[hr];
        const n = +Q_HEAD.exec(head.text)[1], sec = head.text.replace(/^Q\s*\d+\s*/, '').replace(/\s+/g, ' ').trim();
        const labs = []; for (let j = hr + 1; j < end; j++) { const m = /^([A-D])\./.exec(rows[j].text); if (m) labs.push({ L: m[1], j }); }
        const chain = findChain(labs);
        if (!chain) { warnings.push('Q' + n + ': options A-D not found'); continue; }
        if (!B) B = findBorders(A, Math.round(rows[chain[0]].y - 3));
        const boxes = chain.map(j => findBox(A, rows[j].y, B.xl));
        if (boxes.some(b => !b)) { warnings.push('Q' + n + ': option boxes not found'); continue; }
        if (qs[n]) warnings.push('Q' + n + ' found twice');
        const cur = qs[n] = { n, sec, opts: [], ans: -1, part: '' };
        const sTop = stemTopY(A, head.y, B.xl + 10, B.xr - 10);
        cur.stem = await crop(await getHi(), B.xl - 3, sTop, B.xr + 3, boxes[0].top - 3, CARD_LV);
        if (cur.stem.blob && cur.stem.blob.type !== FMT) webpOk = false;
        let ans = boxes.findIndex(b => ticks.some(t => t > b.top && t < b.bot));
        if (ans < 0) ans = boxes.findIndex(b => tickByColor(A, B.xr, b));
        cur.ans = ans;
        for (let k = 0; k < 4; k++) {
          const b = boxes[k];
          cur.opts.push(await crop(await getHi(), B.xl + 3, b.top + 2, B.xr - 3, b.bot - 2, { untint: 'any', corners: true, wipeX: k === ans ? B.xr - 50 : null, lo: CARD_LV.lo, hi: CARD_LV.hi }));
        }
      }
      if (hi) hi.width = hi.height = 0;
      canvas.width = canvas.height = 0; page.cleanup();
      onProgress && onProgress(p - from + 1, total);
    }
    const list = Object.keys(qs).map(Number).sort((a, b) => a - b).map(n => qs[n]);
    // answer key page (text) = second opinion on the highlighted option
    const key = keys.length ? keyFromText(keys[keys.length - 1]) : {};
    if (!Object.keys(key).length) warnings.push('Answer key page not found: answers come from the highlighted option only');
    list.forEach(q => {
      const k = key[q.n];
      if (k != null) { if (q.ans < 0) q.ans = k; else if (q.ans !== k) warnings.push('Q' + q.n + ': highlighted option is ' + 'ABCD'[q.ans] + ' but the answer key says ' + 'ABCD'[k]); }
      if (q.opts.length < 4) warnings.push('Q' + q.n + ' has ' + q.opts.length + ' options');
      if (q.ans < 0) warnings.push('Q' + q.n + ': answer not found');
    });
    const parts = []; let last = null;
    list.forEach(q => { if (q.sec && q.sec !== last) { parts.push({ code: String(parts.length + 1), name: q.sec, first: q.n }); last = q.sec; } });
    parts.forEach((pr, i) => { pr.from = pr.first; pr.to = i + 1 < parts.length ? parts[i + 1].first - 1 : (list.length ? list[list.length - 1].n : pr.first); });
    if (!webpOk) warnings.push('This browser cannot create WebP images. Use Chrome or Edge.');
    return { title: '', questions: list, parts, warnings };
  }

  // which layout is this PDF? 'sheet' = candidate response sheet (Q.No tables), 'cards' = typed paper with rounded question cards
  async function detectFormat(pdf) {
    for (let p = 1; p <= Math.min(pdf.numPages, 6); p++) {
      const page = await pdf.getPage(p), vp = page.getViewport({ scale: SCALE });
      const rows = mergeQ(textLines((await page.getTextContent()).items, vp, 7));
      page.cleanup();
      if (rows.some(r => /Q\.?\s*No\s*:?\s*\d+/i.test(r.text))) return 'sheet';
      if (rows.some(r => Q_HEAD.test(r.text)) && rows.some(r => /^[A-D]\./.test(r.text))) return 'cards';
    }
    return 'sheet';
  }
  async function parseAuto(pdf, from, to, fmt, onProgress) {
    fmt = fmt || await detectFormat(pdf);
    return fmt === 'cards' ? parseCards(pdf, from, to, onProgress) : parseRange(pdf, from, to, onProgress);
  }

  // single-paper entry (buf = ArrayBuffer of one paper)
  async function parse(buf, onProgress) {
    await ensurePdfJs();
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    let title = '';
    try { const m = await pdf.getMetadata(); title = (m.info && m.info.Title) || ''; } catch (e) { }
    const r = await parseAuto(pdf, 1, pdf.numPages, null, onProgress);
    r.title = title;
    try { pdf.destroy(); } catch (e) { }
    return r;
  }

  // ---------- compilation support ----------
  async function openPdf(file) {
    await ensurePdfJs();
    return window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  }

  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MONRE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)';
  function dateIn(t) {
    let m = /(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(20\d{2})/.exec(t);
    if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) return { d: +m[1], m: +m[2], y: +m[3] };
    m = /(20\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})/.exec(t);
    if (m && +m[2] >= 1 && +m[2] <= 12) return { d: +m[3], m: +m[2], y: +m[1] };
    m = new RegExp('(\\d{1,2})\\s*(?:st|nd|rd|th)?[\\s,.\\-]*' + MONRE + '[a-z]*[\\s,.\\-]*(20\\d{2})', 'i').exec(t);
    if (m) return { d: +m[1], m: MON.indexOf(m[2].toLowerCase()) + 1, y: +m[3] };
    m = new RegExp(MONRE + '[a-z]*\\.?\\s*(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s*,?\\s*(20\\d{2})', 'i').exec(t);
    if (m) return { d: +m[2], m: MON.indexOf(m[1].toLowerCase()) + 1, y: +m[3] };
    return null;
  }
  function findDate(t) {
    t = String(t || '');
    const kw = /(?:exam(?:ination)?\s*date|date\s*of\s*(?:the\s*)?exam(?:ination)?|test\s*date)\s*[:\-]?\s*([^\n]{0,40})/i.exec(t);
    return (kw && dateIn(kw[1])) || dateIn(t);
  }
  const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5 };
  function findShift(t) {
    t = String(t || '');
    let m = /shift\s*(?:no\.?)?\s*[-:]?\s*(\d{1,2}|IV|III|II|I|V)\b/i.exec(t);
    if (!m) m = /\b(\d{1,2})\s*(?:st|nd|rd|th)\s*shift/i.exec(t);
    if (!m) return 0;
    const v = m[1].toUpperCase(); return ROMAN[v] || +v || 0;
  }
  function findTime(t) {
    const m = /(\d{1,2})\s*[:.]\s*(\d{2})\s*(AM|PM)/i.exec(String(t || ''));
    return m ? String(+m[1]).padStart(2, '0') + ':' + m[2] + ' ' + m[3].toUpperCase() : '';
  }
  function timeMin(t) {
    const m = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(String(t || '')); if (!m) return 0;
    return ((+m[1] % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + +m[2];
  }
  // exam name from the cover page: "SSC CGL 2026" + "...Tier-I"
  function findExam(cover) {
    const lines = String(cover || '').split('\n').map(x => x.trim()).filter(Boolean), first = lines[0] || '';
    const tier = /Tier[-\s]?(I{1,3}|\d)/i.exec(lines.slice(0, 4).join(' '));
    if (!first || first.length > 60 || /\d{1,2}\s*[\/\-.]\s*\d/.test(first)) return '';
    return (first + (tier ? ' Tier-' + tier[1].toUpperCase() : '')).trim();
  }
  const dkey = d => d ? d.y * 10000 + d.m * 100 + d.d : 0;

  // pages: [{p, qnos:[...]}] -> papers [{firstQ, lastQ, nq, start, end}]. A new paper starts where question numbering restarts.
  function splitPapers(pages) {
    const papers = []; let cur = null, prevMax = 0;
    pages.forEach(pg => {
      if (!pg.qnos.length) return;
      const mn = Math.min.apply(null, pg.qnos), mx = Math.max.apply(null, pg.qnos);
      if (!cur || mn < prevMax) { cur = { firstQ: pg.p, lastQ: pg.p, nq: 0 }; papers.push(cur); }
      cur.lastQ = pg.p; cur.nq = Math.max(cur.nq, mx); prevMax = mx;
    });
    papers.forEach((pp, i) => { pp.start = i ? papers[i - 1].lastQ + 1 : 1; pp.end = pp.lastQ; });
    return papers;
  }

  async function outlineTitles(pdf) {
    const out = [];
    try {
      const ol = await pdf.getOutline(); if (!ol) return out;
      const walk = async (items, depth) => {
        for (const it of items) {
          try {
            let dest = it.dest; if (typeof dest === 'string') dest = await pdf.getDestination(dest);
            if (dest && dest[0] != null) { const idx = typeof dest[0] === 'object' ? await pdf.getPageIndex(dest[0]) : dest[0]; out.push({ page: idx + 1, title: String(it.title || ''), depth }); }
          } catch (e) { }
          if (it.items && it.items.length && depth < 1) await walk(it.items, depth + 1);
        }
      };
      await walk(ol, 0);
    } catch (e) { }
    return out;
  }

  // quick text-only pass over the whole compilation: finds every paper and its date / time / shift
  async function scan(pdf, onProgress) {
    const fmt = await detectFormat(pdf), pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p), vp = page.getViewport({ scale: SCALE });
      const items = (await page.getTextContent()).items;
      const tl = fmt === 'cards' ? mergeQ(textLines(items, vp, 7)) : textLines(items, vp);
      const qnos = [];
      tl.forEach(t => { const m = fmt === 'cards' ? Q_HEAD.exec(t.text) : /Q\.?\s*No\s*:?\s*(\d+)/i.exec(t.text); if (m) qnos.push(+m[1]); });
      pages.push({ p, qnos, text: tl.map(t => t.text).join('\n').slice(0, 4000) });
      page.cleanup();
      onProgress && onProgress(p, pdf.numPages);
    }
    const papers = splitPapers(pages);
    const ol = await outlineTitles(pdf), d0 = ol.filter(o => o.depth === 0);
    const useOl = d0.length >= papers.length * .8 && d0.length <= papers.length * 1.3;
    papers.forEach(pp => {
      pp.fmt = fmt;
      const a = Math.max(pp.start, pp.firstQ - 2), b = Math.min(pp.end, pp.firstQ + 1);
      const txt = pages.filter(g => g.p >= a && g.p <= b).map(g => g.text).join('\n');
      const cover = pages.filter(g => g.p >= pp.start && g.p <= pp.firstQ && /About this Paper/i.test(g.text)).map(g => g.text)[0] || '';
      pp.date = findDate(txt); pp.shift = findShift(txt); pp.time = findTime(txt); pp.exam = findExam(cover);
      const hit = useOl ? d0.filter(o => o.page >= pp.start && o.page <= pp.firstQ).pop() : null;
      pp.outline = hit ? hit.title.trim() : '';
    });
    // no "Shift n" printed: number the shifts of each day by start time
    const byDay = {};
    papers.forEach(pp => { if (pp.date && pp.time && !pp.shift) (byDay[dkey(pp.date)] = byDay[dkey(pp.date)] || []).push(pp); });
    Object.keys(byDay).forEach(k => {
      const ts = Array.from(new Set(byDay[k].map(pp => timeMin(pp.time)))).sort((x, y) => x - y);
      byDay[k].forEach(pp => { pp.shift = ts.indexOf(timeMin(pp.time)) + 1; });
    });
    papers.forEach(pp => { pp.key = pp.date && (pp.time || pp.shift) ? dkey(pp.date) + '|' + (pp.time ? timeMin(pp.time) : pp.shift) : ''; });
    return papers;
  }

  window.PaperCore = { parse, parseRange, parseCards, parseAuto, detectFormat, openPdf, scan, FMT, _t: { findDate, findShift, findTime, timeMin, findExam, splitPapers, findBorders, findBox, stemTopY, findChain, keyFromText, mergeQ } };
})();
// ================= Admin UI: tests from a paper PDF =================
(function () {
  const $ = id => document.getElementById(id);
  const main = $('main'); if (!main) return;
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BUCKET = 'question-images', L4 = ['A', 'B', 'C', 'D'];
  let S = null;   // { en, hi, parts, slug }
  let noParts = false, noSecCfg = false;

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
    const L4s = L4;
    const keyRows = qs.map(q => '<div class="trow" style="align-items:center;gap:8px"><b style="width:34px">' + q.n + '</b>' +
      '<img src="' + URL.createObjectURL(q.stem.blob) + '" alt="" loading="lazy" style="max-height:64px;max-width:48%;object-fit:contain;border:1px solid var(--line);border-radius:6px;background:#fff">' +
      '<span>' + L4s.map((l, j) => '<label style="margin-right:8px;white-space:nowrap"><input type="radio" name="pp-k' + q.n + '" value="' + j + '"' + (q.ans === j ? ' checked' : '') + ' style="width:auto"> ' + l + '</label>').join('') + '</span></div>').join('');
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

  // uploads every cropped image of one paper (English + optional Hindi) under packs/<slug>/
  async function uploadPack(en, hi, slug, say) {
    const jobs = [];
    const add = (qs, lang) => qs.forEach(q => {
      jobs.push([q.n + 's-' + lang + '.webp', q.stem.blob]);
      q.opts.forEach((o, j) => jobs.push([q.n + 'abcd'[j] + '-' + lang + '.webp', o.blob]));
    });
    add(en.questions, 'en'); if (hi) add(hi.questions, 'hi');
    let done = 0, next = 0, failed = null;
    const worker = async () => {
      while (!failed) {
        const i = next++; if (i >= jobs.length) return;
        const [name, blob] = jobs[i];
        let ok = false, err = null;
        for (let a = 0; a < 3 && !ok; a++) {
          const r = await sb.storage.from(BUCKET).upload('packs/' + slug + '/' + name, blob, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
          if (r.error) err = r.error; else ok = true;
        }
        if (!ok) { failed = err; return; }
        done++; if (done % 10 === 0 || done === jobs.length) say('Uploading images ' + done + ' / ' + jobs.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker(), worker(), worker()]);
    if (failed) throw new Error('Image upload failed: ' + (failed.message || failed));
  }
  const uploadAll = () => uploadPack(S.en, S.hi, S.slug, st);

  // The student page locks sections one by one from tests.sec_cfg = [{name, mins, n}] (n = questions in that section)
  function secCfg(pp, total) {
    if (!pp || pp.length < 2) return null;
    const cfg = pp.map((p, i) => ({ name: p.name, mins: p.min, n: (i + 1 < pp.length ? pp[i + 1].from : total + 1) - (i ? p.from : 1) }));
    return cfg.every(c => c.n > 0) ? cfg : null;
  }

  async function insertTest(row) {
    const cur = { ...row };
    for (let k = 0; k < 3; k++) {
      const r = await sb.from('tests').insert(cur).select('id').single();
      if (!r.error) return r.data.id;
      const m = /sec_cfg|parts/i.exec(r.error.message || ''), col = m && m[0].toLowerCase();
      if (!col || !(col in cur)) throw new Error(r.error.message);
      delete cur[col]; if (col === 'parts') noParts = true; else noSecCfg = true;
    }
    throw new Error('Could not create the test');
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
        if (t.kind === 'full') { row.parts = t.parts; const sc = secCfg(t.parts, qs.length); if (sc) row.sec_cfg = sc; }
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
        (noParts ? '<br><br>⚠ The full test was created without the section timings because the database has no <code>parts</code> column yet. Run <code>paper_setup.sql</code> in Supabase and create the full test again.' : '') + (noSecCfg ? '<br><br>⚠ Section locking is OFF because the <code>tests</code> table has no <code>sec_cfg</code> column.' : '') + '</div>';
      if (typeof loadTests === 'function') loadTests();
    } catch (e) { st(''); alert('Stopped: ' + (e.message || e)); }
    $('pp-go').disabled = false;
  }

  // ================= BULK: whole compilation PDFs =================
  const B = { enPdf: null, hiPdf: null, rows: [], hiCount: 0, stop: false, running: false, slug: '' };
  const pad2 = n => String(n).padStart(2, '0');
  const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDate = d => d ? pad2(d.d) + ' ' + MONS[d.m - 1] + ' ' + d.y : '';
  const dkey = d => d ? d.y * 10000 + d.m * 100 + d.d : 0;

  box.insertAdjacentHTML('beforeend',
    '<hr style="margin:20px 0;border:0;border-top:1px solid var(--line)">' +
    '<h3>📚 Bulk: all shifts from compilation PDFs</h3>' +
    '<p style="font-size:13px;color:var(--muted);margin:4px 0 10px">Upload <b>one English</b> compilation PDF (and <b>one Hindi</b> compilation PDF). Papers are split automatically wherever question numbering restarts, date and shift are read from the pages, and a test is created for every shift.</p>' +
    '<div class="row"><label style="flex:1;min-width:220px">English compilation PDF<br><input type="file" id="bk-en" accept="application/pdf"></label>' +
    '<label style="flex:1;min-width:220px">Hindi compilation PDF (optional)<br><input type="file" id="bk-hi" accept="application/pdf"></label></div>' +
    '<div class="row"><button class="btn-s" id="bk-scan" type="button">Scan PDFs</button><span id="bk-msg" style="font-size:13px"></span></div>' +
    '<div id="bk-work" style="display:none"></div>');

  const bmsg = t => { $('bk-msg').textContent = t; };
  const bst = (i, t) => { const e = $('bk-s' + i); if (e) e.textContent = t; };
  const blog = (html, bad) => { const o = $('bk-out'); if (!o) return; const d = document.createElement('div'); d.style.cssText = 'margin:3px 0;font-size:13px' + (bad ? ';color:#dc2626' : ''); d.innerHTML = html; o.appendChild(d); };
  const killPdf = p => { try { p && p.destroy(); } catch (e) { } };

  function pairHindi(enP, hiP) {
    if (!hiP.length) return enP.map(() => null);
    if (enP.length === hiP.length) return hiP.slice();
    const map = new Map(hiP.filter(h => h.key).map(h => [h.key, h]));
    return enP.map(e => (e.key && map.get(e.key)) || null);
  }
  const autoTitle = (r, i, prefix) => {
    if (!prefix && r.outline) return r.outline;
    const bits = [prefix || r.exam, fmtDate(r.date), r.time || (r.shift ? 'Shift ' + r.shift : '')].filter(Boolean);
    if (!fmtDate(r.date) && !r.shift && !r.time) bits.push('Paper ' + (i + 1));
    return bits.join(' ');
  };

  $('bk-scan').onclick = async () => {
    const fe = $('bk-en').files[0], fh = $('bk-hi').files[0];
    if (!fe) return alert('Choose the English compilation PDF first');
    if (B.running) return;
    $('bk-scan').disabled = true; $('bk-work').style.display = 'none';
    try {
      killPdf(B.enPdf); killPdf(B.hiPdf); B.enPdf = B.hiPdf = null;
      bmsg('Opening English PDF (big files take a minute)...');
      B.enPdf = await PaperCore.openPdf(fe);
      const en = await PaperCore.scan(B.enPdf, (d, t) => bmsg('English: scanning page ' + d + ' / ' + t));
      let hi = [];
      if (fh) {
        bmsg('Opening Hindi PDF...');
        B.hiPdf = await PaperCore.openPdf(fh);
        hi = await PaperCore.scan(B.hiPdf, (d, t) => bmsg('Hindi: scanning page ' + d + ' / ' + t));
      }
      if (!en.length) throw new Error('No questions found. Is this the response-sheet style PDF?');
      const pair = pairHindi(en, hi);
      B.hiCount = hi.length;
      B.rows = en.map((e, i) => ({ ...e, hi: pair[i], dirty: false, done: false }));
      if (B.rows.every(r => r.date)) B.rows.sort((a, b) => (dkey(a.date) - dkey(b.date)) || ((a.shift || 0) - (b.shift || 0)) || (a.start - b.start));
      B.slug = 'bulk-' + Date.now().toString(36);
      bmsg('✅ ' + en.length + ' papers found' + (fh ? ' · Hindi: ' + hi.length + ' papers' : ''));
      renderBulk();
    } catch (e) { bmsg(''); alert('Could not read the PDFs: ' + (e.message || e)); }
    $('bk-scan').disabled = false;
  };

  function renderBulk() {
    const rows = B.rows, fo = folderOpts(), hasHiPdf = !!B.hiPdf;
    const warn = [];
    if (hasHiPdf && B.hiCount !== rows.length) warn.push('English has ' + rows.length + ' papers but Hindi has ' + B.hiCount + '. Hindi is attached only where date and shift match.');
    const noDate = rows.filter(r => !r.date).length, noShift = rows.filter(r => !r.shift && !r.time).length;
    if (noDate) warn.push(noDate + ' paper(s) have no date detected. Check the titles below.');
    if (noShift) warn.push(noShift + ' paper(s) have no shift detected. Check the titles below.');
    const noHi = hasHiPdf ? rows.filter(r => !r.hi).length : 0;
    if (noHi) warn.push(noHi + ' paper(s) have no Hindi match, they will be created English only.');
    const list = rows.map((r, i) =>
      '<div class="trow" style="align-items:center;gap:8px;flex-wrap:wrap">' +
      '<label style="white-space:nowrap"><input type="checkbox" class="bk-on" id="bk-on' + i + '" checked style="width:auto"> <b>' + (i + 1) + '</b></label>' +
      '<input type="text" id="bk-t' + i + '" value="' + E(autoTitle(r, i, '')) + '" style="flex:1;min-width:220px;width:auto">' +
      '<small style="color:var(--muted)">pp. ' + r.start + '–' + r.end + ' · Q' + r.nq + ' · ' + (fmtDate(r.date) || 'date ?') + ' · ' + ((r.shift ? 'Shift ' + r.shift : '') + (r.time ? ' ' + r.time : '') || 'shift ?') + (hasHiPdf ? ' · Hindi ' + (r.hi ? '✓' : '✗') : '') + '</small>' +
      '<span id="bk-s' + i + '" style="font-size:12px"></span></div>').join('');
    $('bk-work').innerHTML =
      (warn.length ? '<div style="background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.5);border-radius:10px;padding:10px;margin:10px 0;font-size:13px"><b>Please check:</b><br>' + warn.map(E).join('<br>') + '</div>' : '') +
      '<h4 style="margin:14px 0 6px">Settings</h4>' +
      '<div class="row"><input type="text" id="bk-prefix" placeholder="Exam name added before date/shift, e.g. SSC CGL 2024 Tier 1 (optional)"></div>' +
      '<div class="row"><label>Correct (+) <input type="number" id="bk-pos" value="2" step="0.25" style="width:80px"></label><label>Wrong (−) <input type="number" id="bk-neg" value="0.5" step="0.25" min="0" style="width:80px"></label>' +
      '<label><input type="checkbox" id="bk-free" style="width:auto"> Free</label><label><input type="checkbox" id="bk-pub" style="width:auto"> Publish</label></div>' +
      '<div class="trow" style="align-items:center;gap:8px"><label style="white-space:nowrap"><input type="checkbox" id="bk-full" checked style="width:auto"> Full test for every shift</label><select id="bk-ff" style="width:auto">' + fo + '</select></div>' +
      '<div class="trow" style="align-items:center;gap:8px"><label style="white-space:nowrap"><input type="checkbox" id="bk-sec" style="width:auto"> Also sectional tests (per part)</label><select id="bk-sf" style="width:auto">' + fo + '</select></div>' +
      '<h4 style="margin:14px 0 6px">Papers <label style="font-weight:400;font-size:13px;margin-left:8px"><input type="checkbox" id="bk-all" checked style="width:auto"> all</label></h4>' +
      '<div style="max-height:420px;overflow:auto">' + list + '</div>' +
      '<div class="row" style="margin-top:14px"><button class="btn-s" id="bk-go" type="button">Create tests for selected papers</button><button class="btn-s" id="bk-stop" type="button" disabled>Stop</button><span id="bk-st" style="font-size:13px"></span></div>' +
      '<div id="bk-out" style="margin-top:10px"></div>';
    $('bk-work').style.display = '';
    rows.forEach((r, i) => { $('bk-t' + i).oninput = () => { r.dirty = true; }; });
    $('bk-prefix').oninput = () => { const p = $('bk-prefix').value.trim(); rows.forEach((r, i) => { if (!r.dirty) $('bk-t' + i).value = autoTitle(r, i, p); }); };
    $('bk-all').onchange = () => { document.querySelectorAll('.bk-on').forEach(c => { c.checked = $('bk-all').checked; }); };
    $('bk-stop').onclick = () => { B.stop = true; $('bk-st').textContent = 'Stopping after the current paper...'; };
    $('bk-go').onclick = runBulk;
  }

  async function titleExists(title) {
    try { const r = await sb.from('tests').select('id').eq('title', title).limit(1); return !!(r.data && r.data.length); } catch (e) { return false; }
  }

  async function runBulk() {
    if (B.running) return;
    const o = {
      pos: +$('bk-pos').value, neg: Math.abs(+$('bk-neg').value || 0), free: $('bk-free').checked, published: $('bk-pub').checked,
      doFull: $('bk-full').checked, doSec: $('bk-sec').checked, ff: $('bk-ff').value, sf: $('bk-sf').value
    };
    if (!o.doFull && !o.doSec) return alert('Tick at least one kind of test');
    if (secs.length && ((o.doFull && !o.ff) || (o.doSec && !o.sf))) return alert('Choose the folder first');
    const idxs = B.rows.map((r, i) => i).filter(i => $('bk-on' + i).checked && !B.rows[i].done);
    if (!idxs.length) return alert('Nothing selected (or already created)');
    if (!confirm('Create tests for ' + idxs.length + ' paper(s) (' + (o.published ? 'published' : 'not published yet') + ')?\n\nKeep this tab open until it finishes. Papers whose title already exists are skipped.')) return;
    B.running = true; B.stop = false; $('bk-go').disabled = true; $('bk-stop').disabled = false; $('bk-scan').disabled = true; $('bk-out').innerHTML = '';
    let wl = null; try { wl = await navigator.wakeLock.request('screen'); } catch (e) { }
    let ok = 0, bad = 0, skipped = 0, k = 0;
    for (const i of idxs) {
      if (B.stop) break;
      k++; $('bk-st').textContent = 'Paper ' + k + ' of ' + idxs.length;
      try {
        const res = await bulkOne(i, o);
        if (res === 'skip') { skipped++; B.rows[i].done = true; bst(i, '⏭ already exists'); }
        else { ok++; B.rows[i].done = true; bst(i, '✅ done'); }
      } catch (e) { bad++; bst(i, '❌ ' + (e.message || e)); blog('<b>#' + (i + 1) + '</b> failed: ' + E(e.message || e), true); }
    }
    try { wl && wl.release(); } catch (e) { }
    B.running = false; $('bk-go').disabled = false; $('bk-stop').disabled = true; $('bk-scan').disabled = false;
    $('bk-st').textContent = '';
    blog('<div style="background:rgba(22,163,74,.1);border:1px solid rgba(22,163,74,.5);border-radius:10px;padding:10px"><b>' + (B.stop ? '⏹ Stopped' : '✅ Finished') + '</b><br>Created: ' + ok + ' · Skipped (already exist): ' + skipped + ' · Failed: ' + bad + (noParts ? '<br>⚠ Full tests were created without section timings because the database has no <code>parts</code> column. Run <code>paper_setup.sql</code> in Supabase.' : '') + (noSecCfg ? '<br>⚠ Section locking is OFF: the <code>tests</code> table has no <code>sec_cfg</code> column.' : '') + '</div>');
    if (typeof loadTests === 'function') loadTests();
  }

  async function bulkOne(i, o) {
    const r = B.rows[i], title = $('bk-t' + i).value.trim(), say = t => bst(i, t);
    if (!title) throw new Error('title is empty');
    if (o.doFull && await titleExists(title)) return 'skip';
    say('reading English...');
    const en = await PaperCore.parseAuto(B.enPdf, r.start, r.end, r.fmt, (d, t) => say('English ' + d + '/' + t));
    const qs = en.questions;
    if (!qs.length) throw new Error('no questions found in pages ' + r.start + '–' + r.end);
    const issues = en.warnings.slice();
    if (qs.length !== r.nq) issues.push('found ' + qs.length + ' questions but numbering goes up to ' + r.nq);
    let hi = null;
    if (r.hi && B.hiPdf) {
      say('reading Hindi...');
      const h = await PaperCore.parseAuto(B.hiPdf, r.hi.start, r.hi.end, r.hi.fmt, (d, t) => say('Hindi ' + d + '/' + t));
      h.warnings.forEach(w => issues.push('Hindi: ' + w));
      if (h.questions.length !== qs.length) issues.push('Hindi has ' + h.questions.length + ' questions, English has ' + qs.length + ': Hindi skipped for this paper');
      else {
        hi = h;
        qs.forEach((q, j) => { if (h.questions[j].n !== q.n || h.questions[j].ans !== q.ans) issues.push('Q' + q.n + ': English and Hindi answers differ'); });
      }
    }
    const problem = qs.some(q => q.ans < 0 || q.opts.length < 4);
    const slug = B.slug + '-' + pad2(i + 1);
    await uploadPack({ questions: qs }, hi, slug, say);
    const parts = en.parts.length ? en.parts : [{ code: 'A', name: 'All questions', from: qs[0].n, to: qs[qs.length - 1].n }];
    const posOf = n => qs.findIndex(q => q.n >= n) + 1, posTo = n => { let c = 0; qs.forEach((q, j) => { if (q.n <= n) c = j + 1; }); return c; };
    const cnt = p => qs.filter(q => q.n >= p.from && q.n <= p.to).length, mins = p => Math.max(1, Math.round(cnt(p) * 0.6));
    const partOf = n => { const p = parts.find(z => n >= z.from && n <= z.to); return p ? p.name : ''; };
    const plan = [];
    if (o.doFull) { const pp = parts.map(p => ({ name: p.name, from: posOf(p.from), to: posTo(p.to), min: mins(p) })); plan.push({ full: true, title, sec: o.ff, parts: pp, min: pp.reduce((s, x) => s + x.min, 0), from: qs[0].n, to: qs[qs.length - 1].n }); }
    if (o.doSec) parts.forEach(p => plan.push({ full: false, title: title + ' – ' + p.name, sec: o.sf, min: mins(p), from: p.from, to: p.to }));
    for (const t of plan) {
      say('creating test...');
      const row = { title: t.title, section_id: t.sec || null, duration_min: t.min, pos_marks: o.pos, neg_marks: o.neg, is_free: o.free, published: o.published && !problem };
      if (t.full) { row.parts = t.parts; const sc = secCfg(t.parts, qs.length); if (sc) row.sec_cfg = sc; }
      const id = await insertTest(row);
      try {
        const list = qs.filter(q => q.n >= t.from && q.n <= t.to);
        await insertQs(list.map((q, j) => ({
          test_id: id, position: j + 1, q_text: partOf(q.n) + ' – Q' + q.n, q_text_hi: hi ? 'Hindi' : null,
          options: L4.slice(), options_hi: null, correct_option: q.ans, has_diagram: false,
          image_url: pub('packs/' + slug + '/' + q.n + 's-en.webp'), topic: partOf(q.n)
        })));
      } catch (e) { try { await sb.from('tests').delete().eq('id', id); } catch (e2) { } throw e; }
    }
    if (issues.length || problem) blog('<b>#' + (i + 1) + ' ' + E(title) + '</b>' + (problem ? ' <b>(left UNPUBLISHED: missing answer/options)</b>' : '') + '<br>' + issues.slice(0, 12).map(E).join('<br>') + (issues.length > 12 ? '<br>...and ' + (issues.length - 12) + ' more' : ''), problem);
    // free memory
    qs.forEach(q => { q.stem = null; q.opts = []; }); if (hi) hi.questions.forEach(q => { q.stem = null; q.opts = []; });
    return 'ok';
  }
})();
