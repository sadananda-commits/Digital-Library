"use client";
import WhoAmI from "@/components/WhoAmI";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { fmtDay, iso } from "@/lib/schedule";
const plusDays = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(y, m - 1, dd); x.setDate(x.getDate() + n); return iso(x); };
import { LinkView } from "@/components/LinkPicker";
import { LIBRARY_HREF, loadBooks, type BookRef } from "@/lib/links";
import SignOutButton from "@/components/SignOutButton";
import { STATUS_ICON, avClass, initial, subjectIcon } from "@/lib/ui";

type Item = {
  id: string; student_id: string; kind: "class" | "homework"; day: string; position: number;
  subject: string; chapter: string; description: string; link: string | null; status: string; status_date: string | null;
};
const OPEN = ["Assigned", "In Progress", "Partially Done"];

/* Homework not finished yet, by date. Open an item to work on it, or mark it Done (it then leaves the list). */
export default function Outstanding() {
  const { id: sid } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [ready, setReady] = useState(false);
  const [uid, setUid] = useState("");
  const [isGuest, setIsGuest] = useState(true);
  const [name, setName] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [books, setBooks] = useState<BookRef[]>([]);
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState("");
  const [moveId, setMoveId] = useState(""); // row whose "move to another day" panel is open
  const [moveTo, setMoveTo] = useState("");
  const [note, setNote] = useState("");
  const today = iso(new Date());
  const isTeacher = !!uid && !isGuest;

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id); setIsGuest(!!(u.user as any).is_anonymous);
    const st = await supabase.from("students").select("name").eq("id", sid).maybeSingle();
    if (st.error || !st.data) { setErr(st.error?.message || "Student not found or no access."); setReady(true); return; }
    setName((st.data as any).name as string);
    const it = await supabase.from("schedule_items").select("*").eq("student_id", sid).eq("kind", "homework").in("status", OPEN)
      .order("day").order("kind", { ascending: false }).order("position").order("created_at");
    if (it.error) setErr(it.error.message);
    setItems((it.data as any as Item[]) ?? []);
    setReady(true);
  }, [supabase, sid]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadBooks(supabase).then(setBooks); }, [supabase]);

  /* a student can change the status of homework only (as in the student form); a teacher can change any row */
  const canFinish = (it: Item) => isTeacher || it.kind === "homework";

  async function markDone(it: Item) {
    if (!confirm(`Mark "${it.subject || (it.kind === "class" ? "Class" : "Homework")}" as Done?`)) return;
    setBusyId(it.id); setErr("");
    const { error } = isTeacher
      ? await supabase.from("schedule_items").update({ status: "Done", status_date: today }).eq("id", it.id)
      : await supabase.rpc("student_set_status", { p_item: it.id, p_status: "Done", p_date: today });
    setBusyId("");
    if (error) return setErr(error.message);
    setItems((xs) => xs.filter((x) => x.id !== it.id)); // it goes off the list
  }

  async function moveItem(it: Item) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(moveTo)) return setErr("Choose a date.");
    if (moveTo === it.day) { setMoveId(""); return; }
    setBusyId(it.id); setErr(""); setNote("");
    let error: { message: string } | null = null;
    if (isTeacher) {
      // next free position on the new day, so the row goes to the end of that day's list
      const last = await supabase.from("schedule_items").select("position").eq("student_id", sid).eq("day", moveTo).eq("kind", it.kind)
        .order("position", { ascending: false }).limit(1).maybeSingle();
      const pos = (((last.data as any)?.position as number | undefined) ?? 0) + 1;
      ({ error } = await supabase.from("schedule_items").update({ day: moveTo, position: pos }).eq("id", it.id));
    } else {
      ({ error } = await supabase.rpc("student_move_homework", { p_item: it.id, p_day: moveTo }));
    }
    setBusyId("");
    if (error) return setErr(error.message);
    setMoveId("");
    setNote(`Moved to ${fmtDay(moveTo)}.`);
    load(); // the item (with its files) now sits under its new date
  }
  const openMove = (it: Item) => {
    if (moveId === it.id) { setMoveId(""); return; }
    setMoveId(it.id); setMoveTo(plusDays(it.day < today ? today : it.day, 1)); // default: the next day
  };

  const openHref = (it: Item) => isTeacher ? `/students/${sid}?day=${it.day}&view=day` : `/students/${sid}/student?day=${it.day}`;

  if (!ready) return <main className="stpage"><p>Loading…</p></main>;
  if (!uid) return <main className="stpage"><p>Please sign in first. <a href="/login">Go to sign in</a></p></main>;
  if (!name) return <main className="stpage"><p className="sterr">{err}</p><a href="/students?all=1">← Students</a></main>;

  const days = Array.from(new Set(items.map((i) => i.day)));

  return (
    <main className="stpage">
      <div className="sthead">
        <a href={`/students/${sid}`} className="stbtn">← Study schedule</a>
        <a href={LIBRARY_HREF} className="stbtn">📚 Library</a>
        <h2 className="herotitle"><span className={"avt " + avClass(name)}>{initial(name)}</span><span>{name}<small>Outstanding · {items.length}</small></span></h2>
        <span className="stright" style={{ display: "flex", gap: 8 }}><a className="stbtn" href={`/students/${sid}/topics`}>📋 Topics Covered</a><WhoAmI /><SignOutButton className="stbtn" /></span>
      </div>
      {err && <p className="sterr" onClick={() => setErr("")}>{err} (tap to dismiss)</p>}
      {note && <p className="stnote" onClick={() => setNote("")}>{note}</p>}
      <p className="wzhint">Homework that is Assigned, In Progress or Partially Done, by date. Mark one Done and it leaves this list. (Classes are on the Topics Covered page.)</p>

      {items.length === 0 && <p className="stempty">Nothing outstanding. 🎉</p>}

      {days.map((d) => (
        <section key={d} className="stblock">
          <h3 className="osday"><span className="dpill">📅 {fmtDay(d)}</span>{d < today && <span className="stbadge st-overdue">⚠️ Overdue</span>}{d === today && <span className="stbadge st-today">⭐ Today</span>}</h3>
          <div className="oslist">
            {items.filter((i) => i.day === d).map((it) => {
              const cls = "stbadge st-" + it.status.toLowerCase().replace(/ /g, "-");
              return (
                <div key={it.id} className={`osrow k-${it.kind}${it.day < today ? " overdue" : ""}`}>
                  <span className="osico">{subjectIcon(it.subject, it.kind)}</span>
                  <div className="osmain">
                    <b>{it.subject || "(untitled)"}{it.chapter ? ` · ${it.chapter}` : ""} <span className={"kind " + it.kind}>{it.kind === "class" ? "Class" : "Homework"}</span></b>
                    {it.description && <div className="osdesc">{it.description}</div>}
                    <div><span className={cls}>{STATUS_ICON[it.status]} {it.status}</span>{it.link && <> · <LinkView value={it.link} books={books} /></>}</div>
                  </div>
                  <div className="osact">
                    <a className="stbtn small" href={openHref(it)}>Open</a>
                    {canFinish(it) && <button className="stbtn small" onClick={() => openMove(it)}>📅 Move</button>}
                    {canFinish(it)
                      ? <button className="stbtn small osdone" disabled={busyId === it.id} onClick={() => markDone(it)}>
                          {busyId === it.id ? "Saving…" : "✔ Mark done"}</button>
                      : <small className="stnone">Your teacher marks classes</small>}
                  </div>
                  {moveId === it.id && (
                    <div className="osmove">
                      <label>Move to
                        <input type="date" className="stinput" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} />
                      </label>
                      <button className="stbtn small" onClick={() => setMoveTo(plusDays(today, 1))}>Tomorrow</button>
                      <button className="stbtn small osdone" disabled={busyId === it.id} onClick={() => moveItem(it)}>
                        {busyId === it.id ? "Moving…" : "Move"}</button>
                      <button className="stbtn small" onClick={() => setMoveId("")}>Cancel</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
