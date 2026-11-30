"use client";
import { useEffect, useState } from "react";

export default function ImageReader({ urls, initialPage, onProgress }: {
  urls: string[]; initialPage: number; onProgress: (loc: string, pct: number) => void;
}) {
  const [i, setI] = useState(Math.min(Math.max((initialPage || 1) - 1, 0), urls.length - 1));
  useEffect(() => { onProgress(String(i + 1), (i + 1) / urls.length); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [i]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI(x => Math.min(urls.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI(x => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [urls.length]);
  return <div className="imgwrap">
    <button className="edge" aria-label="Previous page" onClick={() => setI(x => Math.max(0, x - 1))}>‹</button>
    <div className="imgstage">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={urls[i]} alt={`Page ${i + 1}`} />
      {urls[i + 1] && <link rel="preload" as="image" href={urls[i + 1]} />}
      <small>Page {i + 1} of {urls.length}</small>
    </div>
    <button className="edge" aria-label="Next page" onClick={() => setI(x => Math.min(urls.length - 1, x + 1))}>›</button>
  </div>;
}
