"use client";
import SignOutButton from "@/components/SignOutButton";
import { useState } from "react";

export type Vis = "personal" | "family" | "public";
export type LBook = { id: string; title: string; file_type: string; owner_id: string; visibility: Vis; pages: string[] | null; created_at: string };
export type LFolder = { id: string; name: string };
export type LLayout = Record<string, { folder_id: string | null; position: number }>;
export type LEntry = { book_id: string; folder_id: string | null; position: number };

type Props = {
  books: LBook[]; folders: LFolder[]; layout: LLayout; covers: Record<string, string>; uid: string | null; busy: boolean;
  pct: (id: string) => number;
  onClose: () => void; onOpen: (b: LBook) => void; onLayout: (e: LEntry[]) => void;
  onNewFolder: (name: string) => void; onRenameFolder: (f: LFolder, name: string) => void; onDeleteFolder: (f: LFolder) => void;
  onVisibility: (b: LBook, v: Vis) => void; onDelete: (b: LBook) => void; onPages: (b: LBook) => void; onShare: (b: LBook) => void;
};
const VIS: Record<Vis, string> = { personal: "Personal", family: "All with login", public: "Public" };
const kind = (b: LBook) => b.file_type.startsWith("image/") ? `Picture book · ${(b.pages?.length ?? 0) + 1} pages` : b.file_type.includes("pdf") ? "PDF" : b.file_type.includes("epub") ? "EPUB" : "Book";

