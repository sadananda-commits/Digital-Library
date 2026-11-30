"use client";
import { useEffect, useRef, useState } from "react";

export default function PdfReader({ url, initialPage, onProgress, onSelect }: {
  url: string; initialPage: number; onProgress: (loc: string, pct: number) => void; onSelect?: (text: string) => void;
}) {
  const textRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<any>(null);
  const [page, setPage] = useState(initialPage || 1);
  const [total, setTotal] = useState(0);
  const [zoom, setZoom] = useState(1.2);
  const [err, setErr] = useState("");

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
      } catch { setErr("This PDF could not be opened."); }
    })();
    return () => { dead = true; };
  }, [url]);

  useEffect(() => {
    const d = docRef.current;
    if (!d || !total) return;
    const n = Math.min(Math.max(page, 1), total);
    let dead = false, task: any;
    (async () => {
      const p = await d.getPage(n);
      if (dead || !canvas.current) return;
      const dpr = window.devicePixelRatio || 1;
      const vp = p.getViewport({ scale: zoom * dpr });
      const c = canvas.current;
      c.width = vp.width; c.height = vp.height;
      c.style.width = vp.width / dpr + "px"; c.style.height = vp.height / dpr + "px";
      task = p.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      try { await task.promise; } catch {}
      const tc = textRef.current;
      if (dead || !tc) return;
      try {
        const pdfjs: any = await import("pdfjs-dist/build/pdf");
        const tv = p.getViewport({ scale: zoom });
        tc.innerHTML = "";
        tc.style.setProperty("--scale-factor", String(zoom));
        tc.style.width = tv.width + "px"; tc.style.height = tv.height + "px";
        pdfjs.renderTextLayer({ textContentSource: await p.getTextContent(), container: tc, viewport: tv, textDivs: [] });
      } catch {}
    })();
    onProgress(String(n), n / total);
    return () => { dead = true; task?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, zoom, total]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setPage(p => Math.min(total || p, p + 1));
      if (e.key === "ArrowLeft") setPage(p => Math.max(1, p - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [total]);

  return <div className="pdfwrap">
    <div className="pdftools">
      <button className="secondary small" onClick={() => setPage(p => Math.max(1, p - 1))}>‹</button>
      <span>Page <input type="number" min={1} max={total || 1} value={page}
        onChange={e => setPage(Math.max(1, Math.min(total || 1, Number(e.target.value) || 1)))} /> / {total || "…"}</span>
      <button className="secondary small" onClick={() => setPage(p => Math.min(total || p, p + 1))}>›</button>
      <button className="secondary small" onClick={() => setZoom(z => Math.max(0.5, z - 0.2))}>−</button>
      <button className="secondary small" onClick={() => setZoom(z => Math.min(3, z + 0.2))}>+</button>
    </div>
    {err ? <p className="message">{err}</p> : <div className="pdfscroll"
      onMouseUp={() => setTimeout(() => { const t = window.getSelection()?.toString().trim(); if (t && onSelect) onSelect(t); }, 50)}
      onTouchEnd={() => setTimeout(() => { const t = window.getSelection()?.toString().trim(); if (t && onSelect) onSelect(t); }, 400)}>
      <div className="pdfpage"><canvas ref={canvas} /><div ref={textRef} className="textLayer" style={{ opacity: 1 }} /></div></div>}
  </div>;
}
