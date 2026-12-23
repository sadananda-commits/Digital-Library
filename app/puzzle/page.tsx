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
type Score = { name: string; points: number; mode: Mode; level: number; attempted: number | null; correct: number | null; range_from: number | null; range_to: number | null; created_at: string };
const day = (d: Date) => d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return day(d); };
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
  const [rows, setRows] = useState<Score[]>([]);
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState("10");
  const [since, setSince] = useState(ago(29));
  const [until, setUntil] = useState(ago(0));
  const [lv, setLv] = useState(0); // filter: 0 = all levels
  const [who, setWho] = useState(""); // filter: "" = all players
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
  const key = `puzzle.best.${mode}.L${level}.${from}-${to}.${player.trim().toLowerCase()}`;
  const put = (v: string) => { typedRef.current = v; setTyped(v); };

  const loadBoard = useCallback(async () => {
    if (!since || !until) return;
    const end = new Date(until + "T00:00"); end.setDate(end.getDate() + 1);
    let q = supabase.from("puzzle_scores").select("name,points,mode,level,attempted,correct,range_from,range_to,created_at")
      .gte("created_at", new Date(since + "T00:00").toISOString()).lt("created_at", end.toISOString());
    if (lv) q = q.eq("level", lv);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(1000);
    if (error) return setBoardMsg("Scores are not available: " + error.message);
    setRows((data ?? []) as Score[]); setBoardMsg("");
  }, [supabase, since, until, lv]);
  useEffect(() => { loadBoard(); }, [loadBoard]);
  function chooseLevel(n: number) { setLevel(n); setFrom(String(LEVELS[n - 1].from)); setTo(String(LEVELS[n - 1].to)); setErr(""); }

  function start() {
    if (!player.trim()) return setErr("Enter the name of the person playing.");
    const l = LEVELS[level - 1], a = Number(from), b = Number(to);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < l.from || b > l.to || a > b) return setErr(`Level ${level}: choose a range between ${l.from} and ${l.to}.`);
    try { setBest(Number(localStorage.getItem(key)) || 0); } catch {}
    done.current = -1; stored.current = false; put(""); setErr(""); setLast(""); setPoints(0); setStreak(0); setI(0); setQs(make(mode, a, b));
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
    const attempted = qs.filter((q) => q.given).length;
    if (!attempted) return;
    supabase.from("puzzle_scores").insert({ name: player.trim().slice(0, 30), level, mode, points, attempted, correct, range_from: Number(from), range_to: Number(to) }).then(({ error }: { error: { message: string } | null }) => {
      if (error) setBoardMsg("Score not saved: " + error.message); else loadBoard();
    });
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const colour = left / secs > 0.5 ? "#34d399" : left / secs > 0.25 ? "#fbbf24" : "#fb7185";
  const shown = who ? rows.filter((r) => r.name === who) : rows;
  const names = Array.from(new Set(rows.map((r) => r.name))).sort();
  const seen = new Set<string>();
  const top = [...shown].sort((a, b) => b.points - a.points).filter((r) => !seen.has(r.name) && !!seen.add(r.name)).slice(0, 5);
  const daily = new Map<string, { date: string; name: string; levels: Set<string>; rounds: number; attempted: number; correct: number; points: number }>();
  shown.forEach((r) => {
    const date = day(new Date(r.created_at)), k = date + "|" + r.name;
    const t = daily.get(k) ?? { date, name: r.name, levels: new Set<string>(), rounds: 0, attempted: 0, correct: 0, points: 0 };
    t.levels.add(`L${r.level}${r.range_from ? ` (${r.range_from}–${r.range_to})` : ""}`);
    t.rounds++; t.attempted += r.attempted ?? 0; t.correct += r.correct ?? 0; t.points += r.points;
    daily.set(k, t);
  });
  const stats = Array.from(daily.values()).sort((a, b) => b.date.localeCompare(a.date) || b.points - a.points);
  const total = (k: "attempted" | "points" | "rounds") => stats.reduce((n, t) => n + t[k], 0);
  return (
    <main className="pz">
      <style>{CSS}</style>
      <div className={"wrap" + (playing ? " play" : finished ? " done" : "")}>
        <header><a href="/start">← Dashboard</a><b>🧩 Puzzle</b><span className="pill">⭐ {points}</span></header>
        <div className="cols"><div className="game">

        {!qs.length && <section>
          <h1>Beat the clock</h1>
          <p className="sub">{COUNT} questions · {secs} seconds each</p>
          <div className="modes">{(Object.keys(MODES) as Mode[]).map((m) => <button key={m} className={m === mode ? "on" : ""} onClick={() => setMode(m)}><i>{MODES[m].label.split(" ")[0]}</i>{MODES[m].label.slice(MODES[m].label.indexOf(" ") + 1)}</button>)}</div>
          <div className="modes">{LEVELS.map((l) => <button key={l.level} className={l.level === level ? "on" : ""} onClick={() => chooseLevel(l.level)}><i>L{l.level}</i>{l.from}–{l.to}</button>)}</div>
          <div className="card setup">
            <label>Range from<input type="number" min={LEVELS[level - 1].from} max={LEVELS[level - 1].to} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>to<input type="number" min={LEVELS[level - 1].from} max={LEVELS[level - 1].to} value={to} onChange={(e) => setTo(e.target.value)} /></label>
            <label>Who is playing?<input type="text" maxLength={30} value={player} onChange={(e) => { setPlayer(e.target.value); setErr(""); }} /></label>
          </div>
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
        {!playing && <aside className="card">
          <h2>🏆 Top 5 · {lv ? `Level ${lv}` : "All levels"}</h2>
          {top.map((r, n) => <p className={"miss rank" + n} key={r.name}><span>{["🥇", "🥈", "🥉", "4.", "5."][n]} {r.name} <small>{MODES[r.mode]?.icon} L{r.level}</small></span><b>{r.points}</b></p>)}
          {!top.length && !boardMsg && <p className="sub">No scores for these filters yet.</p>}
          <p className="sub" role="status">{boardMsg}</p>
        </aside>}</div>

        {!playing && <section className="card history">
          <h2>📊 Progress</h2>
          <div className="filters">
            <label>From date<input type="date" value={since} max={until} onChange={(e) => setSince(e.target.value)} /></label>
            <label>To date<input type="date" value={until} min={since} onChange={(e) => setUntil(e.target.value)} /></label>
            <label>Level<select value={lv} onChange={(e) => setLv(Number(e.target.value))}><option value={0}>All levels</option>{LEVELS.map((l) => <option key={l.level} value={l.level}>Level {l.level}</option>)}</select></label>
            <label>Player<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">All players</option>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
          </div>
          <div className="stats four"><div><b>{total("rounds")}</b>Rounds</div><div><b>{total("attempted")}</b>Attempted</div><div><b>{total("points")}</b>Points</div><div><b>{stats.length}</b>Player-days</div></div>
          <div className="scroll"><table>
            <thead><tr><th>Date</th><th>Player</th><th>Level (range)</th><th>Rounds</th><th>Attempted</th><th>Correct</th><th>Points that day</th></tr></thead>
            <tbody>{stats.map((t) => <tr key={t.date + t.name}><td>{t.date}</td><td>{t.name}</td><td>{Array.from(t.levels).join(", ")}</td><td>{t.rounds}</td><td>{t.attempted}</td><td>{t.correct}</td><td><b>{t.points}</b></td></tr>)}</tbody>
          </table></div>
          {!stats.length && <p className="sub">Nothing played in this period.</p>}
          {rows.length === 1000 && <p className="sub">Showing the latest 1000 rounds. Choose a shorter period for full totals.</p>}
        </section>}
      </div>
    </main>
  );
}

