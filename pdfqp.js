// pdfqp.js — SSC "Question paper + Answer key" printout PDF (sawal/options IMAGE, sahi option pe hara ✓)  ->  SECTION-WISE tests
// admin.html me admin.js ke BAAD lagao:  <script src="pdfqp.js?v=1"></script>
// admin.js ke globals: $, esc, sb, secs, allTests, loadTests
(function () {
  if (window.__pdfqp) return; window.__pdfqp = 1;
  const S = 2.2, BUCKET = 'question-images';
  const CDN = (window.PDFIMPORT_CDN || 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/build/');

  // ================= TEXT LAYOUT (points, top-left origin) =================
  // item = {s, x, y(top), w, h}
  function linesOf(items) {
    const a = items.slice().sort((p, q) => p.y - q.y || p.x - q.x), out = [];
    a.forEach(it => { const L = out[out.length - 1]; if (L && Math.abs(it.y - L.y) < 3) { L.items.push(it); } else out.push({ y: it.y, items: [it] }); });
    out.forEach(L => { L.items.sort((p, q) => p.x - q.x); L.text = L.items.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim(); L.x = L.items[0].x; L.bot = Math.max(...L.items.map(i => i.y + i.h)); });
    return out;
  }
  const secShort = n => /reason/i.test(n) ? 'Reasoning' : /awareness|gk/i.test(n) ? 'General Awareness' : /quant|math/i.test(n) ? 'Quant' : /english/i.test(n) ? 'English' : (String(n || '').trim() || 'Section');
  function scanPage(items, W, H) {                       // ek page ke questions + section dividers (positions)
    const ls = linesOf(items), qs = [], secsL = [];
    ls.forEach(L => {
      let m;
      if ((m = L.text.match(/^Q\.\s*(\d+)\b/)) && L.x < 100) qs.push({ n: +m[1], top: L.y, opts: [], ans: null, idTop: null, idText: '', idBot: null });
      else if ((m = L.text.match(/^Section\s*:\s*(.+)$/)) && !/Join|Toppers/.test(L.text)) secsL.push({ y: L.y, name: secShort(m[1]) });
    });
    qs.sort((a, b) => a.top - b.top);
    const owner = y => { let q = null; for (const c of qs) if (c.top - 3 <= y) q = c; return q; };
    items.forEach(it => {
      const q = owner(it.y); if (!q) return;
      if (it.s === 'Ans' && it.x < 100 && !q.ans) q.ans = it;
      else if (/^[1-4]\.?$/.test(it.s) && it.x > 85 && it.x < 125) { const k = +it.s[0]; if (!q.opts[k - 1]) q.opts[k - 1] = it; }
    });
    ls.forEach(L => {
      const q = owner(L.y); if (!q) return; let m;
      if ((m = L.text.match(/Question\s*ID\s*:?\s*(\d+)/))) { q.idTop = L.y; q.idText = m[1]; }
      else if (/Chosen\s*Option/.test(L.text) && q.idTop != null) q.idBot = L.bot;
    });
    qs.forEach((q, i) => { q.end = i + 1 < qs.length ? qs[i + 1].top : H; });
    return { qs, secs: secsL.sort((a, b) => a.y - b.y) };
  }
  // pages -> flat question list with section + blocks (set/section wise)
  function scanDoc(pageScans, defSec) {
    let cur = defSec || 'Section', list = [];
    pageScans.forEach(({ page, scan }) => {
      const dv = scan.secs;
      scan.qs.forEach(q => { let sec = cur; dv.forEach(d => { if (d.y < q.top) sec = d.name; }); list.push({ page, q, sec }); });
      if (dv.length) cur = dv[dv.length - 1].name;       // page ke aakhri divider ke baad ke questions agle page par isi section ke
    });
    const blocks = []; let b = null, prev = 0;
    list.forEach(x => {
      if (!b || b.sec !== x.sec || x.q.n <= prev) { b = { sec: x.sec, items: [] }; blocks.push(b); }
      b.items.push(x); prev = x.q.n;
    });
    const cnt = {}; blocks.forEach(bl => { cnt[bl.sec] = (cnt[bl.sec] || 0) + 1; bl.setNo = cnt[bl.sec]; bl.pages = [...new Set(bl.items.map(i => i.page))]; });
    return blocks;
  }

  // ================= PIXELS (RGBA {data,width,height}) =================
  const crop = (img, x0, y0, x1, y1) => {
    x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(img.width, Math.round(x1)); y1 = Math.min(img.height, Math.round(y1));
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), out = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < h && y0 + y < img.height; y++) { const s = ((y0 + y) * img.width + x0) * 4; for (let i = 0; i < w * 4 && x0 + (i >> 2) < img.width; i++) out[y * w * 4 + i] = img.data[s + i]; }
    return { width: w, height: h, data: out };
  };
  function whiten(img) {                                  // watermark ("Blackbook") + halka grey background -> safed
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mn >= 212 && mx - mn <= 18) { d[i] = d[i + 1] = d[i + 2] = 255; } }
  }
  function neutral(img) {                                 // lal/hare (sahi/galat batane wale) rang ko kaala bana do
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn > 40) { const l = (r * 299 + g * 587 + b * 114) / 1000, a = Math.min(1, Math.max(0, (255 - l) / 145)), v = Math.round(255 * (1 - a)); d[i] = d[i + 1] = d[i + 2] = v; }
    }
  }
  function colorCount(img, x0, y0, x1, y1) {
    x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(img.width, Math.round(x1)); y1 = Math.min(img.height, Math.round(y1));
    let g = 0, r = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * img.width + x) * 4, R = img.data[i], G = img.data[i + 1], B = img.data[i + 2]; if (G > R + 50 && G > B + 50) g++; else if (R > G + 80 && R > B + 80) r++; }
    return { g, r };
  }
  function inkBox(img, thr) {
    let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1; const d = img.data;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4; if (d[i] < thr || d[i + 1] < thr || d[i + 2] < thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
  }
  function stack(parts, gap, pad) {                       // parts: [{img, dx}] upar se neeche
    let W = 0, H = pad; parts.forEach(p => { W = Math.max(W, p.dx + p.img.width); H += p.img.height + gap; }); H += pad - gap; W += pad * 2;
    const out = new Uint8ClampedArray(W * H * 4).fill(255); let y = pad;
    parts.forEach(p => { for (let r = 0; r < p.img.height; r++) out.set(p.img.data.subarray(r * p.img.width * 4, (r + 1) * p.img.width * 4), ((y + r) * W + pad + p.dx) * 4); y += p.img.height + gap; });
    return { width: W, height: H, data: out };
  }
  // ek question: stem + 4 options ek saaf image, aur sahi option ka index
  function buildQuestion(pageImg, q) {
    const flags = [], X0 = 74, XR = 562;
    const opts = q.opts, have = opts.filter(Boolean).length;
    if (have < 2) return { flags: ['options nahi mile'], img: null, correct: -1 };
    const firstTop = Math.min(...opts.filter(Boolean).map(o => o.y)), sTop = q.top - 2, sBot = (q.ans ? q.ans.y : firstTop - 4) - 2;
    const rows = []; let correct = -1, best = 0, tot = 0;
    for (let k = 0; k < 4; k++) {
      const o = opts[k]; if (!o) continue;
      const nx = opts.slice(k + 1).find(Boolean), y0 = o.y - 6, y1 = nx ? nx.y - 6 : (q.idTop != null ? q.idTop - 4 : q.end - 6);
      const cc = colorCount(pageImg, 78 * S, (o.y - 3) * S, 112 * S, (o.y + 11) * S); tot += cc.g;
      if (cc.g > best) { best = cc.g; correct = k; }
      const im = crop(pageImg, 96 * S, y0 * S, XR * S, y1 * S); whiten(im); neutral(im); rows.push({ img: im, dx: (96 - X0) * S });
    }
    if (correct < 0) flags.push('sahi option (hara tick) nahi mila');
    const st = crop(pageImg, X0 * S, sTop * S, XR * S, sBot * S); whiten(st);
    const all = [{ img: st, dx: 0 }].concat(rows), img = stack(all, 8, 10), bx = inkBox(img, 245);
    if (!bx) return { flags: flags.concat('khali image'), img: null, correct };
    const t = crop(img, Math.max(0, bx.x0 - 8), Math.max(0, bx.y0 - 8), bx.x1 + 8, bx.y1 + 8);
    if (q.idTop == null) flags.push('ID box nahi mila (sawal adhura ho sakta hai)');
    return { flags, img: t, correct };
  }
  window.PdfQP = { linesOf, scanPage, scanDoc, crop, whiten, neutral, colorCount, inkBox, stack, buildQuestion, secShort };
  if (typeof document === 'undefined' || !document.getElementById) return;
  window.__pdfqpUI && window.__pdfqpUI();
})();
