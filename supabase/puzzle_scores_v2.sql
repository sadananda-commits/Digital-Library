-- Run once in Supabase: SQL Editor (safe to run whether or not puzzle_scores.sql was run)
create table if not exists public.puzzle_scores (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 30),
  level int not null check (level between 1 and 3),
  mode text not null check (mode in ('mul','sqrt','cbrt')),
  points int not null,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.puzzle_scores add column if not exists attempted int, add column if not exists correct int,
  add column if not exists range_from int, add column if not exists range_to int;
alter table public.puzzle_scores drop constraint if exists puzzle_scores_points_check;
alter table public.puzzle_scores add constraint puzzle_scores_points_check check (points between 0 and 200);
alter table public.puzzle_scores enable row level security;
grant select, insert on public.puzzle_scores to authenticated;
drop policy if exists "read puzzle scores" on public.puzzle_scores;
drop policy if exists "add own puzzle score" on public.puzzle_scores;
create policy "read puzzle scores" on public.puzzle_scores for select to authenticated using (true);
create policy "add own puzzle score" on public.puzzle_scores for insert to authenticated with check (user_id = auth.uid());
