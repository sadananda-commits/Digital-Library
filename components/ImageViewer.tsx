"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export const isImg = (n: string) => /\.(jpe?g|png|webp|gif)$/i.test(n);

/* Turning a photo is remembered on this device (browser storage), per file. The stored file itself is not changed. */
const KEY = "ll.rot";
export function useRotations() {
  const [rot, setRot] = useState<Record<string, number>>({});
  useEffect(() => { try { setRot(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* ignore */ } }, []);
  const rotate = useCallback((id: string, d: number) => {
    setRot((r) => {
      const n = { ...r, [id]: ((((r[id] ?? 0) + d) % 360) + 360) % 360 };
      if (!n[id]) delete n[id];
      try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignore */ }
      return n;
    });
  }, []);
  return { rot, rotate };
}

/* Square thumbnail: tap = open full screen, ↻ = turn, ✕ (optional) = remove */
export function Thumb(p: {
  url: string; name: string; deg: number;
  onOpen: () => void; onRotate: (d: number) => void; onRemove?: () => void;
}) {
  return (
    <div className="thumb">
      <button type="button" className="thumbmain" aria-label={"View " + p.name} title={p.name} onClick={p.onOpen}>
        <img src={p.url} alt={p.name} style={{ transform: `rotate(${p.deg}deg)` }} />
      </button>
      <button type="button" className="thumbrot" aria-label="Turn photo" title="Turn photo" onClick={() => p.onRotate(90)}>↻</button>
      {p.onRemove && <button type="button" className="thumbx" aria-label="Remove file" title="Remove file" onClick={p.onRemove}>✕</button>}
    </div>
  );
}

/* In-page full-screen viewer: the photo fills the whole screen; small floating icons for Back, Turn, Prev/Next and zoom.
   Pinch, mouse wheel or double-tap to zoom; drag to move a zoomed photo. The phone's Back button closes it (state.llLb). */
export function ImageViewer(p: {
  title: string; list: { id: string; file_name: string }[]; index: number;
  urls: Record<string, string>; rot: Record<string, number>;
  onRotate: (id: string, d: number) => void; onIndex: (i: number) => void; onClose: () => void;
}) {
  const f = p.list[p.index];
  const deg = p.rot[f.id] ?? 0;
  const odd = deg % 180 !== 0;
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [z, setZ] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef({ kind: "none" as "none" | "pan" | "pinch", x0: 0, y0: 0, px: 0, py: 0, d0: 1, z0: 1, moved: false, t0: 0 });
  const lastTap = useRef(0);
  const clampZ = (v: number) => Math.min(6, Math.max(1, v));
  const zoomTo = (v: number) => { const n = clampZ(v); setZ(n); if (n === 1) setPan({ x: 0, y: 0 }); };

  useEffect(() => { setZ(1); setPan({ x: 0, y: 0 }); }, [p.index]);
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    window.history.pushState({ ...(window.history.state ?? {}), llLb: 1 }, "", window.location.href);
    const onPop = () => p.onClose();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function close() {
    if (window.history.state?.llLb) window.history.back(); // popstate then closes the viewer
    else p.onClose();
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft" && p.index > 0) p.onIndex(p.index - 1);
      else if (e.key === "ArrowRight" && p.index < p.list.length - 1) p.onIndex(p.index + 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const dist = () => { const [a, b] = Array.from(pts.current.values()); return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  function down(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setDragging(true);
    if (pts.current.size === 1) g.current = { kind: "pan", x0: e.clientX, y0: e.clientY, px: pan.x, py: pan.y, d0: 1, z0: z, moved: false, t0: Date.now() };
    else if (pts.current.size === 2) g.current = { ...g.current, kind: "pinch", d0: dist(), z0: z, moved: true };
  }
  function move(e: React.PointerEvent) {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current;
    if (s.kind === "pinch" && pts.current.size === 2) zoomTo(s.z0 * dist() / s.d0);
    else if (s.kind === "pan") {
      const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
      if (Math.hypot(dx, dy) > 6) s.moved = true;
      if (z > 1) {
        const mx = (size.w * z) / 2, my = (size.h * z) / 2;
        setPan({ x: Math.max(-mx, Math.min(mx, s.px + dx)), y: Math.max(-my, Math.min(my, s.py + dy)) });
      }
    }
  }
  function up(e: React.PointerEvent) {
    pts.current.delete(e.pointerId);
    const s = g.current;
    if (pts.current.size === 0) {
      setDragging(false);
      if (s.kind === "pan" && !s.moved && Date.now() - s.t0 < 300) { // tap: a second tap quickly after = zoom in / out
        const now = Date.now();
        if (now - lastTap.current < 320) { zoomTo(z > 1 ? 1 : 2.5); lastTap.current = 0; } else lastTap.current = now;
      }
      g.current = { ...s, kind: "none" };
    } else if (pts.current.size === 1) {
      const [pt] = Array.from(pts.current.values());
      g.current = { kind: "pan", x0: pt.x, y0: pt.y, px: pan.x, py: pan.y, d0: 1, z0: z, moved: true, t0: 0 };
    }
  }

  const bw = odd ? size.h : size.w, bh = odd ? size.w : size.h; // a turned photo swaps width and height so it still fits the screen
  return (
    <div className="lv" role="dialog" aria-modal="true" aria-label={p.title}>
      <div className="lvstage" ref={stageRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => zoomTo(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))}>
        <img src={p.urls[f.id]} alt={f.file_name} draggable={false} className="lvimg"
          style={{
            left: (size.w - bw) / 2, top: (size.h - bh) / 2, width: bw, height: bh,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${z}) rotate(${deg}deg)`,
            transition: dragging ? "none" : "transform .18s",
          }} />
      </div>
      <div className="lvtop">
        <button type="button" className="lvb" onClick={close} title="Back to schedule" aria-label="Back to schedule">←</button>
        <span className="lvtitle">{p.title} · {p.index + 1}/{p.list.length}</span>
        <button type="button" className="lvb" onClick={close} title="Close" aria-label="Close">✕</button>
      </div>
      <div className="lvbar">
        {p.list.length > 1 && <button type="button" className="lvb" disabled={p.index === 0} onClick={() => p.onIndex(p.index - 1)} title="Previous" aria-label="Previous">‹</button>}
        <button type="button" className="lvb" onClick={() => p.onRotate(f.id, -90)} title="Turn left" aria-label="Turn left">↺</button>
        <button type="button" className="lvb" onClick={() => zoomTo(z / 1.5)} disabled={z <= 1} title="Zoom out" aria-label="Zoom out">−</button>
        <button type="button" className="lvb" onClick={() => zoomTo(z * 1.5)} disabled={z >= 6} title="Zoom in" aria-label="Zoom in">+</button>
        <button type="button" className="lvb" onClick={() => p.onRotate(f.id, 90)} title="Turn right" aria-label="Turn right">↻</button>
        {p.list.length > 1 && <button type="button" className="lvb" disabled={p.index === p.list.length - 1} onClick={() => p.onIndex(p.index + 1)} title="Next" aria-label="Next">›</button>}
      </div>
    </div>
  );
}
