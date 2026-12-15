"use client";
import { useEffect, useMemo, useRef } from "react";
import type { SFile } from "./ScheduleTable";

type Props = {
  existing: SFile[]; pending: File[]; uid: string; isTeacher: boolean; removeAny?: boolean;
  onAdd: (f: File[]) => void; onRemovePending: (i: number) => void;
  onRemoveExisting: (f: SFile) => void; onOpen: (f: SFile) => void;
};

/* One-tap camera, or choose a file from the phone / computer */
export default function AttachBox(p: Props) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const urls = useMemo(
    () => p.pending.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : "")),
    [p.pending]
  );
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);

  function got(e: React.ChangeEvent<HTMLInputElement>, camera: boolean) {
    let fs = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (camera) fs = fs.map((f, i) => new File([f], `photo-${Date.now()}-${i}.jpg`, { type: f.type || "image/jpeg" }));
    if (fs.length) p.onAdd(fs);
  }

  return (
    <div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => got(e, true)} />
      <input ref={pick} type="file" multiple hidden onChange={(e) => got(e, false)} />
      <div className="wzrow">
        <button type="button" className="wzbig" onClick={() => cam.current?.click()}>📷 Take a photo</button>
        <button type="button" className="wzbig" onClick={() => pick.current?.click()}>📁 Choose a file</button>
      </div>

      {p.existing.map((f) => (
        <div key={f.id} className="wzfile">
          <button type="button" className="stlink" onClick={() => p.onOpen(f)}>📄 {f.file_name}</button>
          {(p.isTeacher || p.removeAny || f.uploader_id === p.uid) && (
            <button type="button" className="stx" aria-label="Remove file" onClick={() => p.onRemoveExisting(f)}>✕</button>
          )}
        </div>
      ))}
      {p.pending.map((f, i) => (
        <div key={i} className="wzfile">
          {urls[i] ? <img src={urls[i]} alt="" className="wzthumb" /> : <span>📄</span>}
          <span className="wzfname">{f.name} <small>(not saved yet)</small></span>
          <button type="button" className="stx" aria-label="Remove" onClick={() => p.onRemovePending(i)}>✕</button>
        </div>
      ))}
    </div>
  );
}
