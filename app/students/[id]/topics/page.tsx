"use client";
import WhoAmI from "@/components/WhoAmI";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { fmtDay, iso } from "@/lib/schedule";
import { LinkView } from "@/components/LinkPicker";
import SignOutButton from "@/components/SignOutButton";
import { LIBRARY_HREF, loadBooks, type BookRef } from "@/lib/links";
import { STATUS_ICON, avClass, initial, subjectIcon } from "@/lib/ui";

type Item = {
  id: string; student_id: string; kind: "class" | "homework"; day: string; position: number;
  subject: string; chapter: string; description: string; link: string | null; status: string; status_date: string | null;
};
type StateFilter = "all" | "covered" | "upcoming";

const plus = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(y, m - 1, dd); x.setDate(x.getDate() + n); return iso(x); };
const mondayOf = (d: string) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(y, m - 1, dd); return plus(d, -((x.getDay() + 6) % 7)); };

/* The classes of one student, day by day: what was covered and what is coming up, for any date range. */
export default function TopicsCovered() {
  const { id: sid } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const today = iso(new Date());
  const [ready, setReady] = useState(false);
  const [uid, setUid] = useState("");
  const [name, setName] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [books, setBooks] = useState<BookRef[]>([]);
  const [err, setErr] = useState("");
  const [from, setFrom] = useState(plus(today, -14));   // default: two weeks back to two weeks ahead
  const [to, setTo] = useState(plus(today, 14));
  const [subject, setSubject] = useState("all");
  const [show, setShow] = useState<StateFilter>("all");

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    const st = await supabase.from("students").select("name").eq("id", sid).maybeSingle();
    if (st.error || !st.data) { setErr(st.error?.message || "Student not found or no access."); setReady(true); return; }
    setName((st.data as any).name as string);
    if (!from || !to || from > to) { setReady(true); return; }
    const it = await supabase.from("schedule_items").select("*").eq("student_id", sid).eq("kind", "class")
      .gte("day", from).lte("day", to).order("day").order("position").order("created_at");
    if (it.error) setErr(it.error.message); else setErr("");
    setItems((it.data as any as Item[]) ?? []);
    setReady(true);
  }, [supabase, sid, from, to]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadBooks(supabase).then(setBooks); }, [supabase]);

  function preset(k: "around" | "week" | "last7" | "next7" | "month") {
    if (k === "around") { setFrom(plus(today, -14)); setTo(plus(today, 14)); }
    else if (k === "week") { const m = mondayOf(today); setFrom(m); setTo(plus(m, 6)); }
    else if (k === "last7") { setFrom(plus(today, -7)); setTo(today); }
    else if (k === "next7") { setFrom(today); setTo(plus(today, 7)); }
    else { const d = new Date(); setFrom(iso(new Date(d.getFullYear(), d.getMonth(), 1))); setTo(iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))); }
  }

  /* covered = a class on a past day, or one marked Done; today's other classes are "today"; the rest are upcoming */
  const stateOf = (it: Item): "covered" | "today" | "upcoming" =>
    it.day < today || it.status === "Done" ? "covered" : it.day === today ? "today" : "upcoming";

  if (!ready) return <main className="stpage"><p>Loading…</p></main>;
  if (!uid) return <main className="stpage"><p>Please sign in first. <a href="/login">Go to sign in</a></p></main>;
  if (!name) return <main className="stpage"><p className="sterr">{err}</p><a href="/students?all=1">← Students</a></main>;

  const subjects = Array.from(new Set(items.map((i) => i.subject.trim()).filter(Boolean))).sort();
  const shown = items.filter((i) => {
    const st = stateOf(i);
    if (subject !== "all" && i.subject.trim() !== subject) return false;
    if (show === "covered") return st === "covered";
    if (show === "upcoming") return st !== "covered";
    return true;
  });
  const count = (k: "covered" | "today" | "upcoming") => items.filter((i) => (subject === "all" || i.subject.trim() === subject) && stateOf(i) === k).length;
  const days = Array.from(new Set(shown.map((i) => i.day)));
  const bad = !!from && !!to && from > to;

  return (
    <main className="stpage">
      <div className="sthead">
        <a href={`/students/${sid}`} className="stbtn">← Study schedule</a>
        <a href={LIBRARY_HREF} className="stbtn">📚 Library</a>
        <h2 className="herotitle"><span className={"avt " + avClass(name)}>{initial(name)}</span><span>{name}<small>Topics Covered</small></span></h2>
        <span className="stright" style={{ display: "flex", gap: 8 }}>
          <a className="stbtn" href={`/students/${sid}/outstanding`}>⏳ Outstanding</a>
          <WhoAmI /><SignOutButton className="stbtn" />
        </span>
      </div>

      <div className="stbar tcbar">
        <div className="tcrange">
          <label>From <input type="date" className="stinput" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" className="stinput" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <div className="seg" role="group" aria-label="Period">
          <button type="button" onClick={() => preset("last7")}>Last 7 days</button>
          <button type="button" onClick={() => preset("week")}>This week</button>
          <button type="button" onClick={() => preset("next7")}>Next 7 days</button>
          <button type="button" onClick={() => preset("month")}>This month</button>
          <button type="button" onClick={() => preset("around")}>±2 weeks</button>
        </div>
      </div>
      <div className="stbar tcbar">
        <div className="seg" role="group" aria-label="Show">
          {([["all", "All"], ["covered", "✅ Covered"], ["upcoming", "⏭️ Upcoming"]] as [StateFilter, string][]).map(([k, l]) => (
            <button key={k} type="button" className={show === k ? "on" : ""} onClick={() => setShow(k)}>{l}</button>
          ))}
        </div>
        <select className="stinput stsel" value={subject} aria-label="Subject" onChange={(e) => setSubject(e.target.value)}>
          <option value="all">📚 All subjects</option>
          {subjects.map((s) => <option key={s} value={s}>{subjectIcon(s, "class")} {s}</option>)}
        </select>
        <span className="tcsum">
          <span className="tcstate covered">✅ {count("covered")} covered</span>
          {count("today") > 0 && <span className="tcstate today">⭐ {count("today")} today</span>}
          <span className="tcstate upcoming">⏭️ {count("upcoming")} upcoming</span>
        </span>
      </div>
      {bad && <p className="sterr">The “From” date must be on or before the “To” date.</p>}
      {err && <p className="sterr" onClick={() => setErr("")}>{err} (tap to dismiss)</p>}

      {!bad && shown.length === 0 && <p className="stempty">No classes in this period.</p>}

      {shown.length > 0 && (
        <section className="stblock k-class">
          <div className="sttablewrap">
            <table className="sttable tctable">
              <thead>
                <tr>
                  <th><span className="thico">📚</span>Subject</th>
                  <th><span className="thico">📖</span>Chapter</th>
                  <th><span className="thico">📝</span>Topics covered / planned</th>
                  <th><span className="thico">🔗</span>Link</th>
                  <th><span className="thico">🚦</span>Status</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <Fragment key={d}>
                    <tr className={"tcday" + (d === today ? " today" : "")}>
                      <td colSpan={5}>
                        <span className="dpill">📅 {fmtDay(d)}</span>
                        {d === today && <span className="stbadge st-today">⭐ Today</span>}
                        {d < today && <span className="stbadge st-done">✅ Covered</span>}
                        {d > today && <span className="stbadge st-assigned">⏭️ Upcoming</span>}
                        <a className="tcopen" href={`/students/${sid}?day=${d}&view=day`}>Open day →</a>
                      </td>
                    </tr>
                    {shown.filter((i) => i.day === d).map((it) => {
                      const st = stateOf(it);
                      return (
                        <tr key={it.id} data-st={it.status}>
                          <td data-label="Subject"><div className="subj"><span className="sico">{subjectIcon(it.subject, "class")}</span><div className="subjin"><b>{it.subject || "(untitled)"}</b></div></div></td>
                          <td data-label="Chapter"><span className="wraptext">{it.chapter}</span></td>
                          <td data-label="Topics covered / planned"><span className="wraptext">{it.description}</span></td>
                          <td data-label="Link">{it.link ? <LinkView value={it.link} books={books} /> : <span />}</td>
                          <td data-label="Status">
                            <span className={"stbadge st-" + it.status.toLowerCase().replace(/ /g, "-")}>{STATUS_ICON[it.status]} {it.status}</span>
                            <div><span className={"tcstate " + st}>{st === "covered" ? "✅ Covered" : st === "today" ? "⭐ Today" : "⏭️ Upcoming"}</span></div>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
