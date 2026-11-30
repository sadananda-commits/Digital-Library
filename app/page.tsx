"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { makeCover } from "@/lib/covers";

type Book = { id: string; title: string; file_path: string; file_type: string; cover_path: string | null };
type Prog = { book_id: string; percentage: number };

export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [prog, setProg] = useState<Prog[]>([]);
  const [message, setMessage] = useState("Sign in or create an account to start your library.");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  async function refresh() {
    const { data: { user } } = await supabase.auth.getUser();
    setUser(user?.email ?? null);
    if (!user) { setBooks([]); return; }
    const { data, error } = await supabase.from("books").select("id,title,file_path,file_type,cover_path").order("created_at", { ascending: false });
    if (error) setMessage(error.message);
    else {
      const list = (data ?? []) as Book[];
      setBooks(list);
      const withCover = list.filter(b => b.cover_path);
      if (withCover.length) {
        const { data: us } = await supabase.storage.from("family-books").createSignedUrls(withCover.map(b => b.cover_path as string), 3600);
        const m: Record<string, string> = {};
        us?.forEach((u: any, i: number) => { if (u.signedUrl) m[withCover[i].id] = u.signedUrl; });
        setCovers(m);
      }
      const { data: pr } = await supabase.from("reading_progress").select("book_id,percentage").order("updated_at", { ascending: false });
      setProg((pr ?? []) as Prog[]);
    }
  }

  useEffect(() => { refresh(); }, []);

  async function signIn(signUp = false) {
    setBusy(true);
    setMessage("");
    const result = signUp
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (result.error) { setMessage(result.error.message); return; }
    setMessage(signUp ? "Account created. Check your email if confirmation is enabled, then sign in." : "Signed in.");
    await refresh();
  }

  async function uploadBook(e: React.FormEvent) {
    e.preventDefault();
    if (!files.length || !title.trim()) { setMessage("Enter a book title and choose a file."); return; }
    const isImg = files[0].type.startsWith("image/");
    if (files.some(f => f.type.startsWith("image/") !== isImg) || (!isImg && files.length > 1)) {
      setMessage("Choose one PDF or EPUB, or several images to make a picture book."); return;
    }
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBusy(false); setMessage("Please sign in first."); return; }
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const paths: string[] = [];
    for (const f of sorted) {
      const p = `${user.id}/${crypto.randomUUID()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error } = await supabase.storage.from("family-books").upload(p, f, { upsert: false });
      if (error) { if (paths.length) await supabase.storage.from("family-books").remove(paths); setBusy(false); setMessage(error.message); return; }
      paths.push(p);
    }
    let coverPath: string | null = null;
    const blob = await makeCover(sorted[0]);
    if (blob) {
      const cp = `${user.id}/covers/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from("family-books").upload(cp, blob, { contentType: "image/jpeg" });
      if (!error) coverPath = cp;
    }
    const { error: dbError } = await supabase.from("books").insert({
      title: title.trim(), file_path: paths[0], pages: paths.length > 1 ? paths.slice(1) : null, cover_path: coverPath,
      file_type: sorted[0].type || "application/octet-stream", owner_id: user.id
    });
    setBusy(false);
    if (dbError) {
      await supabase.storage.from("family-books").remove(coverPath ? [...paths, coverPath] : paths);
      setMessage(dbError.message);
      return;
    }
    setTitle(""); setFiles([]); setMessage("Book uploaded."); await refresh();
  }

  const pct = (bid: string) => Number(prog.find(p => p.book_id === bid)?.percentage ?? 0);
  const recent = prog.map(p => books.find(b => b.id === p.book_id)).filter((b): b is Book => !!b && pct(b.id) < 1).slice(0, 3);

  function openBook(book: Book) { router.push(`/read/${book.id}`); }

  async function signOut() {
    await supabase.auth.signOut();
    await refresh();
    setMessage("Signed out.");
  }

  return <main className="shell">
    <header className="top"><div className="mark">📚</div><div><p className="eyebrow">YOUR FAMILY READING SPACE</p><h1>Little Library</h1></div></header>
    <section className="intro"><h2>Every book has a place.</h2><p>Bring your family’s reading together in one calm, simple library.</p></section>
    {!user ? <section className="panel auth">
      <h2>Welcome</h2><p className="muted">Sign in, or create your reader account.</p>
      <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" /></label>
      <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters" /></label>
      <div className="actions"><button disabled={busy} onClick={()=>signIn(false)}>Sign in</button><button className="secondary" disabled={busy} onClick={()=>signIn(true)}>Create account</button></div>
    </section> : <>
      <section className="panel userline"><span>Signed in as <b>{user}</b></span><button className="secondary small" onClick={signOut}>Sign out</button></section>
      <section className="panel">
        <h2>Add a book</h2><p className="muted">Upload a PDF or EPUB, or select several images to combine them into one picture book (pages follow file-name order). Files are stored privately in Supabase.</p>
        <form onSubmit={uploadBook}>
          <label>Book title<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. The Little Prince" /></label>
          <label>Choose file<input type="file" multiple accept=".pdf,.epub,image/*" onChange={e=>setFiles(Array.from(e.target.files ?? []))} /></label>
          <button disabled={busy}>{busy ? "Please wait…" : "Upload book"}</button>
        </form>
      </section>
      {recent.length > 0 && <section className="library"><div className="sectionhead"><h2>Continue reading</h2></div>
        <div className="continue">{recent.map(b => <button key={b.id} className="cbook" onClick={() => openBook(b)}>
          <span className="thumb">{covers[b.id] ? <img src={covers[b.id]} alt="" /> : "📖"}</span>
          <div><b>{b.title}</b><br /><small>{Math.round(pct(b.id) * 100)}% read</small><span className="pbar"><i style={{width:`${Math.round(pct(b.id)*100)}%`}} /></span></div></button>)}</div></section>}
      <section className="library"><div className="sectionhead"><h2>Your books</h2><span>{books.length} books</span></div>
        {books.length === 0 ? <div className="empty">Your shelves are waiting. Upload your first book above.</div> :
          <div className="books">{books.map(book=><button className="book" key={book.id} onClick={()=>openBook(book)}><span className="cover">{covers[book.id] ? <img src={covers[book.id]} alt="" /> : "📖"}</span><b>{book.title}</b><small>{book.file_type}</small><span className="pbar"><i style={{width:`${Math.round(pct(book.id)*100)}%`}} /></span><span className="open">Read now →</span></button>)}</div>}
      </section>
    </>}
    {message && <p className="message" role="status">{message}</p>}
    <footer>Little Library · A little reading, a lot of wonder.</footer>
  </main>;
}