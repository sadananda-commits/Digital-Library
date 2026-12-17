"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { STATUSES, prepareFile } from "@/lib/schedule";
import { Thumb, isImg } from "@/components/ImageViewer";
import { LinkPicker, LinkView } from "@/components/LinkPicker";
import type { BookRef } from "@/lib/links";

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

const COLS: [string, string][] = [
  ["serial", "Serial no"], ["subject", "Subject"], ["chapter", "Chapter"],
  ["description", "Short description"], ["link", "Link"], ["status", "Status / Date"],
];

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
      return <span>{val}</span>;
    }
    if (key === "link")
      return <LinkPicker value={val} books={p.books} onChange={(v) => p.onSave(r.id, { link: v || null })} />;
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
      return (<div><span className={cls}>{r.status}</span>{r.status_date && <div><small>Date: {r.status_date}</small></div>}</div>);
    return (
      <div>
        <select className="stinput" aria-label="Status" defaultValue={r.status}
          onChange={(e) => p.onSave(r.id, { status: e.target.value })}>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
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
  const mw = 250 + 120 * visible.length;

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
    <section className="stblock">
      <div className="sthead">
        <h3>{p.title}</h3>
        <span className="sthact">
          <details className="stcols">
            <summary>⚙ Columns{p.hidden.length ? ` (${p.hidden.length} hidden)` : ""}</summary>
            <div className="stcolsmenu">
              {COLS.map(([k, l]) => (
                <label key={k}><input type="checkbox" checked={show(k)} onChange={() => p.onToggleCol(k)} /> {l}</label>
              ))}
            </div>
          </details>
          {p.isTeacher && <button className="stbtn" onClick={p.onAdd}>+ Add row</button>}
        </span>
      </div>
      <div className="sttablewrap">
        <table className="sttable" style={{ ["--mw" as any]: mw + "px" }}>
          <thead>
            <tr>
              {COLS.filter(([k]) => show(k)).map(([k, l]) => (
                <th key={k}>{l}
                  <button className="thhide" title={`Hide "${l}"`} aria-label={`Hide ${l}`} onClick={() => p.onToggleCol(k)}>–</button>
                </th>
              ))}
              <th>Files</th>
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
                <tr key={r.id}>
                  {show("serial") && <td data-label="Serial no">{i + 1}</td>}
                  {show("subject") && <td data-label="Subject">{field(r, "subject")}</td>}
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
