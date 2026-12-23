"use client";
import WhoAmI from "@/components/WhoAmI";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ScheduleTable, { Item, SFile } from "@/components/ScheduleTable";
import { ImageViewer, isImg, useRotations } from "@/components/ImageViewer";
import { LIBRARY_HREF, loadBooks, type BookRef } from "@/lib/links";
import SignOutButton from "@/components/SignOutButton";
import { avClass, initial, subjectIcon } from "@/lib/ui";

type Student = { id: string; teacher_id: string; name: string; student_email: string | null };
type View = "day" | "week" | "month";
const BUCKET = "family-books";

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const mondayOf = (s: string) => addDays(s, -((parse(s).getDay() + 6) % 7));

function range(view: View, day: string): [string, string] {
  if (view === "day") return [day, day];
  if (view === "week") { const s = mondayOf(day); return [s, addDays(s, 6)]; }
  const d = parse(day);
  const s = mondayOf(iso(new Date(d.getFullYear(), d.getMonth(), 1)));
  return [s, addDays(s, 41)]; // 6 weeks grid
}
const fmt = (s: string, o: Intl.DateTimeFormatOptions) => parse(s).toLocaleDateString(undefined, o);

export default function StudentSchedule() {
  const { id: sid } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [view, setView] = useState<View>("week"); // opens on the week
  const [day, setDay] = useState(iso(new Date())); // loads today
  const [items, setItems] = useState<Item[]>([]);
  const [files, setFiles] = useState<SFile[]>([]);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");
  const [books, setBooks] = useState<BookRef[]>([]); // for the Link dropdown / book titles
  useEffect(() => { loadBooks(supabase).then(setBooks); }, [supabase]);
  /* ?day=YYYY-MM-DD[&view=day|week|month] (used by the Outstanding page) */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = q.get("day"); const v = q.get("view");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) setDay(d);
    if (v === "day" || v === "week" || v === "month") setView(v);
  }, []);
  const [thumbs, setThumbs] = useState<Record<string, string>>({}); // file id -> signed URL (images, 1 h)
  const [lb, setLb] = useState<{ title: string; list: SFile[]; i: number } | null>(null);
  const { rot, rotate } = useRotations();
  const [hidden, setHidden] = useState<string[]>([]); // hidden table columns, remembered on this device
  useEffect(() => { try { setHidden(JSON.parse(localStorage.getItem("ll.hiddenCols") || "[]")); } catch { /* ignore */ } }, []);
  function toggleCol(k: string) {
    setHidden((h) => {
      const n = h.includes(k) ? h.filter((x) => x !== k) : [...h, k];
      try { localStorage.setItem("ll.hiddenCols", JSON.stringify(n)); } catch { /* ignore */ }
      return n;
    });
  }

  const [isGuest, setIsGuest] = useState(true); // student sessions are anonymous; every other account is a teacher
  const isTeacher = !!uid && !isGuest;

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    setIsGuest(!!(u.user as any).is_anonymous);
    const st = await supabase.from("students").select("*").eq("id", sid).maybeSingle();
    if (st.error || !st.data) { setErr(st.error?.message || "Student not found or no access."); setReady(true); return; }
    setStudent(st.data as any as Student);
    if (!(u.user as any).is_anonymous) { try { localStorage.setItem("ll.lastStudent", sid); } catch {} } // teacher: reopen this student next time

    const [from, to] = range(view, day);
    const it = await supabase.from("schedule_items").select("*").eq("student_id", sid)
      .gte("day", from).lte("day", to)
      .order("day").order("position").order("created_at");
    if (it.error) { setErr(it.error.message); setReady(true); return; }
    const rows = (it.data as any as Item[]) ?? [];
    setItems(rows);

    if (view === "day" && rows.length) {
      const f = await supabase.from("schedule_files").select("*")
        .in("item_id", rows.map((r) => r.id)).order("created_at");
      if (f.error) setErr(f.error.message);
      setFiles((f.data as any as SFile[]) ?? []);
    } else setFiles([]);
    setReady(true);
  }, [supabase, sid, view, day]);

  useEffect(() => { load(); }, [load]);

  /* thumbnails for every image of the shown day, created right away (signed URLs are never stored in the database) */
  useEffect(() => { setThumbs({}); }, [day, view]);
  useEffect(() => {
    const imgs = files.filter((f) => isImg(f.file_name) && !thumbs[f.id]);
    if (!imgs.length) return;
    let dead = false;
    supabase.storage.from(BUCKET).createSignedUrls(imgs.map((f) => f.file_path), 3600).then(({ data }) => {
      if (dead || !data) return;
      setThumbs((t) => {
        const n = { ...t };
        data.forEach((d, i) => { if (d.signedUrl) n[imgs[i].id] = d.signedUrl; });
        return n;
      });
    });
    return () => { dead = true; };
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps

  function viewFile(title: string, list: SFile[], f: SFile) {
    const imgs = list.filter((x) => isImg(x.file_name) && thumbs[x.id]);
    const i = imgs.findIndex((x) => x.id === f.id);
    if (i >= 0) setLb({ title, list: imgs, i });
  }

  async function copyLink(path: string) {
    const url = window.location.origin + path;
    try { await navigator.clipboard.writeText(url); setNote("Link copied: " + url); }
    catch { setNote("Copy this link: " + url); }
  }

  /* ---------- navigation ---------- */
  function step(dir: 1 | -1) {
    if (view === "day") setDay(addDays(day, dir));
    else if (view === "week") setDay(addDays(day, 7 * dir));
    else { const d = parse(day); d.setDate(1); d.setMonth(d.getMonth() + dir); setDay(iso(d)); }
  }
  function openDay(d: string) { setDay(d); setView("day"); }

  /* ---------- row actions (teacher) ---------- */
  async function addRow(kind: Item["kind"]) {
    // the database gives the next serial position automatically
    const { error } = await supabase.from("schedule_items")
      .insert({ student_id: sid, kind, day });
    if (error) return setErr(error.message);
    load();
  }
  async function saveRow(id: string, patch: Partial<Item>) {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x))); // optimistic
    const { error } = await supabase.from("schedule_items").update(patch).eq("id", id);
    if (error) { setErr(error.message); load(); }
  }
  async function deleteRow(id: string) {
    const paths = files.filter((f) => f.item_id === id).map((f) => f.file_path);
    const { error } = await supabase.from("schedule_items").delete().eq("id", id);
    if (error) return setErr(error.message);
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
    load();
  }

  /* ---------- files ---------- */
  async function upload(item: Item, picked: File[]) {
    setErr("");
    const failed: string[] = [];
    for (const file of picked) {
      const safe = file.name.replace(/[^\w.\-]+/g, "_");
      const path = `study/${sid}/${item.id}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false });
      if (up.error) { failed.push(`${file.name}: ${up.error.message}`); continue; }
      const { error } = await supabase.from("schedule_files").insert({
        item_id: item.id, student_id: sid, uploader_id: uid,
        role: isTeacher ? "teacher" : "student", file_path: path, file_name: file.name,
      });
      if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        failed.push(`${file.name}: ${error.message}`);
      }
    }
    if (failed.length) setErr("Upload failed - " + failed.join(" | "));
    await load();
  }
  async function openFile(f: SFile) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.file_path, 3600);
    if (error || !data) return setErr(error?.message || "Could not open file.");
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }
  async function removeFile(f: SFile) {
    const { error } = await supabase.from("schedule_files").delete().eq("id", f.id);
    if (error) return setErr(error.message);
    await supabase.storage.from(BUCKET).remove([f.file_path]);
    load();
  }

  if (!ready) return <main className="stpage"><p>Loading…</p></main>;
  if (!uid) return <main className="stpage"><p>Please sign in first. <a href="/login">Go to sign in</a></p></main>;
  if (!student) return <main className="stpage"><p className="sterr">{err}</p><a href="/students?all=1">← Students</a></main>;

  const today = iso(new Date());
  const [from, to] = range(view, day);
  const byDay = (d: string) => items.filter((i) => i.day === d);

  const title =
    view === "day" ? fmt(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : view === "week" ? `${fmt(from, { day: "numeric", month: "short" })} – ${fmt(to, { day: "numeric", month: "short", year: "numeric" })}`
    : fmt(day, { month: "long", year: "numeric" });

  return (
    <main className="stpage stwide">
      <div className="sthead">
        <a href="/students?all=1" className="stbtn" aria-label="Back to students">👥 Students</a>
        <a href={LIBRARY_HREF} className="stbtn">📚 Library</a>
        <h2 className="herotitle"><span className={"avt " + avClass(student.name)}>{initial(student.name)}</span>
          <span>{student.name}<small>Study Schedule</small></span></h2>
        <a href={`/students/${sid}/topics`} className="stbtn stright">📋 Topics Covered</a>
        <a href={`/students/${sid}/outstanding`} className="stbtn">⏳ Outstanding</a>
        <WhoAmI /><SignOutButton className="stbtn" />
      </div>

      <div className="stlinks">
        {isTeacher && (
          <span>✏️ <a href={`/students/${sid}/teacher`}>Teacher form</a>{" "}
            <button className="stbtn small" onClick={() => copyLink(`/students/${sid}/teacher`)}>Copy link</button></span>
        )}
        <span>🎓 <a href={`/students/${sid}/student`}>Student form</a>{" "}
          <button className="stbtn small" onClick={() => copyLink(`/students/${sid}/student`)}>Copy link</button></span>
      </div>
      {note && <p className="stnote" onClick={() => setNote("")}>{note}</p>}

      <div className="stbar">
        <button className="stbtn" onClick={() => step(-1)} aria-label="Previous">‹</button>
        <button className="stbtn" onClick={() => setDay(today)}>Today</button>
        <button className="stbtn" onClick={() => step(1)} aria-label="Next">›</button>
        <strong className="sttitle">{title}</strong>
        <div className="seg" role="group" aria-label="Calendar view">
          {([["day", "📅 Day"], ["week", "🗓️ Week"], ["month", "🗂️ Month"]] as [View, string][]).map(([v, l]) => (
            <button key={v} type="button" className={view === v ? "on" : ""} onClick={() => setView(v)}>{l}</button>
          ))}
        </div>
      </div>
      {err && <p className="sterr" onClick={() => setErr("")}>{err} (tap to dismiss)</p>}

      {view === "day" && (
        <>
          <ScheduleTable title="Class" kind="class" isTeacher={isTeacher} uid={uid}
            rows={items.filter((i) => i.kind === "class")} files={files}
            onAdd={() => addRow("class")} onSave={saveRow} onDelete={deleteRow}
            onUpload={upload} onOpen={openFile} onRemoveFile={removeFile}
            books={books} thumbs={thumbs} rot={rot} onRotate={rotate} onView={viewFile} hidden={hidden} onToggleCol={toggleCol} />
          <ScheduleTable title="Homework" kind="homework" isTeacher={isTeacher} uid={uid}
            rows={items.filter((i) => i.kind === "homework")} files={files}
            onAdd={() => addRow("homework")} onSave={saveRow} onDelete={deleteRow}
            onUpload={upload} onOpen={openFile} onRemoveFile={removeFile}
            books={books} thumbs={thumbs} rot={rot} onRotate={rotate} onView={viewFile} hidden={hidden} onToggleCol={toggleCol} />
        </>
      )}

      {view === "week" && (
        <div className="stweek">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => (
            <button key={d} className={"stday" + (d === today ? " today" : "")} onClick={() => openDay(d)}>
              <b>{fmt(d, { weekday: "short", day: "numeric" })}</b>
              {byDay(d).length === 0 && <small className="free">Free day</small>}
              {byDay(d).map((i) => (
                <span key={i.id} className={"chip " + i.kind} title={i.description || undefined}>{subjectIcon(i.subject, i.kind)} {i.subject || "(untitled)"}{i.chapter ? ` · ${i.chapter}` : ""}</span>
              ))}
            </button>
          ))}
        </div>
      )}

      {view === "month" && (
        <div className="stmonth">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((h) => <div key={h} className="sthd">{h}</div>)}
          {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => {
            const c = byDay(d).filter((i) => i.kind === "class").length;
            const h = byDay(d).filter((i) => i.kind === "homework").length;
            const other = parse(d).getMonth() !== parse(day).getMonth();
            return (
              <button key={d} className={"stcell" + (d === today ? " today" : "") + (other ? " other" : "")}
                onClick={() => openDay(d)}>
                <span>{parse(d).getDate()}</span>
                {c > 0 && <small className="mb class">📘 {c}</small>}
                {h > 0 && <small className="mb homework">📝 {h}</small>}
              </button>
            );
          })}
        </div>
      )}
      {lb && (
        <ImageViewer title={lb.title} list={lb.list} index={lb.i} urls={thumbs} rot={rot}
          onRotate={rotate} onIndex={(i) => setLb({ ...lb, i })} onClose={() => setLb(null)} />
      )}
    </main>
  );
}
