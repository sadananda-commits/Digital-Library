"use client";
import { useEffect, useState } from "react";
import { type BookRef, bookLink, isBookLink, linkLabel, validLink } from "@/lib/links";

const NEW = "__new";

/* Teacher's link chooser: a library book (shown by its title), no link, or a new web address.
   live = call onChange on every keystroke (wizard); otherwise only when a choice is made or the address box is left. */
export function LinkPicker(p: {
  value: string; books: BookRef[]; onChange: (v: string) => void; live?: boolean; autoFocus?: boolean; className?: string;
}) {
  const [custom, setCustom] = useState(!!p.value && !isBookLink(p.value));
  const [opened, setOpened] = useState(false); // the URL box was just opened by the user (then it takes focus)
  const [text, setText] = useState(p.value && !isBookLink(p.value) ? p.value : "");
  useEffect(() => {
    if (isBookLink(p.value)) { setCustom(false); setText(""); }
    else if (p.value) { setCustom(true); setText(p.value); }
  }, [p.value]);

  const known = isBookLink(p.value) && p.books.some((b) => bookLink(b.id) === p.value);
  const selectValue = custom ? NEW : p.value || "";

  function commit(v: string) {
    const t = v.trim();
    if (t && !validLink(t)) { alert("Links must start with http:// or https://"); setText(p.value && !isBookLink(p.value) ? p.value : ""); return; }
    p.onChange(t);
  }

  return (
    <div className={p.className}>
      <select className="stinput wzin" value={selectValue} aria-label="Link" autoFocus={p.autoFocus}
        onChange={(e) => {
          const v = e.target.value;
          if (v === NEW) { setCustom(true); setOpened(true); setText(""); return; }
          setCustom(false); setText(""); p.onChange(v);
        }}>
        <option value="">— No link —</option>
        {isBookLink(p.value) && !known && <option value={p.value}>{linkLabel(p.value, p.books)}</option>}
        {p.books.length > 0 && <optgroup label="Library books">
          {p.books.map((b) => <option key={b.id} value={bookLink(b.id)}>📖 {b.title}</option>)}
        </optgroup>}
        <option value={NEW}>{custom && text ? "🔗 Custom URL" : "➕ Add a new URL…"}</option>
      </select>
      {custom && (
        <input className="stinput wzin" style={{ marginTop: 6 }} inputMode="url" placeholder="https://…" value={text} autoFocus={opened}
          aria-label="New URL"
          onChange={(e) => { setText(e.target.value); if (p.live) p.onChange(e.target.value.trim()); }}
          onBlur={(e) => { if (!p.live) commit(e.target.value); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !p.live) { e.preventDefault(); commit((e.target as HTMLInputElement).value); } }} />
      )}
    </div>
  );
}

/* What teachers and students see: a link that opens the book or web page */
export function LinkView({ value, books }: { value: string; books: BookRef[] }) {
  if (!value) return null;
  return <a href={value} target="_blank" rel="noopener noreferrer">{linkLabel(value, books)}</a>;
}
