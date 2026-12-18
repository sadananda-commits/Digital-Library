"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type PointerEvent as RPointerEvent } from "react";
import { STATUSES, prepareFile } from "@/lib/schedule";
import { Thumb, isImg } from "@/components/ImageViewer";
import { LinkPicker, LinkView } from "@/components/LinkPicker";
import type { BookRef } from "@/lib/links";
import { STATUS_ICON, subjectIcon } from "@/lib/ui";

export type Item = {
  id: string; student_id: string; kind: "class" | "homework"; day: string;
  position: number; subject: string; chapter: string; description: string; link: string | null;
  status: string; status_date: string | null;
};
export type SFile = {
  id: string; item_id: string; student_id: string; uploader_id: string;
  role: "teacher" | "student"; file_path: string; file_name: string;
};

type Props = {
  title: string;
  kind: Item["kind"];
  rows: Item[];
  files: SFile[];
  isTeacher: boolean;
  uid: string;
  onAdd: () => void;
  onSave: (id: string, patch: Partial<Item>) => void;
  onDelete: (id: string) => void;
  onUpload: (item: Item, files: File[]) => Promise<void>;
  onOpen: (f: SFile) => void;
  onRemoveFile: (f: SFile) => void;
  thumbs: Record<string, string>;                     // file id -> signed URL (images)
  rot: Record<string, number>;                        // file id -> turned degrees
  onRotate: (id: string, d: number) => void;
  onView: (title: string, list: SFile[], f: SFile) => void; // full-screen viewer
  books: BookRef[];                                   // library books for the Link dropdown
  hidden: string[];                                   // hidden column keys
  onToggleCol: (key: string) => void;
};

/* Column widths (px). They fill the screen on a laptop; drag the edge of a header to make a column wider or narrower. */
const WKEY = "ll.colw";
const BASE: Record<string, number> = { serial: 56, subject: 160, chapter: 135, description: 210, link: 200, status: 160, files: 270 };
const MINW = 56;

const HICON: Record<string, string> = { serial: "#", subject: "📚", chapter: "📖", description: "📝", link: "🔗", status: "🚦", files: "📎" };

const COLS: [string, string][] = [
  ["serial", "Serial no"], ["subject", "Subject"], ["chapter", "Chapter"],
  ["description", "Short description"], ["link", "Link"], ["status", "Status / Date"],
];

/* A text box that shows ALL of its text: it wraps and grows taller as the text (or the column) needs it */
function AutoText({ value, label, onCommit }: { value: string; label: string; onCommit: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = el.scrollHeight + (el.offsetHeight - el.clientHeight) + "px"; };
  useLayoutEffect(fit);
  useEffect(() => {
    // fit again once the page, fonts and column widths have settled, and when the window changes size
    const raf = requestAnimationFrame(fit);
    const t = setTimeout(fit, 300);
    (document as any).fonts?.ready?.then(fit);
    window.addEventListener("resize", fit);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); window.removeEventListener("resize", fit); };
  }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } }); // a column was dragged wider or narrower
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <textarea ref={ref} className="stinput stwrap" rows={1} defaultValue={value} aria-label={label}
      onInput={fit}
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== value) onCommit(v); }} />
  );
}

/* Choose file(s) from the computer, see their names, then press Save */
function UploadCell({ label, onSave }: { label: string; onSave: (files: File[]) => Promise<void> }) {
  const [picked, setPicked] = useState<File[]>([]);
  const [state, setState] = useState<"" | "busy" | "done">("");
  const ref = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);

  async function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files ?? []);
    e.target.value = ""; // so the same camera can be used again straight away
    if (!list.length) return;
    const stamp = Date.now();
    const photos = await Promise.all(list.map(async (f, i) => {
      const small = await prepareFile(f); // shrink big phone photos
      return new File([small], `photo-${stamp}-${i + 1}.jpg`, { type: small.type || "image/jpeg" });
    }));
    setPicked((old) => [...old, ...photos]);
    setState("");
  }

  async function save() {
    if (!picked.length) return;
    setState("busy");
    await onSave(picked);
    setPicked([]);
    if (ref.current) ref.current.value = "";
    if (cam.current) cam.current.value = "";
    setState("done");
    setTimeout(() => setState(""), 2500);
  }

  return (
    <div className="stup">
      <div className="stuprow">
        <label className="uplink">
          + Choose file
          <input ref={ref} type="file" multiple hidden
            onChange={(e) => { setPicked(Array.from(e.target.files ?? [])); setState(""); }} />
        </label>
        <label className="uplink">
          📷 Take photo
          <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={addPhotos} />
        </label>
      </div>
      {picked.map((f, i) => <div key={i} className="stpicked" title={f.name}>{f.name}</div>)}
      {picked.length > 0 && (
        <button className="stbtn small" disabled={state === "busy"} onClick={save}>
          {state === "busy" ? "Saving…" : label}
        </button>
      )}
      {state === "done" && <span className="stok">Saved ✓</span>}
    </div>
  );
}

