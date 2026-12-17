import type { SupabaseClient } from "@supabase/supabase-js";

/* The "all books" page of the Library (the Library home opens the full book list when ?books=1) */
export const LIBRARY_HREF = "/?books=1";
/* Where login lands: a page with two choices (Library / Study Schedule) */
export const START_HREF = "/start";

export type BookRef = { id: string; title: string };

/* A link on a schedule row is either a normal web address or a library book: "/read/<book id>" */
export const bookLink = (id: string) => `/read/${id}`;
export const isBookLink = (v?: string | null) => !!v && /^\/read\/[0-9a-f-]{36}$/i.test(v);
export const validLink = (v?: string | null) => !v || /^https?:\/\//i.test(v) || isBookLink(v);

export function linkLabel(v: string, books: BookRef[]): string {
  if (isBookLink(v)) {
    const b = books.find((x) => bookLink(x.id) === v);
    return "📖 " + (b?.title || "Library book");
  }
  return "🔗 Open link";
}

export async function loadBooks(supabase: SupabaseClient): Promise<BookRef[]> {
  const { data } = await supabase.from("books").select("id,title").order("title");
  return ((data as any[]) ?? []).map((b) => ({ id: b.id as string, title: (b.title as string) || "(untitled)" }));
}
