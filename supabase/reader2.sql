-- Run after schema.sql and reader.sql.
alter table public.books add column if not exists cover_path text;
alter table public.books add column if not exists pages text[];
create table if not exists public.annotations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  cfi_range text not null,
  text text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.annotations enable row level security;
drop policy if exists "own annotations" on public.annotations;
create policy "own annotations" on public.annotations for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
