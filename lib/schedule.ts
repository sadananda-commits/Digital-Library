import type { SupabaseClient } from "@supabase/supabase-js";

export const BUCKET = "family-books";
export const STATUSES = ["Not Assigned", "Assigned", "In Progress", "Partially Done", "Done"] as const;

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const fmtDay = (s: string) =>
  parse(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/* Shrinks big phone photos (max 1600 px, JPEG) so uploads are fast. Falls back to the original. */
export async function prepareFile(file: File): Promise<File> {
  try {
    if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1_500_000) { bmp.close?.(); return file; }
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; }
}

/* Uploads files + saves their rows. Returns a list of error texts (empty = all fine). */
export async function uploadFiles(
  supabase: SupabaseClient,
  o: { sid: string; itemId: string; uid: string; role: "teacher" | "student"; files: File[] }
): Promise<string[]> {
  const errs: string[] = [];
  for (const f0 of o.files) {
    const f = await prepareFile(f0);
    const safe = f.name.replace(/[^\w.\-]+/g, "_");
    const path = `study/${o.sid}/${o.itemId}/${crypto.randomUUID()}-${safe}`;
    const up = await supabase.storage.from(BUCKET).upload(path, f, { upsert: false, contentType: f.type || undefined });
    if (up.error) { errs.push(`${f0.name}: ${up.error.message}`); continue; }
    const { error } = await supabase.from("schedule_files").insert({
      item_id: o.itemId, student_id: o.sid, uploader_id: o.uid, role: o.role, file_path: path, file_name: f.name,
    });
    if (error) { await supabase.storage.from(BUCKET).remove([path]); errs.push(`${f0.name}: ${error.message}`); }
  }
  return errs;
}

export async function openStored(supabase: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error || !data) return error?.message || "Could not open file.";
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  return null;
}