export default function LibraryView(p: Props) {
  const [folder, setFolder] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [fname, setFname] = useState("");

  const valid = new Set(p.folders.map(f => f.id));
  const box = (b: LBook) => { const f = p.layout[b.id]?.folder_id ?? null; return f && valid.has(f) ? f : null; };
  const inBox = (f: string | null) => p.books.filter(b => box(b) === f)
    .sort((a, b) => ((p.layout[a.id]?.position ?? -1) - (p.layout[b.id]?.position ?? -1)) || b.created_at.localeCompare(a.created_at));
  const term = q.trim().toLowerCase();
  const shown = inBox(folder).filter(b => !term || b.title.toLowerCase().includes(term));
  const current = p.folders.find(f => f.id === folder);

  function dropOnBook(t: LBook) {
    if (!drag || drag === t.id) return;
    const moved = p.books.find(b => b.id === drag); if (!moved) return;
    const list = inBox(folder).filter(b => b.id !== drag);
    list.splice(Math.max(0, list.findIndex(b => b.id === t.id)), 0, moved);
    p.onLayout(list.map((b, i) => ({ book_id: b.id, folder_id: folder, position: i })));
    setDrag(null);
  }
  function moveTo(bookId: string, f: string | null) {
    const n = inBox(f).filter(b => b.id !== bookId).length;
    p.onLayout([{ book_id: bookId, folder_id: f, position: n }]);
    setDrag(null); setMenu(null);
  }
  function shift(b: LBook, d: number) {
    const list = inBox(box(b)); const i = list.findIndex(x => x.id === b.id); const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    p.onLayout(list.map((x, k) => ({ book_id: x.id, folder_id: box(b), position: k })));
  }

  return <div className="libpage">
    <header className="libbar">
      <button className="secondary small" onClick={p.onClose}>← Dashboard</button>
      <h2>{current ? <><button className="crumb" onClick={() => setFolder(null)}
        onDragOver={e => e.preventDefault()} onDrop={() => drag && moveTo(drag, null)}>Books</button> / {current.name}</> : "Books"}</h2>
      <input className="libsearch" value={q} onChange={e => setQ(e.target.value)} placeholder="Search books" />
      {adding ? <form className="actions" onSubmit={e => { e.preventDefault(); if (fname.trim()) p.onNewFolder(fname.trim()); setFname(""); setAdding(false); }}>
        <input autoFocus value={fname} onChange={e => setFname(e.target.value)} placeholder="Folder name" />
        <button className="small">Create</button></form>
        : <button className="small" onClick={() => setAdding(true)}>＋ New folder</button>}
      <SignOutButton className="secondary small" />
    </header>

    <div className="libbody" onDragOver={e => e.preventDefault()} onDrop={() => drag && moveTo(drag, folder)}>
      {!current && !term && p.folders.length > 0 && <div className="folders">
        {p.folders.map(f => <div key={f.id} className="ftile" onClick={() => setFolder(f.id)}
          onDragOver={e => { e.preventDefault(); e.stopPropagation(); }} onDrop={e => { e.stopPropagation(); if (drag) moveTo(drag, f.id); }}>
          <span className="ficon">📁</span><b>{f.name}</b><small>{inBox(f.id).length} book{inBox(f.id).length === 1 ? "" : "s"}</small>
          <span className="facts" onClick={e => e.stopPropagation()}>
            <button className="secondary small" title="Rename" onClick={() => { const n = window.prompt("Folder name", f.name); if (n?.trim()) p.onRenameFolder(f, n.trim()); }}>✎</button>
            <button className="secondary small danger" title="Delete folder (books are kept)" onClick={() => p.onDeleteFolder(f)}>🗑</button></span>
        </div>)}
      </div>}

      {shown.length === 0 && <p className="muted libempty">{term ? "No books match your search." : current ? "This folder is empty. Drag books onto it, or use ⋯ → Move to." : "No books yet. Use Add a book in the menu."}</p>}

      <div className="bgrid">
        {shown.map(b => {
          const mine = b.owner_id === p.uid; const pc = Math.round(p.pct(b.id) * 100);
          return <div key={b.id} className={`btile ${drag === b.id ? "dragging" : ""} ${menu === b.id ? "menuopen" : ""}`} draggable
            onDragStart={() => setDrag(b.id)} onDragEnd={() => setDrag(null)}
            onDragOver={e => { e.preventDefault(); e.stopPropagation(); }} onDrop={e => { e.stopPropagation(); dropOnBook(b); }}>
            <button className="bcover" onClick={() => p.onOpen(b)}>
              {p.covers[b.id] ? <img src={p.covers[b.id]} alt="" draggable={false} /> : <span className="bph">📖</span>}
              <span className={`badge ${b.visibility}`}>{VIS[b.visibility]}</span>
              <span className="bhover"><b>{b.title}</b><span>{kind(b)}</span><span>{mine ? "Uploaded by you" : "Shared with you"}</span><span>{pc ? `${pc}% read` : "Not started"}</span><em>Click to read</em></span>
              <span className="bprog"><i style={{ width: `${pc}%` }} /></span>
            </button>
            <div className="btitle">{b.title}</div>
            <button className="bmore" aria-label="Book options" onClick={() => setMenu(menu === b.id ? null : b.id)}>⋯</button>
            {menu === b.id && <div className="bmenu">
              {mine && <label>Who can view<select value={b.visibility} onChange={e => p.onVisibility(b, e.target.value as Vis)}>
                <option value="personal">Personal (only me)</option><option value="family">All with login</option><option value="public">Public (anyone with link)</option></select></label>}
              {b.visibility === "public" && <button className="secondary small" onClick={() => p.onShare(b)}>🔗 Copy share link</button>}
              <label>Move to<select value="" onChange={e => { if (e.target.value) moveTo(b.id, e.target.value === "__root" ? null : e.target.value); }}>
                <option value="">Choose…</option><option value="__root">No folder</option>
                {p.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
              <div className="actions"><button className="secondary small" onClick={() => shift(b, -1)}>◀ Earlier</button><button className="secondary small" onClick={() => shift(b, 1)}>Later ▶</button></div>
              {mine && b.file_type.startsWith("image/") && <button className="secondary small" onClick={() => p.onPages(b)}>⇅ Rearrange pages</button>}
              {mine && <button className="secondary small danger" disabled={p.busy} onClick={() => p.onDelete(b)}>🗑 Delete book</button>}
            </div>}
          </div>;
        })}
      </div>
    </div>
  </div>;
}
