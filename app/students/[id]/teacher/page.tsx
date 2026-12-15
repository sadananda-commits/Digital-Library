"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BUCKET, STATUSES, addDays, fmtDay, iso, openStored, uploadFiles } from "@/lib/schedule";
import type { Item, SFile } from "@/components/ScheduleTable";
import WizardShell, { Screen } from "@/components/WizardShell";
import AttachBox from "@/components/AttachBox";

type Student = { id: string; teacher_id: string; name: string };
type SC = { subject: string; chapter: string };
type Draft = {
  id?: string; kind: Item["kind"]; subject: string; chapter: string;
  description: string; link: string; status: string; status_date: string;
};
type AFile = SFile & { created_at?: string };
const isImg = (n: string) => /\.(jpe?g|png|webp|gif)$/i.test(n);
const NEW = "__new__";
const LAST = 6; // steps 0..6

export default function TeacherForm() {
  const { id: sid } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [day, setDay] = useState(iso(new Date()));
  const [items, setItems] = useState<Item[]>([]);
  const [sc, setSc] = useState<SC[]>([]);
  const [tab, setTab] = useState<Item["kind"]>("homework");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState(0);
  const [subjMode, setSubjMode] = useState<"pick" | "new">("pick");
  const [chapMode, setChapMode] = useState<"pick" | "new">("pick");
  const [existing, setExisting] = useState<SFile[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [ready, setReady] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [answers, setAnswers] = useState<AFile[]>([]);        // student answer files for the shown day
  const [questions, setQuestions] = useState<AFile[]>([]);    // teacher question files for the shown day
  const [lb, setLb] = useState<{ title: string; list: AFile[]; i: number } | null>(null); // full-screen viewer
  const [openAns, setOpenAns] = useState<string | null>(null); // item whose answers are expanded
  const [thumbs, setThumbs] = useState<Record<string, string>>({}); // file id -> signed URL (images)

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    setIsGuest(!!(u.user as any).is_anonymous);
    const st = await supabase.from("students").select("id,teacher_id,name").eq("id", sid).maybeSingle();
    if (st.error || !st.data) { setErr(st.error?.message || "Student not found or no access."); setReady(true); return; }
    setStudent(st.data as any as Student);
    const it = await supabase.from("schedule_items").select("*").eq("student_id", sid).eq("day", day)
      .order("position").order("created_at");
    if (it.error) setErr(it.error.message);
    const loaded = (it.data as any as Item[]) ?? [];
    setItems(loaded);
    const hw = loaded.map((x) => x.id); // class and homework rows both can carry files
    if (hw.length) {
      const af = await supabase.from("schedule_files").select("*").in("item_id", hw).order("created_at");
      if (af.error) setErr(af.error.message);
      const all = (af.data as any as AFile[]) ?? [];
      setAnswers(all.filter((x) => x.role === "student"));
      setQuestions(all.filter((x) => x.role === "teacher"));
    } else { setAnswers([]); setQuestions([]); }
    const list = await supabase.from("subject_chapters").select("subject,chapter")
      .eq("teacher_id", u.user.id).order("subject").order("chapter");
    setSc(list.error ? [] : ((list.data as any as SC[]) ?? []));
    setReady(true);
  }, [supabase, sid, day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setOpenAns(null); setThumbs({}); }, [day]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 3000); return () => clearTimeout(t); }, [note]);

  const subjects = useMemo(() => Array.from(new Set(sc.map((x) => x.subject))), [sc]);
  const chaptersOf = useCallback(
    (s: string) => sc.filter((x) => x.subject === s && x.chapter).map((x) => x.chapter), [sc]);

  /* ---------- start / cancel ---------- */
  function startNew(kind: Item["kind"]) {
    setErr(""); setExisting([]); setPending([]); setStep(0);
    setSubjMode(subjects.length ? "pick" : "new"); setChapMode("pick");
    setDraft({ kind, subject: "", chapter: "", description: "", link: "", status: "Assigned", status_date: "" });
  }
  async function startEdit(it: Item) {
    setErr(""); setPending([]); setStep(0);
    setSubjMode(!it.subject || subjects.includes(it.subject) ? "pick" : "new");
    setChapMode(!it.chapter || chaptersOf(it.subject).includes(it.chapter) ? "pick" : "new");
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

  /* ---------- student answers ---------- */
  const answersOf = useCallback((itemId: string) => answers.filter((a) => a.item_id === itemId), [answers]);
  const questionsOf = useCallback((itemId: string) => questions.filter((a) => a.item_id === itemId), [questions]);
  async function toggleAnswers(it: Item) {
    if (openAns === it.id) { setOpenAns(null); return; }
    setOpenAns(it.id);
    const imgs = [...questionsOf(it.id), ...answersOf(it.id)].filter((f) => isImg(f.file_name) && !thumbs[f.id]);
    if (!imgs.length) return;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(imgs.map((f) => f.file_path), 3600);
    if (error || !data) return setErr(error?.message || "Could not load the answer photos.");
    setThumbs((t) => {
      const n = { ...t };
      data.forEach((d, i) => { if (d.signedUrl) n[imgs[i].id] = d.signedUrl; });
      return n;
    });
  }

  /* full-screen viewer: opens inside the page, so "Back" returns to the same day's list */
  function viewFile(title: string, list: AFile[], f: AFile) {
    const imgs = list.filter((x) => isImg(x.file_name) && thumbs[x.id]);
    const i = imgs.findIndex((x) => x.id === f.id);
    if (i >= 0) setLb({ title, list: imgs, i });
  }
  function closeLb() {
    setLb(null);
    if (typeof window !== "undefined" && window.history.state?.llLb) window.history.back();
  }
  useEffect(() => {
    if (!lb) return;
    // the phone's own Back button / swipe-back also closes the viewer instead of leaving the page
    window.history.pushState({ ...(window.history.state ?? {}), llLb: 1 }, "", window.location.href);
    const onPop = () => setLb(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [lb !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- wizard ---------- */
  function set<K extends keyof Draft>(k: K, v: Draft[K]) { setDraft((d) => (d ? { ...d, [k]: v } : d)); }
  function pickSubject(v: string) {
    if (v === NEW) { setSubjMode("new"); setChapMode("new"); setDraft((d) => d && { ...d, subject: "", chapter: "" }); }
    else { setChapMode("pick"); setDraft((d) => d && { ...d, subject: v, chapter: "" }); }
  }
  function pickChapter(v: string) {
    if (v === NEW) { setChapMode("new"); set("chapter", ""); } else set("chapter", v);
  }

  function next() {
    if (!draft) return;
    setErr("");
    if (step === 0) {
      let s = draft.subject.trim(), c = draft.chapter.trim();
      if (!s) return setErr("Please choose or type the subject.");
      const sameS = sc.find((x) => x.subject.toLowerCase() === s.toLowerCase());
      if (sameS) s = sameS.subject; // reuse the saved spelling
      const sameC = sc.find((x) => x.subject === s && x.chapter && x.chapter.toLowerCase() === c.toLowerCase());
      if (sameC) c = sameC.chapter;
      setDraft({ ...draft, subject: s, chapter: c });
    }
    if (step === 2 && draft.link.trim() && !/^https?:\/\//i.test(draft.link.trim()))
      return setErr("The link must start with http:// or https://");
    if (step < LAST) setStep(step + 1); else save();
  }
  function back() { setErr(""); if (step === 0) cancel(); else setStep(step - 1); }
  const enter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); next(); } };

  async function remember(subject: string, chapter: string) {
    if (sc.some((x) => x.subject === subject && x.chapter === chapter)) return;
    const { error } = await supabase.from("subject_chapters").insert({ teacher_id: uid, subject, chapter });
    if (error && error.code !== "23505") setErr("Saved, but the subject list could not be updated: " + error.message);
  }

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
      // the database assigns the next serial position (1, 2, 3 ...) on its own
      const { data, error } = await supabase.from("schedule_items")
        .insert({ student_id: sid, kind: draft.kind, day, ...row }).select("id").single();
      if (error || !data) { setBusy(false); return setErr(error?.message || "Could not save."); }
      itemId = (data as any).id as string;
    }
    await remember(row.subject, row.chapter);
    let msg = "Saved ✓";
    if (pending.length) {
      const errs = await uploadFiles(supabase, { sid, itemId: itemId!, uid, role: "teacher", files: pending });
      if (errs.length) msg = "Saved, but some files failed: " + errs.join(" | ");
    }
    setBusy(false); cancel(); setNote(msg); load();
  }

  async function signOut() { await supabase.auth.signOut(); window.location.href = "/login"; }

  /* ---------- screens ---------- */
  if (!ready) return <main className="wzwrap"><p>Loading…</p></main>;
  if (!uid) return <main className="wzwrap"><p>Please sign in first, then open this link again. <a href="/login">Go to sign in</a></p></main>;
  if (!student) return <main className="wzwrap"><p className="sterr">{err}</p></main>;
  if (isGuest)
    return <main className="wzwrap"><p>This form is for the teacher only.</p><a href={`/students/${sid}/student`}>Open the Student form</a></main>;

  if (draft) {
    const kindName = draft.kind === "class" ? "Class" : "Homework";
    const emptyAttach = existing.length === 0 && pending.length === 0;
    const skipOr = (empty: boolean) => (empty ? "Skip →" : "Next →");
    const chapters = chaptersOf(draft.subject.trim());
    const chapterAsText = chapMode === "new" || subjMode === "new" || chapters.length === 0;
    const rows: [string, string, number][] = [
      ["Subject", draft.subject, 0], ["Chapter", draft.chapter, 0], ["Description", draft.description, 1],
      ["Link", draft.link, 2],
      ["Attachment", [...existing.map((f) => f.file_name), ...pending.map((f) => f.name)].join(", "), 3],
      ["Status", draft.status, 4], ["Date", draft.status_date, 5],
    ];
    const nextLabel = step === LAST ? "✓ Save" :
      step === 1 ? skipOr(!draft.description.trim()) : step === 2 ? skipOr(!draft.link.trim()) :
      step === 3 ? skipOr(emptyAttach) : step === 5 ? skipOr(!draft.status_date) : "Next →";
    return (
      <WizardShell
        title={`${student.name} · ${kindName} · ${fmtDay(day)}${draft.id ? " · editing" : ""}`}
        libraryLink step={step + 1} total={LAST + 1} onBack={back} backLabel={step === 0 ? "✕ Cancel" : "← Back"}
        onNext={next} nextLabel={nextLabel} busy={busy}>
        {step === 0 && (<>
          <h2 className="wzq">Subject and chapter</h2>
          <label className="wzlab">Subject</label>
          {subjMode === "pick" ? (
            <select className="wzin" value={draft.subject} onChange={(e) => pickSubject(e.target.value)}>
              <option value="">Select subject…</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              <option value={NEW}>➕ Add new subject…</option>
            </select>
          ) : (
            <div className="wzinline">
              <input className="wzin" autoFocus placeholder="New subject, e.g. Science" value={draft.subject}
                onChange={(e) => set("subject", e.target.value)} />
              {subjects.length > 0 && (
                <button type="button" className="stbtn small"
                  onClick={() => { setSubjMode("pick"); setChapMode("pick"); setDraft({ ...draft, subject: "", chapter: "" }); }}>
                  List
                </button>
              )}
            </div>
          )}
          {draft.subject.trim() !== "" && (<>
            <label className="wzlab">Chapter <small>(optional)</small></label>
            {chapterAsText ? (
              <div className="wzinline">
                <input className="wzin" placeholder="New chapter, e.g. Chapter 3 – Light" value={draft.chapter}
                  onChange={(e) => set("chapter", e.target.value)} />
                {subjMode === "pick" && chapters.length > 0 && (
                  <button type="button" className="stbtn small"
                    onClick={() => { setChapMode("pick"); set("chapter", ""); }}>List</button>
                )}
              </div>
            ) : (
              <select className="wzin" value={draft.chapter} onChange={(e) => pickChapter(e.target.value)}>
                <option value="">No chapter</option>
                {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value={NEW}>➕ Add new chapter…</option>
              </select>
            )}
          </>)}
        </>)}
        {step === 1 && (<>
          <h2 className="wzq">Short description</h2>
          <textarea className="wzin" autoFocus value={draft.description}
            placeholder={draft.kind === "class" ? "What will be covered?" : "What should the student do?"}
            onChange={(e) => set("description", e.target.value)} />
        </>)}
        {step === 2 && (<>
          <h2 className="wzq">Any link?</h2>
          <input className="wzin" autoFocus inputMode="url" value={draft.link} placeholder="https://…"
            onChange={(e) => set("link", e.target.value)} onKeyDown={enter} />
          <p className="wzhint">Optional. For example a video or quiz page.</p>
        </>)}
        {step === 3 && (<>
          <h2 className="wzq">{draft.kind === "homework" ? "Attach the questions" : "Attach a file"}</h2>
          <AttachBox existing={existing} pending={pending} uid={uid} isTeacher
            onAdd={(f) => setPending((x) => [...x, ...f])}
            onRemovePending={(i) => setPending((x) => x.filter((_, j) => j !== i))}
            onRemoveExisting={removeExisting}
            onOpen={async (f) => { const m = await openStored(supabase, f.file_path); if (m) setErr(m); }} />
          <p className="wzhint">Optional. Take a photo or choose a file.</p>
        </>)}
        {step === 4 && (<>
          <h2 className="wzq">What is the status?</h2>
          {STATUSES.map((s) => (
            <button key={s} type="button" className={"wzopt" + (draft.status === s ? " on" : "")}
              onClick={() => set("status", s)}>{s}</button>
          ))}
        </>)}
        {step === 5 && (<>
          <h2 className="wzq">Date</h2>
          <input className="wzin" type="date" value={draft.status_date}
            onChange={(e) => set("status_date", e.target.value)} onKeyDown={enter} />
          <p className="wzhint">Optional, for example the due date.</p>
        </>)}
        {step === 6 && (<>
          <h2 className="wzq">Check and save</h2>
          {rows.map(([label, val, idx]) => (
            <div key={label} className="wzrev">
              <div className="wzrevtxt"><small>{label}</small><div className="wzclamp">{val || <i>—</i>}</div></div>
              <button type="button" className="stbtn small" onClick={() => setStep(idx)}>Edit</button>
            </div>
          ))}
        </>)}
        {err && <p className="sterr">{err}</p>}
      </WizardShell>
    );
  }

  /* home: day, tabs, list, one big add button */
  const rows = items.filter((i) => i.kind === tab);
  const count = (k: Item["kind"]) => items.filter((i) => i.kind === k).length;
  return (
    <Screen
      top={<>
        <div className="wzhead">
          <a className="stbtn small" href={`/students/${sid}`}>← Table</a>
          <a className="stbtn small" href="/">📚 Library</a>
          <b>{student.name} · Teacher</b>
          <button className="stbtn small" onClick={signOut}>Sign out</button>
        </div>
        <div className="wzday">
          <button className="stbtn" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day">‹</button>
          <input className="wzin" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button className="stbtn" onClick={() => setDay(addDays(day, 1))} aria-label="Next day">›</button>
        </div>
        <div className="wztabs">
          <button className={tab === "class" ? "on" : ""} onClick={() => setTab("class")}>Class ({count("class")})</button>
          <button className={tab === "homework" ? "on" : ""} onClick={() => setTab("homework")}>Homework ({count("homework")})</button>
        </div>
      </>}
      bottom={<button className="wzbtn" style={{ maxWidth: "none" }} onClick={() => startNew(tab)}>
        + Add {tab === "class" ? "class" : "homework"}</button>}>
      {note && <p className="wztoast">{note}</p>}
      {err && <p className="sterr" onClick={() => setErr("")}>{err}</p>}
      {rows.length === 0 && <p className="wzhint center">Nothing for {fmtDay(day)} yet.</p>}
      {rows.map((it, i) => (<div key={it.id}>
        <div className="wzitem">
          <div className="wzitemtxt">
            <b>{i + 1}. {it.subject || "(no subject)"}</b>
            <small>{it.chapter}</small>
            <span className={"stbadge st-" + (it.status || "").toLowerCase().replace(/ /g, "-")}>{it.status}</span>
            {it.status_date && <small>Date: {it.status_date}</small>}
            {(
              <button type="button" className={"stbtn small ansbtn" + (answersOf(it.id).length ? " has" : "")}
                onClick={() => toggleAnswers(it)} aria-expanded={openAns === it.id}>
                {it.kind === "homework" ? "📥 Questions" : "📎 Teacher files"} ({questionsOf(it.id).length}) · {it.kind === "homework" ? "Answers" : "Student files"} ({answersOf(it.id).length}) {openAns === it.id ? "▲" : "▼"}
              </button>
            )}
          </div>
          <div className="wzitemact">
            <button className="stbtn small" onClick={() => startEdit(it)}>Edit</button>
            <button className="stbtn small danger" onClick={() => removeItem(it)}>Delete</button>
          </div>
        </div>
        {openAns === it.id && (
          <div className="anspanel">
            <div className="anscols">
              {([
                [it.kind === "homework" ? "Questions" : "Teacher files", questionsOf(it.id), "No file attached."],
                [it.kind === "homework" ? "Answers" : "Student files", answersOf(it.id), `${student.name} has not uploaded anything yet.`],
              ] as [string, AFile[], string][]).map(([label, list, empty]) => (
                <div key={label} className="anscol">
                  <b className="anshead">{label} ({list.length})</b>
                  {list.length === 0 && <p className="wzhint">{empty}</p>}
                  {list.map((f) => (
                    <div key={f.id} className="ansfile">
                      {isImg(f.file_name) && thumbs[f.id] ? (
                        <button type="button" className="ansthumb" aria-label={"View " + f.file_name}
                          onClick={() => viewFile(`${label} · ${it.subject || "Homework"}`, list, f)}>
                          <img src={thumbs[f.id]} alt={f.file_name} className="ansimg" />
                        </button>
                      ) : (
                        <button type="button" className="stlink"
                          onClick={async () => { const m = await openStored(supabase, f.file_path); if (m) setErr(m); }}>
                          📄 {f.file_name}
                        </button>
                      )}
                      {f.created_at && <small>{new Date(f.created_at).toLocaleString()}</small>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>))}
      {lb && (
        <div className="lbox" role="dialog" aria-modal="true" aria-label={lb.title}>
          <div className="lbtop">
            <button type="button" className="lbbtn" onClick={closeLb}>← Back to schedule</button>
            <span className="lbtitle">{lb.title} · {lb.i + 1}/{lb.list.length}</span>
            <button type="button" className="lbbtn" onClick={closeLb} aria-label="Close">✕</button>
          </div>
          <div className="lbimgwrap" onClick={closeLb}>
            <img src={thumbs[lb.list[lb.i].id]} alt={lb.list[lb.i].file_name} className="lbimg" onClick={(e) => e.stopPropagation()} />
          </div>
          {lb.list.length > 1 && (
            <div className="lbnav">
              <button type="button" className="lbbtn" disabled={lb.i === 0} onClick={() => setLb({ ...lb, i: lb.i - 1 })}>‹ Prev</button>
              <button type="button" className="lbbtn" disabled={lb.i === lb.list.length - 1} onClick={() => setLb({ ...lb, i: lb.i + 1 })}>Next ›</button>
            </div>
          )}
        </div>
      )}
    </Screen>
  );
}
