import { createClient as createPlain } from "@supabase/supabase-js";

/* Each student gets a hidden login address built from their id. The student never sees or types it.
   Supabase checks that the domain is real, so if it says "email address is invalid",
   set NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN in Vercel to any real domain. */
export const STUDENT_DOMAIN = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN || "gmail.com";
export const studentEmail = (id: string) => `s-${id}@${STUDENT_DOMAIN}`;
export const studentIdFromEmail = (email?: string | null) => {
  const m = email?.match(/^s-([0-9a-f-]{36})@/i);
  return m ? m[1] : null;
};
export const validPin = (p: string) => /^\d{6}$/.test(p);

/* Creates the student's login without touching the teacher's own session. */
export async function createStudentAccount(
  studentId: string, pin: string
): Promise<{ email: string; userId: string } | { error: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { error: "Missing Supabase environment variables." };
  const tmp = createPlain(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "ll-temp-student" },
  });
  const email = studentEmail(studentId);
  const { data, error } = await tmp.auth.signUp({ email, password: pin });
  if (error) return { error: error.message };
  if (!data.user) return { error: "Could not create the login." };
  if (!data.session)
    return { error: "Supabase is asking for email confirmation. In Supabase open Authentication, Sign In / Providers, Email, turn off “Confirm email”, then try again." };
  return { email, userId: data.user.id };
}
