export type TocEntry = { title: string; page: number; printed: number | null; found?: boolean };
export type ScanStep = { step: 1 | 2 | 3; message: string; names?: string[]; done?: number; total?: number };
export type ScanResult = { entries: TocEntry[]; offset: number; source: "outline" | "text" | "ocr" | "headings" | "none" };

// ---------------------------------------------------------------- helpers
const KWS = "chapter|lesson|unit|module|topic|part|lektion|kapitel|tema|emne";
const SEP = "[.·…_•\\-–—]";
const NONLET = new RegExp("[^\\p{L}\\p{N}]+", "u");
const NON_G = new RegExp("[^\\p{L}\\p{N}]+", "gu");
const LET = new RegExp("\\p{L}", "u");
const LET_G = new RegExp("\\p{L}", "gu");
const SPACED = new RegExp("^(\\p{L} )+\\p{L}$", "u");
const HEADWORD = /^(table of contents|contents|content|index|indhold|indholdsfortegnelse|inhalt|sommaire|list of chapters|chapters)$/;
const RX_KW = new RegExp(`^(${KWS})\\.?\\s*(\\d{1,3}|[IVXLC]{1,6})(?![\\p{L}\\d])[\\s:.\\-–—)]*(.*)$`, "iu");
const RX_NUM = new RegExp("^(\\d{1,3})\\s*[.):\\-–—]?\\s+(\\p{L}.*)$", "u");
const RX_LEAD = new RegExp(`^(.*?\\S)\\s*${SEP}{2,}\\s*(\\d{1,4})$`, "u");
const RX_TAIL = new RegExp(`^(.*?[^\\s.·…_•\\-–—])[\\s.·…_•\\-–—]*\\s(\\d{1,4})$`, "u");
const RX_PLAIN = new RegExp("^(\\p{L}.*?[\\p{L}\\)\\?!\"'”’])\\s+(\\d{1,4})$", "u");

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const norm = (s: string) => s.toLowerCase().replace(NON_G, "");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };

function isHead(l: string) {
  let t = clean(l).toLowerCase().replace(/[:.]/g, "");
  if (SPACED.test(t)) t = t.replace(/ /g, "");
  return HEADWORD.test(t);
}
function isColumnHeader(l: string) { return !/\d/.test(l) && /\b(page|pg)\b/i.test(l) && /(chapter|lesson|topic|name|title)/i.test(l); }

// ---------------------------------------------------------------- parsing one contents line
type Parsed = { kw: string | null; no: string | null; name: string; printed: number | null };

function finishName(rest: string): { name: string; printed: number | null } {
  let name = clean(rest), printed: number | null = null;
  const m = name.match(RX_LEAD) || name.match(RX_TAIL);
  if (m) { name = m[1]; printed = Number(m[2]); }
  name = name.replace(new RegExp(`^[\\s:.\\-–—)]+|[\\s.·…_•\\-–—]+$`, "g"), "").trim();
  return { name, printed };
}

function parseEntry(l: string): Parsed | null {
  let m = l.match(RX_KW);
  if (m) { const r = finishName(m[3]); return { kw: cap(m[1]), no: m[2], ...r }; }
  m = l.match(RX_NUM);
  if (m) { const r = finishName(m[2]); if (LET.test(r.name)) return { kw: null, no: m[1], ...r }; }
  m = l.match(RX_LEAD) || l.match(RX_PLAIN);
  if (m) { const r = finishName(m[1] + " " + m[2]); if ((r.name.match(LET_G) || []).length >= 3 && r.printed !== null) return { kw: null, no: null, ...r }; }
  return null;
}

