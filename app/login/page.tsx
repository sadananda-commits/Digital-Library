"use client";
import WhoAmI from "@/components/WhoAmI";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PIN_LENGTH } from "@/lib/studentAuth";
import AppShell from "@/components/AppShell";
import { avClass, initial } from "@/lib/ui";
import { START_HREF } from "@/lib/links";

type Step = "role" | "t-login" | "s-list" | "s-pin";
type Person = { id: string; name: string };
type Me = { uid: string; email: string };

export default function Login() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [step, setStep] = useState<Step>("role");
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [names, setNames] = useState<Person[]>([]);
  const [namesState, setNamesState] = useState<"idle" | "loading" | "done" | "error">("idle"); // names load in the background
  const [sel, setSel] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user && (user as any).is_anonymous) {
        // a student session: go straight to the student's screen
        const l = await supabase.from("student_links").select("student_id").limit(1).maybeSingle();
        const sid = (l.data as any)?.student_id as string | undefined;
        if (sid) { router.replace(START_HREF); return; }
        await supabase.auth.signOut();
      } else if (user) setMe({ uid: user.id, email: user.email ?? "" });
      setReady(true);
    })();
  }, [supabase, router]);

  /* progressive loading: fetch the student names in the background so they are ready when "Student" is tapped */
  const fetchNames = useCallback(async () => {
    setNamesState("loading");
    const r = await supabase.rpc("login_students");
    if (r.error) { setErr(r.error.message); setNamesState("error"); return; }
    setNames((r.data as any as Person[]) ?? []);
    setNamesState("done");
  }, [supabase]);
  useEffect(() => { if (ready) fetchNames(); }, [ready, fetchNames]);

  /* ---------- teacher ---------- */
  function chooseTeacher() {
    setErr(""); setInfo("");
    if (me) router.push(START_HREF); else setStep("t-login");
  }
  async function teacherSubmit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(""); setInfo("");
    if (mode === "up") {
      const r = await supabase.auth.signUp({ email, password });
      setBusy(false);
      if (r.error) return setErr(r.error.message);
      if (!r.data.session) return setInfo("Account created. Please confirm it from your email, then sign in.");
      router.replace(START_HREF); return;
    }
    const r = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (r.error) return setErr(r.error.message);
    router.replace(START_HREF);
  }

  /* ---------- student ---------- */
  function chooseStudent() {
    setErr(""); setInfo(""); setStep("s-list");
    if (namesState === "idle" || namesState === "error") fetchNames();
  }
  async function pickName(n: Person) {
    setBusy(true); setErr("");
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await supabase.auth.signOut(); // start a fresh guest session for this student
    const fn = (supabase.auth as any).signInAnonymously;
    const r = fn ? await fn.call(supabase.auth) : { error: { message: "Please update @supabase/supabase-js (anonymous sign-in missing)." } };
    setBusy(false);
    if (r.error) {
      setErr(/anonymous/i.test(r.error.message)
        ? "Student login is not switched on yet. Teacher: in Supabase open Authentication, Sign In / Providers, and turn on “Allow anonymous sign-ins”."
        : r.error.message);
      return;
    }
    setMe(null); setSel(n); setPin(""); setStep("s-pin");
  }
  const submitPin = useCallback(async (p: string) => {
    if (!sel) return;
    setBusy(true); setErr("");
    const r = await supabase.rpc("claim_student", { p_student: sel.id, p_pin: p });
    setBusy(false);
    if (r.error) { setPin(""); return setErr(r.error.message); }
    const res = r.data as string;
    if (res === "ok") { router.push(START_HREF); return; }
    setPin("");
    setErr(res === "locked" ? "Too many wrong tries. Please wait 5 minutes."
      : res === "nopin" ? "Ask your teacher to set a PIN for you."
      : "That PIN is not right. Try again.");
  }, [sel, supabase, router]);
  const press = useCallback((d: string) => {
    if (busy) return;
    setErr("");
    const n = (pin + d).slice(0, PIN_LENGTH);
    setPin(n);
    if (n.length === PIN_LENGTH) submitPin(n);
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

  const backTo = (to: Step, label = "← Back") => (
    <button type="button" className="wzbtn ghost" onClick={() => { setErr(""); setInfo(""); setStep(to); }}>{label}</button>
  );

  if (step === "role") return (
    <AppShell title="Who is logging in?"
      right={me ? <span style={{ display: "flex", gap: 8 }}><WhoAmI /><button type="button" className="stbtn small" onClick={signOut}>Sign out</button></span> : undefined}>
      <div className="lgrole">
        {!ready ? (<>
          <div className="lgbigbtn skel" aria-hidden /><div className="lgbigbtn skel" aria-hidden />
        </>) : (<>
          <button className="lgbigbtn tile-a" onClick={chooseTeacher}>
            <span className="ico">👩‍🏫</span><span>I am a Teacher<small>{me ? `Continue as ${me.email}` : "Sign in or register with your email"}</small></span>
          </button>
          <button className="lgbigbtn tile-b" onClick={chooseStudent}>
            <span className="ico">🎓</span><span>I am a Student<small>Tap your name, then your PIN</small></span>
          </button>
        </>)}
      </div>
    </AppShell>
  );

  if (step === "t-login") return (
    <AppShell title={mode === "in" ? "Teacher sign in" : "New teacher account"} footer={backTo("role")}>
      <form onSubmit={teacherSubmit}>
        <label className="wzlab">Email</label>
        <input className="wzin" type="email" autoComplete="username" required value={email}
          onChange={(e) => setEmail(e.target.value)} />
        <label className="wzlab">Password</label>
        <input className="wzin" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"}
          required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <p className="sterr">{err}</p>}
        {info && <p className="wztoast">{info}</p>}
        <button className="wzbtn" style={{ width: "100%", marginTop: 12 }} disabled={busy}>
          {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
        <p className="wzhint center" style={{ marginTop: 12 }}>
          {mode === "in" ? "New here?" : "Already registered?"}{" "}
          <button type="button" className="stlink" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); setInfo(""); }}>
            {mode === "in" ? "Create a teacher account" : "Sign in"}
          </button>
        </p>
      </form>
    </AppShell>
  );

  if (step === "s-list") return (
    <AppShell title="Tap your name" footer={backTo("role")}>
      <div className="lgnames">
        {namesState === "loading" || namesState === "idle"
          ? [0, 1, 2, 3].map((i) => <div key={i} className="lgname skel" aria-hidden />)
          : names.map((n) => (
            <button key={n.id} className="lgname" disabled={busy} onClick={() => pickName(n)}><span className={"lgav " + avClass(n.name)}>{initial(n.name)}</span><span>{n.name}</span></button>
          ))}
      </div>
      {namesState === "done" && names.length === 0 && !err && <p className="wzhint center">No students found. Ask your teacher to add you and set a PIN.</p>}
      {busy && <p className="wzhint center">One moment…</p>}
      {err && <p className="sterr">{err}</p>}
    </AppShell>
  );

  return (
    <AppShell title={sel ? `Hello ${sel.name}` : "PIN"} footer={backTo("s-list", "← Not me")}>
      <div className="lgwho">
        <p className="wzhint center" style={{ marginTop: 0 }}>Type your {PIN_LENGTH}-digit PIN</p>
        <div className="lgdots">{Array.from({ length: PIN_LENGTH }, (_, i) => <i key={i} className={i < pin.length ? "on" : ""} />)}</div>
        {err && <p className="sterr center">{err}</p>}
        <div className="lgkeys">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
          <span />
          <button onClick={() => press("0")}>0</button>
          <button aria-label="Delete" onClick={() => setPin((p) => p.slice(0, -1))}>⌫</button>
        </div>
        {busy && <p className="wzhint center">Checking…</p>}
      </div>
    </AppShell>
  );
}
