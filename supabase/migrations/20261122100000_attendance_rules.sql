-- Attendance rules for each Class: the least attendance a Class needs in a
-- school year, set by its board or by the school, and the warnings the school
-- sends a family whose child comes close to it or falls below it (the
-- owner's answers of 22 November 2026; docs/attendance-rules.md; foundation
-- F4 of docs/school-configuration-model.md).
--
-- WHY THIS EXISTS. Aarav is in 10-A at a CBSE school. The Board lets him sit
-- the March exams only if he was in school on at least 75% of the school days
-- up to 1 January (CBSE's circular of 4 August 2025). Until now Rahat knew no
-- such line: Sunita Mehta told the school of a wedding leave without knowing
-- Aarav was already at 77%, his Class teacher worked the percentages out by
-- hand in December, and on 3 January the principal found three children of
-- 10-A short, four days before the Board's deadline, with no record that the
-- parents had ever been warned, which the Board asks for. The owner, 22
-- November 2026: "The only time school is strict about a child's attendance
-- is if that class has a strict attendance policy set by the school or the
-- board the school is under", Classes 10 and 12 needing 75% to sit the Board
-- exams, and other Classes possibly having one too. His answers to the plan
-- (/mnt/project-files/step-6/group-2/attendance-rules/plan.md): 1a the parent
-- always sees the rule and where the child stands; 2a the Class teacher sends
-- the warning letter Rahat drafted, with one press, and it is kept as the
-- school's record; 3a every day away counts as away; 4a the principal gets
-- the list of children below the Board's line after its date, with the
-- evidence; 5a retests stay in the school's own words, not here.
--
-- WHAT IT DOES.
--   §1 attendance_rules: for one Class in one school year, the least
--      attendance in whole percent, who set it (the board or the school), the
--      day it is counted up to (empty: the school year's last day), how many
--      school days left to miss count as "close", and where the rule comes
--      from in words. At most one rule of each kind for a Class in a year. A
--      change is a new row; the one it replaces is marked removed, once.
--   §2 attendance_warnings: one warning the school gave a family about one
--      child and one rule, as the child came close to it or fell below it:
--      the message Rahat sent to the family, or a few words on how they were
--      told another way, with the child's days in school as they stood that
--      day. Never changed and never deleted.
--   §3 Writing, for the admin: save_attendance_rule() and
--      remove_attendance_rule(); for the child's Class teacher, the
--      principal or the admin: record_attendance_warning().
--   §4 Reading: the tables' rules (every member of the school's staff reads
--      the rules; the warnings as a child's leave is read);
--      attendance_rule_counts(), each child's days under a rule, read through
--      the signed-in person's own reach into the register; and, for a
--      confirmed parent, parent_child_attendance_rules() and
--      parent_child_tests().
--
-- THE RULES.
--   A board's rule for a Class numbered 10 or 12 is never under 75% (F4:
--     "prevent a proposed lower board-eligibility threshold"). A school's own
--     rule for a Class that also has a board's rule is stricter than the
--     board's; and a board's rule is never saved at or above a school's own
--     rule for the same Class and year, since the school's would then say
--     less than the board's.
--   The day a rule is counted up to falls inside its school year.
--   A rule never stops a leave, a mark or anything else: it only informs.
--   A warning is about a child placed in the rule's Class in its year, comes
--     from the child's Class teacher today, the principal or the admin, and
--     is either a message that person sent to the child's family about the
--     child, or a few words on how the family was told. The child's days are
--     counted here, from the register, never taken from the screen.
--
-- HOW A CHILD IS COUNTED (lib/attendance-rules/count.ts holds the same rule).
-- The child's marks in the rule's school year, in any Section, up to the
-- rule's day or today, whichever comes first: present days out of the days
-- the register was taken for them. A day on leave, approved or medical, is a
-- day away (the owner's answer 3a); the medical days are kept apart as
-- evidence for the Board.
--
-- WHO SEES WHAT. The rules: every member of the school's staff; a parent only
-- the rules of their own child's Class. The warnings: the child's Class
-- teacher, the principal (and someone in charge of the child's Class in the
-- principal's place) and the admin, as a child's leave is read. A child's
-- days: whoever already reads that child's register.
--
-- HINTS raised here, put into words by the screens: attendance_rule_not_allowed,
-- attendance_rule_class, attendance_rule_kind, attendance_rule_percent,
-- attendance_rule_until, attendance_rule_close, attendance_rule_source,
-- attendance_rule_board_floor, attendance_rule_not_stricter,
-- attendance_rule_school_lower, attendance_rule_unknown,
-- attendance_warning_not_allowed, attendance_warning_child,
-- attendance_warning_band, attendance_warning_how,
-- attendance_warning_request, attendance_warning_words.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables that app never reads and
-- seven new functions it never calls. Nothing existing is changed or taken
-- away.
--
-- REVERSE: supabase/reverse/20261122100000_attendance_rules.sql.

set lock_timeout = '10s';

-- ─── §1 the rules ───────────────────────────────────────────────────────────

create table public.attendance_rules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  class_level_id uuid not null,
  -- board: the board's rule (75% for Classes 10 and 12 under CBSE). school:
  -- the school's own, for any Class.
  set_by text not null,
  -- The least attendance, in whole percent.
  min_percent smallint not null,
  -- The day attendance is counted up to (1 January for CBSE's rule). Empty:
  -- the school year's last day, so a changed year end carries it along.
  counted_until date,
  -- A child who can miss this many school days or fewer before the rule's
  -- day, and still meet it, is "close".
  close_days smallint not null default 5,
  -- Where it comes from, in words ("CBSE circular of 4 August 2025").
  source text,
  created_at timestamptz not null default now(),
  created_by uuid,
  removed_at timestamptz,
  removed_by uuid,
  unique (id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade,
  foreign key (class_level_id, school_id)
    references public.class_levels (id, school_id) on delete cascade,
  foreign key (created_by, school_id)
    references public.staff (id, school_id) on delete set null (created_by),
  foreign key (removed_by, school_id)
    references public.staff (id, school_id) on delete set null (removed_by),
  constraint attendance_rules_set_by_check check (set_by in ('board', 'school')),
  constraint attendance_rules_min_check check (min_percent between 1 and 100),
  constraint attendance_rules_close_check check (close_days between 0 and 60),
  constraint attendance_rules_source_check check (
    source is null or (source = btrim(source) and char_length(source) between 1 and 200)
  ),
  constraint attendance_rules_removed_check check (removed_at is not null or removed_by is null)
);
comment on table public.attendance_rules is
  'The least attendance a Class needs in one school year, set by its board or by the school, with the day it is counted up to (docs/attendance-rules.md; the owner, 22 November 2026; F4 of docs/school-configuration-model.md). It only informs: it never stops a leave or a mark. Read by every member of the school''s staff, and by a parent for their own child''s Class through parent_child_attendance_rules(). Written only through save_attendance_rule() and remove_attendance_rule(), by the admin. A change is a new row; the old one is marked removed.';
alter table public.attendance_rules enable row level security;
create unique index attendance_rules_one_uq on public.attendance_rules (session_id, class_level_id, set_by)
  where removed_at is null;
create index attendance_rules_school_idx on public.attendance_rules (school_id, session_id);
create index attendance_rules_class_idx on public.attendance_rules (class_level_id, school_id);
create index attendance_rules_created_by_idx on public.attendance_rules (created_by, school_id);
create index attendance_rules_removed_by_idx on public.attendance_rules (removed_by, school_id);

-- ─── §2 the warnings ────────────────────────────────────────────────────────

create table public.attendance_warnings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  rule_id uuid not null,
  student_id uuid not null,
  -- close: the child could miss only a few more school days; below: the
  -- child is under the rule's line.
  band text not null,
  -- The child's days as they stood when the family was warned, counted from
  -- the register by record_attendance_warning().
  present_days integer not null,
  marked_days integer not null,
  -- The message sent to the family through Rahat (requests), or else the
  -- words on how the family was told another way.
  request_id uuid,
  told_another_way text,
  -- Who warned them: their sign-in, their staff row and their name as it
  -- stood that day.
  sent_by_user_id uuid references auth.users(id) on delete set null,
  sent_by_staff_id uuid,
  sent_by_name text not null,
  sent_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (rule_id, school_id)
    references public.attendance_rules (id, school_id) on delete cascade,
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (request_id, school_id)
    references public.requests (id, school_id) on delete restrict,
  foreign key (sent_by_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (sent_by_staff_id),
  constraint attendance_warnings_band_check check (band in ('close', 'below')),
  constraint attendance_warnings_days_check check (
    marked_days >= 0 and present_days >= 0 and present_days <= marked_days
  ),
  constraint attendance_warnings_how_check check ((request_id is null) <> (told_another_way is null)),
  constraint attendance_warnings_words_check check (
    told_another_way is null
    or (told_another_way = btrim(told_another_way) and char_length(told_another_way) between 1 and 300)
  ),
  constraint attendance_warnings_name_check check (
    sent_by_name = btrim(sent_by_name) and char_length(sent_by_name) between 1 and 200
  )
);
comment on table public.attendance_warnings is
  'One warning the school gave a family about one child and one attendance rule, as the child came close to it or fell below it: the message sent through Rahat, or words on how the family was told another way, with the child''s days as they stood that day (the owner''s answer 2a, 22 November 2026; CBSE asks schools to warn parents in writing and keep the record). Read as a child''s leave is read: the child''s Class teacher, the principal and the admin. Written only through record_attendance_warning(). Never changed or deleted.';
alter table public.attendance_warnings enable row level security;
create unique index attendance_warnings_request_uq on public.attendance_warnings (school_id, request_id)
  where request_id is not null;
create index attendance_warnings_rule_idx on public.attendance_warnings (rule_id, school_id, student_id);
create index attendance_warnings_student_idx on public.attendance_warnings (student_id, school_id);
create index attendance_warnings_staff_idx on public.attendance_warnings (sent_by_staff_id, school_id);
create index attendance_warnings_user_idx on public.attendance_warnings (sent_by_user_id);

-- ─── the guard ──────────────────────────────────────────────────────────────
-- A rule changes only by being marked removed, once; a warning never changes.
-- For everyone, the owner connection included: the rules are what the school
-- said and when, and a warning is the school's record that it told a family.

create or replace function public.attendance_rule_row_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'attendance_rules' then
    if old.removed_at is null and new.removed_at is not null
       and (to_jsonb(new) - 'removed_at' - 'removed_by') = (to_jsonb(old) - 'removed_at' - 'removed_by') then
      return new;
    end if;
    -- A member of staff who leaves takes their name off the row, not the row.
    if (to_jsonb(new) - 'created_by' - 'removed_by') = (to_jsonb(old) - 'created_by' - 'removed_by')
       and (new.created_by is null or new.created_by = old.created_by)
       and (new.removed_by is null or new.removed_by is not distinct from old.removed_by) then
      return new;
    end if;
  elsif tg_table_name = 'attendance_warnings' then
    if (to_jsonb(new) - 'sent_by_user_id' - 'sent_by_staff_id') = (to_jsonb(old) - 'sent_by_user_id' - 'sent_by_staff_id')
       and (new.sent_by_user_id is null or new.sent_by_user_id = old.sent_by_user_id)
       and (new.sent_by_staff_id is null or new.sent_by_staff_id = old.sent_by_staff_id) then
      return new;
    end if;
  end if;
  raise exception 'an attendance rule is never changed: a change is a new rule, and a removal is marked once; a warning never changes'
    using errcode = 'check_violation', hint = 'attendance_rule_row_fixed';
end;
$$;
revoke execute on function public.attendance_rule_row_guard() from public, anon, authenticated;

create trigger attendance_rules_guard before update on public.attendance_rules
  for each row execute function public.attendance_rule_row_guard();
create trigger attendance_warnings_guard before update on public.attendance_warnings
  for each row execute function public.attendance_rule_row_guard();

-- ─── §3 writing ─────────────────────────────────────────────────────────────

-- The admin sets a Class's rule of one kind for a school year. The rule of
-- that kind it replaces is marked removed in the same step.
create or replace function public.save_attendance_rule(
  p_session uuid,
  p_class_level uuid,
  p_set_by text,
  p_min_percent integer,
  p_counted_until date,
  p_close_days integer,
  p_source text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_starts date;
  v_ends date;
  v_standard smallint;
  v_source text := nullif(btrim(p_source), '');
  v_close integer := coalesce(p_close_days, 5);
  v_other smallint;
  v_staff uuid;
  v_id uuid;
begin
  select ses.school_id, ses.starts_on, ses.ends_on into v_school, v_starts, v_ends
  from public.academic_sessions ses where ses.id = p_session;
  if v_school is null or not public.is_admin(v_school) then
    raise exception 'only the school''s admin sets its attendance rules'
      using errcode = 'insufficient_privilege', hint = 'attendance_rule_not_allowed';
  end if;
  select c.standard_level into v_standard
  from public.class_levels c where c.id = p_class_level and c.school_id = v_school;
  if not found then
    raise exception 'no such Class at this school'
      using errcode = 'check_violation', hint = 'attendance_rule_class';
  end if;
  if p_set_by is null or p_set_by not in ('board', 'school') then
    raise exception 'a rule is the board''s or the school''s'
      using errcode = 'check_violation', hint = 'attendance_rule_kind';
  end if;
  if p_min_percent is null or p_min_percent not between 1 and 100 then
    raise exception 'the least attendance is a whole percentage from 1 to 100'
      using errcode = 'check_violation', hint = 'attendance_rule_percent';
  end if;
  if p_counted_until is not null and (p_counted_until < v_starts or p_counted_until > v_ends) then
    raise exception 'the day it is counted up to falls inside the school year'
      using errcode = 'check_violation', hint = 'attendance_rule_until';
  end if;
  if v_close not between 0 and 60 then
    raise exception '"close" is from 0 to 60 school days'
      using errcode = 'check_violation', hint = 'attendance_rule_close';
  end if;
  if v_source is not null and char_length(v_source) > 200 then
    raise exception 'where the rule comes from fits in 200 characters'
      using errcode = 'check_violation', hint = 'attendance_rule_source';
  end if;
  if p_set_by = 'board' and v_standard in (10, 12) and p_min_percent < 75 then
    raise exception 'the Board''s rule for Classes 10 and 12 is never under 75%%'
      using errcode = 'check_violation', hint = 'attendance_rule_board_floor';
  end if;
  select r.min_percent into v_other
  from public.attendance_rules r
  where r.session_id = p_session and r.class_level_id = p_class_level and r.removed_at is null
    and r.set_by = case p_set_by when 'board' then 'school' else 'board' end;
  if v_other is not null and p_set_by = 'school' and p_min_percent <= v_other then
    raise exception 'the school''s own rule is stricter than the board''s'
      using errcode = 'check_violation', hint = 'attendance_rule_not_stricter';
  end if;
  if v_other is not null and p_set_by = 'board' and p_min_percent >= v_other then
    raise exception 'the school''s own rule for this Class would no longer be stricter than the board''s'
      using errcode = 'check_violation', hint = 'attendance_rule_school_lower';
  end if;

  v_staff := public.my_staff_id(v_school);
  update public.attendance_rules r set removed_at = now(), removed_by = v_staff
   where r.session_id = p_session and r.class_level_id = p_class_level and r.set_by = p_set_by
     and r.removed_at is null;
  insert into public.attendance_rules
    (school_id, session_id, class_level_id, set_by, min_percent, counted_until, close_days, source, created_by)
  values (v_school, p_session, p_class_level, p_set_by, p_min_percent, p_counted_until, v_close, v_source, v_staff)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'academic_session', p_session, 'attendance_rule.saved',
          jsonb_build_object('rule_id', v_id, 'class_level_id', p_class_level, 'set_by', p_set_by,
                             'min_percent', p_min_percent, 'counted_until', p_counted_until, 'close_days', v_close));
  return v_id;
end;
$$;
revoke execute on function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text) from public, anon;
grant execute on function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text) to authenticated;
comment on function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text) is
  'For the school''s admin: sets a Class''s attendance rule of one kind (the board''s or the school''s own) for a school year, replacing the one before. A board''s rule for Classes 10 and 12 is never under 75%; a school''s own rule is stricter than the board''s for the same Class (docs/attendance-rules.md).';

-- The admin takes a rule away; it is marked removed and kept.
create or replace function public.remove_attendance_rule(p_rule uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_session uuid;
  v_staff uuid;
begin
  select r.school_id, r.session_id into v_school, v_session
  from public.attendance_rules r where r.id = p_rule and r.removed_at is null;
  if v_school is null or not public.is_admin(v_school) then
    raise exception 'no such rule'
      using errcode = 'check_violation', hint = 'attendance_rule_unknown';
  end if;
  v_staff := public.my_staff_id(v_school);
  update public.attendance_rules r set removed_at = now(), removed_by = v_staff
   where r.id = p_rule and r.removed_at is null;
  -- Removed by another tab between the read above and this update.
  if not found then
    raise exception 'no such rule'
      using errcode = 'check_violation', hint = 'attendance_rule_unknown';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'academic_session', v_session, 'attendance_rule.removed',
          jsonb_build_object('rule_id', p_rule));
end;
$$;
revoke execute on function public.remove_attendance_rule(uuid) from public, anon;
grant execute on function public.remove_attendance_rule(uuid) to authenticated;
comment on function public.remove_attendance_rule(uuid) is
  'For the school''s admin: takes an attendance rule away. The row is marked removed and kept (docs/attendance-rules.md).';

-- The child's Class teacher today, the principal or the admin records that
-- the family was warned about a rule: through a message they sent the family
-- about the child, or in a few words on how the family was told. The child's
-- days are counted here, from the register. A second press with the same
-- message returns the same warning.
create or replace function public.record_attendance_warning(
  p_rule uuid,
  p_student uuid,
  p_band text,
  p_request uuid,
  p_told_another_way text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_session uuid;
  v_class uuid;
  v_until date;
  v_words text := nullif(btrim(p_told_another_way), '');
  v_present integer;
  v_marked integer;
  v_staff uuid;
  v_name text;
  v_id uuid;
begin
  select r.school_id, r.session_id, r.class_level_id, least(v_today, coalesce(r.counted_until, ses.ends_on))
    into v_school, v_session, v_class, v_until
  from public.attendance_rules r
  join public.academic_sessions ses on ses.id = r.session_id and ses.school_id = r.school_id
  where r.id = p_rule and r.removed_at is null;
  if v_school is null or not public.is_school_staff(v_school) then
    raise exception 'no such rule'
      using errcode = 'check_violation', hint = 'attendance_rule_unknown';
  end if;
  if not (
    public.is_admin(v_school)
    or v_school in (select public.schools_i_principal())
    or p_student in (select public.children_i_read_leave_of())
  ) then
    raise exception 'only the child''s Class teacher, the principal or the admin records a warning'
      using errcode = 'insufficient_privilege', hint = 'attendance_warning_not_allowed';
  end if;
  if not exists (
    select 1
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    where e.student_id = p_student and e.school_id = v_school and e.session_id = v_session
      and sec.class_level_id = v_class
  ) then
    raise exception 'the child is not in this rule''s Class this school year'
      using errcode = 'check_violation', hint = 'attendance_warning_child';
  end if;
  if p_band is null or p_band not in ('close', 'below') then
    raise exception 'a warning is for a child close to the line or below it'
      using errcode = 'check_violation', hint = 'attendance_warning_band';
  end if;
  if (p_request is null) = (v_words is null) then
    raise exception 'a warning is a message sent to the family, or words on how they were told'
      using errcode = 'check_violation', hint = 'attendance_warning_how';
  end if;
  if v_words is not null and char_length(v_words) > 300 then
    raise exception 'how the family was told fits in 300 characters'
      using errcode = 'check_violation', hint = 'attendance_warning_words';
  end if;
  if p_request is not null then
    select w.id into v_id from public.attendance_warnings w
    where w.school_id = v_school and w.request_id = p_request;
    if v_id is not null then
      return v_id;
    end if;
    if not exists (
      select 1
      from public.requests q
      join public.request_recipients rr
        on rr.request_id = q.id and rr.school_id = q.school_id
       and rr.kind = 'family' and rr.student_id = p_student
      where q.id = p_request and q.school_id = v_school
        and q.sent_by = (select auth.uid())
        and q.asker_kind = 'staff'
        and q.about_student_id = p_student
    ) then
      raise exception 'the warning is a message you sent this child''s family about the child'
        using errcode = 'check_violation', hint = 'attendance_warning_request';
    end if;
  end if;

  select count(*) filter (where a.status = 'present')::integer, count(*)::integer
    into v_present, v_marked
  from public.attendance a
  where a.student_id = p_student and a.school_id = v_school and a.session_id = v_session
    and a.day <= v_until;
  v_staff := public.my_staff_id(v_school);
  select coalesce(nullif(btrim(left(btrim(st.full_name), 200)), ''), 'A member of staff') into v_name
  from public.staff st where st.id = v_staff and st.school_id = v_school;

  insert into public.attendance_warnings
    (school_id, rule_id, student_id, band, present_days, marked_days, request_id, told_another_way,
     sent_by_user_id, sent_by_staff_id, sent_by_name)
  values (v_school, p_rule, p_student, p_band, v_present, v_marked, p_request, v_words,
          (select auth.uid()), v_staff, coalesce(v_name, 'A member of staff'))
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'student', p_student, 'attendance_rule.warned',
          jsonb_build_object('warning_id', v_id, 'rule_id', p_rule, 'band', p_band,
                             'present_days', v_present, 'marked_days', v_marked,
                             'request_id', p_request, 'told_another_way', v_words is not null));
  return v_id;
end;
$$;
revoke execute on function public.record_attendance_warning(uuid, uuid, text, uuid, text) from public, anon;
grant execute on function public.record_attendance_warning(uuid, uuid, text, uuid, text) to authenticated;
comment on function public.record_attendance_warning(uuid, uuid, text, uuid, text) is
  'For the child''s Class teacher, the principal or the admin: records that the family was warned about an attendance rule, by a message the person sent the family about the child or in words on how they were told; the child''s days are counted from the register (the owner''s answer 2a; docs/attendance-rules.md).';

-- ─── §4 reading ─────────────────────────────────────────────────────────────

revoke all on public.attendance_rules from anon, authenticated, service_role;
revoke all on public.attendance_warnings from anon, authenticated, service_role;
grant select on public.attendance_rules to authenticated;
grant select on public.attendance_warnings to authenticated;

create policy attendance_rules_staff_read on public.attendance_rules
  for select to authenticated using (public.is_school_staff(school_id));
create policy attendance_warnings_staff_read on public.attendance_warnings
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
    or student_id in (select public.children_i_read_leave_of())
  );

