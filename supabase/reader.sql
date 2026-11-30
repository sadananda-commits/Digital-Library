-- Reader tables: saved position + bookmarks. Safe to run after schema.sql.
create table if not exists public.reading_progress (
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  location text not null,
  percentage numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (book_id, user_id)
);
create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  location text not null,
  label text not null default '',
  created_at timestamptz not null default now()
);
alter table public.reading_progress enable row level security;
alter table public.bookmarks enable row level security;
drop policy if exists "own progress" on public.reading_progress;
create policy "own progress" on public.reading_progress for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own bookmarks" on public.bookmarks;
create policy "own bookmarks" on public.bookmarks for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
