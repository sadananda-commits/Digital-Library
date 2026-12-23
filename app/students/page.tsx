"use client";
import WhoAmI from "@/components/WhoAmI";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PIN_LENGTH, validPin } from "@/lib/studentAuth";
import { LIBRARY_HREF } from "@/lib/links";
import { avClass, initial } from "@/lib/ui";

type Student = { id: string; teacher_id: string; name: string };
const LAST = "ll.lastStudent"; // last student a teacher opened

export default function StudentsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [list, setList] = useState<Student[]>([]);
  const [withPin, setWithPin] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [adding, setAdding] = useState(false); // the "+" panel
  const [menu, setMenu] = useState<string | null>(null); // student whose ⋯ menu is open

  async function load(first = false) {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    if ((u.user as any).is_anonymous) { window.location.replace("/login"); return; }
    setUid(u.user.id);
    const { data, error } = await supabase.from("students").select("id,teacher_id,name").order("name");
    if (error) setMsg(error.message);
    const rows = (data as any as Student[]) ?? [];
    setList(rows);
    if (rows.length === 0) setAdding(true);

    /* Skip this page: one student, or the last one the teacher opened. "/students?all=1" always shows the list. */
    if (first && !error && rows.length > 0 && !new URLSearchParams(window.location.search).has("all")) {
      let target: string | null = rows.length === 1 ? rows[0].id : null;
      if (!target) { try { const last = localStorage.getItem(LAST); if (last && rows.some((r) => r.id === last)) target = last; } catch {} }
      if (target) { window.location.replace(`/students/${target}`); return; }
    }
    const p = await supabase.rpc("login_students");
    setWithPin(new Set(((p.data as any[]) ?? []).map((x) => x.id as string)));
    setReady(true);
  }
  useEffect(() => { load(true); /* eslint-disable-next-line */ }, []);

  async function savePin(id: string, p: string) {
    const { error } = await supabase.rpc("teacher_set_student_pin", { p_student: id, p_pin: p });
    return error?.message ?? null;
  }

  async function add() {
    setMsg("");
    const nm = name.trim().replace(/\s+/g, " ");
    if (!nm) return setMsg("Enter the student's name.");
    if (list.some((x) => x.name.trim().toLowerCase() === nm.toLowerCase()))
      return setMsg(`A student named “${nm}” already exists. Open that student below, or use a different name.`);
    if (!validPin(pin)) return setMsg(`The PIN must be exactly ${PIN_LENGTH} digits.`);
    setBusy(true);
    const { data, error } = await supabase.from("students")
      .insert({ teacher_id: uid, name: nm }).select("id").single();
    if (error || !data) {
      setBusy(false);
      return setMsg((error as any)?.code === "23505" ? `A student named “${nm}” already exists.` : error?.message || "Could not add the student.");
    }
    const e2 = await savePin((data as any).id, pin);
    setBusy(false);
    if (e2) setMsg("Student added, but the PIN was not saved: " + e2);
    else { setName(""); setPin(""); setAdding(false); }
    load();
  }

  async function changePin(s: Student) {
    setMenu(null);
    const p = window.prompt(`New ${PIN_LENGTH}-digit PIN for ${s.name}`);
    if (p === null) return;
    if (!validPin(p)) return setMsg(`The PIN must be exactly ${PIN_LENGTH} digits.`);
    const e = await savePin(s.id, p);
    setMsg(e ?? `PIN saved for ${s.name}.`);
    load();
  }

  async function remove(s: Student) {
    setMenu(null);
    if (!confirm(`Delete ${s.name} and the whole schedule, with all files? Every teacher will lose it. This cannot be undone.`)) return;
    const f = await supabase.from("schedule_files").select("file_path").eq("student_id", s.id);
    const paths = ((f.data as any[]) ?? []).map((x) => x.file_path as string);
    const { error } = await supabase.from("students").delete().eq("id", s.id);
    if (error) return setMsg(error.message);
    try { if (localStorage.getItem(LAST) === s.id) localStorage.removeItem(LAST); } catch {}
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from("family-books").remove(paths.slice(i, i + 100));
    load();
  }

  async function signOut() { await supabase.auth.signOut(); window.location.href = "/login"; }

  if (!ready) return <main className="stpage"><p>Loading…</p></main>;
  if (!uid) return <main className="stpage"><p>Please sign in first. <a href="/login">Go to sign in</a></p></main>;


  return (
    <main className="stpage">
      <div className="sthead">
        <a href={LIBRARY_HREF} className="stbtn">☰ Library</a>
        <h2>Students</h2>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="stbtn stplus" aria-label="Add student" title="Add student" onClick={() => setAdding((v) => !v)}>{adding ? "×" : "+"}</button>
          <WhoAmI /><button className="stbtn" onClick={signOut}>Sign out</button>
        </span>
      </div>
      {msg && <p className="sterr" onClick={() => setMsg("")}>{msg}</p>}

      {adding && (
        <>
          <div className="stadd">
            <input className="stinput" placeholder="Student name" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
            <input className="stinput" placeholder={`${PIN_LENGTH}-digit PIN`} inputMode="numeric" maxLength={PIN_LENGTH} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            <button className="stbtn" disabled={busy} onClick={add}>{busy ? "Adding…" : "Save"}</button>
            {list.length > 0 && <button className="stbtn danger" onClick={() => { setAdding(false); setMsg(""); }}>Cancel</button>}
          </div>
          <p className="wzhint">The student taps their name on the login screen and types this PIN. Names must be different from each other.</p>
        </>
      )}

      <div className="stlist" onClick={() => menu && setMenu(null)}>
        {list.map((s) => (
          <div key={s.id} className="strow">
            <a href={`/students/${s.id}`} onClick={() => { try { localStorage.setItem(LAST, s.id); } catch {} }}>
              <span className={"avt " + avClass(s.name)}>{initial(s.name)}</span>
              <strong>{s.name}</strong>
              {!withPin.has(s.id) && <small>🔑 no PIN yet</small>}
            </a>
            <button className="stmore" aria-label={`More for ${s.name}`} title="More"
              onClick={(e) => { e.stopPropagation(); setMenu(menu === s.id ? null : s.id); }}>⋯</button>
            {menu === s.id && (
              <div className="stmenu" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => changePin(s)}>{withPin.has(s.id) ? "Change PIN" : "Set PIN"}</button>
                <button className="danger" onClick={() => remove(s)}>🗑 Delete student</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
