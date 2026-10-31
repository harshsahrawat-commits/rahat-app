-- Memory (capability 1): each person's private diary, the shared file on a
-- child or an application, and the reads that show a child's story by date.
--
-- WHY THIS EXISTS. A teacher's knowledge of her children lives in her head
-- and her WhatsApp: by November half of it is forgotten, and when a new
-- Class teacher takes over all of it is lost. The memory plan, agreed with
-- the owner on 15 October 2026 and changed on 25 October
-- (docs/memory-plan.md; the build plan, step 3), gives every person a
-- private, dated memory of their own work, a shared file on each child for
-- colleagues, and a child's story by date. Its decisions, which this file
-- enforces:
--   1. parents do not see the shared file on their child;
--   2. a note about a child the writer no longer reaches stays in the diary,
--      the child masked, until reached again;
--   3. nobody reads a diary but its owner, the admin included; it reads
--      nothing from the day after a leaver's last day (its removal on the
--      seventh day comes with the clock, in a later migration); a note in the
--      shared file is closed by its writer and removed only by the admin;
--   5. parents write notes and preferences, private to them;
--   6. a promise with a date ("commitment") is a kind of diary entry.
-- Rahat's rows are the record; Supermemory holds a copy that can always be
-- rebuilt from them (approach B, the memory plan, section 2), so each row
-- carries the ids of its copy and whether the copy was made.
--
-- "Temporal": every entry carries when it was noted (set by Rahat) and when
-- it is about (the person picks, today by default), and until when it held
-- (empty while it holds). A correction is a new version in the same chain;
-- the version it replaces is kept, marked replaced, so a person can see what
-- they knew on any day. Deleting removes the whole chain.
--
-- WHAT IT DOES.
--   §1 children_i_may_read(): the children the signed-in person may read,
--      staff by the details rule and parents by their confirmed links, in one
--      function (#308). Memory uses it; the older functions stay as they are.
--   §2 personal_memory: the diary, one row per version, read only by its
--      owner while they belong to the school on that side.
--   §3 record_notes: the shared file, on a child or an admission
--      application, one row per version, read by the staff the record's own
--      rule reaches and by the school's admin; never by parents.
--   §4 The guards: who, what about and when a version was noted never
--      change; a replaced version changes for nobody.
--   §5 Writing the diary: remember(), correct_memory(), close_memory(),
--      memory_done(), forget_memory().
--   §6 Writing the shared file: note_for_record(), correct_record_note(),
--      close_record_note() for the writer, remove_record_note() for the admin.
--   §7 The copy: memory_copy_made() records what Supermemory answered.
--   §8 Reading: my_memory_list(), memory_about(), application_notes(),
--      place_as_of(), child_timeline().
--
-- HINTS raised here: memory_not_member, memory_kind, memory_body,
-- memory_dates, memory_about, memory_out_of_reach, memory_not_yours,
-- memory_replaced, memory_fixed, memory_not_admin, memory_copy.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables and new functions;
-- nothing existing changes, and the deployed app uses none of them.

set lock_timeout = '10s';

-- ─── §1 the children a person may read (#308) ───────────────────────────────

create or replace function public.children_i_may_read() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.children_in_scope('pupils.details')
  union
  select sg.student_id
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id);
$$;
revoke execute on function public.children_i_may_read() from public, anon;
grant execute on function public.children_i_may_read() to authenticated;
comment on function public.children_i_may_read() is
  'The children, in every school, the signed-in person may read: for staff, those within reach of the details rule (children_in_scope(''pupils.details''), which keeps to today and to staff who have not left); for a parent, the children of every link they confirmed and did not deny (the rule of is_guardian_of). One function for features that serve both sides (#308).';

-- Whether the signed-in person belongs to the school on one side of Rahat
-- today: current staff on the staff side, a parent with a confirmed link on
-- the parent side. A person who is both keeps two diaries.
create or replace function public.memory_side_open(s uuid, p_side text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_side
    when 'staff' then public.is_school_staff(s)
    when 'parent' then exists (
      select 1 from public.guardians g
       where g.user_id = (select auth.uid()) and g.school_id = s
         and public.guardian_has_confirmed_link(g.id, s)
    )
    else false
  end;
$$;
revoke execute on function public.memory_side_open(uuid, text) from public, anon;
grant execute on function public.memory_side_open(uuid, text) to authenticated;
comment on function public.memory_side_open(uuid, text) is
  'Whether the signed-in person belongs to the school today on one side of Rahat: ''staff'' (is_school_staff, so not after their last day) or ''parent'' (a confirmed link). The rule for reading and writing their own diary there.';

-- ─── §2 personal_memory: the diary ──────────────────────────────────────────

create table public.personal_memory (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  -- Staff and parent sides keep separate diaries for the same person.
  side text not null,
  -- The first version's id; every correction keeps it.
  chain_id uuid not null,
  -- The version this one corrects, and when a later correction replaced
  -- this one (empty while it is the current version).
  replaces_id uuid unique references public.personal_memory(id),
  replaced_at timestamptz,
  -- A note, a preference (how I like to work), or a commitment (what I
  -- agreed to do, by when).
  kind text not null,
  body text not null,
  about_on date not null,
  until_on date,
  due_on date,
  done_at timestamptz,
  -- What the entry is about: a child, a Section, an application, a
  -- colleague, or nothing in particular. A family is noted on its child.
  student_id uuid,
  section_id uuid,
  application_id uuid,
  staff_id uuid,
  -- Where it came from: a page of Rahat today; later the Rahat bar.
  source text not null default 'page',
  source_place text,
  -- The screen's own key for this save, so a repeated Save writes one.
  request_key uuid not null,
  noted_at timestamptz not null default now(),
  -- The copy in Supermemory: waiting until sent, sent with its ids, or
  -- failed (sent again later).
  copy_state text not null default 'waiting',
  copy_document_id text,
  copy_memory_ids text[] not null default '{}',
  copy_at timestamptz,
  unique (id, school_id),
  unique (owner_user_id, request_key),
  -- A child the Rahat team removes takes the notes about them along; a
  -- Section, an application or a colleague removed leaves the note.
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  foreign key (section_id, school_id) references public.sections (id, school_id) on delete set null (section_id),
  foreign key (application_id, school_id)
    references public.admission_applications (id, school_id) on delete set null (application_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete set null (staff_id),
  constraint personal_memory_side_check check (side in ('staff', 'parent')),
  constraint personal_memory_kind_check check (
    kind in ('note', 'preference', 'commitment') and (side = 'staff' or kind <> 'commitment')
  ),
  constraint personal_memory_body_check check (char_length(body) between 1 and 2000 and body = btrim(body)),
  constraint personal_memory_until_check check (until_on is null or until_on >= about_on),
  constraint personal_memory_due_check check ((kind = 'commitment') = (due_on is not null)),
  constraint personal_memory_done_check check (done_at is null or kind = 'commitment'),
  constraint personal_memory_about_check check (num_nonnulls(student_id, section_id, application_id, staff_id) <= 1),
  constraint personal_memory_parent_about_check check (
    side = 'staff' or num_nonnulls(section_id, application_id, staff_id) = 0
  ),
  constraint personal_memory_source_check check (source in ('page', 'rahat')),
  constraint personal_memory_source_place_check check (source_place is null or char_length(source_place) <= 200),
  constraint personal_memory_replaced_check check (replaced_at is null or replaced_at >= noted_at),
  constraint personal_memory_copy_check check (copy_state in ('waiting', 'sent', 'failed'))
);

comment on table public.personal_memory is
  'One person''s private diary at one school, on the staff or the parent side (the memory plan, decisions 3, 5 and 6): notes, preferences and commitments, one row per version. Read only by its owner while they belong to the school on that side (memory_side_open); never by the admin or anyone else. Written only through the functions of migration 20261031120000.';

alter table public.personal_memory enable row level security;
revoke all on public.personal_memory from anon, authenticated, service_role;
grant select on public.personal_memory to authenticated;

create policy personal_memory_own on public.personal_memory
  for select to authenticated
  using (owner_user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

create index personal_memory_owner_idx on public.personal_memory (owner_user_id, school_id, side, noted_at desc);
create index personal_memory_chain_idx on public.personal_memory (chain_id);
create index personal_memory_student_idx on public.personal_memory (student_id, school_id) where student_id is not null;
create index personal_memory_section_idx on public.personal_memory (section_id, school_id) where section_id is not null;
create index personal_memory_application_idx on public.personal_memory (application_id, school_id)
  where application_id is not null;
create index personal_memory_staff_idx on public.personal_memory (staff_id, school_id) where staff_id is not null;
create index personal_memory_school_idx on public.personal_memory (school_id);
create index personal_memory_due_idx on public.personal_memory (owner_user_id, due_on)
  where kind = 'commitment' and replaced_at is null and done_at is null;

-- ─── §3 record_notes: the shared file on a child or an application ──────────

create table public.record_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  chain_id uuid not null,
  replaces_id uuid unique references public.record_notes(id),
  replaced_at timestamptz,
  -- A child, or an admission application before there is a child.
  student_id uuid,
  application_id uuid,
  -- The writer: their staff row, their sign-in, and their name when written.
  writer_staff_id uuid,
  writer_user_id uuid references auth.users(id) on delete set null,
  writer_name text not null,
  body text not null,
  about_on date not null,
  until_on date,
  source text not null default 'page',
  source_place text,
  request_key uuid not null,
  noted_at timestamptz not null default now(),
  copy_state text not null default 'waiting',
  copy_document_id text,
  copy_memory_ids text[] not null default '{}',
  copy_at timestamptz,
  unique (id, school_id),
  unique (school_id, request_key),
  -- A child with a note on record is never deleted (#146); nor is an
  -- application.
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (application_id, school_id)
    references public.admission_applications (id, school_id) on delete restrict,
  foreign key (writer_staff_id, school_id) references public.staff (id, school_id) on delete set null (writer_staff_id),
  constraint record_notes_about_check check (num_nonnulls(student_id, application_id) = 1),
  constraint record_notes_body_check check (char_length(body) between 1 and 2000 and body = btrim(body)),
  constraint record_notes_writer_name_check check (char_length(writer_name) between 1 and 200),
  constraint record_notes_until_check check (until_on is null or until_on >= about_on),
  constraint record_notes_source_check check (source in ('page', 'rahat')),
  constraint record_notes_source_place_check check (source_place is null or char_length(source_place) <= 200),
  constraint record_notes_replaced_check check (replaced_at is null or replaced_at >= noted_at),
  constraint record_notes_copy_check check (copy_state in ('waiting', 'sent', 'failed'))
);

comment on table public.record_notes is
  'The shared file on a child, or on an admission application, written "for the record" by staff (the memory plan, section 1): one row per version. Read by the staff whose details rule reaches the child (children_in_scope(''pupils.details'')) or who handle admissions, and by the school''s admin; never by parents (decision 1). Closed by its writer, removed only by the admin (decision 3). Written only through the functions of migration 20261031120000.';

alter table public.record_notes enable row level security;
revoke all on public.record_notes from anon, authenticated, service_role;
grant select on public.record_notes to authenticated;

create policy record_notes_read on public.record_notes
  for select to authenticated
  using (
    public.is_admin(school_id)
    or (student_id is not null and student_id in (select public.children_in_scope('pupils.details')))
    or (application_id is not null and school_id in (select public.schools_i_hold('pupils.admit')))
  );

create index record_notes_student_idx on public.record_notes (student_id, school_id, noted_at desc)
  where student_id is not null;
create index record_notes_application_idx on public.record_notes (application_id, school_id, noted_at desc)
  where application_id is not null;
create index record_notes_chain_idx on public.record_notes (chain_id);
create index record_notes_writer_staff_idx on public.record_notes (writer_staff_id, school_id);
create index record_notes_writer_user_idx on public.record_notes (writer_user_id);
create index record_notes_school_idx on public.record_notes (school_id, noted_at desc);

-- ─── §4 the guards ──────────────────────────────────────────────────────────
-- A version keeps who wrote it, what it is about, its words and when it was
-- noted. It may be marked replaced once, closed or reopened ("until"), a
-- commitment marked done or not, and its copy recorded; a replaced version
-- changes for nobody but its copy. A reference to a person or a record may
-- still be emptied, as a foreign key does when the row it names is deleted.

create or replace function public.memory_rows_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['section_id', 'application_id', 'staff_id', 'writer_staff_id', 'writer_user_id'];
  v_copy text[] := array['copy_state', 'copy_document_id', 'copy_memory_ids', 'copy_at'];
  v_open text[] := array['replaced_at', 'until_on', 'done_at'];
begin
  if exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
     ) then
    raise exception 'an entry keeps who wrote it and what it is about (%)', old.id
      using errcode = 'check_violation', hint = 'memory_fixed';
  end if;
  if old.replaced_at is not null
     and (to_jsonb(new) - v_refs - v_copy) is distinct from (to_jsonb(old) - v_refs - v_copy) then
    raise exception 'a replaced version is kept as it was (%)', old.id
      using errcode = 'check_violation', hint = 'memory_replaced';
  end if;
  if (to_jsonb(new) - v_refs - v_copy - v_open) is distinct from (to_jsonb(old) - v_refs - v_copy - v_open) then
    raise exception 'an entry''s words and dates change only by a correction (%)', old.id
      using errcode = 'check_violation', hint = 'memory_fixed';
  end if;
  return new;
end;
$$;
revoke execute on function public.memory_rows_guard() from public, anon, authenticated, service_role;
create trigger personal_memory_guard before update on public.personal_memory
  for each row execute function public.memory_rows_guard();
create trigger record_notes_guard before update on public.record_notes
  for each row execute function public.memory_rows_guard();

-- ─── §5 writing the diary ───────────────────────────────────────────────────

-- The checks an entry's words and dates pass, on writing and on correcting.
create or replace function public.memory_text_checks(p_body text, p_about_on date) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'an entry has between 1 and 2000 characters'
      using errcode = 'check_violation', hint = 'memory_body';
  end if;
  if p_about_on is null then
    raise exception 'an entry says which day it is about'
      using errcode = 'check_violation', hint = 'memory_dates';
  end if;
end;
$$;
revoke execute on function public.memory_text_checks(text, date) from public, anon, authenticated, service_role;

-- What a diary entry may be about: on the staff side, a child the person
-- reaches by the details rule, a Section, an application they handle, or a
-- colleague of the school; on the parent side, one of their own children.
create or replace function public.memory_about_checks(
  s uuid, p_side text, p_student uuid, p_section uuid, p_application uuid, p_staff uuid
) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if num_nonnulls(p_student, p_section, p_application, p_staff) > 1
     or (p_side = 'parent' and num_nonnulls(p_section, p_application, p_staff) > 0) then
    raise exception 'an entry is about one thing at most'
      using errcode = 'check_violation', hint = 'memory_about';
  end if;
  if p_student is not null and not (
       exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
       and (
         (p_side = 'staff' and p_student in (select public.children_in_scope('pupils.details')))
         or (p_side = 'parent' and public.is_guardian_of(s, p_student))
       )
     ) then
    raise exception 'this child is not one you may write about'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
  if p_section is not null and not exists (
       select 1 from public.sections sec where sec.id = p_section and sec.school_id = s
     ) then
    raise exception 'this Section is not in your school'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
  if p_application is not null and not (
       exists (select 1 from public.admission_applications a where a.id = p_application and a.school_id = s)
       and s in (select public.schools_i_hold('pupils.admit'))
     ) then
    raise exception 'this application is not one you handle'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
  if p_staff is not null and not exists (
       select 1 from public.staff st where st.id = p_staff and st.school_id = s
     ) then
    raise exception 'this person is not on your school''s staff'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
end;
$$;
revoke execute on function public.memory_about_checks(uuid, text, uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- A new entry in the signed-in person's own diary at the school, on one side.
-- Saving again with the same key returns the same entry.
create or replace function public.remember(
  s uuid,
  p_key uuid,
  p_side text,
  p_kind text,
  p_body text,
  p_about_on date default null,
  p_due_on date default null,
  p_student uuid default null,
  p_section uuid default null,
  p_application uuid default null,
  p_staff uuid default null,
  p_source_place text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_about date := coalesce(p_about_on, (now() at time zone 'Asia/Kolkata')::date);
begin
  select m.id into v_id from public.personal_memory m
   where m.owner_user_id = (select auth.uid()) and m.request_key = p_key;
  if v_id is not null then
    return v_id;
  end if;
  if p_side is null or not public.memory_side_open(s, p_side) then
    raise exception 'you keep no diary here on this side'
      using errcode = 'insufficient_privilege', hint = 'memory_not_member';
  end if;
  if p_kind is null or p_kind not in ('note', 'preference', 'commitment')
     or (p_side = 'parent' and p_kind = 'commitment') then
    raise exception 'an entry is a note, a preference or, for staff, a commitment'
      using errcode = 'check_violation', hint = 'memory_kind';
  end if;
  perform public.memory_text_checks(p_body, v_about);
  if (p_kind = 'commitment') <> (p_due_on is not null) then
    raise exception 'a commitment has a date it is due, and only a commitment'
      using errcode = 'check_violation', hint = 'memory_dates';
  end if;
  perform public.memory_about_checks(s, p_side, p_student, p_section, p_application, p_staff);
  v_id := gen_random_uuid();
  insert into public.personal_memory (id, school_id, owner_user_id, side, chain_id, kind, body, about_on, due_on,
                                      student_id, section_id, application_id, staff_id, source_place, request_key)
  values (v_id, s, (select auth.uid()), p_side, v_id, p_kind, btrim(p_body), v_about, p_due_on,
          p_student, p_section, p_application, p_staff, nullif(btrim(p_source_place), ''), p_key);
  return v_id;
end;
$$;
revoke execute on function public.remember(uuid, uuid, text, text, text, date, date, uuid, uuid, uuid, uuid, text)
  from public, anon;
grant execute on function public.remember(uuid, uuid, text, text, text, date, date, uuid, uuid, uuid, uuid, text)
  to authenticated;
comment on function public.remember(uuid, uuid, text, text, text, date, date, uuid, uuid, uuid, uuid, text) is
  'A new entry in the signed-in person''s own diary at a school, on the staff or the parent side: a note, a preference or (staff only) a commitment with the day it is due; 1 to 2000 characters; about today unless another day is given; about a child the person may read, or for staff a Section, an application they handle or a colleague, or nothing. The same key returns the same entry.';

-- The owner's own current version of a diary entry, locked, while they
-- still belong to the school on its side.
create or replace function public.memory_current_for_owner(p_entry uuid) returns public.personal_memory
language plpgsql security definer set search_path = '' as $$
declare
  v public.personal_memory%rowtype;
begin
  select * into v from public.personal_memory m where m.id = p_entry for update;
  if v.id is null or v.owner_user_id is distinct from (select auth.uid())
     or not public.memory_side_open(v.school_id, v.side) then
    raise exception 'this is not an entry in your diary'
      using errcode = 'insufficient_privilege', hint = 'memory_not_yours';
  end if;
  if v.replaced_at is not null then
    raise exception 'a later version replaced this entry (%)', v.id
      using errcode = 'check_violation', hint = 'memory_replaced';
  end if;
  return v;
end;
$$;
revoke execute on function public.memory_current_for_owner(uuid) from public, anon, authenticated, service_role;

-- A correction: a new version in the same chain, about the same thing; the
-- version it corrects is kept, marked replaced. A commitment keeps a due day.
create or replace function public.correct_memory(
  p_entry uuid, p_key uuid, p_body text, p_about_on date default null, p_due_on date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.personal_memory%rowtype;
  v_id uuid;
begin
  select m.id into v_id from public.personal_memory m
   where m.owner_user_id = (select auth.uid()) and m.request_key = p_key;
  if v_id is not null then
    return v_id;
  end if;
  v := public.memory_current_for_owner(p_entry);
  perform public.memory_text_checks(p_body, coalesce(p_about_on, v.about_on));
  if v.kind = 'commitment' and coalesce(p_due_on, v.due_on) is null
     or v.kind <> 'commitment' and p_due_on is not null then
    raise exception 'a commitment has a date it is due, and only a commitment'
      using errcode = 'check_violation', hint = 'memory_dates';
  end if;
  update public.personal_memory set replaced_at = now() where id = v.id;
  v_id := gen_random_uuid();
  insert into public.personal_memory (id, school_id, owner_user_id, side, chain_id, replaces_id, kind, body,
                                      about_on, until_on, due_on, done_at, student_id, section_id, application_id,
                                      staff_id, source, source_place, request_key)
  values (v_id, v.school_id, v.owner_user_id, v.side, v.chain_id, v.id, v.kind, btrim(p_body),
          coalesce(p_about_on, v.about_on), v.until_on, case when v.kind = 'commitment' then coalesce(p_due_on, v.due_on) end,
          v.done_at, v.student_id, v.section_id, v.application_id, v.staff_id, v.source, v.source_place, p_key);
  return v_id;
end;
$$;
revoke execute on function public.correct_memory(uuid, uuid, text, date, date) from public, anon;
grant execute on function public.correct_memory(uuid, uuid, text, date, date) to authenticated;
comment on function public.correct_memory(uuid, uuid, text, date, date) is
  'The owner corrects the current version of a diary entry: a new version in the same chain with the new words (and day it is about, or day due for a commitment); the old version is kept, marked replaced. The same key returns the same version.';

-- "No longer true": the day the entry stopped holding (today unless given);
-- an empty day reopens it.
create or replace function public.close_memory(p_entry uuid, p_until date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.personal_memory%rowtype := public.memory_current_for_owner(p_entry);
begin
  if p_until is not null and p_until < v.about_on then
    raise exception 'an entry cannot stop holding before the day it is about'
      using errcode = 'check_violation', hint = 'memory_dates';
  end if;
  update public.personal_memory set until_on = p_until where id = v.id;
end;
$$;
revoke execute on function public.close_memory(uuid, date) from public, anon;
grant execute on function public.close_memory(uuid, date) to authenticated;
comment on function public.close_memory(uuid, date) is
  'The owner marks the current version of a diary entry no longer true from a day (not before the day it is about), or reopens it with an empty day.';

-- A commitment done, or not done after all.
create or replace function public.memory_done(p_entry uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.personal_memory%rowtype := public.memory_current_for_owner(p_entry);
begin
  if v.kind <> 'commitment' then
    raise exception 'only a commitment is done'
      using errcode = 'check_violation', hint = 'memory_kind';
  end if;
  update public.personal_memory
     set done_at = case when p_done then coalesce(v.done_at, now()) end
   where id = v.id;
end;
$$;
revoke execute on function public.memory_done(uuid, boolean) from public, anon;
grant execute on function public.memory_done(uuid, boolean) to authenticated;
comment on function public.memory_done(uuid, boolean) is
  'The owner marks a commitment done (keeping the first time it was marked), or not done after all.';

-- Deleting an entry for good: every version of its chain. Hands back the
-- copies' document ids so Rahat's server deletes them from Supermemory too.
create or replace function public.forget_memory(p_entry uuid) returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  v public.personal_memory%rowtype := public.memory_current_for_owner(p_entry);
begin
  return query
    with gone as (
      delete from public.personal_memory m where m.chain_id = v.chain_id returning m.copy_document_id
    )
    select g.copy_document_id from gone g where g.copy_document_id is not null;
end;
$$;
revoke execute on function public.forget_memory(uuid) from public, anon;
grant execute on function public.forget_memory(uuid) to authenticated;
comment on function public.forget_memory(uuid) is
  'The owner deletes a diary entry for good, every version of it, and receives the Supermemory document ids of its copies to delete there.';

-- ─── §6 writing the shared file ─────────────────────────────────────────────

-- Who may write in the shared file: current staff, not the admin (a reader
-- and remover only), whose details rule reaches the child, or who handle
-- admissions for an application.
create or replace function public.record_note_checks(s uuid, p_student uuid, p_application uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_staff_id(s) is null or public.is_admin(s) then
    raise exception 'only the school''s staff write in a child''s file, and the admin only reads it'
      using errcode = 'insufficient_privilege', hint = 'memory_not_member';
  end if;
  if num_nonnulls(p_student, p_application) <> 1 then
    raise exception 'a note on record is about one child or one application'
      using errcode = 'check_violation', hint = 'memory_about';
  end if;
  if p_student is not null and not (
       exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
       and p_student in (select public.children_in_scope('pupils.details'))
     ) then
    raise exception 'this child is not one you may write about'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
  if p_application is not null and not (
       exists (select 1 from public.admission_applications a where a.id = p_application and a.school_id = s)
       and s in (select public.schools_i_hold('pupils.admit'))
     ) then
    raise exception 'this application is not one you handle'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
end;
$$;
revoke execute on function public.record_note_checks(uuid, uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.note_for_record(
  s uuid,
  p_key uuid,
  p_body text,
  p_about_on date default null,
  p_student uuid default null,
  p_application uuid default null,
  p_source_place text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_about date := coalesce(p_about_on, (now() at time zone 'Asia/Kolkata')::date);
  v_staff public.staff%rowtype;
begin
  select n.id into v_id from public.record_notes n
   where n.school_id = s and n.request_key = p_key and n.writer_user_id = (select auth.uid());
  if v_id is not null then
    return v_id;
  end if;
  perform public.record_note_checks(s, p_student, p_application);
  perform public.memory_text_checks(p_body, v_about);
  select * into v_staff from public.staff st where st.id = public.my_staff_id(s);
  v_id := gen_random_uuid();
  insert into public.record_notes (id, school_id, chain_id, student_id, application_id, writer_staff_id,
                                   writer_user_id, writer_name, body, about_on, source_place, request_key)
  values (v_id, s, v_id, p_student, p_application, v_staff.id, (select auth.uid()), v_staff.full_name,
          btrim(p_body), v_about, nullif(btrim(p_source_place), ''), p_key);
  return v_id;
end;
$$;
revoke execute on function public.note_for_record(uuid, uuid, text, date, uuid, uuid, text) from public, anon;
grant execute on function public.note_for_record(uuid, uuid, text, date, uuid, uuid, text) to authenticated;
comment on function public.note_for_record(uuid, uuid, text, date, uuid, uuid, text) is
  'A note "for the record" in the shared file on one child (whom the writer''s details rule reaches) or one admission application (for staff who handle admissions), by current staff other than the admin; 1 to 2000 characters, about today unless another day is given. Colleagues read it; parents never do. The same key returns the same note.';

-- The writer's own current version of a note on record, locked, while they
-- are still staff and still reach what it is about.
create or replace function public.record_note_current_for_writer(p_note uuid) returns public.record_notes
language plpgsql security definer set search_path = '' as $$
declare
  v public.record_notes%rowtype;
begin
  select * into v from public.record_notes n where n.id = p_note for update;
  if v.id is null or v.writer_user_id is distinct from (select auth.uid()) then
    raise exception 'this is not a note you wrote'
      using errcode = 'insufficient_privilege', hint = 'memory_not_yours';
  end if;
  perform public.record_note_checks(v.school_id, v.student_id, v.application_id);
  if v.replaced_at is not null then
    raise exception 'a later version replaced this note (%)', v.id
      using errcode = 'check_violation', hint = 'memory_replaced';
  end if;
  return v;
end;
$$;
revoke execute on function public.record_note_current_for_writer(uuid) from public, anon, authenticated, service_role;

create or replace function public.correct_record_note(
  p_note uuid, p_key uuid, p_body text, p_about_on date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.record_notes%rowtype;
  v_id uuid;
begin
  select n.id into v_id from public.record_notes n
   where n.request_key = p_key and n.writer_user_id = (select auth.uid());
  if v_id is not null then
    return v_id;
  end if;
  v := public.record_note_current_for_writer(p_note);
  perform public.memory_text_checks(p_body, coalesce(p_about_on, v.about_on));
  update public.record_notes set replaced_at = now() where id = v.id;
  v_id := gen_random_uuid();
  insert into public.record_notes (id, school_id, chain_id, replaces_id, student_id, application_id, writer_staff_id,
                                   writer_user_id, writer_name, body, about_on, until_on, source, source_place,
                                   request_key)
  values (v_id, v.school_id, v.chain_id, v.id, v.student_id, v.application_id, v.writer_staff_id, v.writer_user_id,
          coalesce((select st.full_name from public.staff st where st.id = public.my_staff_id(v.school_id)), v.writer_name),
          btrim(p_body), coalesce(p_about_on, v.about_on), v.until_on, v.source, v.source_place, p_key);
  return v_id;
end;
$$;
revoke execute on function public.correct_record_note(uuid, uuid, text, date) from public, anon;
grant execute on function public.correct_record_note(uuid, uuid, text, date) to authenticated;
comment on function public.correct_record_note(uuid, uuid, text, date) is
  'The writer corrects the current version of their note on record: a new version in the same chain; the old one is kept, marked replaced, and colleagues still see what it said and when. The same key returns the same version.';

create or replace function public.close_record_note(p_note uuid, p_until date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.record_notes%rowtype := public.record_note_current_for_writer(p_note);
begin
  if p_until is not null and p_until < v.about_on then
    raise exception 'a note cannot stop holding before the day it is about'
      using errcode = 'check_violation', hint = 'memory_dates';
  end if;
  update public.record_notes set until_on = p_until where id = v.id;
end;
$$;
revoke execute on function public.close_record_note(uuid, date) from public, anon;
grant execute on function public.close_record_note(uuid, date) to authenticated;
comment on function public.close_record_note(uuid, date) is
  'The writer marks their note on record no longer true from a day, or reopens it with an empty day. Only the admin removes a note (remove_record_note).';

-- The admin removes a note on record, every version of it, and the ledger
-- keeps that it was removed, by whom, and about whom (never its words).
create or replace function public.remove_record_note(p_note uuid) returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  v public.record_notes%rowtype;
begin
  select * into v from public.record_notes n where n.id = p_note for update;
  if v.id is null or not public.is_admin(v.school_id) then
    raise exception 'only the school''s admin removes a note on record'
      using errcode = 'insufficient_privilege', hint = 'memory_not_admin';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v.school_id, public.my_staff_id(v.school_id),
          case when v.student_id is not null then 'student' else 'admission_application' end,
          coalesce(v.student_id, v.application_id), 'record_note.removed',
          jsonb_build_object('chain_id', v.chain_id, 'writer_staff_id', v.writer_staff_id));
  return query
    with gone as (
      delete from public.record_notes n where n.chain_id = v.chain_id returning n.copy_document_id
    )
    select g.copy_document_id from gone g where g.copy_document_id is not null;
end;
$$;
revoke execute on function public.remove_record_note(uuid) from public, anon;
grant execute on function public.remove_record_note(uuid) to authenticated;
comment on function public.remove_record_note(uuid) is
  'The school''s admin removes a note on record, every version of it (the memory plan, decision 3), records record_note.removed in the ledger without its words, and receives the Supermemory document ids of its copies to delete there.';

-- ─── §7 the copy in Supermemory ─────────────────────────────────────────────
-- After Rahat's server sends an entry to Supermemory, it records the answer
-- here, as the person who wrote the entry: sent with the document's id and
-- the memories made from it, or failed (to be sent again).

create or replace function public.memory_copy_made(
  p_entry uuid, p_state text, p_document_id text default null, p_memory_ids text[] default '{}'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if p_state is null or p_state not in ('sent', 'failed')
     or (p_state = 'sent') <> (p_document_id is not null) then
    raise exception 'a copy is sent with its document, or failed'
      using errcode = 'check_violation', hint = 'memory_copy';
  end if;
  update public.personal_memory m
     set copy_state = p_state,
         copy_document_id = coalesce(p_document_id, m.copy_document_id),
         copy_memory_ids = coalesce(p_memory_ids, '{}'),
         copy_at = now()
   where m.id = p_entry and m.owner_user_id = v_me and public.memory_side_open(m.school_id, m.side);
  if found then
    return;
  end if;
  update public.record_notes n
     set copy_state = p_state,
         copy_document_id = coalesce(p_document_id, n.copy_document_id),
         copy_memory_ids = coalesce(p_memory_ids, '{}'),
         copy_at = now()
   where n.id = p_entry and n.writer_user_id = v_me and public.my_staff_id(n.school_id) is not null;
  if not found then
    raise exception 'this is not an entry you wrote'
      using errcode = 'insufficient_privilege', hint = 'memory_not_yours';
  end if;
end;
$$;
revoke execute on function public.memory_copy_made(uuid, text, text, text[]) from public, anon;
grant execute on function public.memory_copy_made(uuid, text, text, text[]) to authenticated;
comment on function public.memory_copy_made(uuid, text, text, text[]) is
  'Records what Supermemory answered for an entry the signed-in person wrote (in their diary, or on record while they are staff): sent, with the document id and the memories made from it, or failed, to be sent again.';

-- ─── §8 reading ─────────────────────────────────────────────────────────────

-- The signed-in person's own diary at a school, on one side, newest first:
-- the current version of every entry (every version with p_all). A child the
-- person no longer reaches is masked (decision 2): no id, no name.
create or replace function public.my_memory_list(s uuid, p_side text, p_all boolean default false)
returns table (
  entry_id uuid,
  chain_id uuid,
  kind text,
  body text,
  about_on date,
  until_on date,
  due_on date,
  done_at timestamptz,
  noted_at timestamptz,
  replaced_at timestamptz,
  corrected boolean,
  student_id uuid,
  child_name text,
  child_masked boolean,
  section_id uuid,
  section text,
  application_id uuid,
  staff_id uuid,
  colleague text,
  copy_state text
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.chain_id, m.kind, m.body, m.about_on, m.until_on, m.due_on, m.done_at, m.noted_at, m.replaced_at,
         m.replaces_id is not null,
         case when reach.ok then m.student_id end,
         case when reach.ok then stu.full_name end,
         m.student_id is not null and not reach.ok,
         m.section_id,
         public.section_label(cl.name, cl.short_name, sec.name),
         m.application_id,
         m.staff_id,
         st.full_name,
         m.copy_state
  from public.personal_memory m
  left join public.students stu on stu.id = m.student_id and stu.school_id = m.school_id
  left join public.sections sec on sec.id = m.section_id and sec.school_id = m.school_id
  left join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  left join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
  cross join lateral (
    select m.student_id is not null and (
      (m.side = 'staff' and m.student_id in (select public.children_in_scope('pupils.details')))
      or (m.side = 'parent' and public.is_guardian_of(m.school_id, m.student_id))
    ) as ok
  ) reach
  where m.school_id = s
    and m.side = p_side
    and m.owner_user_id = (select auth.uid())
    and public.memory_side_open(s, p_side)
    and (p_all or m.replaced_at is null)
  order by m.noted_at desc, m.id;
$$;
revoke execute on function public.my_memory_list(uuid, text, boolean) from public, anon;
grant execute on function public.my_memory_list(uuid, text, boolean) to authenticated;
comment on function public.my_memory_list(uuid, text, boolean) is
  'The signed-in person''s own diary at a school on one side, newest first: current versions, or every version with p_all. Masks a child the person no longer reaches (no id, no name; the memory plan, decision 2). Empty for anyone who does not belong to the school on that side today.';

-- What the signed-in person may see about one child: their own current
-- diary entries about the child (on the side through which they reach the
-- child), and, for staff, the current notes on record. A child they do not
-- reach answers nothing; a parent never sees a note on record (decision 1).
create or replace function public.memory_about(s uuid, p_student uuid)
returns table (
  entry_id uuid,
  chain_id uuid,
  on_record boolean,
  mine boolean,
  kind text,
  body text,
  about_on date,
  until_on date,
  due_on date,
  done_at timestamptz,
  noted_at timestamptz,
  corrected boolean,
  writer_name text
)
language sql stable security definer set search_path = '' as $$
  with reach as (
    select p_student in (select public.children_in_scope('pupils.details')) as staff_reach,
           public.is_admin(s) as admin,
           public.is_guardian_of(s, p_student) as parent_reach
  )
  select m.id, m.chain_id, false, true, m.kind, m.body, m.about_on, m.until_on, m.due_on, m.done_at, m.noted_at,
         m.replaces_id is not null, null::text
  from public.personal_memory m, reach r
  where m.school_id = s and m.student_id = p_student
    and m.owner_user_id = (select auth.uid())
    and m.replaced_at is null
    and ((m.side = 'staff' and r.staff_reach) or (m.side = 'parent' and r.parent_reach))
    and public.memory_side_open(s, m.side)
  union all
  select n.id, n.chain_id, true, n.writer_user_id is not distinct from (select auth.uid()), 'note', n.body,
         n.about_on, n.until_on, null::date, null::timestamptz, n.noted_at, n.replaces_id is not null, n.writer_name
  from public.record_notes n, reach r
  where n.school_id = s and n.student_id = p_student
    and n.replaced_at is null
    and (r.staff_reach or r.admin)
  order by 11 desc, 1;
$$;
revoke execute on function public.memory_about(uuid, uuid) from public, anon;
grant execute on function public.memory_about(uuid, uuid) to authenticated;
comment on function public.memory_about(uuid, uuid) is
  'What the signed-in person may see about one child, newest first: their own current diary entries about the child on the side through which they reach the child, and for staff whose details rule reaches the child (and the admin) the current notes on record. Parents never see notes on record.';

-- The notes on an admission application: the current notes on record, and
-- the person's own diary entries about it, for staff who handle admissions
-- and the admin.
create or replace function public.application_notes(s uuid, p_application uuid)
returns table (
  entry_id uuid,
  chain_id uuid,
  on_record boolean,
  mine boolean,
  kind text,
  body text,
  about_on date,
  until_on date,
  due_on date,
  done_at timestamptz,
  noted_at timestamptz,
  corrected boolean,
  writer_name text
)
language sql stable security definer set search_path = '' as $$
  with reach as (
    select exists (select 1 from public.admission_applications a where a.id = p_application and a.school_id = s)
           and (s in (select public.schools_i_hold('pupils.admit')) or public.is_admin(s)) as ok
  )
  select m.id, m.chain_id, false, true, m.kind, m.body, m.about_on, m.until_on, m.due_on, m.done_at, m.noted_at,
         m.replaces_id is not null, null::text
  from public.personal_memory m, reach r
  where r.ok and m.school_id = s and m.application_id = p_application and m.side = 'staff'
    and m.owner_user_id = (select auth.uid()) and m.replaced_at is null
    and public.memory_side_open(s, 'staff')
  union all
  select n.id, n.chain_id, true, n.writer_user_id is not distinct from (select auth.uid()), 'note', n.body,
         n.about_on, n.until_on, null::date, null::timestamptz, n.noted_at, n.replaces_id is not null, n.writer_name
  from public.record_notes n, reach r
  where r.ok and n.school_id = s and n.application_id = p_application and n.replaced_at is null
  order by 11 desc, 1;
$$;
revoke execute on function public.application_notes(uuid, uuid) from public, anon;
grant execute on function public.application_notes(uuid, uuid) to authenticated;
comment on function public.application_notes(uuid, uuid) is
  'The current notes on record on an admission application and the signed-in person''s own diary entries about it, newest first, for staff who handle admissions and the admin.';

-- A child's place on a day: the Section, its Class and its Class teacher
-- then. For anyone who may read the child today.
create or replace function public.place_as_of(s uuid, p_student uuid, p_on date)
returns table (section_id uuid, section text, class_name text, class_teacher text)
language sql stable security definer set search_path = '' as $$
  select sec.id,
         public.section_label(cl.name, cl.short_name, sec.name),
         cl.name,
         (select st.full_name
            from public.responsibility_assignments ra
            join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
           where ra.school_id = s and ra.code = 'class_teacher' and ra.section_id = sec.id
             and ra.valid_from <= p_on and (ra.valid_to is null or ra.valid_to >= p_on)
           order by ra.valid_from desc
           limit 1)
  from public.enrollments e
  join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
  join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  where e.school_id = s and e.student_id = p_student
    and e.valid_from <= p_on and (e.valid_to is null or e.valid_to >= p_on)
    and p_on is not null
    and p_student in (select public.children_i_may_read())
  order by e.valid_from desc
  limit 1;
$$;
revoke execute on function public.place_as_of(uuid, uuid, date) from public, anon;
grant execute on function public.place_as_of(uuid, uuid, date) to authenticated;
comment on function public.place_as_of(uuid, uuid, date) is
  'A child''s Section, Class and Class teacher on a day, for anyone who may read the child today (children_i_may_read). Empty when the child had no place that day.';

-- A child's story by date, for staff whose details rule reaches the child:
-- admitted and left, each place in a Section, each Class teacher of those
-- places, each parent-teacher meeting's remarks shared, and each note on
-- record. Newest first.
create or replace function public.child_timeline(s uuid, p_student uuid)
returns table (happened_on date, at timestamptz, what text, detail text, ref_id uuid)
language sql stable security definer set search_path = '' as $$
  with ok as (
    select exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
           and p_student in (select public.children_in_scope('pupils.details')) as yes
  ),
  places as (
    select e.id, e.valid_from, e.valid_to, e.section_id,
           public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.school_id = s and e.student_id = p_student
  )
  select t.happened_on, t.at, t.what, t.detail, t.ref_id
  from ok, (
    select a.admitted_on as happened_on, null::timestamptz as at, 'admitted' as what, cl.name as detail, a.id as ref_id
      from public.student_admissions a
      join public.class_levels cl on cl.id = a.class_level_id and cl.school_id = a.school_id
     where a.school_id = s and a.student_id = p_student
    union all
    select a.left_on, null, 'left', a.leaving_reason, a.id
      from public.student_admissions a
     where a.school_id = s and a.student_id = p_student and a.left_on is not null
    union all
    select p.valid_from, null, 'placed', p.label, p.section_id from places p
    union all
    select p.valid_to + 1, null, 'left_section', p.label, p.section_id from places p where p.valid_to is not null
    union all
    select greatest(ra.valid_from, p.valid_from), null, 'class_teacher', st.full_name, ra.id
      from places p
      join public.responsibility_assignments ra
        on ra.school_id = s and ra.code = 'class_teacher' and ra.section_id = p.section_id
       and ra.valid_from <= coalesce(p.valid_to, 'infinity'::date)
       and (ra.valid_to is null or ra.valid_to >= p.valid_from)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    union all
    select (r.shared_at at time zone 'Asia/Kolkata')::date, max(r.shared_at), 'remarks_shared',
           count(*)::text, null::uuid
      from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.shared_at is not null
     group by (r.shared_at at time zone 'Asia/Kolkata')::date
    union all
    select (n.noted_at at time zone 'Asia/Kolkata')::date, n.noted_at, 'note_on_record', n.writer_name, n.chain_id
      from public.record_notes n
     where n.school_id = s and n.student_id = p_student and n.replaces_id is null
  ) t
  where ok.yes
  order by t.happened_on desc, t.at desc nulls last, t.what;
$$;
revoke execute on function public.child_timeline(uuid, uuid) from public, anon;
grant execute on function public.child_timeline(uuid, uuid) to authenticated;
comment on function public.child_timeline(uuid, uuid) is
  'A child''s story by date, newest first, for staff whose details rule reaches the child: admitted (the Class) and left (the reason), each place in a Section and the day after it ended, each Class teacher of those places from the day they and the child overlapped, each day a parent-teacher meeting''s remarks were shared (how many), and each note on record (its writer, from when it was first written). Empty for anyone else.';
