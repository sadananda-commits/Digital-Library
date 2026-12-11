"use client";
import { useEffect, useRef, useState } from "react";
import ReaderControls from "./ReaderControls";
import type { LinkProps } from "./linkTypes";
import { scanPdf, type ScanResult, type ScanStep } from "@/lib/toc";

export default function PdfReader({ url, initialPage, onProgress, onSelect, onBack, onNotes, links = [], placing = false, onPlace, onLinkClick, onPlaceLink, onLinks, jump, pageOffset = 0, scanRequest = 0, onScan, onScanStep }: {
  onScanStep?: (s: ScanStep) => void;
  jump?: { page: number } | null; pageOffset?: number; scanRequest?: number; onScan?: (r: ScanResult) => void;
  url: string; initialPage: number; onProgress: (loc: string, pct: number) => void;
  onSelect?: (text: string) => void; onBack: () => void; onNotes?: () => void;
} & LinkProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<any>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [page, setPage] = useState(initialPage || 1);
  const [total, setTotal] = useState(0);
  const [fit, setFit] = useState<"page" | "width">("page");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [err, setErr] = useState("");
  const [labels, setLabels] = useState<string[] | null>(null);
  const lastScan = useRef(0);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const pdfjs: any = await import("pdfjs-dist/build/pdf");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";
        const d = await pdfjs.getDocument(url).promise;
        if (dead) return;
        docRef.current = d;
        setTotal(d.numPages);
        try { setLabels(await d.getPageLabels()); } catch {}
      } catch { setErr("This PDF could not be opened."); }
    })();
    return () => { dead = true; };
  }, [url]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const d = docRef.current;
    if (!d || !total || !size.w || !size.h) return;
    const n = Math.min(Math.max(page, 1), total);
    let dead = false, task: any;
    (async () => {
      const p = await d.getPage(n);
      if (dead || !canvas.current) return;
      const base = p.getViewport({ scale: 1 });
      const scale = Math.max(0.1, fit === "page" ? Math.min(size.w / base.width, size.h / base.height) : size.w / base.width);
      const dpr = window.devicePixelRatio || 1;
      const vp = p.getViewport({ scale: scale * dpr });
      const c = canvas.current;
      c.width = vp.width; c.height = vp.height;
      c.style.width = base.width * scale + "px"; c.style.height = base.height * scale + "px";
      task = p.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      try { await task.promise; } catch {}
      const tc = textRef.current;
      if (dead || !tc) return;
      try {
        const pdfjs: any = await import("pdfjs-dist/build/pdf");
        const tv = p.getViewport({ scale });
        tc.innerHTML = "";
        tc.style.setProperty("--scale-factor", String(scale));
        tc.style.width = tv.width + "px"; tc.style.height = tv.height + "px";
        pdfjs.renderTextLayer({ textContentSource: await p.getTextContent(), container: tc, viewport: tv, textDivs: [] });
      } catch {}
    })();
    onProgress(String(n), n / total);
    return () => { dead = true; task?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, total, fit, size.w, size.h]);

  useEffect(() => { if (jump) setPage(Math.max(1, jump.page)); }, [jump]);
  useEffect(() => {
    if (!scanRequest || !total || lastScan.current === scanRequest) return;
    lastScan.current = scanRequest;
    scanPdf(docRef.current, onScanStep).then(r => onScan?.(r)).catch(() => onScan?.({ entries: [], offset: 0, source: "none" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanRequest, total]);

  const next = () => setPage(p => Math.min(total || p, p + 1));
  const prev = () => setPage(p => Math.max(1, p - 1));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "ArrowRight") next(); if (e.key === "ArrowLeft") prev(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  const readSel = (delay: number) => setTimeout(() => {
    const t = window.getSelection()?.toString().trim();
    if (t && onSelect) onSelect(t);
  }, delay);

  return <div className="pdfwrap">
    {err ? <p className="message">{err}</p> :
      <div ref={box} className={`pdfbox ${fit} ${placing ? "placing" : ""}`}
        onMouseUp={() => readSel(50)}
        onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={e => {
          const s = touch.current; touch.current = null;
          if (window.getSelection()?.toString().trim()) { readSel(300); return; }
          if (!s || fit !== "page") return;
          const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
          if (Math.abs(dx) > 60 && Math.abs(dy) < 60) dx < 0 ? next() : prev();
        }}>
        <div className="pdfpage" onClick={e => { if (!placing || !onPlace) return; const r = e.currentTarget.getBoundingClientRect(); onPlace(page, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }}>
          <canvas ref={canvas} /><div ref={textRef} className="textLayer" style={{ opacity: 1 }} />
          {links.filter(l => l.x !== null && l.location === `page:${page}`).map(l => <button key={l.id} className="pin"
          style={{ left: `${Number(l.x) * 100}%`, top: `${Number(l.y) * 100}%` }}
          onClick={e => { e.stopPropagation(); onLinkClick?.(l); }}>🔗 {l.label}</button>)}</div>
      </div>}
    <ReaderControls onBack={onBack} onPrev={prev} onNext={next} canPrev={page > 1} canNext={page < total}
      label={!total ? "…" : `${page} / ${total}${labels?.[page - 1] && labels[page - 1] !== String(page) ? ` · book p. ${labels[page - 1]}` : pageOffset > 0 && page > pageOffset ? ` · book p. ${page - pageOffset}` : ""}`} onNotes={onNotes} onPlaceLink={onPlaceLink} onLinks={onLinks} placing={placing}
      onFit={() => setFit(f => f === "page" ? "width" : "page")} fitLabel={fit === "page" ? "Fit to width" : "Fit whole page"} />
  </div>;
}
