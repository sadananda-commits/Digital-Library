export type TocEntry = { title: string; page: number; printed: number | null; found?: boolean };
export type ScanStep = { step: 1 | 2 | 3; message: string; names?: string[]; done?: number; total?: number };
export type ScanResult = { entries: TocEntry[]; offset: number; source: "outline" | "text" | "ocr" | "none" };

const HEAD = /^\s*(table\s+of\s+)?contents\s*$/i;
const SEP = "[.·…_\\-–—]";
const R1 = new RegExp(`^(.*?\\S)\\s*${SEP}{2,}\\s*(\\d{1,4})$`);
const R2 = new RegExp("^(.*?[\\p{L}\\)])\\s+(\\d{1,4})$", "u");
const LET = new RegExp("\\p{L}", "u");
const NON = new RegExp("[^\\p{L}\\p{N}]+", "gu");
const STOP = /^(lesson|chapter|unit|part|module|page|class|std|grade|section)$/i;
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const norm = (s: string) => s.toLowerCase().replace(NON, "");

/** Turn lines of a contents page into {title, num} pairs. */
export function parseTocLines(lines: string[], maxPage: number) {
  const out: { title: string; num: number }[] = [];
  for (const raw of lines) {
    const l = clean(raw);
    if (!l || HEAD.test(l)) continue;
    const m = l.match(R1) || l.match(R2);
    if (!m) continue;
    const title = m[1].replace(new RegExp(`${SEP}+\\s*$|\\s+$`), "").trim();
    const num = Number(m[2]);
    if (title.length < 3 || !LET.test(title) || STOP.test(title) || num < 1 || num > maxPage) continue;
    if (!out.length || num >= out[out.length - 1].num) out.push({ title, num });
  }
  return out;
}

async function pdfLines(page: any): Promise<string[]> {
  const tc = await page.getTextContent();
  const rows: { y: number; items: { x: number; s: string }[] }[] = [];
  for (const it of tc.items as any[]) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5], x = it.transform[4];
    let row = rows.find(r => Math.abs(r.y - y) < 3);
    if (!row) { row = { y, items: [] }; rows.push(row); }
    row.items.push({ x, s: it.str });
  }
  return rows.sort((a, b) => b.y - a.y).map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.s).join(" "));
}

/** Collect contents entries from successive pages of lines. */
function collect(pageLines: string[][], maxPage: number) {
  const found: { title: string; num: number }[] = [];
  let started = false, last = 0;
  for (let i = 0; i < pageLines.length; i++) {
    const ls = pageLines[i];
    const parsed = parseTocLines(ls, maxPage);
    const head = ls.some(l => HEAD.test(clean(l)));
    const ok = parsed.length >= 2;
    if (!started) { if (ok && (head || parsed.length >= 5)) { started = true; found.push(...parsed); last = i + 1; } }
    else if (ok) { found.push(...parsed); last = i + 1; } else break;
  }
  return { found, last };
}

const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };

