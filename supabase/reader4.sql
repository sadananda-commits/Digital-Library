-- Run after reader3.sql. Sharing levels, folders and per-user book order.

-- 1) Sharing level for every book: personal | family | public
alter table public.books add column if not exists visibility text not null default 'personal';
alter table public.books drop constraint if exists books_visibility_check;
alter table public.books add constraint books_visibility_check check (visibility in ('personal','family','public'));

-- 2) Who can see a book row
drop policy if exists "Users can view their own books" on public.books;
drop policy if exists "Books visible by sharing level" on public.books;
create policy "Books visible by sharing level" on public.books
  for select to anon, authenticated
  using (owner_id = auth.uid() or visibility = 'public' or (visibility = 'family' and auth.uid() is not null));
grant select on public.books to anon;

-- 3) Who can read the stored files of shared books
create or replace function public.can_read_book_file(object_name text) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.books b
    where (b.visibility = 'public' or (b.visibility = 'family' and auth.uid() is not null))
      and (b.file_path = object_name or b.cover_path = object_name
           or object_name = any(coalesce(b.pages, '{}'::text[])))
  );
$$;
grant execute on function public.can_read_book_file(text) to anon, authenticated;
drop policy if exists "Read shared library files" on storage.objects;
create policy "Read shared library files" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'family-books' and public.can_read_book_file(name));

-- 4) Personal folders and personal book order (each user has their own)
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.book_layout (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  position int not null default 0,
  primary key (user_id, book_id)
);
alter table public.folders enable row level security;
alter table public.book_layout enable row level security;
drop policy if exists "own folders" on public.folders;
create policy "own folders" on public.folders for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own layout" on public.book_layout;
create policy "own layout" on public.book_layout for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
