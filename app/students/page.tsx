"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createStudentAccount, validPin } from "@/lib/studentAuth";

type Student = { id: string; teacher_id: string; name: string; student_user_id: string | null };

export default function StudentsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [list, setList] = useState<Student[]>([]);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  async function load() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    const { data, error } = await supabase.from("students").select("id,teacher_id,name,student_user_id").order("name");
    if (error) setMsg(error.message);
    setList((data as any as Student[]) ?? []);
    setReady(true);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  async function add() {
    setMsg("");
    if (!name.trim()) return setMsg("Enter the student's name.");
    if (!validPin(pin)) return setMsg("The PIN must be exactly 6 digits.");
    setBusy(true);
    const id = crypto.randomUUID();
    const r = await createStudentAccount(id, pin);
    if ("error" in r) { setBusy(false); return setMsg(r.error); }
    const { error } = await supabase.from("students").insert({
      id, teacher_id: uid, name: name.trim(), student_email: r.email, student_user_id: r.userId,
    });
    setBusy(false);
    if (error) return setMsg(error.message);
    setName(""); setPin(""); load();
  }

  async function setPinLogin(s: Student) {
    const p = window.prompt(`Choose a 6-digit PIN for ${s.name}`);
    if (p === null) return;
    if (!validPin(p)) return setMsg("The PIN must be exactly 6 digits.");
    setBusy(true); setMsg("");
    const r = await createStudentAccount(s.id, p);
    if ("error" in r) { setBusy(false); return setMsg(r.error); }
    const { error } = await supabase.from("students")
      .update({ student_email: r.email, student_user_id: r.userId }).eq("id", s.id);
    setBusy(false);
    if (error) return setMsg(error.message);
    setMsg(`${s.name} can now log in with the PIN.`); load();
  }

  async function resetPin(s: Student) {
    const p = window.prompt(`New 6-digit PIN for ${s.name}`);
    if (p === null) return;
    if (!validPin(p)) return setMsg("The PIN must be exactly 6 digits.");
    const { error } = await supabase.rpc("teacher_reset_student_pin", { p_student: s.id, p_pin: p });
    setMsg(error ? error.message : `New PIN saved for ${s.name}.`);
  }

  async function remove(s: Student) {
    if (!confirm(`Delete ${s.name} and the whole schedule?`)) return;
    const { error } = await supabase.from("students").delete().eq("id", s.id);
    if (error) return setMsg(error.message);
    load();
  }

  async function signOut() { await supabase.auth.signOut(); window.location.href = "/login"; }

  if (!ready) return <main className="stpage"><p>Loading…</p></main>;
  if (!uid) return <main className="stpage"><p>Please sign in first. <a href="/login">Go to sign in</a></p></main>;

  const mine = list.filter((s) => s.teacher_id === uid);
  const shared = list.filter((s) => s.teacher_id !== uid);

  return (
    <main className="stpage">
      <div className="sthead">
        <a href="/" className="stbtn">☰ Library</a>
        <h2>Students</h2>
        <button className="stbtn" onClick={signOut}>Sign out</button>
      </div>
      {msg && <p className="sterr" onClick={() => setMsg("")}>{msg}</p>}

      <div className="stadd">
        <input className="stinput" placeholder="Student name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="stinput" placeholder="6-digit PIN" inputMode="numeric" maxLength={6} value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        <button className="stbtn" disabled={busy} onClick={add}>{busy ? "Adding…" : "+ Add student"}</button>
      </div>
      <p className="wzhint">The student picks their name on the login screen and types this PIN.</p>

      {mine.length > 0 && <h3>My students</h3>}
      <div className="stgrid">
        {mine.map((s) => (
          <div key={s.id} className="stcard">
            <a href={`/students/${s.id}`}><strong>{s.name}</strong>
              <small>{s.student_user_id ? "PIN login ✓" : "no PIN login yet"}</small></a>
            <div className="stcardact">
              {s.student_user_id
                ? <button className="stbtn small" onClick={() => resetPin(s)}>Reset PIN</button>
                : <button className="stbtn small" disabled={busy} onClick={() => setPinLogin(s)}>Set PIN</button>}
              <button className="stx" aria-label="Delete student" title="Delete student" onClick={() => remove(s)}>🗑</button>
            </div>
          </div>
        ))}
      </div>

      {shared.length > 0 && <h3>My study schedule</h3>}
      <div className="stgrid">
        {shared.map((s) => (
          <div key={s.id} className="stcard"><a href={`/students/${s.id}`}><strong>{s.name}</strong></a></div>
        ))}
      </div>
      {list.length === 0 && <p>No students yet. Add one above.</p>}
    </main>
  );
}
