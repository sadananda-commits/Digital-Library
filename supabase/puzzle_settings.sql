-- Run once in Supabase: SQL Editor
create table if not exists public.puzzle_settings (
  id int primary key check (id = 1),
  seconds int not null check (seconds between 3 and 60)
);
insert into public.puzzle_settings values (1, 6) on conflict (id) do nothing;
alter table public.puzzle_settings enable row level security;
grant select, insert, update on public.puzzle_settings to authenticated;
create policy "read puzzle timer" on public.puzzle_settings for select to authenticated using (true);
create policy "teacher adds puzzle timer" on public.puzzle_settings for insert to authenticated
  with check (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);
create policy "teacher changes puzzle timer" on public.puzzle_settings for update to authenticated
  using (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false)
  with check (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);
