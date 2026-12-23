"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/* "You are logged in as ..." shown to the left of Sign out. */
export default function WhoAmI() {
  const supabase = useMemo(() => createClient(), []);
  const [who, setWho] = useState("");
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      if (!(user as any).is_anonymous) return setWho(`Teacher - ${user.email ?? ""}`);
      const l = await supabase.from("student_links").select("student_id").limit(1).maybeSingle();
      const id = (l.data as any)?.student_id;
      if (!id) return;
      const st = await supabase.from("students").select("name").eq("id", id).maybeSingle();
      setWho(`Student - ${(st.data as any)?.name ?? ""}`);
    })();
  }, [supabase]);
  if (!who) return null;
  return <span style={{ fontSize: 12, lineHeight: 1.3, textAlign: "right", overflowWrap: "anywhere", minWidth: 0, maxWidth: 220, alignSelf: "center" }}>You are logged in as <b style={{ display: "block" }}>{who}</b></span>;
}
