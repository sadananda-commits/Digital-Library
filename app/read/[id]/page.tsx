"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import PdfReader from "@/components/PdfReader";
import ImageReader from "@/components/ImageReader";
import type { BookLink } from "@/components/linkTypes";
import TocDropdown, { TocItem as DropItem } from "@/components/TocDropdown";
import { scanImages, type ScanResult, type ScanStep } from "@/lib/toc";

type Book = { id: string; title: string; file_path: string; file_type: string; pages: string[] | null; owner_id: string };
type TocRow = { id: string; title: string; page: number; printed: number | null };
type ScanUi = { open: boolean; step: number; message: string; names: string[]; rows: { title: string; page: number; printed: number | null; found: boolean }[] | null };
type Theme = "light" | "sepia" | "dark";
type Mode = "kindle" | "book";
type TocItem = { label: string; href: string };
type Mark = { id: string; location: string; label: string };
type Note = { id: string; cfi_range: string; text: string; note: string };
type Hit = { cfi: string; excerpt: string };
type Dlg = { mode: "new" | "edit"; id?: string; location: string; x: number | null; y: number | null; label: string; url: string; err?: string };
const LN = { stroke: "#2563eb", "stroke-opacity": "0.9" };
const HL = { fill: "#f5c542", "fill-opacity": "0.4" };

const THEMES: Record<Theme, { bg: string; fg: string }> = {
  light: { bg: "#fbfaf6", fg: "#26342e" },
  sepia: { bg: "#f4ecd8", fg: "#5b4636" },
  dark: { bg: "#17201b", fg: "#d9ded8" }
};

