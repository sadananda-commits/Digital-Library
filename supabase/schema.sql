-- Starter schema for the first single-user library prototype.
-- Review before running. If this Supabase project already contains a books table,
-- stop and adapt this schema rather than applying it as-is.
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  file_path text not null,
  file_type text not null default 'application/octet-stream',
  created_at timestamptz not null default now()
);
alter table public.books enable row level security;
drop policy if exists "Users can view their own books" on public.books;
create policy "Users can view their own books" on public.books
  for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "Users can add their own books" on public.books;
create policy "Users can add their own books" on public.books
  for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "Users can delete their own books" on public.books;
create policy "Users can delete their own books" on public.books
  for delete to authenticated using (auth.uid() = owner_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-books', 'family-books', false, 52428800,
  array['application/pdf','application/epub+zip','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "Authenticated users upload library files" on storage.objects;
create policy "Authenticated users upload library files" on storage.objects
  for insert to authenticated with check (bucket_id = 'family-books' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users read own library files" on storage.objects;
create policy "Users read own library files" on storage.objects
  for select to authenticated using (bucket_id = 'family-books' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users delete own library files" on storage.objects;
create policy "Users delete own library files" on storage.objects
  for delete to authenticated using (bucket_id = 'family-books' and (storage.foldername(name))[1] = auth.uid()::text);
