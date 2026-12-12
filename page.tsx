"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Student = { id: string; teacher_id: string; name: string; student_email: string | null };

export default function StudentsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [uid, setUid] = useState("");
  const [list, setList] = useState<Student[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [ready, setReady] = useState(false);

  async function load() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setReady(true); return; }
    setUid(u.user.id);
    const { data, error } = await supabase.from("students").select("*").order("name");
    if (error) setMsg(error.message);
    setList((data as any as Student[]) ?? []);
    setReady(true);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  async function add() {
    if (!name.trim()) return setMsg("Enter the student's name.");
    const { error } = await supabase.from("students").insert({
      teacher_id: uid, name: name.trim(), student_email: email.trim() || null,
    });
    if (error) return setMsg(error.message);
    setName(""); setEmail(""); setMsg("");
    load();
  }

  async function remove(s: Student) {
    if (!confirm(`Delete ${s.name} and the whole schedule?`)) return;
    const { error } = await supabase.from("students").delete().eq("id", s.id);
    if (error) return setMsg(error.message);
    load();
  }

  if (!ready) return <main className="stpage"><p>Loading…</p></main>;
  if (!uid) return <main className="stpage"><p>Please sign in first. <a href="/">Go home</a></p></main>;

  const mine = list.filter((s) => s.teacher_id === uid);
  const shared = list.filter((s) => s.teacher_id !== uid);

  return (
    <main className="stpage">
      <div className="sthead">
        <a href="/" className="stbtn">☰ Home</a>
        <h2>Students</h2>
      </div>
      {msg && <p className="sterr">{msg}</p>}

      <div className="stadd">
        <input className="stinput" placeholder="Student name" value={name}
          onChange={(e) => setName(e.target.value)} />
        <input className="stinput" placeholder="Student's login email (optional)" value={email}
          onChange={(e) => setEmail(e.target.value)} />
        <button className="stbtn" onClick={add}>+ Add student</button>
      </div>

      {mine.length > 0 && <h3>My students</h3>}
      <div className="stgrid">
        {mine.map((s) => (
          <div key={s.id} className="stcard">
            <a href={`/students/${s.id}`}><strong>{s.name}</strong>
              <small>{s.student_email || "no login email"}</small></a>
            <button className="stx" aria-label="Delete student" title="Delete student"
              onClick={() => remove(s)}>🗑</button>
          </div>
        ))}
      </div>

      {shared.length > 0 && <h3>My study schedule</h3>}
      <div className="stgrid">
        {shared.map((s) => (
          <div key={s.id} className="stcard">
            <a href={`/students/${s.id}`}><strong>{s.name}</strong></a>
          </div>
        ))}
      </div>

      {list.length === 0 && <p>No students yet. Add one above.</p>}
    </main>
  );
}
