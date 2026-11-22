-- Children's leave: a parent tells the school that their child will be away,
-- ahead of the day or on the day itself, and nobody approves it (group 2's
-- leave flow; the owner's decision 6 of 17 November 2026;
-- docs/children-leave.md).
--
-- WHY THIS EXISTS. Sunita Mehta knows on Thursday evening that Aarav will be
-- at his cousin's wedding from the 20th to the 22nd. Until now the only thing
-- Rahat let her do was wait: on the 20th the register marked Aarav absent,
-- she got "Aarav was marked absent today", and only then could she tell his
-- Class teacher why. With this she says so ahead: the school holds "Aarav
-- will be away 20 to 22 November (family matter)", his Class teacher reads
-- it, and on each of those days the register can offer "Approved leave" for
-- him before anyone marks him absent. The owner's words: "the parents should
-- be able to inform the school about a leave through the Rahat app, or even
-- let the school know on the same day as the leave." Parents inform, the
-- same day is allowed, and nobody approves.
--
-- WHAT IT DOES.
--   §1 student_leaves: one leave of one child. Its first and last day, a
--      reason from the absence notes' list (unwell, family, travelling,
--      other) and up to 500 characters of the teller's own words; who told
--      the school and when; the reason when it came later, and who gave it;
--      and, when it is taken back, when and by whom. Nothing is ever deleted.
--   §2 Who reads and who records. schools_i_read_child_leaves() and
--      children_i_read_leave_of() are the table's read rule;
--      child_leave_i_record() says whether the signed-in member of staff may
--      record a leave a parent phoned in, or take one back, for a child.
--   §3 tell_child_leave(), give_child_leave_reason() and
--      withdraw_child_leave(), the only ways in. Each writes to the events
--      ledger.
--   §4 parent_child_leaves(), a parent's read of their own child's leaves;
--      section_children_on_leave(), which gives whoever opens a Section's
--      register the children on leave that day and nothing else about them;
--      and my_tests_children_on_leave(), which tells a teacher which children
--      of their groups are on leave on the day of a test, and why.
--
-- THE RULES.
--   Tell: a parent linked to the child (the confirmation gate,
--     is_guardian_of()), or the child's Class teacher, the office or the admin
--     recording a leave a parent phoned in, so every leave lives in one place.
--     From today on, inside one school year the school has set up, never on
--     top of another leave of that child, and only for days the child is at
--     the school; Rahat sets no limit of its own on how far ahead or how long
--     (the owner, 22 November 2026: a school is strict about a child's
--     attendance only through its Classes' attendance rules, which come
--     later). A leave told ahead of its first day needs its reason; one told
--     on its first day may be told first and its reason given later, by
--     either side (the owner, 22 November 2026: "they can even take the leave
--     the same day and give the reason later", and "if they are informing
--     before hand, they need to give a reason"). "Other" needs the teller's
--     words.
--   Take back: the child's parents, the child's Class teacher, the office or
--     the admin, whoever told it. Before its first day the whole leave is
--     taken back. Once it has begun, only the days still to come: the child
--     is back from a day, today at the earliest, and the days already gone
--     stay as they were told.
--   Nothing here touches the register: a mark is made and changed only by
--     whoever takes that register.
--
-- WHO SEES WHAT. A leave, with its reason and words: the child's parents
-- (through parent_child_leaves(), never the words a member of staff wrote
-- when recording one); the child's Class teacher today; the principal, and
-- someone in charge of the child's Class in the principal's place; the office
-- and the admin. Whoever may open a Section's register on a day (the rule of
-- attendance_read) learns from section_children_on_leave() which of its
-- children are on leave that day, up to today, and nothing more. A teacher
-- of a teaching group reads, for each test of that group with a day, the
-- leaves of its children that fall on that day, with the reason and the
-- teller's words (the owner, 22 November 2026: the test's teacher reads the
-- parent's words and a summary). No other family reads any of it, and nobody
-- at another school.
--
-- HINTS raised here, put into words by the screens: child_leave_not_yours,
-- child_leave_key, child_leave_child, child_leave_when, child_leave_year,
-- child_leave_reason, child_leave_note, child_leave_say_why,
-- child_leave_not_at_school, child_leave_overlap, child_leave_unknown,
-- child_leave_over, child_leave_back_on, child_leave_reason_given,
-- child_leave_taken_back.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table that app never reads and
-- ten new functions it never calls. Nothing existing is changed or taken
-- away.
--
-- REVERSE: supabase/reverse/20261122060000_children_leave.sql.

