-- Remarks: a teacher's word about a child for the family, written before a
-- parent-teacher meeting (PTM), shared by the child's Class teacher at the
-- meeting, and kept as it was once shared.
--
-- WHY THIS EXISTS. Rahat has no remarks yet (docs/build-plan.md, step 1,
-- section 4.1). The owner's rule (docs/school-architecture.md, "Remarks are
-- permanent once shared"): before sharing a remark can be changed or
-- deleted; once shared it is never edited, withdrawn or un-shared, and the
-- database enforces this. Parents see the teacher's name under a remark
-- (21 September 2026). The owner's answers of 30 October 2026 settled the
-- rest (the remarks plan, /mnt/project-files/step-1/remarks-plan.md):
--   - every teacher writes a remark about each child they teach, across all
--     their Sections, and the Class teacher writes her own Section's children
--     in more detail: one tick, "Write remarks about children", whose reach
--     follows responsibility (the children a teacher teaches or looks after;
--     every child for the Principal and Counsellor kinds);
--   - remarks are not sent to parents as they are written: parents review
--     them at the PTM, so the child's Class teacher shares her Section's
--     remarks once the meeting is done, and from then the parents read them;
--   - one open remark per writer, child and subject; the Class teacher's
--     remark about the child as a whole names no subject;
--   - before sharing, a remark is read by its writer and the child's Class
--     teacher; once shared, by whoever sees the child's details and the
--     school's admin;
--   - the writer's "About the child" panel reminds the teacher of the child
--     without colouring her view (the owner asked for that, and the plan's
--     answer to question 8 sets it): the child's published results in the
--     subjects she teaches the child, this session and earlier ones (every
--     subject only for staff who already see them, such as the Class
--     teacher), and the brothers' and sisters' names and Classes, which a
--     Teacher's own reach would not show.
-- CBSE's Holistic Progress Card has the teacher's term summary reach parents
-- at the end-of-term PTM; it leaves who writes and how many to the school.
-- Notes meant only for colleagues are the shared file on a child (memory,
-- step 3), never a remark. No AI writes a remark (the owner, 30 October).
--
-- WHAT IT DOES.
--   §1 The tick remarks.write, in the catalogue the database knows, in the
--      codes the screens ask for (for the person, a child and a Section), in
--      Rahat's default Principal, Teacher and Counsellor kinds, and in every
--      school's copy of those three kinds (the admin can take it off again).
--   §2 remarks: one row per remark, open until shared.
--   §3 The guard: a shared remark changes for nobody, the owner connection
--      included, and is never deleted.
--   §4 Writing: write_remark(), change_remark(), delete_remark() for the
--      writer; share_section_remarks() for the Section's Class teacher.
--   §5 Reading: the table rule; parent_child_remarks() for a confirmed
--      parent; remark_child_results() and remark_child_siblings() for the
--      writer's panel.
--
-- HINTS raised here: remark_not_staff, remark_out_of_reach, remark_body,
-- remark_subject, remark_exists, remark_not_yours, remark_shared,
-- remark_not_class_teacher.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table, new functions, and a
-- new tick no screen acts on: the deployed app asks can() only about codes it
-- knows. One thing reads differently until the new app is deployed: that
-- app's catalogue lacks the tick, so its Kinds screen shows the Principal,
-- Teacher and Counsellor kinds as changed from Rahat's default, and saving one
-- of them is refused as an unknown tick.

set lock_timeout = '10s';

-- ─── §1 the tick "Write remarks about children" ─────────────────────────────
-- The same list, in the same order, as lib/permissions/catalogue.ts; a test
-- keeps the two equal.

create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

create or replace function public.my_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

-- The codes that reach one child, or one Section, for the screens: whether a
-- child's page and "Your Class" offer "Write a remark".
create or replace function public.codes_for_child(s uuid, p_student uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.manage',
    'remarks.write'
  ]) with ordinality as t(c, ord)
  where exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
    and p_student in (select public.children_in_scope(c));
$$;
revoke execute on function public.codes_for_child(uuid, uuid) from public, anon;
grant execute on function public.codes_for_child(uuid, uuid) to authenticated;

create or replace function public.codes_for_section(s uuid, p_section uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.manage',
    'remarks.write'
  ]) with ordinality as t(c, ord)
  where exists (select 1 from public.sections sec where sec.id = p_section and sec.school_id = s)
    and p_section in (select public.sections_in_scope(c));
$$;
revoke execute on function public.codes_for_section(uuid, uuid) from public, anon;
grant execute on function public.codes_for_section(uuid, uuid) to authenticated;

