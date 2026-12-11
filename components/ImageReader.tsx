"use client";
import { useEffect, useRef, useState } from "react";
import ReaderControls from "./ReaderControls";
import type { LinkProps } from "./linkTypes";

export default function ImageReader({ urls, initialPage, onProgress, onBack, onNotes, links = [], placing = false, onPlace, onLinkClick, onPlaceLink, onLinks, jump, pageOffset = 0 }: {
  jump?: { page: number } | null; pageOffset?: number;
  urls: string[]; initialPage: number; onProgress: (loc: string, pct: number) => void; onBack: () => void; onNotes?: () => void;
} & LinkProps) {
  const [i, setI] = useState(Math.min(Math.max((initialPage || 1) - 1, 0), urls.length - 1));
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { onProgress(String(i + 1), (i + 1) / urls.length); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [i]);
  useEffect(() => { if (jump) setI(Math.min(Math.max(jump.page - 1, 0), urls.length - 1)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [jump]);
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
    <div className={`imgpage ${placing ? "placing" : ""}`} onClick={e => { if (!placing || !onPlace) return; const r = e.currentTarget.getBoundingClientRect(); onPlace(i + 1, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }}>
      <img className="fullimg" src={urls[i]} alt={`Page ${i + 1}`} />
      {links.filter(l => l.x !== null && l.location === `page:${i + 1}`).map(l => <button key={l.id} className="pin"
          style={{ left: `${Number(l.x) * 100}%`, top: `${Number(l.y) * 100}%` }}
          onClick={e => { e.stopPropagation(); onLinkClick?.(l); }}>🔗 {l.label}</button>)}</div>
    {urls[i + 1] && <link rel="preload" as="image" href={urls[i + 1]} />}
    <ReaderControls onBack={onBack} onPrev={prev} onNext={next} canPrev={i > 0} canNext={i < urls.length - 1}
      label={pageOffset > 0 && i + 1 > pageOffset ? `Page ${i + 1 - pageOffset} · ${i + 1}/${urls.length}` : `${i + 1} / ${urls.length}`} onNotes={onNotes} onPlaceLink={onPlaceLink} onLinks={onLinks} placing={placing} />
  </div>;
}
