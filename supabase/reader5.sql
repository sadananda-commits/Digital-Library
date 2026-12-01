-- Run after reader4.sql. Links (e.g. to quiz pages) placed inside books.
create table if not exists public.book_links (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  location text not null,            -- 'page:9' for PDF/picture books, or an EPUB text position
  x numeric, y numeric,              -- position on the page (0 to 1) for PDF/picture books
  label text not null default '',
  url text not null check (url ~* '^https?://'),
  created_at timestamptz not null default now()
);
alter table public.book_links enable row level security;
grant select on public.book_links to anon;
drop policy if exists "links follow book visibility" on public.book_links;
create policy "links follow book visibility" on public.book_links
  for select to anon, authenticated
  using (exists (select 1 from public.books b where b.id = book_links.book_id));
drop policy if exists "owner adds links" on public.book_links;
create policy "owner adds links" on public.book_links for insert to authenticated
  with check (auth.uid() = user_id and exists (select 1 from public.books b where b.id = book_links.book_id and b.owner_id = auth.uid()));
drop policy if exists "owner edits links" on public.book_links;
create policy "owner edits links" on public.book_links for update to authenticated
  using (exists (select 1 from public.books b where b.id = book_links.book_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.books b where b.id = book_links.book_id and b.owner_id = auth.uid()));
drop policy if exists "owner deletes links" on public.book_links;
create policy "owner deletes links" on public.book_links for delete to authenticated
  using (exists (select 1 from public.books b where b.id = book_links.book_id and b.owner_id = auth.uid()));