-- Each child's days under a rule: the children placed in the rule's Class on
-- the last day counted (today, or the rule's day once it has passed), in one
-- Section or all, with their present, absent and leave days in the rule's
-- school year up to that day, in any Section. Run as the signed-in person:
-- the register's own rule decides which marks they read, so nobody learns a
-- day they could not open already.
create or replace function public.attendance_rule_counts(p_rule uuid, p_section uuid default null)
returns table (
  student_id uuid,
  section_id uuid,
  present integer,
  absent integer,
  approved_leave integer,
  medical_leave integer,
  counted_until date
)
language sql stable security invoker set search_path = '' as $$
  with r as (
    select ru.school_id, ru.session_id, ru.class_level_id,
           greatest(ses.starts_on,
                    least((now() at time zone 'Asia/Kolkata')::date, coalesce(ru.counted_until, ses.ends_on))) as until
    from public.attendance_rules ru
    join public.academic_sessions ses on ses.id = ru.session_id and ses.school_id = ru.school_id
    where ru.id = p_rule and ru.removed_at is null
  ),
  kids as (
    select distinct on (e.student_id) e.student_id, e.section_id
    from r
    join public.sections sec
      on sec.school_id = r.school_id and sec.session_id = r.session_id and sec.class_level_id = r.class_level_id
    join public.enrollments e on e.section_id = sec.id and e.school_id = sec.school_id
    where e.valid_from <= r.until and (e.valid_to is null or e.valid_to >= r.until)
      and (p_section is null or e.section_id = p_section)
    order by e.student_id, e.valid_from desc
  )
  select k.student_id, k.section_id,
         count(a.id) filter (where a.status = 'present')::integer,
         count(a.id) filter (where a.status = 'absent')::integer,
         count(a.id) filter (where a.status = 'approved_leave')::integer,
         count(a.id) filter (where a.status = 'medical_leave')::integer,
         r.until
  from kids k
  cross join r
  left join public.attendance a
    on a.student_id = k.student_id and a.school_id = r.school_id and a.session_id = r.session_id
   and a.day <= r.until
  group by k.student_id, k.section_id, r.until;
$$;
revoke execute on function public.attendance_rule_counts(uuid, uuid) from public, anon;
grant execute on function public.attendance_rule_counts(uuid, uuid) to authenticated;
comment on function public.attendance_rule_counts(uuid, uuid) is
  'Each child''s days under an attendance rule: the children placed in its Class on the last day counted (in one Section, or all), with their present, absent, approved-leave and medical-leave days in its school year up to that day. Runs as the caller, so the register''s own read rule decides which marks count (docs/attendance-rules.md).';

-- A confirmed parent's read of the attendance rules their child is under, for
-- each school year the child has a place in: the rules of the Class the child
-- is placed in on each rule's last day counted (today, or the rule's day once
-- it has passed), as attendance_rule_counts() picks the children, so a child
-- moved to another Class during the year reads the new Class's rules and the
-- school counts the child under the same ones. Never who set a rule.
create or replace function public.parent_child_attendance_rules(stu uuid)
returns table (
  rule_id uuid,
  session_id uuid,
  session_starts date,
  session_ends date,
  class_name text,
  set_by text,
  min_percent smallint,
  counted_until date,
  close_days smallint,
  source text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.session_id, ses.starts_on, ses.ends_on, c.name, r.set_by, r.min_percent,
         coalesce(r.counted_until, ses.ends_on), r.close_days, r.source
  from public.students s
  join public.attendance_rules r on r.school_id = s.school_id and r.removed_at is null
  join public.academic_sessions ses on ses.id = r.session_id and ses.school_id = r.school_id
  join public.class_levels c on c.id = r.class_level_id and c.school_id = r.school_id
  cross join lateral (
    select greatest(ses.starts_on,
                    least((now() at time zone 'Asia/Kolkata')::date, coalesce(r.counted_until, ses.ends_on))) as until
  ) d
  where s.id = stu
    and s.archived_at is null
    and public.is_guardian_of(s.school_id, s.id)
    -- Places never overlap (place_overlaps), so the child has at most one on the day.
    and exists (
      select 1
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      where e.student_id = s.id and e.school_id = s.school_id and e.session_id = r.session_id
        and sec.class_level_id = r.class_level_id
        and e.valid_from <= d.until and (e.valid_to is null or e.valid_to >= d.until)
    )
  order by ses.starts_on, r.set_by;
$$;
revoke execute on function public.parent_child_attendance_rules(uuid) from public, anon;
grant execute on function public.parent_child_attendance_rules(uuid) to authenticated;
comment on function public.parent_child_attendance_rules(uuid) is
  'A confirmed parent''s read of the attendance rules their child is under, for each school year the child has a place in: the rules of the Class the child is placed in on each rule''s last day counted, as attendance_rule_counts() picks the children; the least attendance, the board''s or the school''s, the day it is counted up to and where it comes from (docs/attendance-rules.md).';

-- A confirmed parent's read of their child's tests from a day on (today at
-- the earliest): the day, the test's name and its subject, for the tests of
-- the groups the child is in on that day, so the leave form can name a test
-- that falls inside a leave (the owner, 22 November 2026: "Whenever there is
-- a test or assignment coming up it is expected that the students dont take
-- a leave without any credible reason"). Never a mark.
create or replace function public.parent_child_tests(stu uuid, p_from date)
returns table (conducted_on date, test_name text, subject_name text)
language sql stable security definer set search_path = '' as $$
  select distinct a.conducted_on, a.name, sub.name
  from public.students s
  join public.subject_enrollments se
    on se.student_id = s.id and se.school_id = s.school_id and se.status = 'active'
  join public.assessments a
    on a.teaching_group_id = se.teaching_group_id and a.school_id = se.school_id
   and a.archived_at is null and a.conducted_on is not null
   and a.conducted_on between se.valid_from and coalesce(se.valid_to, a.conducted_on)
  join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
  join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
  where s.id = stu
    and s.archived_at is null
    and public.is_guardian_of(s.school_id, s.id)
    and a.conducted_on >= greatest(coalesce(p_from, (now() at time zone 'Asia/Kolkata')::date),
                                   (now() at time zone 'Asia/Kolkata')::date)
  order by a.conducted_on, a.name, sub.name;
$$;
revoke execute on function public.parent_child_tests(uuid, date) from public, anon;
grant execute on function public.parent_child_tests(uuid, date) to authenticated;
comment on function public.parent_child_tests(uuid, date) is
  'A confirmed parent''s read of their child''s tests from a day on, today at the earliest: the day, the test''s name and its subject, never a mark (docs/attendance-rules.md).';

reset lock_timeout;