set lock_timeout = '10s';

-- ─── §1 one leave of one child ──────────────────────────────────────────────

create table public.student_leaves (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  starts_on date not null,
  -- The last day away. When the child came back sooner, the last day the
  -- child was in fact away; the day first told is kept in ends_on_was.
  ends_on date not null,
  -- The absence notes' list (lib/requests/absence.ts): unwell, family,
  -- travelling, other. Empty only for a leave told on its own first day,
  -- until either side gives the reason (give_child_leave_reason()).
  reason text,
  -- The teller's own words. Needed for "other" told with the leave.
  note text,
  -- family: a parent told the school. school: the Class teacher, the office
  -- or the admin recorded what a parent said by phone or in person.
  source text not null,
  -- Who told it: their sign-in, their guardian or staff row, and their name
  -- as it stood that day, so the line "told by Sunita Mehta" outlives a
  -- changed name or a removed row.
  told_by_user_id uuid references auth.users(id) on delete set null,
  told_by_guardian_id uuid,
  told_by_staff_id uuid,
  told_by_name text not null,
  told_at timestamptz not null default now(),
  -- The whole leave was taken back, before it began or on its first day.
  withdrawn_at timestamptz,
  -- The child came back sooner: the last day as first told, and when the
  -- school was told so.
  ends_on_was date,
  shortened_at timestamptz,
  -- Who last took it back or said the child was back, as for the telling.
  taken_back_source text,
  taken_back_by_user_id uuid references auth.users(id) on delete set null,
  taken_back_by_name text,
  -- The reason given after the telling, once: when, by which side and by
  -- whom, as for the telling, and the words given with it (needed for
  -- "other").
  reason_given_at timestamptz,
  reason_given_source text,
  reason_given_by_user_id uuid references auth.users(id) on delete set null,
  reason_given_by_name text,
  reason_note text,
  -- The form's own id for one press: a second press finds this row.
  request_key uuid not null,
  unique (id, school_id),
  unique (school_id, request_key),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (told_by_guardian_id, school_id)
    references public.guardians (id, school_id) on delete set null (told_by_guardian_id),
  foreign key (told_by_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (told_by_staff_id),
  constraint student_leaves_dates_check check (ends_on >= starts_on),
  constraint student_leaves_reason_check check (
    reason is null or reason in ('unwell', 'family', 'travelling', 'other')
  ),
  -- Told ahead of its first day, a leave carries its reason from the start.
  constraint student_leaves_reason_ahead_check check (
    reason is not null or starts_on <= (told_at at time zone 'Asia/Kolkata')::date
  ),
  constraint student_leaves_note_check check (
    note is null or (note = btrim(note) and char_length(note) between 1 and 500)
  ),
  constraint student_leaves_reason_note_check check (
    reason_note is null or (reason_note = btrim(reason_note) and char_length(reason_note) between 1 and 500)
  ),
  constraint student_leaves_other_check check (
    reason is distinct from 'other'
    or (reason_given_at is null and note is not null)
    or (reason_given_at is not null and reason_note is not null)
  ),
  constraint student_leaves_reason_given_check check (
    (reason_given_at is null) = (reason_given_source is null)
    and (reason_given_at is null) = (reason_given_by_name is null)
    and (reason_given_at is null or reason is not null)
    and (reason_given_at is not null or (reason_note is null and reason_given_by_user_id is null))
    and (reason_given_source is null or reason_given_source in ('family', 'school'))
    and (reason_given_by_name is null
         or (reason_given_by_name = btrim(reason_given_by_name) and char_length(reason_given_by_name) between 1 and 200))
  ),
  constraint student_leaves_source_check check (source in ('family', 'school')),
  constraint student_leaves_teller_check check (
    (source = 'family' and told_by_staff_id is null)
    or (source = 'school' and told_by_guardian_id is null)
  ),
  constraint student_leaves_name_check check (
    told_by_name = btrim(told_by_name) and char_length(told_by_name) between 1 and 200
  ),
  constraint student_leaves_shortened_check check (
    (shortened_at is null) = (ends_on_was is null)
    and (ends_on_was is null or ends_on_was > ends_on)
  ),
  constraint student_leaves_taken_back_check check (
    (taken_back_source is null) = (withdrawn_at is null and shortened_at is null)
    and (taken_back_source is null or taken_back_source in ('family', 'school'))
    and (taken_back_source is null) = (taken_back_by_name is null)
    and (taken_back_source is not null or taken_back_by_user_id is null)
    and (taken_back_by_name is null
         or (taken_back_by_name = btrim(taken_back_by_name) and char_length(taken_back_by_name) between 1 and 200))
  )
);
comment on table public.student_leaves is
  'One leave of one child, told to the school ahead of the day or on it (docs/children-leave.md; the owner, 17 November 2026): parents inform and nobody approves. Told by a parent, or recorded by the child''s Class teacher, the office or the admin for a parent who phoned. Read by the child''s Class teacher, the principal (or whoever is in charge of the child''s Class), the office and the admin; a parent reads their own child''s through parent_child_leaves(); whoever opens a Section''s register learns only which children are on leave that day, through section_children_on_leave(). A teacher reads the leaves of their groups'' children that fall on a test''s day through my_tests_children_on_leave(). Written only through tell_child_leave(), give_child_leave_reason() and withdraw_child_leave(). Nothing is deleted.';

alter table public.student_leaves enable row level security;
create index student_leaves_student_idx on public.student_leaves (student_id, starts_on);
create index student_leaves_school_idx on public.student_leaves (school_id, starts_on);
create index student_leaves_guardian_idx on public.student_leaves (told_by_guardian_id, school_id);
create index student_leaves_staff_idx on public.student_leaves (told_by_staff_id, school_id);
create index student_leaves_told_by_user_idx on public.student_leaves (told_by_user_id);
create index student_leaves_taken_back_by_user_idx on public.student_leaves (taken_back_by_user_id);
create index student_leaves_reason_given_by_user_idx on public.student_leaves (reason_given_by_user_id);

-- ─── §2 who reads, and who records ──────────────────────────────────────────

-- The schools in which the signed-in person reads every child's leave today:
-- the admin, the principal (not someone in charge of only some Classes) and
-- whoever is in the Office department. A helper, so the table's rule asks
-- once for a request and not once for each row.
create or replace function public.schools_i_read_child_leaves() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.schools_i_admin()
  union
  select public.schools_i_principal()
  union
  select me.school_id
  from public.my_staffing() me
  where me.staff_id in (select public.request_office_today(me.school_id));
$$;
revoke execute on function public.schools_i_read_child_leaves() from public, anon;
grant execute on function public.schools_i_read_child_leaves() to authenticated;
comment on function public.schools_i_read_child_leaves() is
  'The schools in which the signed-in person reads every child''s leave today: as the admin, as the principal (not an in-charge of only some Classes), or in the Office department (docs/children-leave.md).';

-- The children whose leave the signed-in person reads today without reading
-- the whole school's: those placed in the Section they are Class teacher of,
-- and, for someone on the Principal kind in charge of some Classes, those
-- placed in those Classes (the access rule, 3 October 2026: an in-charge sees
-- what the principal sees, for those Classes only).
create or replace function public.children_i_read_leave_of() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.children_i_class_teach()
  union
  select e.student_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id and st.role = 'principal'
  join public.my_responsibilities() r
    on r.school_id = me.school_id and r.code = 'in_charge' and r.class_level_ids is not null
  join public.sections sec
    on sec.school_id = me.school_id and sec.class_level_id = any(r.class_level_ids)
  join public.enrollments e on e.section_id = sec.id and e.school_id = sec.school_id
  where e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.children_i_read_leave_of() from public, anon;
grant execute on function public.children_i_read_leave_of() to authenticated;
comment on function public.children_i_read_leave_of() is
  'The children whose leave the signed-in person reads today as their Class teacher, or as the principal''s in-charge of their Class (docs/children-leave.md).';

revoke all on public.student_leaves from anon, authenticated, service_role;
grant select on public.student_leaves to authenticated;
create policy student_leaves_staff_read on public.student_leaves for select to authenticated
  using (
    school_id in (select public.schools_i_read_child_leaves())
    or student_id in (select public.children_i_read_leave_of())
  );

-- Whether the signed-in member of staff may record a leave a parent phoned
-- in for this child, or take one of the child's leaves back: the child's
-- Class teacher today, the office, or the admin, who may do anything inside
-- the school (the owner, 21 November 2026). The screens ask it before
-- offering the button; the functions below ask it again.
create or replace function public.child_leave_i_record(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
     and (
       public.is_admin(s)
       or coalesce(public.my_staff_id(s) in (select public.request_office_today(s)), false)
       or p_student in (select public.children_i_class_teach())
     );
$$;
revoke execute on function public.child_leave_i_record(uuid, uuid) from public, anon;
grant execute on function public.child_leave_i_record(uuid, uuid) to authenticated;
comment on function public.child_leave_i_record(uuid, uuid) is
  'Whether the signed-in member of staff may record a leave for this child, or take one back: the child''s Class teacher today, the office or the admin (docs/children-leave.md).';

-- ─── §3 telling the school, and taking it back ──────────────────────────────

-- The signed-in person's side of a child's leave and the name it is kept
-- under: 'family' with their guardian row when they are the child's parent
-- (the confirmation gate), 'school' with their staff row when they may record
-- one, and no row for anybody else. Called only by the three functions below.
create or replace function public.child_leave_teller(s uuid, p_student uuid)
returns table (source text, guardian_id uuid, staff_id uuid, name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_guardian_of(s, p_student) then
    return query
      select 'family'::text, g.id, null::uuid,
             coalesce(nullif(btrim(left(btrim(g.full_name), 200)), ''), 'A parent')
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
      where g.user_id = (select auth.uid())
        and sg.school_id = s and sg.student_id = p_student
        and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
        and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      order by g.created_at, g.id
      limit 1;
  elsif public.child_leave_i_record(s, p_student) then
    return query
      select 'school'::text, null::uuid, st.id,
             coalesce(nullif(btrim(left(btrim(st.full_name), 200)), ''), 'A member of staff')
      from public.staff st
      where st.id = public.my_staff_id(s) and st.school_id = s;
  end if;
end;
$$;
revoke execute on function public.child_leave_teller(uuid, uuid) from public, anon, authenticated, service_role;

-- Tells the school a child will be away, or records it for a parent who
-- phoned. A leave told ahead of its first day needs its reason; one starting
-- today may come without it. A second press with the same key returns the
-- same leave.
create or replace function public.tell_child_leave(
  p_school uuid,
  p_student uuid,
  p_starts date,
  p_ends date,
  p_reason text,
  p_note text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reason text := nullif(btrim(p_reason), '');
  v_note text := nullif(btrim(p_note), '');
  v_who record;
  v_id uuid;
  v_of uuid;
begin
  select t.* into v_who from public.child_leave_teller(p_school, p_student) t;
  if not found then
    raise exception 'only the child''s parents, Class teacher, the office or the admin tell the school of a leave'
      using errcode = 'insufficient_privilege', hint = 'child_leave_not_yours';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'child_leave_key';
  end if;
  select l.id, l.student_id into v_id, v_of from public.student_leaves l
  where l.school_id = p_school and l.request_key = p_key;
  if found then
    if v_of <> p_student then
      raise exception 'that key belongs to another child''s leave'
        using errcode = 'check_violation', hint = 'child_leave_key';
    end if;
    return v_id;
  end if;

  if not exists (
    select 1 from public.students stu
    where stu.id = p_student and stu.school_id = p_school and stu.archived_at is null
  ) then
    raise exception 'not a child of this school'
      using errcode = 'check_violation', hint = 'child_leave_child';
  end if;
  if p_starts is null or p_ends is null or p_ends < p_starts or p_starts < v_today then
    raise exception 'a leave starts today or later, and ends on or after its first day'
      using errcode = 'check_violation', hint = 'child_leave_when';
  end if;
  -- Attendance is counted by the school year, so a leave sits inside one the
  -- school has set up; Rahat sets no limit of its own on how far ahead or how
  -- long (the owner, 22 November 2026).
  if not exists (
    select 1 from public.academic_sessions ses
    where ses.school_id = p_school and ses.archived_at is null
      and ses.starts_on <= p_starts and ses.ends_on >= p_ends
  ) then
    raise exception 'a leave falls inside one school year the school has set up'
      using errcode = 'check_violation', hint = 'child_leave_year';
  end if;
  if (v_reason is null and p_starts > v_today)
     or v_reason not in ('unwell', 'family', 'travelling', 'other') then
    raise exception 'one of the reasons; only a leave starting today may give it later'
      using errcode = 'check_violation', hint = 'child_leave_reason';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'a note is at most 500 characters'
      using errcode = 'check_violation', hint = 'child_leave_note';
  end if;
  if v_reason = 'other' and v_note is null then
    raise exception 'say why, in a few words'
      using errcode = 'check_violation', hint = 'child_leave_say_why';
  end if;
  -- The child is at the school on every one of those days: admitted by the
  -- first, and not leaving before the last.
  if not exists (
    select 1 from public.student_admissions a
    where a.student_id = p_student and a.school_id = p_school
      and a.entered_in_error_at is null
      and a.admitted_on <= p_starts and (a.left_on is null or a.left_on >= p_ends)
  ) then
    raise exception 'the child is not at the school on all of those days'
      using errcode = 'check_violation', hint = 'child_leave_not_at_school';
  end if;

  -- Two tellings at once for one child wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.students stu where stu.id = p_student for no key update;
  select l.id into v_id from public.student_leaves l
  where l.school_id = p_school and l.request_key = p_key and l.student_id = p_student;
  if found then
    return v_id;
  end if;
  if exists (
    select 1 from public.student_leaves l
    where l.student_id = p_student and l.school_id = p_school and l.withdrawn_at is null
      and daterange(l.starts_on, l.ends_on, '[]') && daterange(p_starts, p_ends, '[]')
  ) then
    raise exception 'the school already holds a leave for some of those days'
      using errcode = 'check_violation', hint = 'child_leave_overlap';
  end if;

  insert into public.student_leaves
    (school_id, student_id, starts_on, ends_on, reason, note, source,
     told_by_user_id, told_by_guardian_id, told_by_staff_id, told_by_name, request_key)
  values
    (p_school, p_student, p_starts, p_ends, v_reason, v_note, v_who.source,
     (select auth.uid()), v_who.guardian_id, v_who.staff_id, v_who.name, p_key)
  returning id into v_id;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, v_who.staff_id, 'student_leave', v_id, 'student_leave.told',
          jsonb_build_object('source', v_who.source, 'student_id', p_student, 'guardian_id', v_who.guardian_id,
                             'starts_on', p_starts, 'ends_on', p_ends, 'reason', v_reason));
  return v_id;
end;
$$;
revoke execute on function public.tell_child_leave(uuid, uuid, date, date, text, text, uuid) from public, anon;
grant execute on function public.tell_child_leave(uuid, uuid, date, date, text, text, uuid) to authenticated;
comment on function public.tell_child_leave(uuid, uuid, date, date, text, text, uuid) is
  'Tells the school a child will be away: a parent of the child, or the child''s Class teacher, the office or the admin recording what a parent said. From today on, inside one school year the school has set up, never on top of another leave of the child; a leave told ahead needs its reason, one starting today may give it later (the owner, 22 November 2026). Nobody approves it. A second press with the same key returns the same leave; recorded in the ledger (the owner, 17 November 2026).';

-- Gives the reason of a leave told on its first day without one: the child's
-- parents, or the child's Class teacher, the office or the admin for a parent
-- who phoned, whichever side told it. Once: a second press with the same
-- reason and words changes nothing, and a different one is refused. A leave
-- taken back whole needs no reason; one that is over may still get it.
create or replace function public.give_child_leave_reason(p_leave uuid, p_reason text, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
  v_note text := nullif(btrim(p_note), '');
  v_school uuid;
  v_student uuid;
  v_l record;
  v_who record;
begin
  -- One answer for a leave that is not there and one that is not theirs.
  select l.school_id, l.student_id into v_school, v_student
  from public.student_leaves l where l.id = p_leave;
  if not found then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'child_leave_unknown';
  end if;
  select t.* into v_who from public.child_leave_teller(v_school, v_student) t;
  if not found then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'child_leave_unknown';
  end if;
  if v_reason is null or v_reason not in ('unwell', 'family', 'travelling', 'other') then
    raise exception 'not one of the reasons'
      using errcode = 'check_violation', hint = 'child_leave_reason';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'a note is at most 500 characters'
      using errcode = 'check_violation', hint = 'child_leave_note';
  end if;
  if v_reason = 'other' and v_note is null then
    raise exception 'say why, in a few words'
      using errcode = 'check_violation', hint = 'child_leave_say_why';
  end if;

  select l.* into v_l from public.student_leaves l where l.id = p_leave for update;
  if v_l.reason is not null then
    if v_l.reason_given_at is not null and v_l.reason = v_reason
       and v_l.reason_note is not distinct from v_note then
      return;
    end if;
    raise exception 'the school already has the reason for this leave'
      using errcode = 'check_violation', hint = 'child_leave_reason_given';
  end if;
  if v_l.withdrawn_at is not null then
    raise exception 'the leave was taken back'
      using errcode = 'check_violation', hint = 'child_leave_taken_back';
  end if;

  update public.student_leaves
     set reason = v_reason, reason_note = v_note, reason_given_at = now(),
         reason_given_source = v_who.source,
         reason_given_by_user_id = (select auth.uid()), reason_given_by_name = v_who.name
   where id = v_l.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_l.school_id, v_who.staff_id, 'student_leave', v_l.id, 'student_leave.reason_given',
          jsonb_build_object('source', v_who.source, 'student_id', v_l.student_id, 'guardian_id', v_who.guardian_id,
                             'reason', v_reason));
end;
$$;
revoke execute on function public.give_child_leave_reason(uuid, text, text) from public, anon;
grant execute on function public.give_child_leave_reason(uuid, text, text) to authenticated;
comment on function public.give_child_leave_reason(uuid, text, text) is
  'Gives the reason of a child''s leave told on its first day without one (the owner, 22 November 2026: "give the reason later"): the child''s parents, Class teacher, the office or the admin. Once; a second press with the same reason and words changes nothing. "Other" needs a few words. Recorded in the ledger, without the words.';

-- Takes a leave back. Before its first day (or on it) the whole leave; once
-- it has begun, the days from the day the child is back, today at the
-- earliest. With no day given, as much as can still be taken back. A second
-- press changes nothing.
create or replace function public.withdraw_child_leave(p_leave uuid, p_back_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_student uuid;
  v_l record;
  v_who record;
  v_back date;
begin
  -- One answer for a leave that is not there and one that is not theirs.
  select l.school_id, l.student_id into v_school, v_student
  from public.student_leaves l where l.id = p_leave;
  if not found then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'child_leave_unknown';
  end if;
  select t.* into v_who from public.child_leave_teller(v_school, v_student) t;
  if not found then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'child_leave_unknown';
  end if;

  select l.* into v_l from public.student_leaves l where l.id = p_leave for update;
  if v_l.withdrawn_at is not null then
    return;
  end if;
  v_back := coalesce(p_back_on, greatest(v_today, v_l.starts_on));
  if v_back = v_l.ends_on + 1 and v_l.shortened_at is not null then
    return;
  end if;
  if v_l.ends_on < v_today then
    raise exception 'the leave is over'
      using errcode = 'check_violation', hint = 'child_leave_over';
  end if;
  if v_back < v_today or v_back > v_l.ends_on then
    raise exception 'the child is back today or on a later day of the leave'
      using errcode = 'check_violation', hint = 'child_leave_back_on';
  end if;

  if v_back <= v_l.starts_on then
    update public.student_leaves
       set withdrawn_at = now(), taken_back_source = v_who.source,
           taken_back_by_user_id = (select auth.uid()), taken_back_by_name = v_who.name
     where id = v_l.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_l.school_id, v_who.staff_id, 'student_leave', v_l.id, 'student_leave.withdrawn',
            jsonb_build_object('source', v_who.source, 'student_id', v_l.student_id, 'guardian_id', v_who.guardian_id));
  else
    update public.student_leaves
       set ends_on = v_back - 1, ends_on_was = coalesce(ends_on_was, ends_on), shortened_at = now(),
           taken_back_source = v_who.source,
           taken_back_by_user_id = (select auth.uid()), taken_back_by_name = v_who.name
     where id = v_l.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_l.school_id, v_who.staff_id, 'student_leave', v_l.id, 'student_leave.shortened',
            jsonb_build_object('source', v_who.source, 'student_id', v_l.student_id, 'guardian_id', v_who.guardian_id,
                               'back_on', v_back, 'ends_on_before', v_l.ends_on));
  end if;
end;
$$;
revoke execute on function public.withdraw_child_leave(uuid, date) from public, anon;
grant execute on function public.withdraw_child_leave(uuid, date) to authenticated;
comment on function public.withdraw_child_leave(uuid, date) is
  'Takes a child''s leave back: the child''s parents, Class teacher, the office or the admin. Before its first day the whole leave; once it has begun, the days from the day the child is back (today at the earliest, today when no day is given). The days already gone stay. Recorded in the ledger.';

-- ─── §4 the parent's read, and the register's ───────────────────────────────

-- A parent's read of ONE OF THEIR OWN children's leaves, newest first. The
-- words a member of staff wrote when recording one, or when giving its reason
-- later, are the school's own and are not returned, as a register's note
-- never is (parent_child_attendance).
create or replace function public.parent_child_leaves(stu uuid)
returns table (
  id uuid,
  starts_on date,
  ends_on date,
  ends_on_was date,
  reason text,
  note text,
  source text,
  told_by_name text,
  told_by_me boolean,
  told_at timestamptz,
  withdrawn_at timestamptz,
  shortened_at timestamptz,
  taken_back_source text,
  taken_back_by_name text,
  reason_given_at timestamptz,
  reason_given_source text,
  reason_given_by_name text,
  reason_note text
)
language sql stable security definer set search_path = '' as $$
  with child as (
    select s.id, s.school_id
    from public.students s
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  )
  select l.id, l.starts_on, l.ends_on, l.ends_on_was, l.reason,
         case when l.source = 'family' then l.note end,
         l.source, l.told_by_name,
         coalesce(l.told_by_user_id = (select auth.uid()), false),
         l.told_at, l.withdrawn_at, l.shortened_at, l.taken_back_source, l.taken_back_by_name,
         l.reason_given_at, l.reason_given_source, l.reason_given_by_name,
         case when l.reason_given_source = 'family' then l.reason_note end
  from child
  join public.student_leaves l on l.student_id = child.id and l.school_id = child.school_id
  order by l.starts_on desc, l.told_at desc;
$$;
revoke execute on function public.parent_child_leaves(uuid) from public, anon;
grant execute on function public.parent_child_leaves(uuid) to authenticated;
comment on function public.parent_child_leaves(uuid) is
  'A parent''s read of ONE OF THEIR OWN children''s leaves, newest first: the days, the reason, their family''s own words, who told the school, who gave a reason that came later, and whether it was taken back. Gated by is_guardian_of(), so it carries the confirmation gate. Never returns the words a member of staff wrote when recording a leave.';

-- The children of a Section who are on leave on a day, for whoever may open
-- that day's register there: the rule of attendance_read (the admin, whoever
-- sees or takes the Section's attendance, and a colleague taking that
-- register as a substitution). Up to today only, since no register exists
-- for a day still to come. It says who, and nothing about why.
create or replace function public.section_children_on_leave(p_section uuid, p_day date)
returns table (student_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct l.student_id
  from public.sections sec
  join public.enrollments e
    on e.section_id = sec.id and e.school_id = sec.school_id
   and e.valid_from <= p_day and (e.valid_to is null or e.valid_to >= p_day)
  join public.student_leaves l
    on l.student_id = e.student_id and l.school_id = e.school_id
   and l.withdrawn_at is null and l.starts_on <= p_day and l.ends_on >= p_day
  where sec.id = p_section
    and p_day <= (now() at time zone 'Asia/Kolkata')::date
    and (
      sec.school_id in (select public.schools_i_admin())
      or sec.id in (select public.sections_in_scope('attendance.see'))
      or sec.id in (select public.sections_in_scope('attendance.mark'))
      or (sec.id, p_day) in (select c.section_id, c.day from public.registers_i_cover() c)
    );
$$;
revoke execute on function public.section_children_on_leave(uuid, date) from public, anon;
grant execute on function public.section_children_on_leave(uuid, date) to authenticated;
comment on function public.section_children_on_leave(uuid, date) is
  'The children placed in a Section on a day whose family told the school they are away that day, for whoever may open that day''s register there (the rule of attendance_read), up to today. Only who, never why: the register offers "Approved leave" for them, for the teacher to save.';

-- The children of the signed-in teacher's teaching groups who are on leave on
-- the day of one of those groups' tests, from a day on: each test with a day
-- (not archived), each child in the group on that day, and the leave that
-- covers it, with the reason and the teller's words (the owner, 22 November
-- 2026: the test's teacher reads the parent's words and a summary). A leave
-- told on its day without a reason shows none until it is given. Only groups
-- the teacher teaches today.
create or replace function public.my_tests_children_on_leave(p_from date)
returns table (
  assessment_id uuid,
  teaching_group_id uuid,
  test_name text,
  conducted_on date,
  student_id uuid,
  leave_id uuid,
  starts_on date,
  ends_on date,
  reason text,
  note text,
  reason_note text,
  source text,
  told_by_name text,
  told_at timestamptz,
  reason_given_at timestamptz,
  reason_given_by_name text
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.teaching_group_id, a.name, a.conducted_on,
         l.student_id, l.id, l.starts_on, l.ends_on,
         l.reason, l.note, l.reason_note, l.source, l.told_by_name, l.told_at,
         l.reason_given_at, l.reason_given_by_name
  from public.assessments a
  join public.subject_enrollments se
    on se.teaching_group_id = a.teaching_group_id and se.school_id = a.school_id
   and se.status = 'active'
   and a.conducted_on between se.valid_from and coalesce(se.valid_to, a.conducted_on)
  join public.student_leaves l
    on l.student_id = se.student_id and l.school_id = se.school_id
   and l.withdrawn_at is null and a.conducted_on between l.starts_on and l.ends_on
  where a.archived_at is null
    and a.conducted_on >= coalesce(p_from, (now() at time zone 'Asia/Kolkata')::date)
    and a.teaching_group_id in (select public.groups_i_teach())
  order by a.conducted_on, a.id, l.student_id;
$$;
revoke execute on function public.my_tests_children_on_leave(date) from public, anon;
grant execute on function public.my_tests_children_on_leave(date) to authenticated;
comment on function public.my_tests_children_on_leave(date) is
  'For a teacher: the children of the teaching groups they teach today who are on leave on the day of one of those groups'' tests, from a day on, with the leave''s days, reason and the teller''s words (the owner, 22 November 2026). Nobody else''s groups, and no child outside the group on the test''s day.';
