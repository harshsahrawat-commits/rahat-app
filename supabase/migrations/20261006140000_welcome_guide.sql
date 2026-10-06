-- The school's welcome guide, written by the admin: its timings, the first
-- day, where to buy the uniform and whom to contact, and each Class's book
-- list as the school's own file.
--
-- WHY THIS EXISTS. Step 10 of the paperless admissions plan
-- (docs/admissions.md). A parent who has just confirmed their child should
-- find what a new family needs to know; the owner chose (6 October 2026) that
-- the admin writes one guide and keeps it up to date, and that each Class's
-- book list is the school's own file, uploaded and replaced when the list
-- changes, usually every year, with the earlier files kept as records, so
-- nothing is retyped. Parents read it in step 11.
--
-- WHAT IT DOES.
--   storage bucket school-guides  private, 10 MB a file, JPEG, PNG or PDF
--     only, like admission-documents. No policy on storage.objects: a file
--     goes in through a one-time upload link Rahat's server makes for the
--     admin, and comes out only through a short-lived link the server makes
--     after the person's own permissions have read the row. Files live at
--     <school_id>/book-lists/<class_level_id>/<list_id>-<n>.<jpg|png|pdf>.
--   school_welcome_guides  one row per school: four parts of plain text, up
--     to 2,000 characters each. Read by the school's staff, written by its
--     admin; who saved it last and when are stamped by the database.
--   class_book_lists  one row per page of an uploaded book list (up to three
--     pages, as photos or one PDF), grouped by list_id; the newest list of a
--     Class is its book list, the earlier ones are its records. Read by the
--     school's staff; written only by record_book_list; write-once.
--   record_book_list(school, class, list)  for the school's admin: records
--     the pages of an upload that have arrived in that Class's folder and
--     fit the rules, and returns how many. Signed-in people only.
--
-- HINTS raised here: book_list_not_allowed, class_unknown, book_list_empty.
--
-- Safe for the app deployed before it: a new bucket, tables and functions.

set lock_timeout = '5s';

-- ─── the bucket ─────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-guides', 'school-guides', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

-- ─── the guide's words ──────────────────────────────────────────────────────

