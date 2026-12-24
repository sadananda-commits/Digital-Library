"use client";
import WhoAmI from "@/components/WhoAmI";

import SignOutButton from "@/components/SignOutButton";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { makeCover } from "@/lib/covers";
import PageOrganizer, { PageItem } from "@/components/PageOrganizer";
import LibraryView, { LFolder, LLayout, LEntry, Vis } from "@/components/LibraryView";

const BUCKET = "family-books";
type Book = { id: string; title: string; file_path: string; file_type: string; cover_path: string | null; pages: string[] | null; owner_id: string; visibility: Vis; created_at: string };
type Prog = { book_id: string; percentage: number };
type NoteRow = { id: string; book_id: string; text: string; note: string; cfi_range: string; created_at: string };
type Picked = PageItem & { file: File };
type Modal = "" | "add" | "notes" | "pages";

export default function Home() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [authMode, setAuthMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [guest, setGuest] = useState(false); // a student (PIN) session: read-only library
  const [studentId, setStudentId] = useState<string | null>(null);
  const [view, setView] = useState<"dash" | "library">("dash");
  const [folders, setFolders] = useState<LFolder[]>([]);
  const [layout, setLayout] = useState<LLayout>({});
  const [vis, setVis] = useState<Vis>("personal");
  const [books, setBooks] = useState<Book[]>([]);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [prog, setProg] = useState<Prog[]>([]);
  const [drawer, setDrawer] = useState(false);
  const [modal, setModal] = useState<Modal>("");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [edit, setEdit] = useState<Book | null>(null);
  const [editItems, setEditItems] = useState<PageItem[]>([]);
  const [allNotes, setAllNotes] = useState<NoteRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(""), 6000); return () => clearTimeout(t); }, [message]);

  async function refresh() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { window.location.replace("/login"); return; }
    const isGuest = !!(user as any).is_anonymous; // student sessions are anonymous: they may read shared books, nothing more
    setGuest(isGuest); setUid(user.id); setUser(isGuest ? "Student" : (user.email ?? "Teacher"));
    if (isGuest) {
      const l = await supabase.from("student_links").select("student_id").limit(1).maybeSingle();
      setStudentId(((l.data as any)?.student_id as string | undefined) ?? null);
    }
    const { data, error } = await supabase.from("books").select("id,title,file_path,file_type,cover_path,pages,owner_id,visibility,created_at").order("created_at", { ascending: false });
    if (error) { setMessage(error.message); return; }
    const list = (data ?? []) as Book[];
    setBooks(list);
    const withCover = list.filter(b => b.cover_path);
    const m: Record<string, string> = {};
    if (withCover.length) {
      const { data: us } = await supabase.storage.from(BUCKET).createSignedUrls(withCover.map(b => b.cover_path as string), 3600);
      us?.forEach((u: any, i: number) => { if (u.signedUrl) m[withCover[i].id] = u.signedUrl; });
    }
    setCovers(m);
    const { data: pr } = await supabase.from("reading_progress").select("book_id,percentage").order("updated_at", { ascending: false });
    setProg((pr ?? []) as Prog[]);
    const { data: fo } = await supabase.from("folders").select("id,name").order("created_at");
    setFolders((fo ?? []) as LFolder[]);
    const { data: ly } = await supabase.from("book_layout").select("book_id,folder_id,position");
    const lm: LLayout = {};
    (ly ?? []).forEach((r: any) => { lm[r.book_id] = { folder_id: r.folder_id, position: r.position }; });
    setLayout(lm);
  }
  useEffect(() => { refresh(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => { // the bare address goes to the Dashboard; "/?books=1" still opens the books
    if (!window.location.search && !window.location.hash) window.location.replace("/start");
    else if (new URLSearchParams(window.location.search).get("books")) setView("library");
  }, []); // "Library" buttons open the full book list

  async function submitAuth(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = authMode === "up" ? await supabase.auth.signUp({ email, password }) : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (r.error) { setMessage(r.error.message); return; }
    setMessage(authMode === "up" ? "Account created. Check your email if confirmation is enabled, then sign in." : "");
    await refresh();
  }
  async function signOut() { await supabase.auth.signOut(); setDrawer(false); await refresh(); }

  const pct = (id: string) => Number(prog.find(p => p.book_id === id)?.percentage ?? 0);
  const recent = prog.map(p => books.find(b => b.id === p.book_id)).filter((b): b is Book => !!b).slice(0, 8);
  const open = (b: { id: string }) => router.push(`/read/${b.id}`);
  const isImgBook = (b: Book) => b.file_type.startsWith("image/");

  // ---- add a book
  function chooseFiles(list: FileList | null) {
    picked.forEach(p => p.src && URL.revokeObjectURL(p.src));
    const arr = Array.from(list ?? []).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    setPicked(arr.map((f, i) => ({ id: `${i}-${f.name}-${f.size}`, file: f, src: f.type.startsWith("image/") ? URL.createObjectURL(f) : "" })));
  }
  function closeModal() {
    picked.forEach(p => p.src && URL.revokeObjectURL(p.src));
    setPicked([]); setTitle(""); setVis("personal"); setEdit(null); setEditItems([]); setModal("");
  }
  async function uploadBook(e: React.FormEvent) {
    e.preventDefault();
    const files = picked.map(p => p.file);
    if (!files.length || !title.trim()) { setMessage("Enter a book title and choose a file."); return; }
    const isImg = files[0].type.startsWith("image/");
    if (files.some(f => f.type.startsWith("image/") !== isImg) || (!isImg && files.length > 1)) {
      setMessage("Choose one PDF or EPUB, or several images to make a picture book."); return;
    }
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBusy(false); setMessage("Please sign in first."); return; }
    const paths: string[] = [];
    for (const f of files) {
      const p = `${user.id}/${crypto.randomUUID()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error } = await supabase.storage.from(BUCKET).upload(p, f, { upsert: false });
      if (error) { if (paths.length) await supabase.storage.from(BUCKET).remove(paths); setBusy(false); setMessage(error.message); return; }
      paths.push(p);
    }
    let coverPath: string | null = null;
    const blob = await makeCover(files[0]);
    if (blob) {
      const cp = `${user.id}/covers/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from(BUCKET).upload(cp, blob, { contentType: "image/jpeg" });
      if (!error) coverPath = cp;
    }
    const { error: dbError } = await supabase.from("books").insert({
      title: title.trim(), file_path: paths[0], pages: paths.length > 1 ? paths.slice(1) : null, cover_path: coverPath,
      file_type: files[0].type || "application/octet-stream", owner_id: user.id, visibility: vis
    });
    setBusy(false);
    if (dbError) { await supabase.storage.from(BUCKET).remove(coverPath ? [...paths, coverPath] : paths); setMessage(dbError.message); return; }
    closeModal(); setMessage("Book added to your library."); await refresh();
  }

  // ---- sharing, folders, order
  async function setVisibility(b: Book, v: Vis) {
    const { error } = await supabase.from("books").update({ visibility: v }).eq("id", b.id);
    if (error) { setMessage(error.message); return; }
    setBooks(bs => bs.map(x => x.id === b.id ? { ...x, visibility: v } : x));
    setMessage(v === "public" ? "Anyone with the link can now read this book." : v === "family" ? "Visible to everyone signed in to Little Library." : "Only you can see this book.");
  }
  async function shareLink(b: Book) {
    const url = `${window.location.origin}/read/${b.id}`;
    try { await navigator.clipboard.writeText(url); setMessage("Link copied. Anyone with it can read this book."); } catch { setMessage(url); }
  }
  async function applyLayout(entries: LEntry[]) {
    if (!uid) return;
    setLayout(prev => { const n = { ...prev }; entries.forEach(e => { n[e.book_id] = { folder_id: e.folder_id, position: e.position }; }); return n; });
    const { error } = await supabase.from("book_layout").upsert(entries.map(e => ({ user_id: uid, ...e })), { onConflict: "user_id,book_id" });
    if (error) { setMessage(error.message); await refresh(); }
  }
  async function newFolder(name: string) {
    if (!uid) return;
    const { data, error } = await supabase.from("folders").insert({ user_id: uid, name }).select("id,name").single();
    if (error || !data) { setMessage(error?.message ?? "Could not create folder."); return; }
    setFolders(f => [...f, data as LFolder]);
  }
  async function renameFolder(f: LFolder, name: string) {
    const { error } = await supabase.from("folders").update({ name }).eq("id", f.id);
    if (error) { setMessage(error.message); return; }
    setFolders(fs => fs.map(x => x.id === f.id ? { ...x, name } : x));
  }
  async function deleteFolder(f: LFolder) {
    if (!confirm(`Delete the folder “${f.name}”? The books inside are kept and move back to All books.`)) return;
    const { error } = await supabase.from("folders").delete().eq("id", f.id);
    if (error) { setMessage(error.message); return; }
    setFolders(fs => fs.filter(x => x.id !== f.id));
    setLayout(l => { const n = { ...l }; Object.keys(n).forEach(k => { if (n[k].folder_id === f.id) n[k] = { ...n[k], folder_id: null }; }); return n; });
  }

  // ---- delete
  async function deleteBook(b: Book) {
    if (!confirm(`Delete “${b.title}”? This also removes its notes, bookmarks and reading progress.`)) return;
    setBusy(true);
    const { error } = await supabase.from("books").delete().eq("id", b.id);
    if (error) { setBusy(false); setMessage(error.message); return; }
    await supabase.storage.from(BUCKET).remove([b.file_path, ...(b.pages ?? []), ...(b.cover_path ? [b.cover_path] : [])]);
    setBusy(false); setMessage("Book deleted."); await refresh();
  }

  // ---- rearrange pages
  async function openPages(b: Book) {
    const paths = [b.file_path, ...(b.pages ?? [])];
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error || !data) { setMessage(error?.message ?? "Could not load pages."); return; }
    setEdit(b); setEditItems(paths.map((p, i) => ({ id: p, src: data[i].signedUrl ?? "" }))); setDrawer(false); setView("dash"); setModal("pages");
  }
  async function savePages() {
    if (!edit) return;
    const order = editItems.map(i => i.id);
    if (!order.length) { setMessage("A book needs at least one page. Use Delete to remove the book."); return; }
    setBusy(true);
    const old = [edit.file_path, ...(edit.pages ?? [])];
    let cover = edit.cover_path;
    if (order[0] !== old[0]) {
      try {
        const blob = await (await fetch(editItems[0].src)).blob();
        const nb = await makeCover(new File([blob], "cover.jpg", { type: blob.type || "image/jpeg" }));
        if (nb) {
          const cp = `${edit.file_path.split("/")[0]}/covers/${crypto.randomUUID()}.jpg`;
          const { error } = await supabase.storage.from(BUCKET).upload(cp, nb, { contentType: "image/jpeg" });
          if (!error) cover = cp;
        }
      } catch {}
    }
    const { error } = await supabase.from("books").update({ file_path: order[0], pages: order.length > 1 ? order.slice(1) : null, cover_path: cover }).eq("id", edit.id);
    if (error) { setBusy(false); setMessage(error.message); return; }
    const gone = old.filter(p => !order.includes(p));
    if (cover !== edit.cover_path && edit.cover_path) gone.push(edit.cover_path);
    if (gone.length) await supabase.storage.from(BUCKET).remove(gone);
    setBusy(false); closeModal(); setMessage("Page order saved."); await refresh();
  }

  // ---- all notes
  async function openNotes() {
    setDrawer(false); setModal("notes");
    const { data } = await supabase.from("annotations").select("id,book_id,text,note,cfi_range,created_at").order("created_at", { ascending: false });
    setAllNotes((data ?? []) as NoteRow[]);
  }

  const initial = (user ?? "?")[0].toUpperCase();
  const Brand = <div className="brand"><span className="mark sm">📚</span><b>Little Library</b></div>;

  if (!user) return <div className="landing">
    <header className="topbar">{Brand}</header>
    <main className="landgrid">
      <section>
        <p className="eyebrow">YOUR PRIVATE READING SPACE</p>
        <h1 className="bigh">Every book you love, beautifully kept.</h1>
        <p className="lead">Upload your PDFs, EPUBs and picture books, read them in a calm distraction-free reader, and keep your notes, highlights and place on every device.</p>
        <ul className="ticks"><li>Kindle-style and page-turning reading modes</li><li>Notes and highlights saved to your account</li><li>Pick up exactly where you left off</li></ul>
      </section>
      <form className="authcard" onSubmit={submitAuth}>
        <div className="tabs"><button type="button" className={authMode === "in" ? "on" : ""} onClick={() => setAuthMode("in")}>Sign in</button>
          <button type="button" className={authMode === "up" ? "on" : ""} onClick={() => setAuthMode("up")}>Create account</button></div>
        <label>Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <label>Password<input type="password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" /></label>
        <button disabled={busy} className="wide">{busy ? "Please wait…" : authMode === "in" ? "Sign in" : "Create account"}</button>
      </form>
    </main>
    {message && <p className="toast" role="status">{message}</p>}
  </div>;

  return <div className="app">
    <header className="topbar">
      <button className="menubtn" onClick={() => setDrawer(true)} aria-label="Open menu">☰ <span>Menu</span></button>
      {Brand}
      <span style={{ display: "flex", gap: 8, alignItems: "center" }}><a className="stbtn small pztop" href="/puzzle" title="Puzzle">🧩 Puzzle</a><WhoAmI /><SignOutButton className="secondary small" /><span className="avatar" title={user}>{initial}</span></span>
    </header>

    <main className="home">
      {guest && studentId && <p><a className="stbtn" href={`/students/${studentId}/student`}>← Back to my study schedule</a></p>}
      <h2 className="sec">Recently opened</h2>
      {recent.length > 0 ? <div className="continue">{recent.map(b => <button key={b.id} className="cbook" onClick={() => open(b)}>
        <span className="thumb">{covers[b.id] ? <img src={covers[b.id]} alt="" /> : "📖"}</span>
        <div><b>{b.title}</b><br /><small>{Math.round(pct(b.id) * 100)}% read</small><span className="pbar"><i style={{ width: `${Math.round(pct(b.id) * 100)}%` }} /></span></div></button>)}</div>
        : <p className="muted">Books you open will appear here. Use the menu to browse your books.</p>}
    </main>

    {view === "library" && <LibraryView books={books} folders={folders} layout={layout} covers={covers} uid={uid} busy={busy} pct={pct}
      onClose={() => window.location.assign("/start")} onOpen={open} onLayout={applyLayout} onNewFolder={newFolder} onRenameFolder={renameFolder} onDeleteFolder={deleteFolder}
      onVisibility={(b, v) => setVisibility(books.find(x => x.id === b.id) ?? (b as Book), v)} onDelete={b => deleteBook(books.find(x => x.id === b.id)!)}
      onPages={b => openPages(books.find(x => x.id === b.id)!)} onShare={b => shareLink(books.find(x => x.id === b.id)!)} />}
    {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
    <aside className={`drawer ${drawer ? "show" : ""}`} aria-hidden={!drawer}>
      <div className="dhead">{Brand}<button className="secondary small" onClick={() => setDrawer(false)}>✕</button></div>
      <div className="duser"><span className="avatar">{initial}</span><div><small>Signed in as</small><br /><b>{user}</b></div></div>
      <a className="dact" href="/start">🏠 Dashboard</a>
      <button className="dact" onClick={() => { setDrawer(false); setView("library"); }}>📚 Books ({books.length})</button>
      {!guest && <button className="dact" onClick={() => { setDrawer(false); setModal("add"); }}>＋ Add a book</button>}
      <button className="dact" onClick={openNotes}>📝 My notes</button>
      {guest
        ? (studentId && <a className="dact" href={`/students/${studentId}/student`}>🎓 My study schedule</a>)
        : <a className="dact" href="/students">🎓 Students / Study schedule</a>}
      <button className="secondary dsign" onClick={signOut}>Sign out</button>
    </aside>

    {modal && <div className="scrim modalscrim" onClick={closeModal}><div className="modal" onClick={e => e.stopPropagation()}>
      <div className="mhead"><h2>{modal === "add" ? "Add a book" : modal === "notes" ? "My notes" : "Rearrange pages"}</h2><button className="secondary small" onClick={closeModal}>✕</button></div>

      {modal === "add" && <form onSubmit={uploadBook}>
        <label>Book title<input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. The Little Prince" /></label>
        <label>File<input type="file" multiple accept=".pdf,.epub,image/*" onChange={e => chooseFiles(e.target.files)} /></label>
        <label>Who can view this book<select value={vis} onChange={e => setVis(e.target.value as Vis)}>
          <option value="personal">Personal — only me</option><option value="family">All with login — everyone signed in</option><option value="public">Public — anyone with the link</option></select></label>
        <p className="muted">Choose one PDF or EPUB, or select several images to combine them into one picture book.</p>
        {picked.length > 0 && picked[0].src && <>
          <p><b>Page order</b> — drag, or use the arrows, to arrange the pages.</p>
          <PageOrganizer items={picked} onChange={setPicked} />
        </>}
        <div className="actions"><button disabled={busy}>{busy ? "Uploading…" : "Add to library"}</button><button type="button" className="secondary" onClick={closeModal}>Cancel</button></div>
      </form>}

      {modal === "pages" && edit && <div>
        <p className="muted">{edit.title} — arrange the pages in reading order. Removing a page deletes it from the book.</p>
        <PageOrganizer items={editItems} onChange={setEditItems} />
        <div className="actions"><button disabled={busy} onClick={savePages}>{busy ? "Saving…" : "Save order"}</button><button className="secondary" onClick={closeModal}>Cancel</button></div>
      </div>}

      {modal === "notes" && <div className="notelist">
        {allNotes.length === 0 && <p className="muted">No notes yet. While reading, select text and choose Add note.</p>}
        {allNotes.map(n => { const b = books.find(x => x.id === n.book_id); if (!b) return null; return <button key={n.id} className="noteitem" onClick={() => { closeModal(); open(b); }}>
          <small>{b.title} · {new Date(n.created_at).toLocaleDateString()}</small>
          <i>{n.cfi_range.startsWith("page:") ? n.text : `“${n.text.slice(0, 140)}”`}</i>
          {n.note && <span>{n.note}</span>}</button>; })}
      </div>}
    </div></div>}
    {message && <p className="toast" role="status">{message}</p>}
  </div>;
}
