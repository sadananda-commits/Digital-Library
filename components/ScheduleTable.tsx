"use client";
import { useRef } from "react";

export type Item = {
  id: string; student_id: string; kind: "class" | "homework"; day: string;
  position: number; subject: string; chapter: string; description: string; link: string | null;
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
  onUpload: (item: Item, file: File) => void;
  onOpen: (f: SFile) => void;
  onRemoveFile: (f: SFile) => void;
};

export default function ScheduleTable(p: Props) {
  const canUpload = p.isTeacher || p.kind === "homework";
  const fileInput = useRef<HTMLInputElement>(null);
  const target = useRef<Item | null>(null);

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

  return (
    <section className="stblock">
      <div className="sthead">
        <h3>{p.title}</h3>
        {p.isTeacher && <button className="stbtn" onClick={p.onAdd}>+ Add row</button>}
      </div>
      <input
        ref={fileInput}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && target.current) p.onUpload(target.current, f);
          e.target.value = "";
        }}
      />
      <div className="sttablewrap">
        <table className="sttable">
          <thead>
            <tr>
              <th>Serial no</th><th>Subject</th><th>Chapter</th>
              <th>Short description</th><th>Link</th><th>Upload files</th>
            </tr>
          </thead>
          <tbody>
            {p.rows.length === 0 && (
              <tr><td colSpan={6} className="stempty">Nothing planned.</td></tr>
            )}
            {p.rows.map((r, i) => {
              const fs = p.files.filter((f) => f.item_id === r.id);
              return (
                <tr key={r.id}>
                  <td>{i + 1}</td>
                  <td>{field(r, "subject")}</td>
                  <td>{field(r, "chapter")}</td>
                  <td>{field(r, "description")}</td>
                  <td>{field(r, "link")}</td>
                  <td>
                    {fs.map((f) => (
                      <div key={f.id} className="stfile">
                        <button className="stlink" onClick={() => p.onOpen(f)} title={f.file_name}>
                          {f.file_name}
                        </button>
                        <span className={"stbadge " + f.role}>
                          {p.kind === "homework" ? (f.role === "teacher" ? "Question" : "Answer") : "File"}
                        </span>
                        {(p.isTeacher || f.uploader_id === p.uid) && (
                          <button className="stx" aria-label="Remove file" title="Remove file"
                            onClick={() => confirm("Remove this file?") && p.onRemoveFile(f)}>✕</button>
                        )}
                      </div>
                    ))}
                    {canUpload && (
                      <button className="stbtn small"
                        onClick={() => { target.current = r; fileInput.current?.click(); }}>
                        {p.isTeacher || p.kind === "class" ? "Upload" : "Upload answer"}
                      </button>
                    )}
                    {p.isTeacher && (
                      <button className="stx" aria-label="Delete row" title="Delete row"
                        onClick={() => confirm("Delete this row and its files?") && p.onDelete(r.id)}>🗑</button>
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