create table public.school_welcome_guides (
  school_id uuid primary key references public.schools(id) on delete cascade,
  timings text not null default '' check (char_length(timings) <= 2000),
  first_day text not null default '' check (char_length(first_day) <= 2000),
  uniform text not null default '' check (char_length(uniform) <= 2000),
  contacts text not null default '' check (char_length(contacts) <= 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.staff(id) on delete set null
);
comment on table public.school_welcome_guides is
  'The school''s welcome guide for new families, written by its admin: timings, the first day, the uniform and whom to contact. docs/admissions.md, step 10.';

-- Who saved the guide last, and when: the database's word, not the caller's.
create or replace function public.welcome_guide_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := public.my_staff_id(new.school_id);
  return new;
end;
$$;
revoke execute on function public.welcome_guide_stamp() from public, anon, authenticated;
create trigger school_welcome_guides_stamp
  before insert or update on public.school_welcome_guides
  for each row execute function public.welcome_guide_stamp();

alter table public.school_welcome_guides enable row level security;
revoke all on public.school_welcome_guides from anon, authenticated, service_role;
grant select, insert, update on public.school_welcome_guides to authenticated;
create policy school_welcome_guides_staff_read on public.school_welcome_guides
  for select to authenticated using (public.is_school_staff(school_id));
create policy school_welcome_guides_admin_insert on public.school_welcome_guides
  for insert to authenticated with check (public.is_admin(school_id));
create policy school_welcome_guides_admin_update on public.school_welcome_guides
  for update to authenticated using (public.is_admin(school_id)) with check (public.is_admin(school_id));

-- ─── the book lists ─────────────────────────────────────────────────────────

create table public.class_book_lists (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_level_id uuid not null,
  -- The pages of one upload share it; the newest list of a Class is the one parents see.
  list_id uuid not null,
  n smallint not null check (n between 1 and 3),
  storage_path text not null unique,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid references public.staff(id) on delete set null,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete cascade,
  unique (list_id, n)
);
create index class_book_lists_class_idx on public.class_book_lists (school_id, class_level_id, uploaded_at desc);
comment on table public.class_book_lists is
  'A page of a Class''s book list, the school''s own file in the private bucket school-guides; the newest list of a Class is its book list, the earlier ones its records; write-once. docs/admissions.md, step 10.';

alter table public.class_book_lists enable row level security;
revoke all on public.class_book_lists from anon, authenticated, service_role;
grant select on public.class_book_lists to authenticated;
create policy class_book_lists_staff_read on public.class_book_lists
  for select to authenticated using (public.is_school_staff(school_id));

-- ─── recording an upload ────────────────────────────────────────────────────

create or replace function public.record_book_list(p_school_id uuid, p_class_level_id uuid, p_list_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_folder text;
  v_staff uuid;
  v_new integer;
  v_pages integer;
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin records its book lists'
      using errcode = 'insufficient_privilege', hint = 'book_list_not_allowed';
  end if;
  if p_class_level_id is null or p_list_id is null
     or not exists (select 1 from public.class_levels c where c.id = p_class_level_id and c.school_id = p_school_id) then
    raise exception 'no such Class at this school'
      using errcode = 'check_violation', hint = 'class_unknown';
  end if;
  v_folder := p_school_id::text || '/book-lists/' || p_class_level_id::text || '/';
  v_staff := public.my_staff_id(p_school_id);

  -- The pages the storage service has finished taking in (it writes the size
  -- and type), named as Rahat names them for this upload, and within the
  -- rules; anything else in the folder is left unrecorded.
  insert into public.class_book_lists (school_id, class_level_id, list_id, n, storage_path, content_type, size_bytes, uploaded_by)
  select p_school_id, p_class_level_id, p_list_id, f.n, f.name, f.content_type, f.size_bytes, v_staff
  from (
    select o.name,
           m[1]::smallint as n,
           o.metadata->>'mimetype' as content_type,
           (o.metadata->>'size')::bigint as size_bytes,
           m[2] as ext
    from storage.objects o
    cross join lateral regexp_match(
      substr(o.name, char_length(v_folder) + 1),
      '^' || p_list_id::text || '-([1-3])\.(jpg|png|pdf)$'
    ) m
    where o.bucket_id = 'school-guides'
      and left(o.name, char_length(v_folder)) = v_folder
      and m is not null
  ) f
  where f.size_bytes between 1 and 10485760
    and (f.content_type, f.ext) in (('image/jpeg', 'jpg'), ('image/png', 'png'), ('application/pdf', 'pdf'))
  -- Already recorded, or the same page arrived twice as different types (a
  -- retry): the first one stays.
  on conflict do nothing;
  get diagnostics v_new = row_count;

  select count(*) into v_pages from public.class_book_lists l where l.list_id = p_list_id and l.school_id = p_school_id;
  if v_pages = 0 then
    raise exception 'no page of this book list has arrived'
      using errcode = 'no_data_found', hint = 'book_list_empty';
  end if;
  if v_new > 0 then
    -- Ids and a count only.
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school_id, v_staff, 'class_level', p_class_level_id, 'book_list.uploaded',
            jsonb_build_object('list_id', p_list_id, 'pages', v_pages));
  end if;
  return v_pages;
end;
$$;
revoke execute on function public.record_book_list(uuid, uuid, uuid) from public, anon;
grant execute on function public.record_book_list(uuid, uuid, uuid) to authenticated;
comment on function public.record_book_list(uuid, uuid, uuid) is
  'For the school''s admin: records the pages of a book list upload that have arrived in the Class''s folder of the school-guides bucket and fit the rules; returns how many. docs/admissions.md, step 10.';

reset lock_timeout;
