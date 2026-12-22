"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LIBRARY_HREF } from "@/lib/links";

type Mode = "mul" | "sqrt" | "cbrt";
type Q = { text: string; answer: number; given?: string };
const COUNT = 10, SECONDS = 6; // 10 questions x 6 s = 1 minute
const MODES: Record<Mode, { label: string; from: number; to: number }> = {
  mul: { label: "✖️ Tables", from: 2, to: 10 },
  sqrt: { label: "√ Square root", from: 1, to: 20 },
  cbrt: { label: "∛ Cube root", from: 1, to: 10 },
};
const rand = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

function make(mode: Mode, a: number, b: number): Q[] {
  const out: Q[] = [];
  for (let tries = 0; out.length < COUNT && tries < 500; tries++) {
    const n = rand(a, b), m = rand(1, 10);
    const q = mode === "mul" ? { text: `${n} × ${m}`, answer: n * m }
      : mode === "sqrt" ? { text: `√${n * n}`, answer: n } : { text: `∛${n * n * n}`, answer: n };
    // no repeats while the range is big enough, never the same question twice in a row
    if (out[out.length - 1]?.text !== q.text && (tries > 100 || !out.some((x) => x.text === q.text))) out.push(q);
  }
  while (out.length < COUNT) out.push({ ...out[0] }); // range with a single question
  return out;
}

export default function Puzzle() {
  const [mode, setMode] = useState<Mode>("mul");
  const [from, setFrom] = useState("2");
  const [to, setTo] = useState("10");
  const [qs, setQs] = useState<Q[]>([]);
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState("");
  const [left, setLeft] = useState(SECONDS);
  const [points, setPoints] = useState(0);
  const [last, setLast] = useState("");
  const [best, setBest] = useState(0);
  const [err, setErr] = useState("");
  const typedRef = useRef("");
  const done = useRef(-1); // question already marked
  const playing = qs.length > 0 && i < COUNT;
  const key = `puzzle.best.${mode}.${from}-${to}`;
  const put = (v: string) => { typedRef.current = v; setTyped(v); };

  function pick(m: Mode) { setMode(m); setFrom(String(MODES[m].from)); setTo(String(MODES[m].to)); setErr(""); }
  function start() {
    const a = Number(from), b = Number(to);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b > 100 || a > b) return setErr("Choose whole numbers from 1 to 100, smallest first.");
    try { setBest(Number(localStorage.getItem(key)) || 0); } catch {}
    done.current = -1; put(""); setErr(""); setLast(""); setPoints(0); setI(0); setQs(make(mode, a, b));
  }

  const submit = useCallback((secondsLeft: number) => {
    if (done.current === i || !qs[i]) return;
    done.current = i;
    const given = typedRef.current, ok = given !== "" && Number(given) === qs[i].answer;
    const gain = ok ? 10 + Math.floor(secondsLeft) : 0; // faster answers earn more
    setQs((x) => x.map((q, n) => (n === i ? { ...q, given } : q)));
    setPoints((p) => p + gain);
    setLast(ok ? `✅ Correct! +${gain}` : `❌ ${qs[i].text} = ${qs[i].answer}`);
    put(""); setI(i + 1);
  }, [i, qs]);

  useEffect(() => {
    if (!playing) return;
    const end = Date.now() + SECONDS * 1000;
    setLeft(SECONDS);
    const t = setInterval(() => {
      const s = Math.max(0, (end - Date.now()) / 1000);
      setLeft(s);
      if (s === 0) submit(0);
    }, 100);
    return () => clearInterval(t);
  }, [i, playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const press = (d: string) => put(d === "⌫" ? typedRef.current.slice(0, -1) : (typedRef.current + d).slice(0, 5));
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("⌫");
      else if (e.key === "Enter" && typedRef.current) { e.preventDefault(); submit(left); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const finished = qs.length > 0 && i >= COUNT;
  const correct = qs.filter((q) => q.given && Number(q.given) === q.answer).length;
  useEffect(() => {
    if (finished && points > best) { try { localStorage.setItem(key, String(points)); } catch {} }
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="pz">
      <style>{`.pz{max-width:440px;margin:0 auto;padding:16px;text-align:center}
.pz button{border:0;border-radius:12px;padding:14px;font:inherit;font-weight:700;cursor:pointer;background:#eef2ff;color:#1e1b4b}
.pz button.on,.pz button.go{background:#4f46e5;color:#fff}.pz .row{display:flex;gap:8px;margin:12px 0;align-items:center;justify-content:center}
.pz input{width:90px;padding:10px;font-size:20px;text-align:center;border:1px solid #c7d2fe;border-radius:10px}
.pz .q{font-size:52px;font-weight:800;margin:14px 0}.pz .a{font-size:36px;min-height:56px;border-bottom:4px solid #4f46e5}
.pz .keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:14px}.pz .keys button{font-size:24px;touch-action:manipulation}
.pz .bar{height:10px;border-radius:9px;background:#e0e7ff;overflow:hidden}.pz .bar i{display:block;height:100%;background:#4f46e5}`}</style>
      <p><a href={LIBRARY_HREF}>← Library</a></p>
      <h1>🧩 Puzzle</h1>

      {!qs.length && <>
        <div className="row">{(Object.keys(MODES) as Mode[]).map((m) => <button key={m} className={m === mode ? "on" : ""} onClick={() => pick(m)}>{MODES[m].label}</button>)}</div>
        <p>{mode === "mul" ? "Which tables?" : "Which answers should be asked?"}</p>
        <div className="row">
          <label>From <input type="number" min={1} max={100} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="number" min={1} max={100} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        {err && <p role="alert">{err}</p>}
        <p>{COUNT} questions · {SECONDS} seconds each</p>
        <button className="go" style={{ width: "100%" }} onClick={start}>▶ Start</button>
      </>}

      {playing && <>
        <p>Question {i + 1} of {COUNT} · ⭐ {points}</p>
        <div className="bar"><i style={{ width: `${(left / SECONDS) * 100}%` }} /></div>
        <div className="q">{qs[i].text}</div>
        <div className="a" aria-live="polite">{typed}</div>
        <div className="keys">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
          <button className="go" disabled={!typed} onClick={(e) => { e.currentTarget.blur(); submit(left); }}>OK</button>
        </div>
        <p role="status">{last}</p>
      </>}

      {finished && <>
        <div className="q">{correct >= 9 ? "🏆" : correct >= 7 ? "🌟" : correct >= 5 ? "👍" : "💪"}</div>
        <h2>{points} points · {correct}/{COUNT} correct</h2>
        <p>{points > best ? "New best score!" : `Best score: ${best}`}</p>
        {qs.filter((q) => Number(q.given) !== q.answer || !q.given).map((q, n) => (
          <p key={n}>{q.text} = <b>{q.answer}</b> (you: {q.given || "no answer"})</p>
        ))}
        <div className="row"><button className="go" onClick={start}>Play again</button><button onClick={() => setQs([])}>Change range</button></div>
      </>}
    </main>
  );
}
