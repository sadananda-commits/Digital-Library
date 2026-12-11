export type TocEntry = { title: string; page: number; printed: number | null };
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

export async function scanPdf(doc: any): Promise<ScanResult> {
  const total: number = doc.numPages;
  // 1) the PDF's own bookmarks / outline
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
            entries.push({ title: (depth ? "– " : "") + clean(it.title), page: idx + 1, printed: null });
          }
          if (it.items?.length && depth < 1) await walk(it.items, depth + 1);
        }
      };
      await walk(outline, 0);
      if (entries.length >= 2) return { entries, offset: 0, source: "outline" };
    }
  } catch {}
  // 2) read the printed Contents page
  const cache = new Map<number, string[]>();
  const lines = async (n: number) => {
    if (!cache.has(n)) cache.set(n, await pdfLines(await doc.getPage(n)));
    return cache.get(n)!;
  };
  const pages: string[][] = [];
  for (let n = 1; n <= Math.min(total, 15); n++) pages.push(await lines(n));
  const { found, last } = collect(pages, total);
  if (found.length < 2) return { entries: [], offset: 0, source: "none" };
  // work out how many pages come before printed page 1
  const votes = new Map<number, number>();
  for (const f of found.slice(0, 5)) {
    const t = norm(f.title).slice(0, 24);
    if (t.length < 4) continue;
    for (let off = 0; off <= 25; off++) {
      const pn = f.num + off;
      if (pn > total) break;
      if (pn <= last) continue;
      if (norm((await lines(pn)).join(" ")).includes(t)) { votes.set(off, (votes.get(off) ?? 0) + 1); break; }
    }
  }
  let offset = 0, best = 0;
  votes.forEach((v, k) => { if (v > best) { best = v; offset = k; } });
  return { entries: found.map(f => ({ title: f.title, page: Math.min(total, f.num + offset), printed: f.num })), offset, source: "text" };
}

export async function scanImages(urls: string[], status: (m: string) => void): Promise<ScanResult> {
  const { createWorker } = await import("tesseract.js");
  status("Preparing text recognition…");
  const worker = await createWorker("eng");
  try {
    const pages: string[][] = [];
    for (let n = 1; n <= Math.min(urls.length, 8); n++) {
      status(`Reading page ${n} to find the contents…`);
      const blob = await (await fetch(urls[n - 1])).blob();
      const { data } = await worker.recognize(blob);
      pages.push((data.text || "").split("\n"));
      const { found } = collect(pages, urls.length);
      if (found.length >= 2 && pages.length >= 2 && collect(pages, urls.length).last < pages.length) break;
    }
    const { found } = collect(pages, urls.length);
    if (found.length < 2) return { entries: [], offset: 0, source: "none" };
    return { entries: found.map(f => ({ title: f.title, page: Math.min(urls.length, f.num), printed: f.num })), offset: 0, source: "ocr" };
  } finally { await worker.terminate(); }
}
