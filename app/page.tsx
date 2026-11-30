"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Book = { id: string; title: string; file_path: string; file_type: string };

export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("Sign in or create an account to start your library.");
  const [busy, setBusy] = useState(false);
  const supabase = createClient();

  async function refresh() {
    const { data: { user } } = await supabase.auth.getUser();
    setUser(user?.email ?? null);
    if (!user) { setBooks([]); return; }
    const { data, error } = await supabase.from("books").select("id,title,file_path,file_type").order("created_at", { ascending: false });
    if (error) setMessage(error.message);
    else setBooks((data ?? []) as Book[]);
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
    if (!file || !title.trim()) { setMessage("Enter a book title and choose a file."); return; }
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBusy(false); setMessage("Please sign in first."); return; }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: storageError } = await supabase.storage.from("family-books").upload(path, file, { upsert: false });
    if (storageError) { setBusy(false); setMessage(storageError.message); return; }
    const { error: dbError } = await supabase.from("books").insert({
      title: title.trim(), file_path: path, file_type: file.type || "application/octet-stream", owner_id: user.id
    });
    setBusy(false);
    if (dbError) {
      await supabase.storage.from("family-books").remove([path]);
      setMessage(dbError.message);
      return;
    }
    setTitle(""); setFile(null); setMessage("Book uploaded."); await refresh();
  }

  async function openBook(book: Book) {
    const { data, error } = await supabase.storage.from("family-books").createSignedUrl(book.file_path, 300);
    if (error) setMessage(error.message);
    else if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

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
        <h2>Add a book</h2><p className="muted">Upload a PDF, EPUB, or image file. Files are stored privately in Supabase.</p>
        <form onSubmit={uploadBook}>
          <label>Book title<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. The Little Prince" /></label>
          <label>Choose file<input type="file" accept=".pdf,.epub,image/*" onChange={e=>setFile(e.target.files?.[0] ?? null)} /></label>
          <button disabled={busy}>{busy ? "Please wait…" : "Upload book"}</button>
        </form>
      </section>
      <section className="library"><div className="sectionhead"><h2>Your books</h2><span>{books.length} books</span></div>
        {books.length === 0 ? <div className="empty">Your shelves are waiting. Upload your first book above.</div> :
          <div className="books">{books.map(book=><button className="book" key={book.id} onClick={()=>openBook(book)}><span className="cover">📖</span><b>{book.title}</b><small>{book.file_type}</small><span className="open">Open book ↗</span></button>)}</div>}
      </section>
    </>}
    {message && <p className="message" role="status">{message}</p>}
    <footer>Little Library · A little reading, a lot of wonder.</footer>
  </main>;
}