"use client";
import { useCallback, useEffect, useState } from "react";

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

/* In-page full-screen viewer. The phone's Back button closes it (one history entry, state.llLb). */
export function ImageViewer(p: {
  title: string; list: { id: string; file_name: string }[]; index: number;
  urls: Record<string, string>; rot: Record<string, number>;
  onRotate: (id: string, d: number) => void; onIndex: (i: number) => void; onClose: () => void;
}) {
  const f = p.list[p.index];
  const deg = p.rot[f.id] ?? 0;
  const odd = deg % 180 !== 0;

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

  return (
    <div className="lbox" role="dialog" aria-modal="true" aria-label={p.title}>
      <div className="lbtop">
        <button type="button" className="lbbtn" onClick={close}>← Back to schedule</button>
        <span className="lbtitle">{p.title} · {p.index + 1}/{p.list.length}</span>
        <button type="button" className="lbbtn" onClick={close} aria-label="Close">✕</button>
      </div>
      <div className="lbimgwrap" onClick={close}>
        <img src={p.urls[f.id]} alt={f.file_name} className="lbimg" onClick={(e) => e.stopPropagation()}
          style={{
            transform: `rotate(${deg}deg)`,
            ...(odd ? { maxWidth: "calc(100dvh - 170px)", maxHeight: "calc(100vw - 16px)" } : {}),
          }} />
      </div>
      <div className="lbnav">
        {p.list.length > 1
          ? <button type="button" className="lbbtn" disabled={p.index === 0} onClick={() => p.onIndex(p.index - 1)}>‹ Prev</button>
          : <span />}
        <span className="lbrot">
          <button type="button" className="lbbtn" onClick={() => p.onRotate(f.id, -90)} aria-label="Turn left">↺ Turn</button>
          <button type="button" className="lbbtn" onClick={() => p.onRotate(f.id, 90)} aria-label="Turn right">Turn ↻</button>
        </span>
        {p.list.length > 1
          ? <button type="button" className="lbbtn" disabled={p.index === p.list.length - 1} onClick={() => p.onIndex(p.index + 1)}>Next ›</button>
          : <span />}
      </div>
    </div>
  );
}
