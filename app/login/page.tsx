"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { studentEmail, studentIdFromEmail } from "@/lib/studentAuth";
import { Screen } from "@/components/WizardShell";

type Step = "role" | "t-login" | "t-pick" | "s-list" | "s-pin";
type Person = { id: string; name: string };
type Me = { uid: string; email: string; studentId: string | null; studentName: string };

export default function Login() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [step, setStep] = useState<Step>("role");
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mine, setMine] = useState<Person[]>([]);
  const [names, setNames] = useState<Person[]>([]);
  const [sel, setSel] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const sid = studentIdFromEmail(user.email);
        let name = "";
        if (sid) {
          const r = await supabase.from("students").select("name").eq("id", sid).maybeSingle();
          name = (r.data as any)?.name ?? "";
        }
        setMe({ uid: user.id, email: user.email ?? "", studentId: sid, studentName: name });
      }
      setReady(true);
    })();
  }, [supabase]);

  /* ---------- teacher ---------- */
  async function loadMine(uid: string) {
    const r = await supabase.from("students").select("id,name").eq("teacher_id", uid).order("name");
    if (r.error) setErr(r.error.message);
    setMine((r.data as any as Person[]) ?? []);
  }
  async function chooseTeacher() {
    setErr(""); setInfo("");
    if (me && !me.studentId) { await loadMine(me.uid); setStep("t-pick"); } else setStep("t-login");
  }
  async function teacherSubmit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(""); setInfo("");
    if (mode === "up") {
      const r = await supabase.auth.signUp({ email, password });
      setBusy(false);
      if (r.error) return setErr(r.error.message);
      if (!r.data.session) return setInfo("Account created. Please confirm it from your email, then sign in.");
      setMe({ uid: r.data.session.user.id, email, studentId: null, studentName: "" });
      await loadMine(r.data.session.user.id); setStep("t-pick"); return;
    }
    const r = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (r.error) return setErr(r.error.message);
    setMe({ uid: r.data.user.id, email, studentId: null, studentName: "" });
    await loadMine(r.data.user.id); setStep("t-pick");
  }

  /* ---------- student ---------- */
  async function chooseStudent() {
    setErr(""); setInfo(""); setStep("s-list");
    const r = await supabase.rpc("login_students");
    if (r.error) setErr(r.error.message);
    setNames((r.data as any as Person[]) ?? []);
  }
  const submitPin = useCallback(async (p: string) => {
    if (!sel) return;
    setBusy(true); setErr("");
    const r = await supabase.auth.signInWithPassword({ email: studentEmail(sel.id), password: p });
    setBusy(false);
    if (r.error) { setPin(""); setErr(/rate|too many/i.test(r.error.message) ? "Too many tries. Please wait a minute." : "That PIN is not right. Try again."); return; }
    router.push(`/students/${sel.id}/student`);
  }, [sel, supabase, router]);
  const press = useCallback((d: string) => {
    if (busy) return;
    setErr("");
    const n = (pin + d).slice(0, 6);
    setPin(n);
    if (n.length === 6) submitPin(n);
  }, [busy, pin, submitPin]);

  useEffect(() => {
    if (step !== "s-pin") return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, press]);

  async function signOut() {
    await supabase.auth.signOut(); setMe(null); setStep("role"); setErr(""); setInfo("");
  }

  const top = (title: string) => (
    <>
      <div className="lgbrand">📚 <b>Little Library</b></div>
      <h2 className="wzq" style={{ marginTop: 10 }}>{title}</h2>
    </>
  );
  const backTo = (to: Step, label = "← Back") => (
    <button type="button" className="wzbtn ghost" onClick={() => { setErr(""); setInfo(""); setStep(to); }}>{label}</button>
  );

  if (!ready) return <main className="wzwrap"><p>Loading…</p></main>;

  /* 1. who are you? */
  if (step === "role") return (
    <Screen top={top("Who is logging in?")}
      bottom={me ? <button type="button" className="wzbtn ghost" onClick={signOut}>Sign out</button> : undefined}>
      <div className="wzcenter lgrole">
        <button className="lgbigbtn" onClick={chooseTeacher}>
          <span className="ico">👩‍🏫</span><span>I am a Teacher<small>{me && !me.studentId ? `Continue as ${me.email}` : "Sign in with email"}</small></span>
        </button>
        <button className="lgbigbtn" onClick={chooseStudent}>
          <span className="ico">🎓</span><span>I am a Student<small>Choose your name, then your PIN</small></span>
        </button>
        {me?.studentId && (
          <button className="stbtn" onClick={() => router.push(`/students/${me.studentId}/student`)}>
            Continue as {me.studentName || "student"} →
          </button>
        )}
      </div>
    </Screen>
  );

  /* 2a. teacher signs in */
  if (step === "t-login") return (
    <Screen top={top(mode === "in" ? "Teacher sign in" : "New teacher account")} bottom={backTo("role")}>
      <form className="wzcenter" onSubmit={teacherSubmit}>
        <label className="wzlab">Email</label>
        <input className="wzin" type="email" autoComplete="username" required value={email}
          onChange={(e) => setEmail(e.target.value)} />
        <label className="wzlab">Password</label>
        <input className="wzin" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"}
          required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <p className="sterr">{err}</p>}
        {info && <p className="wztoast">{info}</p>}
        <button className="wzbtn" style={{ width: "100%", marginTop: 14 }} disabled={busy}>
          {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
        <p className="wzhint center">
          <button type="button" className="stlink" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); setInfo(""); }}>
            {mode === "in" ? "New teacher? Create an account" : "I already have an account"}
          </button>
        </p>
      </form>
    </Screen>
  );

  /* 3a. teacher picks a student */
  if (step === "t-pick") return (
    <Screen top={top("Choose a student")}
      bottom={<>
        {backTo("role")}
        <a className="wzbtn ghost" style={{ textAlign: "center", textDecoration: "none" }} href="/students">Add / manage students</a>
      </>}>
      <div className="wzcenter">
        {mine.length === 0 ? (
          <p className="wzhint center">No students yet. Use “Add / manage students”.</p>
        ) : (
          <select className="wzin" defaultValue="" onChange={(e) => e.target.value && router.push(`/students/${e.target.value}`)}>
            <option value="">Select a student…</option>
            {mine.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        {err && <p className="sterr">{err}</p>}
      </div>
    </Screen>
  );

  /* 2b. student picks their name */
  if (step === "s-list") return (
    <Screen top={top("Tap your name")} bottom={backTo("role")}>
      <div className="wzcenter">
        <div className="lgnames">
          {names.map((n) => (
            <button key={n.id} className="lgname" onClick={() => { setSel(n); setPin(""); setErr(""); setStep("s-pin"); }}>{n.name}</button>
          ))}
        </div>
        {names.length === 0 && <p className="wzhint center">No students found. Ask your teacher to add you.</p>}
        {err && <p className="sterr">{err}</p>}
      </div>
    </Screen>
  );

  /* 3b. student types the PIN */
  return (
    <Screen top={top(sel ? `Hello ${sel.name}` : "PIN")} bottom={backTo("s-list", "← Not me")}>
      <div className="wzcenter lgwho">
        <p className="wzhint center">Type your 6-digit PIN</p>
        <div className="lgdots">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < pin.length ? "on" : ""} />)}</div>
        {err && <p className="sterr center">{err}</p>}
        <div className="lgkeys">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
          <span />
          <button onClick={() => press("0")}>0</button>
          <button aria-label="Delete" onClick={() => setPin((p) => p.slice(0, -1))}>⌫</button>
        </div>
        {busy && <p className="wzhint center">Checking…</p>}
      </div>
    </Screen>
  );
}