export default function ReadPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const viewer = useRef<HTMLDivElement>(null);
  const rendRef = useRef<any>(null);
  const bookRef = useRef<any>(null);
  const cfiRef = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userRef = useRef<string | null>(null);
  const locRef = useRef("1");

  const [book, setBook] = useState<Book | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState<Theme>("light");
  const [mode, setMode] = useState<Mode>("kindle");
  const [font, setFont] = useState(110);
  const [ready, setReady] = useState(false);
  const [pct, setPct] = useState(0);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [panel, setPanel] = useState<"" | "toc" | "marks" | "aa" | "notes" | "search" | "links">("");
  const [flip, setFlip] = useState("");
  const [urls, setUrls] = useState<string[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [sel, setSel] = useState<{ cfi: string; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [bookToc, setBookToc] = useState<TocRow[]>([]);
  const [pageOffset, setPageOffset] = useState(0);
  const [scanReq, setScanReq] = useState(0);
  const [scanMsg, setScanMsg] = useState("");
  const [scanUi, setScanUi] = useState<ScanUi>({ open: false, step: 1, message: "", names: [], rows: null });
  const [jump, setJump] = useState<{ page: number } | null>(null);
  const [tocEdit, setTocEdit] = useState<{ rows: { title: string; page: string }[]; offset: string } | null>(null);
  const scannedRef = useRef(false);
  const [links, setLinks] = useState<BookLink[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [noting, setNoting] = useState(false);
  const [noteText, setNoteText] = useState("");

  // restore reader preferences
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem("ll-prefs") || "{}");
      if (p.theme) setTheme(p.theme);
      if (p.mode) setMode(p.mode);
      if (p.font) setFont(p.font);
    } catch {}
  }, []);
  useEffect(() => {
    try { localStorage.setItem("ll-prefs", JSON.stringify({ theme, mode, font })); } catch {}
  }, [theme, mode, font]);

  // load book, saved position and bookmarks
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      userRef.current = user?.id ?? null; setAuthed(!!user);
      let b: any, e: any;
      ({ data: b, error: e } = await supabase.from("books").select("id,title,file_path,file_type,pages,owner_id,page_offset,toc_scanned_at").eq("id", id).single());
      if (e) ({ data: b, error: e } = await supabase.from("books").select("id,title,file_path,file_type,pages,owner_id").eq("id", id).single());
      if (e || !b) { setError("Book not found, or you do not have access. Try signing in."); return; }
      const { data: prog } = await supabase.from("reading_progress").select("location,percentage").eq("book_id", id).maybeSingle();
      if (prog) { cfiRef.current = prog.location; setPct(Number(prog.percentage) || 0); }
      const { data: bm } = await supabase.from("bookmarks").select("id,location,label").eq("book_id", id).order("created_at");
      setMarks((bm ?? []) as Mark[]);
      const { data: an } = await supabase.from("annotations").select("id,cfi_range,text,note").eq("book_id", id).order("created_at");
      setNotes((an ?? []) as Note[]);
      setIsOwner(!!user && b.owner_id === user.id);
      scannedRef.current = !b.toc_scanned_at && b.toc_scanned_at !== undefined ? false : true;
      setPageOffset(Number(b.page_offset) || 0);
      const { data: tc } = await supabase.from("book_toc").select("id,title,page,printed").eq("book_id", id).order("position");
      setBookToc((tc ?? []) as TocRow[]);
      const { data: lk } = await supabase.from("book_links").select("id,location,x,y,label,url").eq("book_id", id).order("created_at");
      setLinks(((lk ?? []) as BookLink[]).map(l => ({ ...l, x: l.x === null ? null : Number(l.x), y: l.y === null ? null : Number(l.y) })));
      if (b.file_type.startsWith("image/")) {
        const { data: us, error: ue } = await supabase.storage.from("family-books").createSignedUrls([b.file_path, ...(b.pages ?? [])], 3600);
        if (ue || !us) { setError(ue?.message ?? "Could not open pages."); return; }
        setUrls(us.map((x: any) => x.signedUrl));
      }
      const { data: s, error: se } = await supabase.storage.from("family-books").createSignedUrl(b.file_path, 3600);
      if (se || !s) { setError(se?.message ?? "Could not open file."); return; }
      setBook(b as Book);
      setUrl(s.signedUrl);
    })();
  }, [id, router, supabase]);

  function saveProgress(location: string, percentage: number) {
    locRef.current = location;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (!userRef.current) return;
      supabase.from("reading_progress").upsert(
        { book_id: id, user_id: userRef.current, location, percentage, updated_at: new Date().toISOString() },
        { onConflict: "book_id,user_id" }
      );
    }, 800);
  }

  // EPUB rendering (re-created when the reading mode changes)
  const isEpub = !!book && (book.file_type.includes("epub") || book.file_path.toLowerCase().endsWith(".epub"));
  useEffect(() => {
    if (!isEpub || !url || !viewer.current) return;
    let cancelled = false;
    let rendition: any, b: any;
    setReady(false);
    (async () => {
      try {
        const ePub = (await import("epubjs")).default;
        const buf = await (await fetch(url)).arrayBuffer();
        if (cancelled || !viewer.current) return;
        b = ePub(buf, { openAs: "binary" });
        bookRef.current = b;
        rendition = b.renderTo(viewer.current, {
          width: "100%", height: "100%", flow: "paginated", spread: mode === "book" ? "always" : "none"
        });
        rendRef.current = rendition;
        rendition.on("relocated", (loc: any) => {
          cfiRef.current = loc.start.cfi;
          const p = b.locations?.length() ? b.locations.percentageFromCfi(loc.start.cfi) : loc.start.percentage ?? 0;
          setPct(p);
          saveProgress(loc.start.cfi, p);
        });
        rendition.on("selected", (cfiRange: string, contents: any) => {
          const text = contents.window.getSelection()?.toString() ?? "";
          if (text.trim() && userRef.current) setSel({ cfi: cfiRange, text: text.trim() });
        });
        rendition.on("keyup", (ev: KeyboardEvent) => {
          if (ev.key === "ArrowRight") turn("next");
          if (ev.key === "ArrowLeft") turn("prev");
        });
        b.loaded.navigation.then((n: any) => setToc(n.toc.map((t: any) => ({ label: String(t.label).trim(), href: t.href }))));
        await rendition.display(cfiRef.current || undefined);
        setReady(true);
        notes.filter(n => !n.cfi_range.startsWith("page:")).forEach(n => rendition.annotations.highlight(n.cfi_range, {}, () => {}, "hl", HL));
        links.filter(l => l.x === null && !l.location.startsWith("page:")).forEach(l => rendition.annotations.underline(l.location, {}, () => openUrl(l.url), "ln", LN));
        b.ready.then(() => b.locations.generate(1000)).then(() => {
          if (!cancelled && cfiRef.current) setPct(b.locations.percentageFromCfi(cfiRef.current));
        });
      } catch (e) {
        if (!cancelled) setError("This EPUB could not be opened.");
      }
    })();
    return () => { cancelled = true; try { rendition?.destroy(); b?.destroy(); } catch {} };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEpub, url, mode]);

  // theme + font size
  useEffect(() => {
    const r = rendRef.current;
    if (!r || !ready) return;
      const t = THEMES[theme];
    r.themes.override("color", t.fg);
    r.themes.override("background", t.bg);
    r.themes.override("line-height", "1.7");
    r.themes.fontSize(`${font}%`);
  }, [ready, theme, font, mode]);

  function turn(dir: "next" | "prev") {
    const r = rendRef.current;
    if (!r) return;
    setFlip(dir === "next" ? "flip-next" : "flip-prev");
    setTimeout(() => setFlip(""), 450);
    dir === "next" ? r.next() : r.prev();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") turn("next");
      if (e.key === "ArrowLeft") turn("prev");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function addBookmark() {
    if (!cfiRef.current || !userRef.current) return;
    const label = `${Math.round(pct * 100)}% through the book`;
    const { data, error: e } = await supabase.from("bookmarks")
      .insert({ book_id: id, user_id: userRef.current, location: cfiRef.current, label }).select("id,location,label").single();
    if (!e && data) setMarks(m => [...m, data as Mark]);
  }
  async function removeBookmark(mid: string) {
    await supabase.from("bookmarks").delete().eq("id", mid);
    setMarks(m => m.filter(x => x.id !== mid));
  }
  async function saveSel(withNote: boolean) {
    if (!sel || !userRef.current) return;
    const note = withNote ? noteText.trim() : "";
    if (withNote && !note) return;
    const { data, error: e } = await supabase.from("annotations")
      .insert({ book_id: id, user_id: userRef.current, cfi_range: sel.cfi, text: sel.text.slice(0, 500), note })
      .select("id,cfi_range,text,note").single();
    if (!e && data) {
      setNotes(n => [...n, data as Note]);
      rendRef.current?.annotations.highlight(sel.cfi, {}, () => {}, "hl", HL);
    }
    setSel(null); setNoting(false); setNoteText("");
  }
  async function savePageNote() {
    const note = noteText.trim();
    if (!note || !userRef.current) return;
    const { data, error: e } = await supabase.from("annotations")
      .insert({ book_id: id, user_id: userRef.current, cfi_range: `page:${locRef.current}`, text: `Page ${locRef.current}`, note })
      .select("id,cfi_range,text,note").single();
    if (!e && data) { setNotes(n => [...n, data as Note]); setNoteText(""); }
  }
  async function removeNote(n: Note) {
    await supabase.from("annotations").delete().eq("id", n.id);
    try { rendRef.current?.annotations.remove(n.cfi_range, "highlight"); } catch {}
    setNotes(x => x.filter(y => y.id !== n.id));
  }
  async function runSearch() {
    const b = bookRef.current, q = query.trim();
    if (!b || !q) return;
    setSearching(true); setHits([]);
    const out: Hit[] = [];
    await Promise.all(b.spine.spineItems.map((item: any) =>
      item.load(b.load.bind(b)).then(() => {
        item.find(q).forEach((f: any) => out.push({ cfi: f.cfi, excerpt: f.excerpt }));
        item.unload();
      }).catch(() => {})));
    setHits(out.slice(0, 50)); setSearching(false);
  }
  function flashScan(m: string) { setScanMsg(m); setTimeout(() => setScanMsg(""), 7000); }
  async function applyScan(res: ScanResult, review = true) {
    if (!userRef.current) return;
    await supabase.from("book_toc").delete().eq("book_id", id);
    let rows: TocRow[] = [];
    if (res.entries.length) {
      const { data } = await supabase.from("book_toc")
        .insert(res.entries.map((en, i) => ({ book_id: id, user_id: userRef.current, title: en.title, page: en.page, printed: en.printed, position: i })))
        .select("id,title,page,printed,position").order("position");
      rows = (data ?? []) as TocRow[];
    }
    await supabase.from("books").update({ toc_scanned_at: new Date().toISOString(), page_offset: res.offset }).eq("id", id);
    setBookToc(rows); setPageOffset(res.offset);
    if (review) {
      setScanUi({
        open: true, step: 3, names: res.entries.map(e => e.title),
        message: res.entries.length ? "Done. The page numbers are the PDF page numbers shown at the bottom of the reader." : "No chapter names were found on a Contents page. Open Contents ▾ → Edit contents to add chapters yourself.",
        rows: res.entries.map(e => ({ title: e.title, page: e.page, printed: e.printed, found: e.found !== false }))
      });
    } else flashScan(`Contents saved: ${rows.length} entries`);
  }
  const onScanStep = (s: ScanStep) => setScanUi(u => ({ ...u, open: true, step: s.step, message: s.message, names: s.names ?? u.names }));
  async function runImageScan() {
    try { await applyScan(await scanImages(urls, onScanStep)); }
    catch { setScanUi(u => ({ ...u, open: true, message: "Could not scan the contents page." })); }
  }
  function startScan() {
    setScanUi({ open: true, step: 1, message: "Step 1 of 3 — reading the Contents page for chapter names…", names: [], rows: null });
    if (isImage) runImageScan(); else setScanReq(n => n + 1);
  }
  function openTocEdit() {
    setTocEdit({ rows: bookToc.map(r => ({ title: r.title, page: String(r.page) })), offset: String(pageOffset) });
  }
  async function saveTocEdit() {
    if (!tocEdit) return;
    const off = Math.max(0, parseInt(tocEdit.offset) || 0);
    const entries = tocEdit.rows.map(r => ({ title: r.title.trim(), n: parseInt(r.page) })).filter(r => r.title && r.n > 0)
      .map(r => ({ title: r.title, page: r.n, printed: r.n - off > 0 ? r.n - off : null, found: true }));
    await applyScan({ entries, offset: off, source: "text" }, false);
    setTocEdit(null);
  }
  function openUrl(u: string) { window.open(u, "_blank", "noopener,noreferrer"); }
  async function saveDlg() {
    if (!dlg || !userRef.current) return;
    let u = dlg.url.trim();
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
    try { new URL(u); } catch { setDlg({ ...dlg, err: "Enter a valid web address, e.g. https://…" }); return; }
    const label = dlg.label.trim() || "Open link";
    if (dlg.id) {
      const { error: e } = await supabase.from("book_links").update({ label, url: u }).eq("id", dlg.id);
      if (e) { setDlg({ ...dlg, err: e.message }); return; }
      setLinks(ls => ls.map(l => l.id === dlg.id ? { ...l, label, url: u } : l));
    } else {
      const { data, error: e } = await supabase.from("book_links")
        .insert({ book_id: id, user_id: userRef.current, location: dlg.location, x: dlg.x, y: dlg.y, label, url: u })
        .select("id,location,x,y,label,url").single();
      if (e || !data) { setDlg({ ...dlg, err: e?.message ?? "Could not save the link." }); return; }
      setLinks(ls => [...ls, { ...(data as BookLink), x: dlg.x, y: dlg.y }]);
      if (dlg.x === null) rendRef.current?.annotations.underline(dlg.location, {}, () => openUrl(u), "ln", LN);
    }
    setDlg(null);
  }
  async function removeLink(l: BookLink) {
    if (!confirm("Remove this link?")) return;
    await supabase.from("book_links").delete().eq("id", l.id);
    if (l.x === null) { try { rendRef.current?.annotations.remove(l.location, "underline"); } catch {} }
    setLinks(ls => ls.filter(x => x.id !== l.id));
  }
  function go(target: string) { rendRef.current?.display(target); setPanel(""); }

  useEffect(() => {
    if (!book || !isOwner || scannedRef.current) return;
    if (isPdf || (isImage && urls.length)) { scannedRef.current = true; startScan(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, isOwner, urls.length]);
  const tocItems: DropItem[] = isEpub
    ? toc.map((x, i) => ({ id: String(i), title: x.label, page: null, shown: null, href: x.href }))
    : bookToc.map(r => ({ id: r.id, title: r.title, page: r.page, shown: String(r.page) }));
  const pickToc = (it: DropItem) => { if (it.href) go(it.href); else if (it.page) setJump({ page: it.page }); };
  const tocDropdown = <TocDropdown items={tocItems} status={scanMsg} canEdit={isOwner && !isEpub} onPick={pickToc} onEdit={openTocEdit} onRescan={startScan} />;
  const linkProps = {
    links, placing,
    onPlace: (pg: number, x: number, y: number) => { setPlacing(false); setDlg({ mode: "new", location: `page:${pg}`, x, y, label: "Take the quiz", url: "" }); },
    onLinkClick: (l: BookLink) => openUrl(l.url),
    onPlaceLink: isOwner ? () => setPlacing(p => !p) : undefined,
    onLinks: links.length > 0 || isOwner ? () => setPanel(x => x === "links" ? "" : "links") : undefined
  };
  const t = THEMES[theme];
  const isPdf = !!book && (book.file_type === "application/pdf" || book.file_path.toLowerCase().endsWith(".pdf"));
  const isImage = !!book && book.file_type.startsWith("image/");

  return <div className="reader" style={{ background: t.bg, color: t.fg }}>
    {!(isPdf || isImage) && <header className="rbar">
      <button className="secondary small" onClick={() => router.push("/")}>← Library</button>
      {isEpub && toc.length > 0 && tocDropdown}
      <b className="rtitle">{book?.title ?? "Loading…"}</b>
      {isEpub && <div className="rtools">
        <button className="secondary small" onClick={() => setPanel(panel === "toc" ? "" : "toc")}>Contents</button>
        <button className="secondary small" onClick={() => setPanel(panel === "aa" ? "" : "aa")}>Aa</button>
        {links.length > 0 && <button className="secondary small" onClick={() => setPanel(panel === "links" ? "" : "links")}>Links ({links.length})</button>}
        <button className="secondary small" onClick={() => setPanel(panel === "search" ? "" : "search")}>Search</button>
        {authed && <button className="secondary small" onClick={() => setPanel(panel === "notes" ? "" : "notes")}>Notes ({notes.length})</button>}
        {authed && <button className="secondary small" onClick={() => setPanel(panel === "marks" ? "" : "marks")}>Bookmarks ({marks.length})</button>}
        {authed && <button className="small" onClick={addBookmark}>+ Bookmark</button>}
      </div>}
      {!isEpub && (isPdf || isImage) && <div className="rtools">
        {authed && <button className="secondary small" onClick={() => setPanel(panel === "notes" ? "" : "notes")}>Notes ({notes.length})</button>}</div>}
    </header>}

    {panel && <aside className="rpanel">
      {panel === "toc" && (toc.length ? toc.map(i => <button key={i.href} className="rlink" onClick={() => go(i.href)}>{i.label}</button>) : <p className="muted">No chapters found.</p>)}
      {panel === "marks" && (marks.length ? marks.map(m => <div key={m.id} className="rmark">
        <button className="rlink" onClick={() => go(m.location)}>{m.label}</button>
        <button className="secondary small" onClick={() => removeBookmark(m.id)}>✕</button></div>) : <p className="muted">No bookmarks yet.</p>)}
      {panel === "notes" && !isEpub && <div className="noteedit" style={{ width: "100%", marginBottom: 10 }}>
        <textarea value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Write a note for the current page…" />
        <button className="small" onClick={savePageNote}>Save note for this page</button></div>}
      {panel === "notes" && (notes.length ? notes.map(n => <div key={n.id} className="note">
        {n.cfi_range.startsWith("page:") ? <b>{n.text}</b> : <button className="rlink" onClick={() => go(n.cfi_range)}>“{n.text.slice(0, 120)}”</button>}
        {n.note && <p>{n.note}</p>}
        <button className="secondary small" onClick={() => removeNote(n)}>Delete</button></div>) : <p className="muted">Select text in the book to highlight it or add a note.</p>)}
      {panel === "search" && <div className="hits">
        <div className="actions"><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === "Enter" && runSearch()} placeholder="Search this book" />
          <button className="small" onClick={runSearch}>{searching ? "…" : "Go"}</button></div>
        {hits.map(h => <button key={h.cfi} className="rlink" onClick={() => go(h.cfi)}>{h.excerpt.trim()}</button>)}
        {!searching && !hits.length && query && <p className="muted">Press Go to search.</p>}
      </div>}
      {panel === "links" && (links.length ? links.map(l => <div key={l.id} className="rmark">
        <button className="rlink" onClick={() => openUrl(l.url)}>🔗 {l.label}{l.location.startsWith("page:") ? ` · Page ${l.location.slice(5)}` : ""}</button>
        {isOwner && <><button className="secondary small" onClick={() => setDlg({ mode: "edit", id: l.id, location: l.location, x: l.x, y: l.y, label: l.label, url: l.url })}>✎</button>
          <button className="secondary small" onClick={() => removeLink(l)}>🗑</button></>}</div>) : <p className="muted">No links in this book yet.</p>)}
      {panel === "aa" && <div>
        <p><b>Text size</b></p>
        <div className="actions"><button className="secondary small" onClick={() => setFont(f => Math.max(70, f - 10))}>A−</button>
          <span>{font}%</span><button className="secondary small" onClick={() => setFont(f => Math.min(220, f + 10))}>A+</button></div>
        <p><b>Theme</b></p>
        <div className="actions">{(["light", "sepia", "dark"] as Theme[]).map(x => <button key={x} className={x === theme ? "" : "secondary"} onClick={() => setTheme(x)}>{x}</button>)}</div>
        <p><b>Reading style</b></p>
        <div className="actions"><button className={mode === "kindle" ? "" : "secondary"} onClick={() => setMode("kindle")}>Kindle-style</button>
          <button className={mode === "book" ? "" : "secondary"} onClick={() => setMode("book")}>Page-turning book</button></div>
      </div>}
    </aside>}

    {sel && <div className="selbar">
      {!noting ? <>
        {isEpub && <button className="small" onClick={() => saveSel(false)}>Highlight</button>}
        <button className="small" onClick={() => setNoting(true)}>Add note</button>
        {isOwner && isEpub && <button className="small" onClick={() => { setDlg({ mode: "new", location: sel.cfi, x: null, y: null, label: sel.text.slice(0, 40), url: "" }); setSel(null); }}>🔗 Add link</button>}
        <button className="secondary small" onClick={() => setSel(null)}>✕</button></> :
        <div className="noteedit">
          <p className="muted">{sel.cfi.startsWith("page:") ? sel.text.slice(0, 90) : `“${sel.text.slice(0, 80)}”`}</p>
          <textarea autoFocus value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Write your note…" />
          <div className="actions"><button className="small" onClick={() => saveSel(true)}>Save note</button>
            <button className="secondary small" onClick={() => { setNoting(false); setNoteText(""); }}>Cancel</button></div>
        </div>}
    </div>}
    {(isPdf || isImage) && <div className="rc rc-topleft"><button aria-label="Back to library" title="Back to library" onClick={() => router.push("/")}>☰</button>{(tocItems.length > 0 || isOwner) && tocDropdown}</div>}
    {scanUi.open && <div className="scanpanel">
      <div className="mhead"><b>Contents scan</b><button className="secondary small" onClick={() => setScanUi(u => ({ ...u, open: false }))}>✕</button></div>
      <ol className="scansteps">
        <li className={scanUi.step >= 2 || scanUi.rows ? "done" : "now"}><b>Step 1 · Chapter numbers and names</b>
          {scanUi.names.length > 0 && <div className="scannames">{scanUi.names.map((n, i) => <span key={i}>{i + 1}. {n}</span>)}</div>}</li>
        <li className={scanUi.rows || scanUi.step >= 3 ? "done" : scanUi.step === 2 ? "now" : ""}><b>Step 2 · Looking through the PDF pages for each chapter</b>
          {scanUi.step === 2 && !scanUi.rows && <small>{scanUi.message}</small>}</li>
        <li className={scanUi.rows ? "done" : scanUi.step >= 3 ? "now" : ""}><b>Step 3 · PDF page number for each chapter</b>
          {scanUi.rows && scanUi.rows.length > 0 && <table className="scantable"><thead><tr><th>Chapter</th><th>PDF page</th></tr></thead>
            <tbody>{scanUi.rows.map((r, i) => <tr key={i}><td>{r.title}</td><td>{r.page} {r.found ? "✓" : "≈"}</td></tr>)}</tbody></table>}</li>
      </ol>
      <p className="muted">{scanUi.message}</p>
      {scanUi.rows && <><p className="muted">✓ found on that page · ≈ estimated, please check</p>
        <div className="actions"><button className="small" onClick={openTocEdit}>✎ Edit contents</button>
          <button className="secondary small" onClick={() => setScanUi(u => ({ ...u, open: false }))}>Close</button></div></>}
    </div>}
    {scanMsg && <div className="scanbar">{scanMsg}</div>}
    {tocEdit && <div className="scrim modalscrim" style={{ zIndex: 60 }}><div className="modal">
      <div className="mhead"><h2>Edit contents</h2><button className="secondary small" onClick={() => setTocEdit(null)}>✕</button></div>
      <label>Pages before book page 1 (only changes the “book p.” label)<input type="number" min={0} value={tocEdit.offset} onChange={e => setTocEdit({ ...tocEdit, offset: e.target.value })} /></label>
      <p className="muted">Page = the PDF page number shown at the bottom of the reader, not the number printed in the book.</p>
      {tocEdit.rows.map((r, i) => <div key={i} className="tocedit">
        <input value={r.title} placeholder="Chapter / lesson title" onChange={e => setTocEdit({ ...tocEdit, rows: tocEdit.rows.map((x, k) => k === i ? { ...x, title: e.target.value } : x) })} />
        <input type="number" min={1} value={r.page} placeholder="Page" onChange={e => setTocEdit({ ...tocEdit, rows: tocEdit.rows.map((x, k) => k === i ? { ...x, page: e.target.value } : x) })} />
        <button className="secondary small" onClick={() => setTocEdit({ ...tocEdit, rows: tocEdit.rows.filter((_, k) => k !== i) })}>🗑</button></div>)}
      <div className="actions"><button className="secondary" onClick={() => setTocEdit({ ...tocEdit, rows: [...tocEdit.rows, { title: "", page: "" }] })}>＋ Add chapter</button>
        <button onClick={saveTocEdit}>Save contents</button></div>
    </div></div>}
    {placing && <div className="placebar">Tap the page where the link should go <button className="secondary small" onClick={() => setPlacing(false)}>Cancel</button></div>}
    {dlg && <div className="scrim modalscrim" style={{ zIndex: 60 }}><div className="modal" style={{ maxWidth: 440 }}>
      <h3>{dlg.mode === "edit" ? "Edit link" : "Add a link"}</h3>
      {dlg.x !== null && <p className="muted">Placed on page {dlg.location.slice(5)}</p>}
      <label>Button text<input value={dlg.label} onChange={e => setDlg({ ...dlg, label: e.target.value, err: "" })} placeholder="Take the quiz" /></label>
      <label>Web address<input value={dlg.url} onChange={e => setDlg({ ...dlg, url: e.target.value, err: "" })} placeholder="https://bhaktivedanta.vercel.app/quiz?…" /></label>
      {dlg.err && <p className="message">{dlg.err}</p>}
      <div className="actions"><button onClick={saveDlg}>Save link</button><button className="secondary" onClick={() => setDlg(null)}>Cancel</button></div>
    </div></div>}
    {error && <p className="message">{error}</p>}

    <main className="rstage">
      {isEpub && <>
        <button className="edge left" aria-label="Previous page" onClick={() => turn("prev")}>‹</button>
        <div className={`stage ${mode} ${flip}`}><div ref={viewer} className="viewer" /></div>
        <button className="edge right" aria-label="Next page" onClick={() => turn("next")}>›</button>
      </>}
      {isPdf && url && <PdfReader scanRequest={scanReq} onScan={r => applyScan(r)} onScanStep={onScanStep} url={url} initialPage={Number(cfiRef.current) || 1} onProgress={saveProgress} onBack={() => router.push("/")} {...linkProps} jump={jump} pageOffset={pageOffset} onNotes={authed ? () => setPanel(x => x === "notes" ? "" : "notes") : undefined} onSelect={authed ? (t: string) => setSel({ cfi: `page:${locRef.current}`, text: `Page ${locRef.current} — “${t.slice(0, 300)}”` }) : undefined} />}
      {isImage && urls.length > 0 && <ImageReader urls={urls} initialPage={Number(cfiRef.current) || 1} onProgress={saveProgress} onBack={() => router.push("/")} {...linkProps} onNotes={authed ? () => setPanel(x => x === "notes" ? "" : "notes") : undefined} />}
    </main>

    {isEpub && <footer className="rfoot"><div className="bar"><i style={{ width: `${Math.round(pct * 100)}%` }} /></div><span>{Math.round(pct * 100)}%</span></footer>}
  </div>;
}
