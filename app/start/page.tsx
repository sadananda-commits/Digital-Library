"use client";
import WhoAmI from "@/components/WhoAmI";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import AppShell from "@/components/AppShell";
import SignOutButton from "@/components/SignOutButton";
import { LIBRARY_HREF } from "@/lib/links";

/* Where login lands: two choices for teachers and students. The page shows at once; the name and links fill in as they load. */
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
        setReady(true); // the buttons work now; the name follows
        const st = await supabase.from("students").select("name").eq("id", id).maybeSingle();
        setName(((st.data as any)?.name as string) ?? "");
      } else { setName(user.email ?? ""); setReady(true); }
    })();
  }, [supabase]);

  return (
    <AppShell title={guest && name ? `Hello ${name}` : "Welcome"} right={<span style={{ display: "flex", gap: 8 }}><WhoAmI /><SignOutButton /></span>}>
      <div className="lgrole">
        <a className="lgbigbtn tile-a" href={LIBRARY_HREF}>
          <span className="ico">📚</span><span>Go to Library<small>All books</small></span>
        </a>
        {ready ? (
          <a className="lgbigbtn tile-b" href={guest ? `/students/${sid}` : "/students"}>
            <span className="ico">🗓️</span><span>Go to Study Schedule<small>{guest ? "Classes and homework" : "Students, classes and homework"}</small></span>
          </a>
        ) : <div className="lgbigbtn skel" aria-hidden />}

        {ready && (
          <a className="lgbigbtn tile-a" href={guest ? "https://bhaktivedanta.vercel.app/portal?tab=myassignments" : "https://bhaktivedanta.vercel.app/parent-portal"}>
            <span className="ico">📝</span><span>{guest ? "Go to Assignments for you" : "Go to Assignments"}<small>{guest ? "Work your teacher has given you" : "Assign chapters to students"}</small></span>
          </a>
        )}
      </div>
    </AppShell>
  );
}
