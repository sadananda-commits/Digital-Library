-- reader7.sql  Study Schedule for Students (safe to run again)

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  student_email text,               -- the student signs in with this email
  created_at timestamptz not null default now()
);

create table if not exists public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  kind text not null check (kind in ('class','homework')),
  day date not null,
  position int not null default 0,
  subject text not null default '',
  chapter text not null default '',
  description text not null default '',
  link text check (link is null or link = '' or link ~* '^https?://'),
  created_at timestamptz not null default now()
);
create index if not exists schedule_items_day on public.schedule_items(student_id, day);

create table if not exists public.schedule_files (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.schedule_items(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  uploader_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('teacher','student')),
  file_path text not null,
  file_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists schedule_files_item on public.schedule_files(item_id);

-- helpers (security definer so policies do not recurse)
create or replace function public.is_teacher_of(sid uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.students s where s.id = sid and s.teacher_id = auth.uid());
$$;

create or replace function public.is_student_self(sid uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.students s
    where s.id = sid and s.student_email is not null
      and lower(s.student_email) = lower(coalesce(auth.jwt() ->> 'email','')));
$$;

-- storage paths: study/<student_id>/<item_id>/<uuid>-<name>
create or replace function public.can_access_study_file(object_name text) returns boolean
language plpgsql security definer set search_path = public stable as $$
declare sid text := split_part(object_name, '/', 2);
begin
  if split_part(object_name, '/', 1) <> 'study' then return false; end if;
  if sid !~ '^[0-9a-fA-F-]{36}$' then return false; end if;
  return public.is_teacher_of(sid::uuid) or public.is_student_self(sid::uuid);
end $$;

grant execute on function public.is_teacher_of(uuid), public.is_student_self(uuid),
  public.can_access_study_file(text) to authenticated;

alter table public.students enable row level security;
alter table public.schedule_items enable row level security;
alter table public.schedule_files enable row level security;

-- students
drop policy if exists "students read" on public.students;
create policy "students read" on public.students for select to authenticated
  using (teacher_id = auth.uid()
      or lower(coalesce(student_email,'')) = lower(coalesce(auth.jwt() ->> 'email','')));
drop policy if exists "students teacher write" on public.students;
create policy "students teacher write" on public.students for all to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

-- schedule_items: teacher writes everything, student reads
drop policy if exists "items read" on public.schedule_items;
create policy "items read" on public.schedule_items for select to authenticated
  using (public.is_teacher_of(student_id) or public.is_student_self(student_id));
drop policy if exists "items teacher write" on public.schedule_items;
create policy "items teacher write" on public.schedule_items for all to authenticated
  using (public.is_teacher_of(student_id)) with check (public.is_teacher_of(student_id));

-- schedule_files: teacher uploads on any row; student uploads answers on homework only
drop policy if exists "files read" on public.schedule_files;
create policy "files read" on public.schedule_files for select to authenticated
  using (public.is_teacher_of(student_id) or public.is_student_self(student_id));
drop policy if exists "files insert" on public.schedule_files;
create policy "files insert" on public.schedule_files for insert to authenticated
  with check (
    uploader_id = auth.uid() and (
      (role = 'teacher' and public.is_teacher_of(student_id))
      or (role = 'student' and public.is_student_self(student_id) and exists (
            select 1 from public.schedule_items i
            where i.id = item_id and i.student_id = schedule_files.student_id and i.kind = 'homework'))
    ));
drop policy if exists "files delete" on public.schedule_files;
create policy "files delete" on public.schedule_files for delete to authenticated
  using (uploader_id = auth.uid() or public.is_teacher_of(student_id));

-- storage (bucket family-books)
drop policy if exists "study files read" on storage.objects;
create policy "study files read" on storage.objects for select to authenticated
  using (bucket_id = 'family-books' and public.can_access_study_file(name));
drop policy if exists "study files insert" on storage.objects;
create policy "study files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'family-books' and public.can_access_study_file(name));
drop policy if exists "study files delete" on storage.objects;
create policy "study files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'family-books' and public.can_access_study_file(name));
