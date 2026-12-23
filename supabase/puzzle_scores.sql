-- Run once in Supabase: SQL Editor
create table if not exists public.puzzle_scores (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 30),
  level int not null check (level between 1 and 3),
  mode text not null check (mode in ('mul','sqrt','cbrt')),
  points int not null check (points between 1 and 200),
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.puzzle_scores enable row level security;
grant select, insert on public.puzzle_scores to authenticated;
create policy "read puzzle scores" on public.puzzle_scores for select to authenticated using (true);
create policy "add own puzzle score" on public.puzzle_scores for insert to authenticated with check (user_id = auth.uid());
