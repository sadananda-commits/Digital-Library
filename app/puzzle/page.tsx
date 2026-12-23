"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "mul" | "sqrt" | "cbrt";
type Q = { text: string; answer: number; given?: string };
const COUNT = 10, DEFAULT_SECONDS = 6; // 10 questions x 6 s = 1 minute
const MODES: Record<Mode, { label: string; icon: string }> = {
  mul: { label: "✖️ Tables", icon: "✖️" },
  sqrt: { label: "√ Square root", icon: "√" },
  cbrt: { label: "∛ Cube root", icon: "∛" },
};
const LEVELS = [{ level: 1, from: 1, to: 10 }, { level: 2, from: 11, to: 20 }, { level: 3, from: 21, to: 30 }];
type Score = { name: string; points: number; mode: Mode };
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
  const supabase = useMemo(() => createClient(), []);
  const [secs, setSecs] = useState(DEFAULT_SECONDS); // set by the teacher, stored in puzzle_settings
  const [draft, setDraft] = useState(DEFAULT_SECONDS);
  const [teacher, setTeacher] = useState(false);
  const [saved, setSaved] = useState("");
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setTeacher(!(user as any).is_anonymous);
      let who = (user.email ?? "").split("@")[0];
      if ((user as any).is_anonymous) {
        const l = await supabase.from("student_links").select("student_id").limit(1).maybeSingle();
        const st = await supabase.from("students").select("name").eq("id", (l.data as any)?.student_id).maybeSingle();
        who = (st.data as any)?.name ?? "";
      }
      setPlayer((p) => p || who.slice(0, 30));
      const { data } = await supabase.from("puzzle_settings").select("seconds").eq("id", 1).maybeSingle();
      const n = (data as any)?.seconds;
      if (n) { setSecs(n); setDraft(n); }
    })();
  }, [supabase]);
  async function saveTimer() {
    const { error } = await supabase.from("puzzle_settings").upsert({ id: 1, seconds: draft });
    if (error) return setSaved("Not saved: " + error.message);
    setSecs(draft); setSaved("Saved for all students ✓");
  }
  const [mode, setMode] = useState<Mode>("mul");
  const [level, setLevel] = useState(1);
  const [player, setPlayer] = useState("");
  const [board, setBoard] = useState<Score[]>([]);
  const [boardMsg, setBoardMsg] = useState("");
  const stored = useRef(true); // this round's score already sent
  const [qs, setQs] = useState<Q[]>([]);
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState("");
  const [left, setLeft] = useState(DEFAULT_SECONDS);
  const [points, setPoints] = useState(0);
  const [last, setLast] = useState("");
  const [best, setBest] = useState(0);
  const [err, setErr] = useState("");
  const typedRef = useRef("");
  const done = useRef(-1); // question already marked
  const playing = qs.length > 0 && i < COUNT;
  const key = `puzzle.best.${mode}.L${level}.${player.trim().toLowerCase()}`;
  const put = (v: string) => { typedRef.current = v; setTyped(v); };

  const loadBoard = useCallback(async () => {
    const { data, error } = await supabase.from("puzzle_scores").select("name,points,mode")
      .eq("level", level).order("points", { ascending: false }).order("created_at").limit(200);
    if (error) return setBoardMsg("Leaderboard is not available yet.");
    const seen = new Set<string>(); // each person once, with their highest score
    setBoard(((data ?? []) as Score[]).filter((r) => { const k = r.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5));
    setBoardMsg("");
  }, [supabase, level]);
  useEffect(() => { setBoard([]); loadBoard(); }, [loadBoard]);

  function start() {
    if (!player.trim()) return setErr("Enter the name of the person playing.");
    const { from, to } = LEVELS[level - 1];
    try { setBest(Number(localStorage.getItem(key)) || 0); } catch {}
    done.current = -1; stored.current = false; put(""); setErr(""); setLast(""); setPoints(0); setStreak(0); setI(0); setQs(make(mode, from, to));
  }

  const submit = useCallback((secondsLeft: number) => {
    if (done.current === i || !qs[i]) return;
    done.current = i;
    const given = typedRef.current, ok = given !== "" && Number(given) === qs[i].answer;
    const gain = ok ? 10 + Math.round((10 * secondsLeft) / secs) : 0; // faster answers earn more
    setQs((x) => x.map((q, n) => (n === i ? { ...q, given } : q)));
    setPoints((p) => p + gain);
    setStreak((n) => (ok ? n + 1 : 0));
    setLast(ok ? `✅ Correct! +${gain}` : `❌ ${qs[i].text} = ${qs[i].answer}`);
    put(""); setI(i + 1);
  }, [i, qs, secs]);

  useEffect(() => {
    if (!playing) return;
    const end = Date.now() + secs * 1000;
    setLeft(secs);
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
    if (!finished || stored.current) return;
    stored.current = true;
    if (points > best) { try { localStorage.setItem(key, String(points)); } catch {} }
    if (!points) return;
    supabase.from("puzzle_scores").insert({ name: player.trim().slice(0, 30), level, mode, points }).then(({ error }: { error: { message: string } | null }) => {
      if (error) setBoardMsg("Score not saved: " + error.message); else loadBoard();
    });
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const colour = left / secs > 0.5 ? "#34d399" : left / secs > 0.25 ? "#fbbf24" : "#fb7185";
  return (
    <main className="pz">
      <style>{CSS}</style>
      <div className={"wrap"}>
        <header><a href="/start">← Dashboard</a><b>🧩 Puzzle</b><span className="pill">⭐ {points}</span></header>
        <div className="cols"><div>

        {!qs.length && <section>
          <h1>Beat the clock</h1>
          <p className="sub">{COUNT} questions · {secs} seconds each</p>
          <div className="modes">{(Object.keys(MODES) as Mode[]).map((m) => <button key={m} className={m === mode ? "on" : ""} onClick={() => setMode(m)}><i>{MODES[m].label.split(" ")[0]}</i>{MODES[m].label.slice(MODES[m].label.indexOf(" ") + 1)}</button>)}</div>
          <div className="modes">{LEVELS.map((l) => <button key={l.level} className={l.level === level ? "on" : ""} onClick={() => setLevel(l.level)}><i>L{l.level}</i>{l.from}–{l.to}</button>)}</div>
          <div className="card"><label>Who is playing?<input type="text" maxLength={30} value={player} onChange={(e) => { setPlayer(e.target.value); setErr(""); }} /></label></div>
          {err && <p role="alert">{err}</p>}
          <button className="go" onClick={start}>▶ Start quiz</button>
          {teacher && <div className="card">
            <p>👩‍🏫 Teacher: seconds per question <b>{draft}</b></p>
            <input type="range" min={3} max={60} value={draft} aria-label="Seconds per question" onChange={(e) => { setDraft(Number(e.target.value)); setSaved(""); }} />
            <p className="sub">A full round lasts up to {draft * COUNT} seconds.</p>
            <button onClick={saveTimer}>Save timer</button>
            <p role="status">{saved}</p>
          </div>}
        </section>}

        {playing && <section>
          <div className="dots">{qs.map((q, n) => <i key={n} className={n === i ? "now" : n < i ? (q.given && Number(q.given) === q.answer ? "ok" : "no") : ""} />)}</div>
          <div className="ring">
            <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" /><circle cx="60" cy="60" r="52" pathLength={100} style={{ stroke: colour, strokeDasharray: 100, strokeDashoffset: 100 - (left / secs) * 100 }} /></svg>
            <b style={{ color: colour }}>{Math.ceil(left)}</b>
          </div>
          <p className="sub">Question {i + 1} of {COUNT}{streak > 1 && ` · 🔥 ${streak} in a row`}</p>
          <div className="q" key={i}>{qs[i].text}</div>
          <div className="a" aria-live="polite">{typed || "?"}</div>
          <div className="keys">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
            <button className="go" disabled={!typed} onClick={(e) => { e.currentTarget.blur(); submit(left); }}>✓</button>
          </div>
          <p role="status">{last}</p>
        </section>}

        {finished && <section>
          <div className="trophy">{correct >= 9 ? "🏆" : correct >= 7 ? "🌟" : correct >= 5 ? "👍" : "💪"}</div>
          <h1>{points} points</h1>
          <p className="sub">{player} · Level {level}</p>
          <p className="sub">{points > best ? "🎉 New best score!" : `Best score: ${best}`}</p>
          <div className="stats"><div><b>{correct}</b>Correct</div><div><b>{COUNT - correct}</b>Missed</div><div><b>{Math.round((correct / COUNT) * 100)}%</b>Accuracy</div></div>
          {qs.filter((q) => !q.given || Number(q.given) !== q.answer).map((q, n) => (
            <p className="miss" key={n}><span>{q.text} = <b>{q.answer}</b></span><small>you: {q.given || "—"}</small></p>
          ))}
          <button className="go" onClick={start}>↻ Play again</button>
          <button onClick={() => { setQs([]); setPoints(0); }}>Change level or player</button>
        </section>}
        </div>
        <aside className="card">
          <h2>🏆 Level {level} · Top 5</h2>
          {board.map((r, n) => <p className="miss" key={r.name}><span>{["🥇", "🥈", "🥉", "4.", "5."][n]} {r.name} <small>{MODES[r.mode]?.icon}</small></span><b>{r.points}</b></p>)}
          {!board.length && !boardMsg && <p className="sub">No scores yet. Be the first!</p>}
          <p className="sub" role="status">{boardMsg}</p>
        </aside></div>
      </div>
    </main>
  );
}

const CSS = `.pz{position:fixed;inset:0;overflow:auto;z-index:50;color:#fff;text-align:center;background:radial-gradient(circle at 20% 0,#6d28d9,transparent 55%),radial-gradient(circle at 100% 100%,#0e7490,transparent 50%),#0b0b24}
.pz .cols{display:grid;grid-template-columns:minmax(0,440px) 280px;gap:24px;justify-content:center;align-items:start}.pz aside h2{font-size:18px;color:#fff;margin:4px 0}@media(max-width:760px){.pz .cols{grid-template-columns:minmax(0,1fr)}}
.pz .wrap{max-width:780px;margin:0 auto;padding:14px 16px 32px}.pz header{display:flex;justify-content:space-between;align-items:center}.pz a{color:#c7d2fe;text-decoration:none}
.pz h1{font-size:34px;margin:18px 0 4px;color:#fff}.pz .sub{color:#a5b4fc;margin:6px 0}.pz .pill{background:#ffffff1f;border-radius:99px;padding:6px 14px;font-weight:800}
.pz button{width:100%;border:1px solid #ffffff26;border-radius:16px;padding:14px;margin-top:8px;font:inherit;font-weight:800;color:#fff;background:#ffffff14;cursor:pointer;touch-action:manipulation}
.pz button:active{transform:scale(.95)}.pz button:disabled{opacity:.4}.pz button.go{background:linear-gradient(135deg,#f472b6,#8b5cf6);border:0;font-size:20px;box-shadow:0 10px 26px #8b5cf666}
.pz .modes,.pz .keys,.pz .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0}.pz .modes i{display:block;font-size:28px;font-style:normal}.pz .modes .on{background:#8b5cf6;border-color:#fff}
.pz .card,.pz .stats div,.pz .miss{background:#ffffff12;border:1px solid #ffffff1f;border-radius:18px;padding:12px;margin:12px 0}.pz .row{display:flex;gap:10px}.pz label{flex:1;color:#c7d2fe}
.pz input[type=text]{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:10px;font-size:22px;text-align:center;color:#fff;background:#0b0b24;border:1px solid #6366f1;border-radius:12px}.pz input[type=range]{width:100%;accent-color:#f472b6}
.pz .dots{display:flex;gap:5px;margin:14px 0}.pz .dots i{flex:1;height:7px;border-radius:9px;background:#ffffff26}.pz .dots .now{background:#fff}.pz .dots .ok{background:#34d399}.pz .dots .no{background:#fb7185}
.pz .ring{position:relative;width:110px;margin:0 auto}.pz svg{display:block;transform:rotate(-90deg)}.pz circle{fill:none;stroke:#ffffff1f;stroke-width:10;stroke-linecap:round}.pz .ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:36px}
.pz .q{font-size:56px;font-weight:900;animation:pop .25s}.pz .a{font-size:34px;font-weight:800;min-height:50px;border-radius:16px;background:#ffffff14}.pz .keys button{font-size:24px;margin:0}
.pz .stats b{display:block;font-size:26px}.pz .trophy{font-size:80px;animation:pop .5s}.pz .miss{display:flex;justify-content:space-between;margin:6px 0}
@keyframes pop{from{transform:scale(.6);opacity:0}}`;