-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal). Only the Principal, Teacher and Counsellor kinds change: each gains
-- remarks.write. Callable by no one: it runs from the schools trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up and manages staff. Sees every record, and changes no child''s.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'notices.send', 'documents.capture', 'tasks.review'],
     'school', false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: finds any child and, when fees are built, keeps the fee ledger.',
     array['fees.manage'],
     'school', false),
    (s, 'medical', 'custom', 'Medical',
     'Nurse and doctor: finds any child, and sees and records every child''s health information.',
     array['health.manage'],
     'school', false),
    (s, 'library_lab', 'custom', 'Library and laboratory',
     'Librarian and laboratory staff: finds any child and, when built, keeps the library.',
     array['library.manage'],
     'school', false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

-- Every school's copy of the three kinds gains the tick, whatever else its
-- admin changed: a new ability goes where Rahat's defaults put it, and the
-- admin can take it off on the Kinds screen.
update public.staff_kinds k
   set codes = k.codes || array['remarks.write']
 where k.built_in_key in ('principal', 'teacher', 'counselor')
   and not ('remarks.write' = any(k.codes));


-- ─── §2 remarks: one row per remark, open until shared ──────────────────────

create table public.remarks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The writer: their staff row at the school, their sign-in, and their name
  -- as the family saw it on the day it was shared.
  writer_staff_id uuid,
  writer_user_id uuid references auth.users(id) on delete set null,
  writer_name text not null,
  -- The screen's own key for this remark, so a repeated Save writes one.
  request_key uuid not null,
  -- The subject the writer teaches the child, or none: the Class teacher's
  -- remark about the child as a whole names no subject.
  subject_id uuid,
  body text not null,
  written_at timestamptz not null default now(),
  changed_at timestamptz,
  -- Empty until the child's Class teacher shares the PTM's remarks; set once,
  -- by share_section_remarks(), with who shared them, and never again.
  shared_at timestamptz,
  shared_by uuid references auth.users(id) on delete set null,
  unique (id, school_id),
  unique (school_id, request_key),
  -- A child is never deleted once anything holds their records (#146), and a
  -- subject that a remark names is kept too.
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (writer_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (writer_staff_id),
  foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete restrict,
  constraint remarks_body_check check (char_length(body) between 1 and 2000 and body = btrim(body)),
  constraint remarks_writer_name_check check (char_length(writer_name) between 1 and 200),
  constraint remarks_changed_check check (changed_at is null or changed_at >= written_at),
  constraint remarks_shared_check check (shared_at is null or shared_at >= written_at),
  constraint remarks_shared_by_check check (shared_at is not null or shared_by is null)
);

comment on table public.remarks is
  'One remark about one child, a teacher''s word for the family (docs/school-architecture.md, "Remarks are permanent once shared"): open, read by its writer and the child''s Class teacher and changed only by its writer, until the Class teacher shares the parent-teacher meeting''s remarks (share_section_remarks()); then kept as it was, never edited, withdrawn or deleted, and read by whoever sees the child''s details. Parents read it through parent_child_remarks(). Written only through the functions of migration 20261030130000.';

alter table public.remarks enable row level security;
create index remarks_student_idx on public.remarks (student_id, school_id);
create index remarks_writer_staff_idx on public.remarks (writer_staff_id, school_id);
create index remarks_writer_user_idx on public.remarks (writer_user_id);
create index remarks_shared_by_idx on public.remarks (shared_by);
create index remarks_subject_idx on public.remarks (subject_id, school_id);
create index remarks_school_shared_idx on public.remarks (school_id, shared_at desc);
-- One open remark per writer, child and subject: a teacher changes her remark
-- rather than adding a second before the meeting.
create unique index remarks_one_open_idx on public.remarks
  (school_id, student_id, writer_staff_id, coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where shared_at is null;

-- ─── §3 the guard ───────────────────────────────────────────────────────────
-- Who a remark is about, who wrote it, its subject and when it was written
-- never change. An open remark changes its words, and is shared once; a
-- shared remark changes for nobody and is never deleted. A reference to a
-- person may still be emptied, as a foreign key does when the row it names is
-- deleted.

create or replace function public.remarks_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['writer_staff_id', 'writer_user_id', 'shared_by'];
  v_open text[] := array['body', 'changed_at', 'writer_name', 'shared_at'];
begin
  if tg_op = 'DELETE' then
    if old.shared_at is not null then
      raise exception 'a shared remark is kept as it was (remark %)', old.id
        using errcode = 'check_violation', hint = 'remark_shared';
    end if;
    return old;
  end if;
  -- A reference only empties, except who shared, set as the remark is shared.
  if exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
         and not (e.key = 'shared_by' and old.shared_at is null)
     ) then
    raise exception 'a remark keeps its writer (remark %)', old.id
      using errcode = 'check_violation', hint = 'remark_not_yours';
  end if;
  if old.shared_at is not null
     and (to_jsonb(new) - v_refs) is distinct from (to_jsonb(old) - v_refs) then
    raise exception 'a shared remark is kept as it was (remark %)', old.id
      using errcode = 'check_violation', hint = 'remark_shared';
  end if;
  if (to_jsonb(new) - v_refs - v_open) is distinct from (to_jsonb(old) - v_refs - v_open) then
    raise exception 'a remark is about one child, by one writer, written once (remark %)', old.id
      using errcode = 'check_violation', hint = 'remark_not_yours';
  end if;
  return new;
end;
$$;
revoke execute on function public.remarks_guard() from public, anon, authenticated, service_role;
create trigger remarks_guard before update or delete on public.remarks
  for each row execute function public.remarks_guard();

-- ─── §4 writing ─────────────────────────────────────────────────────────────

-- The checks a remark's words and subject pass, on write and on change.
-- p_subject must be a subject of a teaching group the caller teaches today
-- and the child studies in today. Callable by no one but the functions below.
create or replace function public.remark_checks(s uuid, p_student uuid, p_subject uuid, p_body text)
returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if public.my_staff_id(s) is null then
    raise exception 'only staff of this school write remarks'
      using errcode = 'insufficient_privilege', hint = 'remark_not_staff';
  end if;
  if not exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
     or not (p_student in (select public.children_in_scope('remarks.write'))) then
    raise exception 'this child is not one you write remarks about'
      using errcode = 'insufficient_privilege', hint = 'remark_out_of_reach';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'a remark has between 1 and 2000 characters'
      using errcode = 'check_violation', hint = 'remark_body';
  end if;
  if p_subject is not null and not exists (
    select 1
    from public.subject_enrollments se
    join public.teaching_groups g on g.id = se.teaching_group_id and g.school_id = se.school_id
    where se.school_id = s
      and se.student_id = p_student
      and g.subject_id = p_subject
      and se.teaching_group_id in (select public.groups_i_teach())
      and se.status = 'active'
      and se.valid_from <= v_today
      and (se.valid_to is null or se.valid_to >= v_today)
  ) then
    raise exception 'a remark names only a subject you teach this child'
      using errcode = 'check_violation', hint = 'remark_subject';
  end if;
end;
$$;
revoke execute on function public.remark_checks(uuid, uuid, uuid, text) from public, anon, authenticated, service_role;

-- A remark, written by a member of staff whose tick reaches the child, for
-- the child's next PTM. Saving again with the same key returns the same
-- remark; a second open remark on the same child and subject is refused, so
-- the screen offers the first one to change.
create or replace function public.write_remark(
  s uuid, p_key uuid, p_student uuid, p_subject uuid, p_body text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_staff public.staff%rowtype;
begin
  select r.id into v_id from public.remarks r
   where r.school_id = s and r.request_key = p_key and r.writer_user_id = (select auth.uid());
  if v_id is not null then
    return v_id;
  end if;
  perform public.remark_checks(s, p_student, p_subject, p_body);
  select * into v_staff from public.staff st where st.id = public.my_staff_id(s);
  if exists (
    select 1 from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.writer_staff_id = v_staff.id
       and r.subject_id is not distinct from p_subject and r.shared_at is null
  ) then
    raise exception 'you have already written this remark; change it instead'
      using errcode = 'unique_violation', hint = 'remark_exists';
  end if;
  insert into public.remarks (school_id, student_id, writer_staff_id, writer_user_id, writer_name, request_key,
                              subject_id, body)
  values (s, p_student, v_staff.id, (select auth.uid()), v_staff.full_name, p_key, p_subject, btrim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.write_remark(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.write_remark(uuid, uuid, uuid, uuid, text) to authenticated;
comment on function public.write_remark(uuid, uuid, uuid, uuid, text) is
  'A remark about one child for the next parent-teacher meeting, by a member of staff whose remarks.write reaches the child: 1 to 2000 characters and an optional subject the writer teaches the child (none for a remark about the child as a whole). One open remark per writer, child and subject. The same key returns the same remark.';

-- The writer's own open remark, while they are still staff of the school.
create or replace function public.remark_open_for_writer(p_remark uuid) returns public.remarks
language plpgsql security definer set search_path = '' as $$
declare
  v public.remarks%rowtype;
begin
  select * into v from public.remarks r where r.id = p_remark for update;
  if v.id is null or v.writer_user_id is distinct from (select auth.uid())
     or public.my_staff_id(v.school_id) is null then
    raise exception 'this is not a remark you wrote'
      using errcode = 'insufficient_privilege', hint = 'remark_not_yours';
  end if;
  if v.shared_at is not null then
    raise exception 'a shared remark is kept as it was (remark %)', v.id
      using errcode = 'check_violation', hint = 'remark_shared';
  end if;
  return v;
end;
$$;
revoke execute on function public.remark_open_for_writer(uuid) from public, anon, authenticated, service_role;

create or replace function public.change_remark(p_remark uuid, p_body text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.remarks%rowtype := public.remark_open_for_writer(p_remark);
begin
  perform public.remark_checks(v.school_id, v.student_id, v.subject_id, p_body);
  update public.remarks
     set body = btrim(p_body),
         changed_at = now(),
         writer_name = coalesce((select st.full_name from public.staff st where st.id = public.my_staff_id(v.school_id)),
                                v.writer_name)
   where id = v.id;
end;
$$;
revoke execute on function public.change_remark(uuid, text) from public, anon;
grant execute on function public.change_remark(uuid, text) to authenticated;
comment on function public.change_remark(uuid, text) is
  'The writer changes the words of their own remark before it is shared, with the checks write_remark() makes. A shared remark is refused.';

create or replace function public.delete_remark(p_remark uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.remarks%rowtype := public.remark_open_for_writer(p_remark);
begin
  delete from public.remarks where id = v.id;
end;
$$;
revoke execute on function public.delete_remark(uuid) from public, anon;
grant execute on function public.delete_remark(uuid) to authenticated;
comment on function public.delete_remark(uuid) is
  'The writer deletes their own remark before it is shared. A shared remark is refused: it is never deleted.';

-- After the PTM, the Class teacher of a Section shares every open remark
-- about the children placed in it today, by every writer. From then on those
-- remarks change for nobody, and the parents read them. Returns how many were
-- shared; sharing again with nothing open returns 0.
create or replace function public.share_section_remarks(p_section uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_count integer;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.my_responsibilities() r
     where r.school_id = v_school and r.code = 'class_teacher' and r.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section shares its remarks'
      using errcode = 'insufficient_privilege', hint = 'remark_not_class_teacher';
  end if;
  with shared as (
    update public.remarks r
       set shared_at = now(),
           shared_by = (select auth.uid()),
           writer_name = coalesce((select st.full_name from public.staff st
                                    where st.id = r.writer_staff_id and st.school_id = r.school_id),
                                  r.writer_name)
     where r.school_id = v_school
       and r.shared_at is null
       and r.student_id in (
         select e.student_id from public.enrollments e
          where e.school_id = v_school and e.section_id = p_section
            and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)
       )
    returning r.id
  )
  select count(*) into v_count from shared;
  if v_count > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, public.my_staff_id(v_school), 'section', p_section, 'remarks.shared',
            jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.share_section_remarks(uuid) from public, anon;
grant execute on function public.share_section_remarks(uuid) to authenticated;
comment on function public.share_section_remarks(uuid) is
  'The Class teacher of a Section, after the parent-teacher meeting, shares every open remark about the children placed in it today, by every writer; they are then kept as they were and the parents read them. Records remarks.shared in the ledger. Returns how many were shared.';

-- ─── §5 reading ─────────────────────────────────────────────────────────────

-- Staff: the writer reads their own remarks while still staff of the school,
-- and the child's Class teacher reads every remark about the children of her
-- Section, open or shared; a shared remark is read by whoever the details
-- rule reaches the child for, and by the school's admin. Nobody writes the
-- table directly.
revoke all on public.remarks from anon, authenticated, service_role;
grant select on public.remarks to authenticated;

create policy remarks_read on public.remarks for select to authenticated
  using (
    writer_staff_id = public.my_staff_id(school_id)
    or student_id in (select public.children_i_class_teach())
    or (shared_at is not null and (
      school_id in (select public.schools_i_admin())
      or student_id in (select public.children_in_scope('pupils.details'))
    ))
  );

-- A confirmed parent: the remarks shared about their child, newest meeting
-- first, the Class teacher's remark about the child as a whole before the
-- subjects, each with its writer's name.
create or replace function public.parent_child_remarks(stu uuid)
returns table (
  remark_id uuid,
  written_by text,
  subject text,
  body text,
  shared_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.writer_name, sub.name, r.body, r.shared_at
  from public.remarks r
  left join public.subjects sub on sub.id = r.subject_id and sub.school_id = r.school_id
  where r.student_id = stu
    and r.shared_at is not null
    and public.is_guardian_of(r.school_id, stu)
  order by r.shared_at desc, sub.name nulls first, r.writer_name, r.id;
$$;
revoke execute on function public.parent_child_remarks(uuid) from public, anon;
grant execute on function public.parent_child_remarks(uuid) to authenticated;
comment on function public.parent_child_remarks(uuid) is
  'A confirmed parent''s view of the remarks shared about one child after each parent-teacher meeting: never an open one; the writer''s name as it was when shared, and the subject.';

-- The writer's "About the child" panel (the owner, 30 October 2026): facts
-- that remind the teacher of the child without colouring her view of them.
-- For a member of staff whose remarks.write reaches the child: the child's
-- published results in the subjects they teach the child today, in this
-- session and earlier ones, so a remark can say how the child has grown; in
-- every subject only for staff who already see the child's published
-- results (the child's Class teacher, who writes about the child as a
-- whole, and the principal). A subject teacher never sees another
-- subject's marks beside her remark, so a weak mark there cannot colour
-- it. Nothing here compares the child with classmates.
create or replace function public.remark_child_results(p_student uuid)
returns table (
  test_id uuid,
  test_name text,
  subject text,
  conducted_on date,
  max_marks numeric,
  obtained_marks numeric,
  status text,
  session_name text,
  term_name text
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, sub.name, a.conducted_on, a.max_marks, mk.obtained_marks, mk.status,
         ses.name, t.name
  from public.marks mk
  join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
  join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
  join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
  join public.academic_sessions ses on ses.id = a.session_id and ses.school_id = a.school_id
  left join public.session_terms t on t.id = a.term_id and t.school_id = a.school_id
  where mk.student_id = p_student
    and p_student in (select public.children_in_scope('remarks.write'))
    and a.published_at is not null
    and a.archived_at is null
    and (
      p_student in (select public.children_in_scope('marks.see_published'))
      or g.subject_id in (
        select tg.subject_id
        from public.subject_enrollments se
        join public.teaching_groups tg on tg.id = se.teaching_group_id and tg.school_id = se.school_id
        where se.school_id = mk.school_id
          and se.student_id = p_student
          and se.teaching_group_id in (select public.groups_i_teach())
          and se.status = 'active'
          and se.valid_from <= (now() at time zone 'Asia/Kolkata')::date
          and (se.valid_to is null or se.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
      )
    )
  order by ses.starts_on desc nulls last, a.conducted_on desc nulls last, sub.name, a.name;
$$;
revoke execute on function public.remark_child_results(uuid) from public, anon;
grant execute on function public.remark_child_results(uuid) to authenticated;
comment on function public.remark_child_results(uuid) is
  'For the writer of a remark (remarks.write reaches the child): the child''s published results, in every session, in the subjects the writer teaches the child today, or in every subject for staff who already see the child''s published results; for the "About the child" panel.';

create or replace function public.remark_child_siblings(p_student uuid)
returns table (
  full_name text,
  class_label text
)
language sql stable security definer set search_path = '' as $$
  select distinct sib.full_name, cur.label
  from public.student_guardians mine
  join public.student_guardians sg
    on sg.guardian_id = mine.guardian_id and sg.school_id = mine.school_id
   and sg.student_id <> mine.student_id and sg.denied_at is null
  join public.students sib on sib.id = sg.student_id and sib.school_id = sg.school_id
  join public.schools sch on sch.id = sib.school_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = sib.id and e.school_id = sib.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  where mine.student_id = p_student
    and mine.denied_at is null
    and sib.archived_at is null
    and p_student in (select public.children_in_scope('remarks.write'))
  order by sib.full_name;
$$;
revoke execute on function public.remark_child_siblings(uuid) from public, anon;
grant execute on function public.remark_child_siblings(uuid) to authenticated;
comment on function public.remark_child_siblings(uuid) is
  'For the writer of a remark (remarks.write reaches the child): the other children of the school who share a parent with the child, by name and current Class, for the "About the child" panel. Nothing else about them.';