/** Step 1: chapter names. Step 2: find each one on the real PDF pages. Step 3: list PDF page numbers. */
export async function scanPdf(doc: any, onStep: (s: ScanStep) => void = () => {}): Promise<ScanResult> {
  const total: number = doc.numPages;
  onStep({ step: 1, message: "Step 1 of 3 — reading the Contents page for chapter names…" });
  // The PDF's own bookmarks already point at real PDF pages
  try {
    const outline = await doc.getOutline();
    if (outline?.length) {
      const entries: TocEntry[] = [];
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
      await walk(outline, 0);
      if (entries.length >= 2) {
        onStep({ step: 1, message: `Step 1 of 3 — found ${entries.length} chapter names in the PDF's bookmarks`, names: entries.map(e => e.title) });
        onStep({ step: 2, message: "Step 2 of 3 — the bookmarks already point to the real PDF pages" });
        onStep({ step: 3, message: "Step 3 of 3 — listing PDF page numbers against chapter names" });
        return { entries, offset: 0, source: "outline" };
      }
    }
  } catch {}

  // Step 1: chapter names from the printed Contents page
  const cache = new Map<number, string[]>();
  const lines = async (n: number) => {
    if (!cache.has(n)) cache.set(n, await pdfLines(await doc.getPage(n)));
    return cache.get(n)!;
  };
  const pages: string[][] = [];
  for (let n = 1; n <= Math.min(total, 15); n++) pages.push(await lines(n));
  const { found, last } = collect(pages, total);
  if (found.length < 2) {
    onStep({ step: 1, message: "No chapter names were found on a Contents page." });
    return { entries: [], offset: 0, source: "none" };
  }
  onStep({ step: 1, message: `Step 1 of 3 — found ${found.length} chapter names`, names: found.map(f => f.title) });

  // Step 2: find where each chapter really starts, using the PDF's own page numbers (not the printed ones)
  const top = async (n: number) => norm((await lines(n)).slice(0, 8).join(" "));
  const all = async (n: number) => norm((await lines(n)).join(" "));
  const located: (number | null)[] = [];
  let prev = last;
  for (let i = 0; i < found.length; i++) {
    const f = found[i];
    const t = norm(f.title).slice(0, 40);
    onStep({ step: 2, message: `Step 2 of 3 — finding “${f.title}” in the PDF pages…`, done: i, total: found.length });
    let hit: number | null = null;
    if (t.length >= 3) {
      for (let n = prev + 1; n <= total && hit === null; n++) if ((await top(n)).includes(t)) hit = n;     // as a heading
      if (hit === null) for (let n = prev + 1; n <= total && hit === null; n++) if ((await all(n)).includes(t)) hit = n; // anywhere on the page
    }
    located.push(hit);
    if (hit !== null) prev = hit;
  }

  // Step 3: list the PDF page number against each chapter name
  onStep({ step: 3, message: "Step 3 of 3 — listing PDF page numbers against chapter names" });
  const diffs: number[] = [];
  found.forEach((f, i) => { const l = located[i]; if (l !== null) diffs.push(l - f.num); });
  const offset = Math.max(0, median(diffs));
  let before = last;
  const entries: TocEntry[] = found.map((f, i) => {
    let page = located[i];
    const ok = page !== null;
    if (page === null) page = Math.min(total, Math.max(before + 1, f.num + offset)); // not found: estimate from printed number
    before = page;
    return { title: f.title, page, printed: f.num, found: ok };
  });
  return { entries, offset, source: "text" };
}

export async function scanImages(urls: string[], onStep: (s: ScanStep) => void = () => {}): Promise<ScanResult> {
  const { createWorker } = await import("tesseract.js");
  onStep({ step: 1, message: "Step 1 of 3 — preparing text recognition (the first time takes a minute)…" });
  const worker = await createWorker("eng");
  const cache = new Map<number, string[]>();
  const ocr = async (n: number) => {
    if (!cache.has(n)) {
      const blob = await (await fetch(urls[n - 1])).blob();
      const { data } = await worker.recognize(blob);
      cache.set(n, (data.text || "").split("\n"));
    }
    return cache.get(n)!;
  };
  try {
    const pages: string[][] = [];
    let res = collect(pages, urls.length);
    for (let n = 1; n <= Math.min(urls.length, 8); n++) {
      onStep({ step: 1, message: `Step 1 of 3 — reading page ${n} for chapter names…` });
      pages.push(await ocr(n));
      res = collect(pages, urls.length);
      if (res.found.length >= 2 && res.last < pages.length) break;
    }
    const { found, last } = res;
    if (found.length < 2) { onStep({ step: 1, message: "No chapter names were found on a Contents page." }); return { entries: [], offset: 0, source: "none" }; }
    onStep({ step: 1, message: `Step 1 of 3 — found ${found.length} chapter names`, names: found.map(f => f.title) });
    // Step 2: check the real page of the first chapter, then apply the same shift to the rest
    let offset = 0, verified = -1;
    const t0 = norm(found[0].title).slice(0, 40);
    for (let n = Math.max(last + 1, found[0].num); n <= Math.min(urls.length, found[0].num + 12); n++) {
      onStep({ step: 2, message: `Step 2 of 3 — looking for “${found[0].title}” on PDF page ${n}…`, done: n, total: urls.length });
      if (norm((await ocr(n)).slice(0, 8).join(" ")).includes(t0)) { offset = n - found[0].num; verified = 0; break; }
    }
    onStep({ step: 3, message: "Step 3 of 3 — listing PDF page numbers against chapter names" });
    return { entries: found.map((f, i) => ({ title: f.title, page: Math.min(urls.length, f.num + offset), printed: f.num, found: i === verified })), offset, source: "ocr" };
  } finally { await worker.terminate(); }
}