function parseLines(lines: string[]): Parsed[] {
  const out: Parsed[] = [];
  for (const raw of lines) {
    const l = clean(raw);
    if (!l || isHead(l) || isColumnHeader(l)) continue;
    const e = parseEntry(l);
    const prev = out[out.length - 1];
    if (e) {
      // "name page" line that completes a wrapped or number-only entry
      if (prev && prev.printed === null && !e.no && !e.kw && (prev.name === "" || prev.no || prev.kw)) {
        prev.name = clean(prev.name + " " + e.name); prev.printed = e.printed; continue;
      }
      out.push(e); continue;
    }
    if (prev && prev.printed === null && LET.test(l) && l.length <= 80 && !/\d{3,}/.test(l)) {
      if (prev.name === "" || /^[a-z(]/.test(l) || /[:,&\-–(]$|\b(and|of|the|in|to|for|with|from|on|at|a|an)$/i.test(prev.name)) {
        prev.name = clean(prev.name + " " + l);
      }
    }
  }
  return out.filter(e => (e.name.match(LET_G) || []).length >= 3 && e.name.length <= 140);
}

const display = (p: Parsed) => p.kw && p.no ? `${p.kw} ${p.no}${p.name ? " — " + p.name : ""}` : p.no ? `${p.no}. ${p.name}` : p.name;

/** Find the Contents page(s) among the first pages and return the chapter list. */
function findContents(pages: string[][]): { entries: Parsed[]; last: number } | null {
  const per = pages.map(parseLines);
  const heads = pages.map(ls => ls.some(l => isHead(l)));
  let start = heads.findIndex((h, i) => h && per[i].length >= 2);
  if (start < 0) start = per.findIndex(e => e.length >= 4 && e.filter(x => x.printed !== null).length >= e.length * 0.7);  // numbered exercises have no page numbers
  if (start < 0) { const h = heads.findIndex(Boolean); if (h >= 0 && per[h].length >= 1 && (per[h + 1]?.length ?? 0) >= 1) start = h; }
  if (start < 0) return null;
  let all: Parsed[] = [], last = start;
  for (let i = start; i < per.length; i++) {
    if (per[i].length >= 2 || (i === start && per[i].length >= 1)) { all = all.concat(per[i]); last = i; } else break;
  }
  // tidy: drop repeats, and entries whose page number goes backwards
  const seen = new Set<string>();
  all = all.filter(e => { const k = norm(e.name); if (seen.has(k)) return false; seen.add(k); return true; });
  if (all.filter(e => e.printed !== null).length >= all.length * 0.7) {
    let lastP = 0;
    all = all.filter(e => { if (e.printed === null) return true; if (e.printed < lastP) return false; lastP = e.printed; return true; });
  }
  return all.length >= 2 ? { entries: all, last: last + 1 } : null;
}

// ---------------------------------------------------------------- page sources
type Line = { text: string; x: number; y: number; h: number; bold: number; cells: number };
type RichPage = { lines: Line[]; pageH: number };
type Src = { ocr: boolean; lines: (n: number) => Promise<string[]>; rich?: (n: number) => Promise<RichPage>; fetched: () => number; close?: () => Promise<void> };

async function pdfRich(page: any, withFonts: boolean): Promise<RichPage> {
  if (withFonts) { try { await page.getOperatorList(); } catch {} }   // loads the fonts so bold can be recognised
  const tc = await page.getTextContent();
  const boldCache: Record<string, boolean> = {};
  const isBold = (f: string) => {
    if (!(f in boldCache)) { let b = false; try { const o = page.commonObjs.get(f); b = !!o && /bold|black|heavy|demi/i.test(o.name || ""); } catch {} boldCache[f] = b; }
    return boldCache[f];
  };
  const seen = new Set<string>();
  const items: { s: string; x: number; y: number; h: number; w: number; bold: boolean }[] = [];
  for (const i of tc.items as any[]) {
    if (!i.str || !i.str.trim()) continue;
    const k = `${i.str}|${Math.round(i.transform[4])}|${Math.round(i.transform[5])}`;
    if (seen.has(k)) continue;                                        // some PDFs draw the same text twice
    seen.add(k);
    items.push({ s: i.str, x: i.transform[4], y: i.transform[5], h: Math.abs(i.height || i.transform[3] || 10), w: i.width || 0, bold: withFonts && isBold(i.fontName) });
  }
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: { y: number; h: number; items: typeof items }[] = [];
  for (const it of items) {
    const row = rows.find(r => Math.abs(r.y - it.y) <= Math.max(2.5, Math.min(4.5, Math.min(r.h, it.h) * 0.45)));
    if (row) row.items.push(it); else rows.push({ y: it.y, h: it.h, items: [it] });
  }
  const lines = rows.sort((a, b) => b.y - a.y).map(r => {
    const its = r.items.sort((a, b) => a.x - b.x);
    let text = "", endX = -1e9, cells = 0, boldChars = 0, chars = 0, h = 0;
    for (const it of its) {
      const gap = it.x - endX;
      if (text && gap > it.h * 0.15) text += " ";
      if (text && gap > it.h * 2.2) cells++;                          // a wide gap means a table column
      text += it.s; endX = it.x + it.w;
      const c = it.s.replace(/\s/g, "").length; chars += c; if (it.bold) boldChars += c;
      h = Math.max(h, it.h);
    }
    return { text, x: its[0].x, y: r.y, h, bold: chars ? boldChars / chars : 0, cells } as Line;
  });
  const v = page.view;
  return { lines, pageH: v ? v[3] - v[1] : 842 };
}

function textSource(doc: any): Src {
  const plain = new Map<number, RichPage>(), full = new Map<number, RichPage>();
  return {
    ocr: false, fetched: () => plain.size,
    lines: async n => { if (!plain.has(n)) plain.set(n, await pdfRich(await doc.getPage(n), false)); return plain.get(n)!.lines.map(l => l.text); },
    rich: async n => { if (!full.has(n)) full.set(n, await pdfRich(await doc.getPage(n), true)); return full.get(n)!; }
  };
}

async function ocrSource(getImage: (n: number) => Promise<Blob | HTMLCanvasElement>): Promise<Src> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  const cache = new Map<number, string[]>();
  return {
    ocr: true, fetched: () => cache.size, close: () => worker.terminate().then(() => undefined),
    lines: async n => {
      if (!cache.has(n)) { const { data } = await worker.recognize(await getImage(n) as any); cache.set(n, (data.text || "").split("\n")); }
      return cache.get(n)!;
    }
  };
}

// ---------------------------------------------------------------- locating chapters on the real pages
function titleHit(topText: string, name: string, loose: boolean) {
  const t = norm(name);
  if (t.length >= 4 && norm(topText).includes(t.slice(0, 40))) return true;
  const words = name.toLowerCase().split(NONLET).filter(w => w.length >= 3);
  if (words.length < 2) return false;
  const have = new Set(topText.toLowerCase().split(NONLET));
  return words.filter(w => have.has(w)).length / words.length >= (loose ? 0.6 : 0.75);
}

async function runScan(src: Src, total: number, onStep: (s: ScanStep) => void): Promise<ScanResult> {
  // ---- Step 1: chapter numbers and names from the Contents page
  const maxP = Math.min(total, src.ocr ? 8 : 30);
  const pages: string[][] = [];
  let found: ReturnType<typeof findContents> = null;
  for (let n = 1; n <= maxP; n++) {
    onStep({ step: 1, message: `Step 1 of 3 — reading page ${n} of ${maxP} to find the Contents…` });
    pages.push(await src.lines(n));
    if (src.ocr) { found = findContents(pages); if (found && found.last < pages.length) break; }
  }
  if (!src.ocr || !found) found = findContents(pages);
  if (!found) { onStep({ step: 1, message: "No Contents page with chapter names was found in the first pages." }); return { entries: [], offset: 0, source: "none" }; }
  const { entries: chapters, last } = found;
  onStep({ step: 1, message: `Step 1 of 3 — found ${chapters.length} chapters on the Contents page`, names: chapters.map(display) });

  // ---- Step 2: find the real PDF page where each chapter starts
  const located: (number | null)[] = [];
  const diffs: number[] = [];
  let prev = last;
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    onStep({ step: 2, message: `Step 2 of 3 — finding “${display(c)}” in the PDF pages…`, done: i, total: chapters.length });
    const noRx = c.no && /^\d+$/.test(c.no) ? new RegExp(`(?:^|[^\\p{L}\\d])(?:${KWS})\\.?\\s*0?${Number(c.no)}(?![\\d\\p{L}])`, "iu") : null;
    const off = diffs.length ? median(diffs) : null;
    let from = prev + 1, to = total;
    if (src.ocr) {
      if (src.fetched() >= 70) { located.push(null); continue; }
      if (off !== null && c.printed !== null) { from = Math.max(prev + 1, c.printed + off - 2); to = Math.min(total, from + 8); }
      else to = Math.min(total, (c.printed ?? prev + 1) + 14);
    }
    let strong: number | null = null, mid: number | null = null;
    for (let n = from; n <= to; n++) {
      const ls = await src.lines(n);
      const top = ls.slice(0, 12).join(" ");
      const nameHit = titleHit(top, c.name, src.ocr);
      const kwHit = !!noRx && noRx.test(top);
      const bare = !!c.no && ls.slice(0, 4).some(l => clean(l) === c.no);
      const s = (nameHit ? 2 : 0) + (kwHit ? 2 : 0) + (bare ? 1 : 0);
      if (s >= 3) { strong = n; break; }
      if (s >= 2 && mid === null) mid = n;
      if (mid !== null && n > mid + 6) break;
    }
    let hit = strong ?? mid;
    if (hit === null && c.name.length >= 8) {            // weak pass: title anywhere on the page
      for (let n = from; n <= Math.min(to, from + 80) && hit === null; n++) if (titleHit((await src.lines(n)).join(" "), c.name, src.ocr)) hit = n;
    }
    located.push(hit);
    if (hit !== null) { prev = hit; if (c.printed !== null) diffs.push(hit - c.printed); }
  }

  // ---- Step 3: list the PDF page number against every chapter
  onStep({ step: 3, message: "Step 3 of 3 — listing PDF page numbers against the chapter names" });
  const offset = Math.max(0, median(diffs));
  let before = last;
  const entries: TocEntry[] = chapters.map((c, i) => {
    let page = located[i];
    const ok = page !== null;
    if (page === null) page = Math.min(total, Math.max(before + 1, c.printed !== null ? c.printed + offset : before + 1));
    before = page;
    return { title: display(c), page, printed: c.printed, found: ok };
  });
  return { entries, offset, source: src.ocr ? "ocr" : "text" };
}

