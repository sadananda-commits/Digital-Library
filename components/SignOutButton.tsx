"use client";
import { useMemo } from "react";
import { createClient } from "@/lib/supabase/client";

/* Sign out from any page, then go to the login page */
export default function SignOutButton({ className = "stbtn small" }: { className?: string }) {
  const supabase = useMemo(() => createClient(), []);
  return (
    <button type="button" className={className} title="Sign out"
      onClick={async () => { await supabase.auth.signOut(); window.location.href = "/login"; }}>
      ⎋ Sign out
    </button>
  );
}