export default function ScheduleTable(p: Props) {
  const canUpload = true; // teachers and students can add files or photos on every row

  function field(r: Item, key: "subject" | "chapter" | "description" | "link") {
    const val = (r[key] ?? "") as string;
    if (!p.isTeacher) {
      if (key === "link") return val ? <LinkView value={val} books={p.books} /> : <span />;
      return <span className="wraptext">{val}</span>;
    }
    if (key === "link")
      return <LinkPicker value={val} books={p.books} onChange={(v) => p.onSave(r.id, { link: v || null })} />;
    if (key === "description" || key === "chapter")
      return <AutoText value={val} label={key} onCommit={(v) => p.onSave(r.id, { [key]: v } as Partial<Item>)} />;
    return (
      <input
        className="stinput"
        defaultValue={val}
        aria-label={key}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v === val) return;
          p.onSave(r.id, { [key]: v } as Partial<Item>);
        }}
      />
    );
  }

  function statusCell(r: Item) {
    const cls = "stbadge st-" + (r.status || "").toLowerCase().replace(/ /g, "-");
    if (!p.isTeacher)
      return (<div><span className={cls}>{STATUS_ICON[r.status]} {r.status}</span>{r.status_date && <div><small>Date: {r.status_date}</small></div>}</div>);
    return (
      <div>
        <select className="stinput" aria-label="Status" defaultValue={r.status}
          onChange={(e) => p.onSave(r.id, { status: e.target.value })}>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_ICON[s]} {s}</option>)}
        </select>
        <label className="stdate">Date
          <input type="date" className="stinput" defaultValue={r.status_date ?? ""}
            onChange={(e) => p.onSave(r.id, { status_date: e.target.value || null })} />
        </label>
      </div>
    );
  }

  const show = (k: string) => !p.hidden.includes(k);
  const visible = COLS.filter(([k]) => show(k));

  /* ----- column widths: fill the available width, remembered after dragging ----- */
  const wrapRef = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const wref = useRef<Record<string, number>>({});
  useEffect(() => {
    const load = () => { try { const w = JSON.parse(localStorage.getItem(WKEY) || "{}"); wref.current = w; setWidths(w); } catch { /* ignore */ } };
    load();
    window.addEventListener("ll-colw", load); // the other table changed the widths
    return () => window.removeEventListener("ll-colw", load);
  }, []);
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el); setAvail(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const keys = [...visible.map(([k]) => k), "files"];
  const baseSum = keys.reduce((a, k) => a + BASE[k], 0);
  const fill = avail > 0 ? Math.max(1, (avail - 2) / baseSum) : 1; // only grow to fill the screen
  const eff: Record<string, number> = {};
  keys.forEach((k) => { eff[k] = Math.round(widths[k] ?? BASE[k] * fill); });
  const total = keys.reduce((a, k) => a + eff[k], 0);

  function startResize(e: RPointerEvent, k: string) {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = eff[k];
    const move = (ev: PointerEvent) => {
      const nw = { ...wref.current, [k]: Math.max(MINW, Math.round(w0 + ev.clientX - x0)) };
      wref.current = nw; setWidths(nw);
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      try { localStorage.setItem(WKEY, JSON.stringify(wref.current)); } catch { /* ignore */ }
      window.dispatchEvent(new Event("ll-colw"));
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  }
  function resetWidths() {
    wref.current = {}; setWidths({});
    try { localStorage.removeItem(WKEY); } catch { /* ignore */ }
    window.dispatchEvent(new Event("ll-colw"));
  }

  function canRemove(f: SFile) { return p.isTeacher || f.role === "student" || f.uploader_id === p.uid; }

  function fileLine(f: SFile) {
    return (
      <div key={f.id} className="stfile">
        <button className="stlink" onClick={() => p.onOpen(f)} title={"Open " + f.file_name}>
          📄 {f.file_name}
        </button>
        {canRemove(f) && (
          <button className="stx" aria-label="Remove file" title="Remove file"
            onClick={() => confirm("Remove this file?") && p.onRemoveFile(f)}>✕</button>
        )}
      </div>
    );
  }

  /* images show as thumbnails by default, other files as links */
  function fileBox(r: Item, who: "Teacher" | "Student", list: SFile[]) {
    const pics = list.filter((f) => isImg(f.file_name) && p.thumbs[f.id]);
    const others = list.filter((f) => !pics.includes(f));
    const title = `${r.subject || (r.kind === "class" ? "Class" : "Homework")} · ${who}`;
    return (
      <>
        {list.length === 0 && <div className="stnone">—</div>}
        {pics.length > 0 && (
          <div className="thgrid">
            {pics.map((f) => (
              <Thumb key={f.id} url={p.thumbs[f.id]} name={f.file_name} deg={p.rot[f.id] ?? 0}
                onOpen={() => p.onView(title, pics, f)} onRotate={(d) => p.onRotate(f.id, d)}
                onRemove={canRemove(f) ? () => confirm("Remove this file?") && p.onRemoveFile(f) : undefined} />
            ))}
          </div>
        )}
        {others.map(fileLine)}
      </>
    );
  }

  return (
    <section className={`stblock k-${p.kind}`}>
      <div className="sthead">
        <h3><span className="kico">{p.kind === "class" ? "📘" : "📝"}</span>{p.title}<span className="kcount">{p.rows.length}</span></h3>
        <span className="sthact">
          <details className="stcols">
            <summary>⚙ Columns{p.hidden.length ? ` (${p.hidden.length} hidden)` : ""}</summary>
            <div className="stcolsmenu">
              {COLS.map(([k, l]) => (
                <label key={k}><input type="checkbox" checked={show(k)} onChange={() => p.onToggleCol(k)} /> {l}</label>
              ))}
              <button type="button" className="stlink" onClick={resetWidths}>↔ Reset column widths</button>
            </div>
          </details>
          {p.isTeacher && <button className="stbtn" onClick={p.onAdd}>+ Add row</button>}
        </span>
      </div>
      <div className="sttablewrap" ref={wrapRef}>
        <table className="sttable stfixed" style={{ ["--tw" as any]: total + "px" }}>
          <colgroup>{keys.map((k) => <col key={k} style={{ width: eff[k] }} />)}</colgroup>
          <thead>
            <tr>
              {COLS.filter(([k]) => show(k)).map(([k, l]) => (
                <th key={k} title={l}><span className="thico">{HICON[k]}</span>{k === "serial" ? "" : l}
                  <button className="thhide" title={`Hide "${l}"`} aria-label={`Hide ${l}`} onClick={() => p.onToggleCol(k)}>–</button>
                  <span className="thresize" title="Drag to change the column width" onPointerDown={(e) => startResize(e, k)} />
                </th>
              ))}
              <th><span className="thico">{HICON.files}</span>Files<span className="thresize" title="Drag to change the column width" onPointerDown={(e) => startResize(e, "files")} /></th>
            </tr>
          </thead>
          <tbody>
            {p.rows.length === 0 && (
              <tr><td colSpan={visible.length + 1} className="stempty">Nothing planned.</td></tr>
            )}
            {p.rows.map((r, i) => {
              const fs = p.files.filter((f) => f.item_id === r.id);
              const teacherFiles = fs.filter((f) => f.role === "teacher");
              const studentFiles = fs.filter((f) => f.role === "student");
              return (
                <tr key={r.id} data-st={r.status}>
                  {show("serial") && <td data-label="Serial no"><span className="sno">{i + 1}</span></td>}
                  {show("subject") && <td data-label="Subject"><div className="subj"><span className="sico">{subjectIcon(r.subject, r.kind)}</span><div className="subjin">{field(r, "subject")}</div></div></td>}
                  {show("chapter") && <td data-label="Chapter">{field(r, "chapter")}</td>}
                  {show("description") && <td data-label="Short description">{field(r, "description")}</td>}
                  {show("link") && <td data-label="Link">{field(r, "link")}</td>}
                  {show("status") && <td data-label="Status / Date">{statusCell(r)}</td>}
                  <td data-label="Files">
                    <div className="upcols">
                      <div className="upbox">
                        <div className="uphd">Teacher{teacherFiles.length ? ` (${teacherFiles.length})` : ""}</div>
                        {fileBox(r, "Teacher", teacherFiles)}
                        {canUpload && p.isTeacher && (
                          <UploadCell label="Save" onSave={(files) => p.onUpload(r, files)} />
                        )}
                      </div>
                      <div className="upbox">
                        <div className="uphd">Student{studentFiles.length ? ` (${studentFiles.length})` : ""}</div>
                        {fileBox(r, "Student", studentFiles)}
                        {canUpload && !p.isTeacher && (
                          <UploadCell label="Save" onSave={(files) => p.onUpload(r, files)} />
                        )}
                      </div>
                    </div>
                    {p.isTeacher && (
                      <button className="stx upsmall" aria-label="Delete row" title="Delete row"
                        onClick={() => confirm("Delete this row and its files?") && p.onDelete(r.id)}>🗑 Delete row</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