// ---------------------------------------------------------------- no Contents page: use the headings in the book itself
const NOT_HEADING = /^(let us (do|think|explore|try|play|discuss)|think and (write|discuss)|note for teachers|hint|remember|do you know|activity|exercise|figure it out|answers?|reprint|page)\b/i;

async function headingsScan(src: Src, total: number, onStep: (s: ScanStep) => void): Promise<ScanResult> {
  const none: ScanResult = { entries: [], offset: 0, source: "none" };
  if (!src.rich) return none;
  const pages: RichPage[] = [];
  for (let n = 1; n <= total; n++) {
    if (n === 1 || n % 4 === 0) onStep({ step: 1, message: `No Contents page found — reading page ${n} of ${total} for chapter titles and headings…` });
    pages.push(await src.rich(n));
  }
  // the usual text size of the book
  const weight = new Map<number, number>();
  pages.forEach(p => p.lines.forEach(l => weight.set(Math.round(l.h), (weight.get(Math.round(l.h)) ?? 0) + l.text.length)));
  let bodyH = 12, best = 0;
  weight.forEach((w, h) => { if (w > best) { best = w; bodyH = h; } });
  const hasBold = pages.some(p => p.lines.some(l => l.bold > 0.9 && l.text.length > 12));

  const found: { page: number; y: number; title: string; chapter: boolean }[] = [];
  pages.forEach((pg, idx) => {
    const n = idx + 1, L = pg.lines;
    // 1) a chapter opening page: the word Chapter, a big number and a big title
    const lab = L.find(l => /^chapter(\s*\d{1,3})?$/i.test(l.text.trim()));
    if (lab) {
      let no = (lab.text.match(/\d+/) || [null])[0] as string | null;
      if (!no) {
        const num = L.filter(l => /^\d{1,3}$/.test(l.text.trim()) && l.h >= bodyH * 1.5).sort((a, b) => Math.abs(a.y - lab.y) - Math.abs(b.y - lab.y))[0];
        if (num && Math.abs(num.y - lab.y) < 90) no = num.text.trim();
      }
      const big = L.filter(l => l.h >= bodyH * 1.6 && LET.test(l.text) && !/^chapter/i.test(l.text.trim())).sort((a, b) => b.y - a.y);
      const parts: string[] = []; let lastY = 0;
      for (const l of big) { if (parts.length && lastY - l.y > l.h * 1.8) break; parts.push(l.text.trim()); lastY = l.y; }
      const name = clean(parts.join(" "));
      if ((name.match(LET_G) || []).length >= 3) found.push({ page: n, y: 1e6, title: no ? `Chapter ${no} — ${name}` : name, chapter: true });
    }
    // 2) section headings: bold (or larger) lines standing alone
    const cand: Line[] = [];
    for (const l of L) {
      const t = clean(l.text);
      if (l.cells > 0 || t.length < 3 || t.length > 90 || t.split(" ").length > 12) continue;
      if (/^[(\d]/.test(t) || /[=+]/.test(t) || /[.,;:?]$/.test(t) || NOT_HEADING.test(t) || /^chapter/i.test(t)) continue;
      if ((t.match(LET_G) || []).length < t.length * 0.5) continue;
      const styled = hasBold ? l.bold > 0.9 && l.h >= bodyH * 0.95 : l.h >= bodyH * 1.2;
      if (styled && l.h < bodyH * 1.6 && l.y > 60 && l.y < pg.pageH - 40) cand.push(l);
    }
    for (let i = 0; i < cand.length; i++) {            // join a heading that wraps onto two lines
      let t = clean(cand[i].text), y = cand[i].y;
      while (i + 1 < cand.length && y - cand[i + 1].y <= cand[i].h * 1.7) { t += " " + clean(cand[i + 1].text); y = cand[i + 1].y; i++; }
      found.push({ page: n, y: cand[i].y, title: t, chapter: false });
    }
  });
  const seen = new Set<string>();
  const uniq = found.filter(f => { const k = norm(f.title.replace(/^chapter \d+ — /i, "")); if (seen.has(k)) return false; seen.add(k); return true; });
  const hasChapter = uniq.some(f => f.chapter);
  if (!hasChapter && uniq.length < 2) return none;
  uniq.sort((a, b) => a.page - b.page || b.y - a.y);
  const entries: TocEntry[] = uniq.slice(0, 80).map(f => ({ title: f.chapter || !hasChapter ? f.title : "– " + f.title, page: f.page, printed: null, found: true }));
  onStep({ step: 1, message: `Step 1 of 3 — found ${entries.length} chapter and section titles in the book`, names: entries.map(e => e.title) });
  onStep({ step: 2, message: "Step 2 of 3 — each title's page comes straight from the PDF (page 7 = the 7th page of the file)" });
  onStep({ step: 3, message: "Step 3 of 3 — listing PDF page numbers against the titles" });
  return { entries, offset: 0, source: "headings" };
}

// ---------------------------------------------------------------- public API
async function outlineEntries(doc: any): Promise<TocEntry[]> {
  const entries: TocEntry[] = [];
  try {
    const outline = await doc.getOutline();
    const walk = async (items: any[], depth: number) => {
      for (const it of items) {
        let dest = it.dest;
        if (typeof dest === "string") dest = await doc.getDestination(dest);
        if (Array.isArray(dest) && dest[0] != null) {
          const idx = typeof dest[0] === "object" ? await doc.getPageIndex(dest[0]) : dest[0];
          entries.push({ title: (depth ? "– " : "") + clean(it.title), page: idx + 1, printed: null, found: true });
        }
        if (it.items?.length && depth < 1) await walk(it.items, depth + 1);
      }
    };
    if (outline?.length) await walk(outline, 0);
  } catch {}
  return entries;
}

export async function scanPdf(doc: any, onStep: (s: ScanStep) => void = () => {}): Promise<ScanResult> {
  const total: number = doc.numPages;
  const text = textSource(doc);
  // does the PDF contain real text, or is it a scan?
  let chars = 0;
  for (let n = 1; n <= Math.min(total, 6); n++) chars += (await text.lines(n)).join("").length;
  if (chars >= 60) {
    const r = await runScan(text, total, onStep);
    if (r.entries.length >= 2) return r;
    const outline = await outlineEntries(doc);               // fall back to the PDF's own bookmarks
    if (outline.length >= 2) {
      onStep({ step: 1, message: `Step 1 of 3 — found ${outline.length} chapter names in the PDF's bookmarks`, names: outline.map(o => o.title) });
      onStep({ step: 2, message: "Step 2 of 3 — the bookmarks already point to the real PDF pages" });
      onStep({ step: 3, message: "Step 3 of 3 — listing PDF page numbers against the chapter names" });
      return { entries: outline, offset: 0, source: "outline" };
    }
    const heads = await headingsScan(text, total, onStep);     // no Contents page: use the headings themselves
    return heads.entries.length ? heads : r;
  }
  // scanned PDF: draw pages and read them with OCR
  onStep({ step: 1, message: "This PDF has no text, so each page is read with text recognition (the first time takes a minute)…" });
  const src = await ocrSource(async n => {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1.6 });
    const c = document.createElement("canvas");
    c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
    return c;
  });
  try { return await runScan(src, total, onStep); } finally { await src.close?.(); }
}

export async function scanImages(urls: string[], onStep: (s: ScanStep) => void = () => {}): Promise<ScanResult> {
  onStep({ step: 1, message: "Step 1 of 3 — preparing text recognition (the first time takes a minute)…" });
  const src = await ocrSource(async n => (await fetch(urls[n - 1])).blob());
  try { return await runScan(src, urls.length, onStep); } finally { await src.close?.(); }
}
