"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Screen } from "@/components/WizardShell";
import { LIBRARY_HREF } from "@/lib/links";

/* Where login lands: two choices for teachers and students */
export default function Start() {
  const supabase = useMemo(() => createClient(), []);
  const [ready, setReady] = useState(false);
  const [guest, setGuest] = useState(false);
  const [sid, setSid] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { window.location.replace("/login"); return; }
      const g = !!(user as any).is_anonymous;
      setGuest(g);
      if (g) {
        const l = await supabase.from("student_links").select("student_id").limit(1).maybeSingle();
        const id = (l.data as any)?.student_id as string | undefined;
        if (!id) { await supabase.auth.signOut(); window.location.replace("/login"); return; }
        setSid(id);
        const st = await supabase.from("students").select("name").eq("id", id).maybeSingle();
        setName(((st.data as any)?.name as string) ?? "");
      } else setName(user.email ?? "");
      setReady(true);
    })();
  }, [supabase]);

  async function signOut() { await supabase.auth.signOut(); window.location.href = "/login"; }

  if (!ready) return <main className="wzwrap"><p>Loading…</p></main>;

  return (
    <Screen
      top={<>
        <div className="lgbrand">📚 <b>Little Library</b></div>
        <h2 className="wzq" style={{ marginTop: 10 }}>{guest && name ? `Hello ${name}` : "Welcome"}</h2>
      </>}
      bottom={<button type="button" className="wzbtn ghost" onClick={signOut}>Sign out</button>}>
      <div className="wzcenter lgrole">
        <a className="lgbigbtn" href={LIBRARY_HREF}>
          <span className="ico">📚</span><span>Go to Library<small>All books</small></span>
        </a>
        <a className="lgbigbtn" href={guest ? `/students/${sid}` : "/students"}>
          <span className="ico">🗓️</span><span>Go to Study Schedule<small>{guest ? "Classes and homework" : "Students, classes and homework"}</small></span>
        </a>
      </div>
    </Screen>
  );
}
