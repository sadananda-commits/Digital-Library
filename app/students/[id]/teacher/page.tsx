"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BUCKET, STATUSES, addDays, fmtDay, iso, openStored, uploadFiles } from "@/lib/schedule";
import type { Item, SFile } from "@/components/ScheduleTable";
import WizardShell from "@/components/WizardShell";
import AttachBox from "@/components/AttachBox";

type Student = { id: string; teacher_id: string; name: string };
type Draft = {
  id?: string; kind: Item["kind"]; subject: string; chapter: string;
  description: string; link: string; status: string; status_date: string;
};
const LAST = 7; // steps 0..7

export default function TeacherForm() {
  const { id: sid } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [day, setDay] = useState(iso(new Date()));
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState(0);
  const [existing, setExisting] = useState<SFile[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    const st = await supabase.from("students").select("id,teacher_id,name").eq("id", sid).maybeSingle();
    if (st.error || !st.data) { setErr(st.error?.message || "Student not found or no access."); setReady(true); return; }
    setStudent(st.data as any as Student);
    const it = await supabase.from("schedule_items").select("*").eq("student_id", sid).eq("day", day)
      .order("position").order("created_at");
    if (it.error) setErr(it.error.message);
    setItems((it.data as any as Item[]) ?? []);
    setReady(true);
  }, [supabase, sid, day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 3000); return () => clearTimeout(t); }, [note]);

  /* ---------- start / cancel ---------- */
  function startNew(kind: Item["kind"]) {
    setErr(""); setExisting([]); setPending([]); setStep(0);
    setDraft({ kind, subject: "", chapter: "", description: "", link: "", status: "Assigned", status_date: "" });
  }
  async function startEdit(it: Item) {
    setErr(""); setPending([]); setStep(0);
    setDraft({
      id: it.id, kind: it.kind, subject: it.subject, chapter: it.chapter, description: it.description,
      link: it.link ?? "", status: it.status ?? "Not Assigned", status_date: it.status_date ?? "",
    });
    const f = await supabase.from("schedule_files").select("*").eq("item_id", it.id).eq("role", "teacher").order("created_at");
    setExisting((f.data as any as SFile[]) ?? []);
  }
  function cancel() { setDraft(null); setPending([]); setExisting([]); setErr(""); }

  async function removeItem(it: Item) {
    if (!confirm(`Delete "${it.subject || "this row"}" and its files?`)) return;
    const f = await supabase.from("schedule_files").select("file_path").eq("item_id", it.id);
    const paths = (f.data ?? []).map((x: any) => x.file_path as string);
    const { error } = await supabase.from("schedule_items").delete().eq("id", it.id);
    if (error) return setErr(error.message);
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
    setNote("Deleted"); load();
  }
  async function removeExisting(f: SFile) {
    if (!confirm("Remove this file?")) return;
    const { error } = await supabase.from("schedule_files").delete().eq("id", f.id);
    if (error) return setErr(error.message);
    await supabase.storage.from(BUCKET).remove([f.file_path]);
    setExisting((x) => x.filter((y) => y.id !== f.id));
  }

  /* ---------- wizard ---------- */
  function set<K extends keyof Draft>(k: K, v: Draft[K]) { setDraft((d) => (d ? { ...d, [k]: v } : d)); }

  function next() {
    if (!draft) return;
    setErr("");
    if (step === 0 && !draft.subject.trim()) return setErr("Please type the subject.");
    if (step === 3 && draft.link.trim() && !/^https?:\/\//i.test(draft.link.trim()))
      return setErr("The link must start with http:// or https://");
    if (step < LAST) setStep(step + 1); else save();
  }
  function back() { setErr(""); if (step === 0) cancel(); else setStep(step - 1); }
  const enter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); next(); } };

  async function save() {
    if (!draft) return;
    setBusy(true); setErr("");
    const row = {
      subject: draft.subject.trim(), chapter: draft.chapter.trim(), description: draft.description.trim(),
      link: draft.link.trim() || null, status: draft.status, status_date: draft.status_date || null,
    };
    let itemId = draft.id;
    if (itemId) {
      const { error } = await supabase.from("schedule_items").update(row).eq("id", itemId);
      if (error) { setBusy(false); return setErr(error.message); }
    } else {
      const n = items.filter((i) => i.kind === draft.kind).length;
      const { data, error } = await supabase.from("schedule_items")
        .insert({ student_id: sid, kind: draft.kind, day, position: n, ...row }).select("id").single();
      if (error || !data) { setBusy(false); return setErr(error?.message || "Could not save."); }
      itemId = (data as any).id as string;
    }
    let msg = "Saved ✓";
    if (pending.length) {
      const errs = await uploadFiles(supabase, { sid, itemId: itemId!, uid, role: "teacher", files: pending });
      if (errs.length) msg = "Saved, but some files failed: " + errs.join(" | ");
    }
    setBusy(false); cancel(); setNote(msg); load();
  }

  /* ---------- screens ---------- */
  if (!ready) return <main className="wzwrap"><p>Loading…</p></main>;
  if (!uid) return <main className="wzwrap"><p>Please sign in first, then open this link again. <a href="/">Go to sign in</a></p></main>;
  if (!student) return <main className="wzwrap"><p className="sterr">{err}</p></main>;
  if (student.teacher_id !== uid)
    return <main className="wzwrap"><p>This form is for the teacher only.</p><a href={`/students/${sid}/student`}>Open the Student form</a></main>;

  /* wizard */
  if (draft) {
    const kindName = draft.kind === "class" ? "Class" : "Homework";
    const emptyAttach = existing.length === 0 && pending.length === 0;
    const skipOr = (empty: boolean) => (empty ? "Skip →" : "Next →");
    const rows: [string, string, number][] = [
      ["Subject", draft.subject, 0], ["Chapter", draft.chapter, 1], ["Short description", draft.description, 2],
      ["Link", draft.link, 3],
      ["Attachment", [...existing.map((f) => f.file_name), ...pending.map((f) => f.name)].join(", "), 4],
      ["Status", draft.status, 5], ["Date", draft.status_date, 6],
    ];
    const nextLabel = step === LAST ? "✓ Save" :
      step === 1 ? skipOr(!draft.chapter.trim()) : step === 2 ? skipOr(!draft.description.trim()) :
      step === 3 ? skipOr(!draft.link.trim()) : step === 4 ? skipOr(emptyAttach) :
      step === 6 ? skipOr(!draft.status_date) : "Next →";
    return (
      <WizardShell
        title={`${student.name} · ${kindName} · ${fmtDay(day)}${draft.id ? " · editing" : ""}`}
        step={step + 1} total={LAST + 1} onBack={back} backLabel={step === 0 ? "✕ Cancel" : "← Back"}
        onNext={next} nextLabel={nextLabel} busy={busy}>
        {step === 0 && (<>
          <h2 className="wzq">What is the subject?</h2>
          <input className="wzin" autoFocus value={draft.subject} placeholder="e.g. Science"
            onChange={(e) => set("subject", e.target.value)} onKeyDown={enter} />
        </>)}
        {step === 1 && (<>
          <h2 className="wzq">Which chapter?</h2>
          <input className="wzin" autoFocus value={draft.chapter} placeholder="e.g. Chapter 3 – Light"
            onChange={(e) => set("chapter", e.target.value)} onKeyDown={enter} />
        </>)}
        {step === 2 && (<>
          <h2 className="wzq">Short description</h2>
          <textarea className="wzin" autoFocus value={draft.description}
            placeholder={draft.kind === "class" ? "What will be covered?" : "What should the student do?"}
            onChange={(e) => set("description", e.target.value)} />
        </>)}
        {step === 3 && (<>
          <h2 className="wzq">Any link?</h2>
          <input className="wzin" autoFocus inputMode="url" value={draft.link} placeholder="https://…"
            onChange={(e) => set("link", e.target.value)} onKeyDown={enter} />
          <p className="wzhint">Optional. For example a video or quiz page.</p>
        </>)}
        {step === 4 && (<>
          <h2 className="wzq">{draft.kind === "homework" ? "Attach the questions" : "Attach a file"}</h2>
          <AttachBox existing={existing} pending={pending} uid={uid} isTeacher
            onAdd={(f) => setPending((x) => [...x, ...f])}
            onRemovePending={(i) => setPending((x) => x.filter((_, j) => j !== i))}
            onRemoveExisting={removeExisting}
            onOpen={async (f) => { const m = await openStored(supabase, f.file_path); if (m) setErr(m); }} />
          <p className="wzhint">Optional. Take a photo or choose a file, then press Next.</p>
        </>)}
        {step === 5 && (<>
          <h2 className="wzq">What is the status?</h2>
          {STATUSES.map((s) => (
            <button key={s} type="button" className={"wzopt" + (draft.status === s ? " on" : "")}
              onClick={() => set("status", s)}>{s}</button>
          ))}
        </>)}
        {step === 6 && (<>
          <h2 className="wzq">Date</h2>
          <input className="wzin" type="date" value={draft.status_date}
            onChange={(e) => set("status_date", e.target.value)} onKeyDown={enter} />
          <p className="wzhint">Optional, for example the due date.</p>
        </>)}
        {step === 7 && (<>
          <h2 className="wzq">Check and save</h2>
          {rows.map(([label, val, idx]) => (
            <div key={label} className="wzrev">
              <div><small>{label}</small><div>{val || <i>—</i>}</div></div>
              <button type="button" className="stbtn small" onClick={() => setStep(idx)}>Edit</button>
            </div>
          ))}
        </>)}
        {err && <p className="sterr">{err}</p>}
      </WizardShell>
    );
  }

  /* home: choose the day, see entries, add / edit / delete */
  const group = (kind: Item["kind"], title: string) => {
    const rows = items.filter((i) => i.kind === kind);
    return (
      <section className="wzsec">
        <div className="wzsechead"><h3>{title}</h3>
          <button className="stbtn" onClick={() => startNew(kind)}>+ Add {kind === "class" ? "class" : "homework"}</button></div>
        {rows.length === 0 && <p className="wzhint">Nothing yet.</p>}
        {rows.map((it, i) => (
          <div key={it.id} className="wzitem">
            <div className="wzitemtxt">
              <b>{i + 1}. {it.subject || "(no subject)"}</b>
              <small>{it.chapter}</small>
              <span className={"stbadge st-" + (it.status || "").toLowerCase().replace(/ /g, "-")}>{it.status}</span>
              {it.status_date && <small>Date: {it.status_date}</small>}
            </div>
            <div className="wzitemact">
              <button className="stbtn small" onClick={() => startEdit(it)}>Edit</button>
              <button className="stbtn small danger" onClick={() => removeItem(it)}>Delete</button>
            </div>
          </div>
        ))}
      </section>
    );
  };

  return (
    <main className="wzwrap home">
      <div className="wzhead">
        <a className="stbtn small" href={`/students/${sid}`}>← Table</a>
        <b>{student.name} · Teacher form</b>
      </div>
      <div className="wzday">
        <button className="stbtn" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day">‹</button>
        <input className="wzin" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button className="stbtn" onClick={() => setDay(addDays(day, 1))} aria-label="Next day">›</button>
      </div>
      <p className="wzhint center">{fmtDay(day)}</p>
      {note && <p className="wztoast">{note}</p>}
      {err && <p className="sterr" onClick={() => setErr("")}>{err}</p>}
      {group("class", "Class")}
      {group("homework", "Homework")}
    </main>
  );
}
