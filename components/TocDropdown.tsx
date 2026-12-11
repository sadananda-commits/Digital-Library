"use client";
import { useEffect, useRef, useState } from "react";

export type TocItem = { id: string; title: string; page: number | null; shown: string | null; href?: string };

export default function TocDropdown({ items, status, canEdit, onPick, onEdit, onRescan }: {
  items: TocItem[]; status?: string; canEdit?: boolean;
  onPick: (i: TocItem) => void; onEdit?: () => void; onRescan?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return <div className="tocdd" ref={ref}>
    <button className="tocbtn" aria-expanded={open} onClick={() => setOpen(o => !o)}>Contents ▾</button>
    {open && <div className="tocmenu" role="listbox">
      {items.length === 0 && <p className="muted" style={{ padding: 10 }}>{status || "No contents found for this book yet."}</p>}
      {items.map(it => <button key={it.id} role="option" className="tocrow" onClick={() => { setOpen(false); onPick(it); }}>
        <span>{it.title}</span>{it.shown && <b>{it.shown}</b>}</button>)}
      {canEdit && <div className="tocfoot">
        <button className="secondary small" onClick={() => { setOpen(false); onEdit?.(); }}>✎ Edit contents</button>
        <button className="secondary small" onClick={() => { setOpen(false); onRescan?.(); }}>↻ Rescan</button></div>}
    </div>}
  </div>;
}
