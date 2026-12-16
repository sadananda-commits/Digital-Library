"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { STATUSES, prepareFile } from "@/lib/schedule";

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
};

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
      if (key === "link" && val)
        return <a href={val} target="_blank" rel="noopener noreferrer">Open link</a>;
      return <span>{val}</span>;
    }
    return (
      <input
        className="stinput"
        defaultValue={val}
        placeholder={key === "link" ? "https://…" : ""}
        aria-label={key}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v === val) return;
          if (key === "link" && v && !/^https?:\/\//i.test(v)) {
            alert("Links must start with http:// or https://");
            e.target.value = val;
            return;
          }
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

  function fileLine(f: SFile) {
    return (
      <div key={f.id} className="stfile">
        <button className="stlink" onClick={() => p.onOpen(f)} title={"Open " + f.file_name}>
          📄 {f.file_name}
        </button>
        {(p.isTeacher || f.role === "student" || f.uploader_id === p.uid) && (
          <button className="stx" aria-label="Remove file" title="Remove file"
            onClick={() => confirm("Remove this file?") && p.onRemoveFile(f)}>✕</button>
        )}
      </div>
    );
  }

  return (
    <section className="stblock">
      <div className="sthead">
        <h3>{p.title}</h3>
        {p.isTeacher && <button className="stbtn" onClick={p.onAdd}>+ Add row</button>}
      </div>
      <div className="sttablewrap">
        <table className="sttable">
          <thead>
            <tr>
              <th>Serial no</th><th>Subject</th><th>Chapter</th>
              <th>Short description</th><th>Link</th><th>Status / Date</th><th>Upload files</th>
            </tr>
          </thead>
          <tbody>
            {p.rows.length === 0 && (
              <tr><td colSpan={7} className="stempty">Nothing planned.</td></tr>
            )}
            {p.rows.map((r, i) => {
              const fs = p.files.filter((f) => f.item_id === r.id);
              const teacherFiles = fs.filter((f) => f.role === "teacher");
              const studentFiles = fs.filter((f) => f.role === "student");
              return (
                <tr key={r.id}>
                  <td data-label="Serial no">{i + 1}</td>
                  <td data-label="Subject">{field(r, "subject")}</td>
                  <td data-label="Chapter">{field(r, "chapter")}</td>
                  <td data-label="Short description">{field(r, "description")}</td>
                  <td data-label="Link">{field(r, "link")}</td>
                  <td data-label="Status / Date">{statusCell(r)}</td>
                  <td data-label="Upload files">
                    <div className="upcols">
                      <div className="upbox">
                        <div className="uphd">Teacher{teacherFiles.length ? ` (${teacherFiles.length})` : ""}</div>
                        {teacherFiles.length === 0 && <div className="stnone">—</div>}
                        {teacherFiles.map(fileLine)}
                        {canUpload && p.isTeacher && (
                          <UploadCell label="Save"
                            onSave={(files) => p.onUpload(r, files)} />
                        )}
                      </div>
                      <div className="upbox">
                        <div className="uphd">Student{studentFiles.length ? ` (${studentFiles.length})` : ""}</div>
                        {studentFiles.length === 0 && <div className="stnone">—</div>}
                        {studentFiles.map(fileLine)}
                        {canUpload && !p.isTeacher && (
                          <UploadCell label="Save"
                            onSave={(files) => p.onUpload(r, files)} />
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
