"use client";
import { useEffect, useRef, useState } from "react";
import ReaderControls from "./ReaderControls";

export default function ImageReader({ urls, initialPage, onProgress, onBack, onNotes }: {
  urls: string[]; initialPage: number; onProgress: (loc: string, pct: number) => void; onBack: () => void; onNotes?: () => void;
}) {
  const [i, setI] = useState(Math.min(Math.max((initialPage || 1) - 1, 0), urls.length - 1));
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { onProgress(String(i + 1), (i + 1) / urls.length); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [i]);
  const next = () => setI(x => Math.min(urls.length - 1, x + 1));
  const prev = () => setI(x => Math.max(0, x - 1));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "ArrowRight") next(); if (e.key === "ArrowLeft") prev(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls.length]);
  return <div className="imgwrap"
    onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
    onTouchEnd={e => {
      const s = touch.current; touch.current = null; if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 60) dx < 0 ? next() : prev();
    }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="fullimg" src={urls[i]} alt={`Page ${i + 1}`} />
    {urls[i + 1] && <link rel="preload" as="image" href={urls[i + 1]} />}
    <ReaderControls onBack={onBack} onPrev={prev} onNext={next} canPrev={i > 0} canNext={i < urls.length - 1}
      label={`${i + 1} / ${urls.length}`} onNotes={onNotes} />
  </div>;
}
