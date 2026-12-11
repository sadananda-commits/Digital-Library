-- Run after reader5.sql. Table of contents for each book.
alter table public.books add column if not exists toc_scanned_at timestamptz;
alter table public.books add column if not exists page_offset int not null default 0;

create table if not exists public.book_toc (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  page int not null,          -- page number in the reader (1 = first page of the file)
  printed int,                -- page number printed in the book's contents
  position int not null default 0
);
alter table public.book_toc enable row level security;
grant select on public.book_toc to anon;
drop policy if exists "toc follows book visibility" on public.book_toc;
create policy "toc follows book visibility" on public.book_toc
  for select to anon, authenticated
  using (exists (select 1 from public.books b where b.id = book_toc.book_id));
drop policy if exists "owner adds toc" on public.book_toc;
create policy "owner adds toc" on public.book_toc for insert to authenticated
  with check (auth.uid() = user_id and exists (select 1 from public.books b where b.id = book_toc.book_id and b.owner_id = auth.uid()));
drop policy if exists "owner edits toc" on public.book_toc;
create policy "owner edits toc" on public.book_toc for update to authenticated
  using (exists (select 1 from public.books b where b.id = book_toc.book_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.books b where b.id = book_toc.book_id and b.owner_id = auth.uid()));
drop policy if exists "owner deletes toc" on public.book_toc;
create policy "owner deletes toc" on public.book_toc for delete to authenticated
  using (exists (select 1 from public.books b where b.id = book_toc.book_id and b.owner_id = auth.uid()));
