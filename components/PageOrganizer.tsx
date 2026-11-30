"use client";
import { useState } from "react";

export type PageItem = { id: string; src: string };

export default function PageOrganizer<T extends PageItem>({ items, onChange }: { items: T[]; onChange: (items: T[]) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const move = (i: number, j: number) => {
    if (j < 0 || j >= items.length || i === j) return;
    const a = [...items];
    const [x] = a.splice(i, 1);
    a.splice(j, 0, x);
    onChange(a);
  };
  return <div className="org">
    {items.map((it, i) => <div key={it.id} className="orgitem" draggable
      onDragStart={() => setDrag(i)} onDragOver={e => e.preventDefault()}
      onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={it.src} alt={`Page ${i + 1}`} />
      <span className="orgnum">{i + 1}</span>
      <div className="orgbtns">
        <button type="button" className="secondary small" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, i - 1)}>◀</button>
        <button type="button" className="secondary small" aria-label="Move later" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>▶</button>
        <button type="button" className="secondary small" aria-label="Remove page" onClick={() => onChange(items.filter((_, k) => k !== i))}>✕</button>
      </div>
    </div>)}
  </div>;
}
