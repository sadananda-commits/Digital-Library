"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BUCKET, addDays, fmtDay, iso, openStored, uploadFiles } from "@/lib/schedule";
import type { Item, SFile } from "@/components/ScheduleTable";
import WizardShell, { Screen } from "@/components/WizardShell";
import AttachBox from "@/components/AttachBox";

type AFile = SFile & { created_at?: string };
const isImg = (n: string) => /\.(jpe?g|png|webp|gif)$/i.test(n);
type Student = { id: string; teacher_id: string; name: string };
const CHOICES = ["Assigned", "In Progress", "Partially Done", "Done"];
const lastOf = (it: Item | null) => (it?.kind === "class" ? 2 : 4); // homework: steps 0..4, class: steps 0..2

export default function StudentForm() {
  const { id: sid } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [day, setDay] = useState(iso(new Date()));
  const [items, setItems] = useState<Item[]>([]);
  const [cur, setCur] = useState<Item | null>(null);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState("Assigned");
  const [date, setDate] = useState("");
  const [questions, setQuestions] = useState<SFile[]>([]);
  const [answers, setAnswers] = useState<SFile[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"homework" | "class">("homework");
  const [ready, setReady] = useState(false);
  const [isGuest, setIsGuest] = useState(true);
  const [dayFiles, setDayFiles] = useState<AFile[]>([]);        // all files of the day's rows (read-only view)
  const [openId, setOpenId] = useState<string | null>(null);    // row whose Questions | Answers panel is open
  const [thumbs, setThumbs] = useState<Record<string, string>>({}); // file id -> signed URL (images)
  const [lb, setLb] = useState<{ title: string; list: AFile[]; i: number } | null>(null); // full-screen viewer

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    setIsGuest(!!(u.user as any).is_anonymous);
    const st = await supabase.from("students").select("id,teacher_id,name").eq("id", sid).maybeSingle();
    if (st.error || !st.data) { setErr(st.error?.message || "No access to this schedule."); setReady(true); return; }
    setStudent(st.data as any as Student);
    const it = await supabase.from("schedule_items").select("*").eq("student_id", sid).eq("day", day)
      .order("position").order("created_at");
    if (it.error) setErr(it.error.message);
    const loaded = (it.data as any as Item[]) ?? [];
    setItems(loaded);
    if (loaded.length) {
      const df = await supabase.from("schedule_files").select("*").in("item_id", loaded.map((x) => x.id)).order("created_at");
      setDayFiles((df.data as any as AFile[]) ?? []);
    } else setDayFiles([]);
    setReady(true);
  }, [supabase, sid, day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 3000); return () => clearTimeout(t); }, [note]);

  async function start(it: Item) {
    setErr(""); setPending([]); setStep(0); setCur(it);
    setStatus(it.status && it.status !== "Not Assigned" ? it.status : "Assigned");
    setDate(it.status_date ?? "");
    const f = await supabase.from("schedule_files").select("*").eq("item_id", it.id).order("created_at");
    const all = (f.data as any as SFile[]) ?? [];
    setQuestions(all.filter((x) => x.role === "teacher"));
    setAnswers(all.filter((x) => x.role === "student"));
  }
  function cancel() { setCur(null); setPending([]); setErr(""); }
  function back() { setErr(""); if (step === 0) cancel(); else setStep(step - 1); }
  function next() { setErr(""); if (step < lastOf(cur)) setStep(step + 1); else save(); }

  async function removeAnswer(f: SFile) {
    if (!confirm("Remove this file?")) return;
    const { error } = await supabase.from("schedule_files").delete().eq("id", f.id);
    if (error) return setErr(error.message);
    await supabase.storage.from(BUCKET).remove([f.file_path]);
    setAnswers((x) => x.filter((y) => y.id !== f.id));
  }
  async function openFile(f: SFile) { const m = await openStored(supabase, f.file_path); if (m) setErr(m); }

  async function save() {
    if (!cur) return;
    setBusy(true); setErr("");
    if (cur.kind === "homework") {
      const { error } = await supabase.rpc("student_set_status", { p_item: cur.id, p_status: status, p_date: date || null });
      if (error) { setBusy(false); return setErr(error.message); }
    }
    let msg = "Saved ✓";
    if (pending.length) {
      const errs = await uploadFiles(supabase, { sid, itemId: cur.id, uid, role: "student", files: pending });
      if (errs.length) msg = "Saved, but some files failed: " + errs.join(" | ");
    }
    setBusy(false); cancel(); setNote(msg); load();
  }

  useEffect(() => { setOpenId(null); setThumbs({}); }, [day]);
  const filesOf = (id: string, role: "teacher" | "student") => dayFiles.filter((f) => f.item_id === id && f.role === role);
  async function togglePanel(it: Item) {
    if (openId === it.id) { setOpenId(null); return; }
    setOpenId(it.id);
    const imgs = dayFiles.filter((f) => f.item_id === it.id && isImg(f.file_name) && !thumbs[f.id]);
    if (!imgs.length) return;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(imgs.map((f) => f.file_path), 3600);
    if (error || !data) return setErr(error?.message || "Could not load the photos.");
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

  async function signOut() { await supabase.auth.signOut(); window.location.href = "/login"; }

  if (!ready) return <main className="wzwrap"><p>Loading…</p></main>;
  if (!uid) return <main className="wzwrap"><p>Please sign in first, then open this link again. <a href="/login">Go to sign in</a></p></main>;
  if (!student) return <main className="wzwrap"><p className="sterr">{err}</p></main>;
  if (!isGuest)
    return <main className="wzwrap"><p>This form is for the student. You are the teacher.</p><a href={`/students/${sid}/teacher`}>Open the Teacher form</a></main>;

  if (cur && cur.kind === "class") {
    const mine = [...answers.map((f) => f.file_name), ...pending.map((f) => f.name)];
    return (
      <WizardShell
        title={`${student.name} · Class · ${fmtDay(day)}`}
        step={step + 1} total={3} onBack={back} backLabel={step === 0 ? "✕ Close" : "← Back"}
        onNext={next} busy={busy}
        nextLabel={step === 2 ? "✓ Save" : step === 1 ? (mine.length ? "Next →" : "Skip →") : "Next →"}>
        {step === 0 && (<>
          <h2 className="wzq">Your class</h2>
          <div className="wztask">
            <b>{cur.subject || "(no subject)"}</b>
            {cur.chapter && <div>{cur.chapter}</div>}
            {cur.description && <p>{cur.description}</p>}
            {cur.link && <p><a href={cur.link} target="_blank" rel="noopener noreferrer">🔗 Open link</a></p>}
            {questions.map((f) => (
              <div key={f.id}><button type="button" className="stlink" onClick={() => openFile(f)}>📄 {f.file_name}</button></div>
            ))}
            {questions.length === 0 && <small>No file from the teacher.</small>}
          </div>
        </>)}
        {step === 1 && (<>
          <h2 className="wzq">Add a photo or file</h2>
          <AttachBox existing={answers} pending={pending} uid={uid} isTeacher={false} removeAny
            onAdd={(f) => setPending((x) => [...x, ...f])}
            onRemovePending={(i) => setPending((x) => x.filter((_, j) => j !== i))}
            onRemoveExisting={removeAnswer} onOpen={openFile} />
          <p className="wzhint">Optional. For example a photo of your notes.</p>
        </>)}
        {step === 2 && (<>
          <h2 className="wzq">Check and save</h2>
          <div className="wzrev">
            <div><small>My files</small><div>{mine.length ? mine.join(", ") : <i>—</i>}</div></div>
            <button type="button" className="stbtn small" onClick={() => setStep(1)}>Edit</button>
          </div>
        </>)}
        {err && <p className="sterr">{err}</p>}
      </WizardShell>
    );
  }

  if (cur) {
    const rows: [string, string, number][] = [
      ["Status", status, 1], ["Date", date, 2],
      ["Answer files", [...answers.map((f) => f.file_name), ...pending.map((f) => f.name)].join(", "), 3],
    ];
    const noAnswer = answers.length === 0 && pending.length === 0;
    return (
      <WizardShell
        title={`${student.name} · Homework · ${fmtDay(day)}`}
        step={step + 1} total={5} onBack={back} backLabel={step === 0 ? "✕ Cancel" : "← Back"}
        onNext={next} busy={busy}
        nextLabel={step === 4 ? "✓ Save" : step === 2 ? (date ? "Next →" : "Skip →") : step === 3 ? (noAnswer ? "Skip →" : "Next →") : "Next →"}>
        {step === 0 && (<>
          <h2 className="wzq">Your homework</h2>
          <div className="wztask">
            <b>{cur.subject || "(no subject)"}</b>
            {cur.chapter && <div>{cur.chapter}</div>}
            {cur.description && <p>{cur.description}</p>}
            {cur.link && <p><a href={cur.link} target="_blank" rel="noopener noreferrer">🔗 Open link</a></p>}
            {questions.map((f) => (
              <div key={f.id}><button type="button" className="stlink" onClick={() => openFile(f)}>📄 {f.file_name}</button></div>
            ))}
            {questions.length === 0 && <small>No question file attached.</small>}
          </div>
        </>)}
        {step === 1 && (<>
          <h2 className="wzq">How is it going?</h2>
          {CHOICES.map((s) => (
            <button key={s} type="button" className={"wzopt" + (status === s ? " on" : "")} onClick={() => setStatus(s)}>{s}</button>
          ))}
        </>)}
        {step === 2 && (<>
          <h2 className="wzq">Date</h2>
          <input className="wzin" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <p className="wzhint">Optional. For example the day you finished.</p>
        </>)}
        {step === 3 && (<>
          <h2 className="wzq">Add your answer</h2>
          <AttachBox existing={answers} pending={pending} uid={uid} isTeacher={false} removeAny
            onAdd={(f) => setPending((x) => [...x, ...f])}
            onRemovePending={(i) => setPending((x) => x.filter((_, j) => j !== i))}
            onRemoveExisting={removeAnswer} onOpen={openFile} />
          <p className="wzhint">Take a photo of your work or choose a file. You can add more than one.</p>
        </>)}
        {step === 4 && (<>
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

  const homework = items.filter((i) => i.kind === "homework");
  const classes = items.filter((i) => i.kind === "class");
  const rows = tab === "homework" ? homework : classes;
  return (
    <Screen
      top={<>
        <div className="wzhead">
          <a className="stbtn small" href={`/students/${sid}`}>← Table</a>
          <b>{student.name} · Student</b>
          <button className="stbtn small" onClick={signOut}>Sign out</button>
        </div>
        <div className="wzday">
          <button className="stbtn" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day">‹</button>
          <input className="wzin" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button className="stbtn" onClick={() => setDay(addDays(day, 1))} aria-label="Next day">›</button>
        </div>
        <div className="wztabs">
          <button className={tab === "homework" ? "on" : ""} onClick={() => setTab("homework")}>Homework ({homework.length})</button>
          <button className={tab === "class" ? "on" : ""} onClick={() => setTab("class")}>Classes ({classes.length})</button>
        </div>
      </>}>
      {note && <p className="wztoast">{note}</p>}
      {err && <p className="sterr" onClick={() => setErr("")}>{err}</p>}
      {rows.length === 0 && <p className="wzhint center">Nothing for {fmtDay(day)}.</p>}
      {rows.map((it, i) => {
        const hw = it.kind === "homework";
        const qs = filesOf(it.id, "teacher"), as = filesOf(it.id, "student");
        return (
          <div key={it.id}>
            <button className="wzitem tap" onClick={() => start(it)}>
              <div className="wzitemtxt">
                <b>{i + 1}. {it.subject || "(no subject)"}</b>
                <small>{it.chapter}</small>
                {!hw && <small>{it.description}</small>}
                {hw && <span className={"stbadge st-" + (it.status || "").toLowerCase().replace(/ /g, "-")}>{it.status}</span>}
              </div>
              <span>Open ›</span>
            </button>
            <button type="button" className={"stbtn small ansbtn" + (qs.length + as.length ? " has" : "")}
              onClick={() => togglePanel(it)} aria-expanded={openId === it.id}>
              {hw ? "📥 Questions" : "📎 Teacher files"} ({qs.length}) · {hw ? "Answers" : "My files"} ({as.length}) {openId === it.id ? "▲" : "▼"}
            </button>
            {openId === it.id && (
              <div className="anspanel">
                <div className="anscols">
                  {([
                    [hw ? "Questions" : "Teacher files", qs, "No file attached."],
                    [hw ? "Answers" : "My files", as, "You have not added anything yet."],
                  ] as [string, AFile[], string][]).map(([label, list, empty]) => (
                    <div key={label} className="anscol">
                      <b className="anshead">{label} ({list.length})</b>
                      {list.length === 0 && <p className="wzhint">{empty}</p>}
                      {list.map((f) => (
                        <div key={f.id} className="ansfile">
                          {isImg(f.file_name) && thumbs[f.id] ? (
                            <button type="button" className="ansthumb" aria-label={"View " + f.file_name}
                              onClick={() => viewFile(`${label} · ${it.subject || (hw ? "Homework" : "Class")}`, list, f)}>
                              <img src={thumbs[f.id]} alt={f.file_name} className="ansimg" />
                            </button>
                          ) : (
                            <button type="button" className="stlink" onClick={() => openFile(f)}>📄 {f.file_name}</button>
                          )}
                          {f.created_at && <small>{new Date(f.created_at).toLocaleString()}</small>}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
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
