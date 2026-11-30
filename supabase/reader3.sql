-- Run after reader2.sql. Lets users re-order / remove pages of their own books.
drop policy if exists "Users can update their own books" on public.books;
create policy "Users can update their own books" on public.books
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