const CSS = `body:has(.pz) .dbfab{display:none}
.pz{position:fixed;inset:0;overflow:auto;z-index:50;color:#fff;text-align:center;font-size:14px;line-height:1.4;background:radial-gradient(circle at 20% 0,#6d28d9,transparent 55%),radial-gradient(circle at 100% 100%,#0e7490,transparent 50%),#0b0b24}
.pz *{box-sizing:border-box}.pz p{margin:6px 0}.pz a{color:#c7d2fe;text-decoration:none}.pz small{font-size:11px;color:#a5b4fc}
.pz .wrap{max-width:920px;margin:0 auto;padding:12px 14px 96px}
.pz header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin-bottom:12px}.pz header a{justify-self:start}.pz header b{font-size:17px}.pz .pill{justify-self:end;background:#ffffff1f;border-radius:99px;padding:3px 12px;font-weight:700}
.pz h1{font-size:20px;margin:0;color:#fff}.pz h2{font-size:14px;margin:0 0 8px;color:#fff;text-align:left}.pz .sub{font-size:12px;color:#a5b4fc}
.pz .cols{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:14px;align-items:start}.pz .game,.pz aside{min-width:0}
.pz .card{background:#ffffff0f;border:1px solid #ffffff1f;border-radius:14px;padding:12px;margin:8px 0}.pz aside.card{margin:0;text-align:left}
.pz button{width:100%;border:1px solid #ffffff26;border-radius:10px;padding:8px;margin-top:6px;font:inherit;font-weight:700;color:#fff;background:#ffffff14;cursor:pointer;touch-action:manipulation}
.pz button:active{transform:scale(.96)}.pz button:disabled{opacity:.4}.pz button.go{background:linear-gradient(135deg,#f472b6,#8b5cf6);border:0;box-shadow:0 6px 18px #8b5cf655}
.pz .modes,.pz .keys,.pz .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}.pz .modes button{margin:0;font-size:13px}.pz .modes i{display:block;font-size:17px;font-style:normal}.pz .modes .on{background:#8b5cf6;border-color:#fff}
.pz .setup{display:grid;grid-template-columns:1fr 1fr 2fr;gap:8px}.pz label{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:12px;color:#c7d2fe;text-align:left}
.pz input[type=number],.pz input[type=text],.pz input[type=date],.pz select{width:100%;height:36px;margin:0;padding:6px 8px;font-size:14px;color:#fff;color-scheme:dark;background:#0b0b24;border:1px solid #6366f1;border-radius:8px}.pz input[type=range]{width:100%;accent-color:#f472b6}
.pz .miss{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:5px 0;padding:7px 10px;border-radius:10px;background:#ffffff12;border:1px solid #ffffff14}.pz .rank0{background:#fbbf2426;border-color:#fbbf24}
.pz .history{margin-top:14px;text-align:left}.pz .filters{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.pz .stats.four{grid-template-columns:repeat(4,1fr);text-align:center}.pz .stats div{background:#ffffff12;border-radius:10px;padding:6px;font-size:11px;color:#a5b4fc}.pz .stats b{display:block;font-size:17px;color:#fff}
.pz .scroll{overflow-x:auto}.pz table{width:100%;border-collapse:collapse;font-size:12.5px;white-space:nowrap}.pz th,.pz td{padding:7px 8px;border-bottom:1px solid #ffffff17;text-align:left}.pz th{color:#a5b4fc;font-weight:600}.pz td:nth-child(n+4),.pz th:nth-child(n+4){text-align:right}
.pz .dots{display:flex;gap:5px;margin:8px 0 14px}.pz .dots i{flex:1;height:6px;border-radius:9px;background:#ffffff26}.pz .dots .now{background:#fff}.pz .dots .ok{background:#34d399}.pz .dots .no{background:#fb7185}
.pz .ring{position:relative;width:clamp(80px,15vh,140px);margin:0 auto}.pz svg{display:block;width:100%;transform:rotate(-90deg)}.pz circle{fill:none;stroke:#ffffff1f;stroke-width:9;stroke-linecap:round}.pz .ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:clamp(28px,5vh,46px)}
/* playing: the game takes the whole screen */
.pz .play .cols{grid-template-columns:minmax(0,1fr);max-width:600px;margin:0 auto}.pz .play{padding-bottom:16px}
.pz .q{font-size:clamp(48px,11vh,90px);font-weight:900;line-height:1.15;animation:pop .25s}.pz .a{font-size:clamp(28px,5vh,42px);font-weight:800;border-radius:12px;background:#ffffff14}
.pz .keys{gap:10px}.pz .keys button{margin:0;height:clamp(46px,8.5vh,72px);font-size:clamp(20px,3.5vh,30px)}
/* finished: a small result card */
.pz .done .game section{max-width:420px;margin:0 auto}.pz .trophy{font-size:36px;animation:pop .5s}
@media(max-width:700px){.pz .cols{grid-template-columns:minmax(0,1fr)}.pz .filters{grid-template-columns:1fr 1fr}.pz .setup{grid-template-columns:1fr 1fr}.pz .setup label:last-child{grid-column:1/-1}}
@keyframes pop{from{transform:scale(.7);opacity:0}}`;
