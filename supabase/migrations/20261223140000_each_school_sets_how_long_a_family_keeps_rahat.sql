-- Each school sets how long a family keeps Rahat after their child's last day
-- (#1187; Harsh, 2 December 2026: "how long a leaver keeps Rahat ... can
-- differ by school; settle at onboarding"; 5 December 2026, audit F-065:
-- 90 days now, the school's own number waits for onboarding).
--
-- WHY THIS EXISTS. A family reads a child who has left, and writes to the
-- office and the principal about him, until the 90th day after the last day
-- the office recorded; their diary and Rahat's records of them go seven days
-- after that. Both numbers were written into the functions
-- (20261202200000 family_window_open() and parent_children_display(),
-- 20261202210000 family_leaver_due()), so every school got 90 days. Now each
-- school may choose its own in School set-up › Settings › Notice period, and
-- the onboarding week asks for it (docs/school-onboarding-plan.md, Q22).
-- Staff already had theirs (leaver_access_days, 20261130120000); a dismissal
-- or a sudden resignation uses that same number (audit F-064, 5 December
-- 2026: everyone gets the two days).
--
-- With Sunrise School choosing 30 days and Aarav's last day Tuesday
-- 15 December 2026: his parents read him until Thursday 14 January 2027, do
-- not find him from Friday 15 January, and their diary there goes on Friday
-- 22 January (the 37th day). A school that chooses nothing keeps 90 and 97, as
-- before. The number counts calendar days, whether the school is open or not.
--
-- How:
--   * school_setting_is_valid() learns family_leaver_access_days, a whole
--     number from 0 to 365 (lib/settings/registry.ts holds the same rule).
--   * family_leaver_access_days(s) reads the school's number, or 90, the way
--     my_leaving_days() reads leaver_access_days (#1358: 10.0 reads as 10).
--   * family_window_open(), parent_children_display()'s reads_until and
--     family_leaver_due() add the school's number in place of 90 (and 97).
--     Their signatures, grants and the rest of their bodies are as before.
--   * A family's diary and records are never erased within seven days of a
--     change to the school's number. A family's way in follows the number at
--     once, and comes back when it is put back; erasing does not. So when the
--     admin types 3 for 30 by mistake, Aarav's parents, whose son left 40 days
--     ago, stop reading him at once, but nothing of theirs goes until the
--     number has stood for seven days, time enough to put 30 back. The day it
--     changed is the setting row's updated_at, which school_settings_stamp()
--     sets only when the value changes; School set-up writes 90 for an empty
--     box over another number rather than removing the row, so going back to
--     90 is dated too, and writes nothing where the school never chose one.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: no school has the new setting, so every
-- function answers exactly what it answered before (90 and 97 days), and
-- parent_children_display() returns the same columns. The deployed settings
-- page never writes the new key.
--
-- Reverse: supabase/reverse/20261223140000_each_school_sets_how_long_a_family_keeps_rahat.sql.

set lock_timeout = '10s';

-- ─── 1 the setting ───────────────────────────────────────────────────────────
-- As 20261222210000 (early collection) left it, with family_leaver_access_days.

create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, and by 20261223140000 with family_leaver_access_days.';

-- ─── 2 the school's number ───────────────────────────────────────────────────

-- How many days after a child's recorded last day his family still reads him
-- at a school: the school's family_leaver_access_days, or 90 when it chose
-- none. Read as numeric first, so a whole number stored as 90.0 reads as 90
-- (#1358).
create function public.family_leaver_access_days(s uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
      where ss.school_id = s and ss.key = 'family_leaver_access_days'),
    90);
$$;
revoke execute on function public.family_leaver_access_days(uuid) from public, anon, authenticated, service_role;
comment on function public.family_leaver_access_days(uuid) is
  'How many days after a child''s recorded last day his family still reads him at a school: the school''s family_leaver_access_days setting, or 90 when it chose none (#1187). Called only by family_window_open(), parent_children_display() and family_leaver_due().';

-- ─── 3 the family's days follow it ──────────────────────────────────────────

-- Whether a child's family still reads him: up to and including the school's
-- days (90 unless it chose another number) after his recorded last day, in
-- India. True for a child with none. The school's number is read only once a
-- last day is recorded, so a child still at the school costs no more than
-- before.
create or replace function public.family_window_open(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when ld.last_day is null then true
              else ld.last_day + public.family_leaver_access_days(s) >= (now() at time zone 'Asia/Kolkata')::date
         end
    from (select public.child_recorded_last_day(s, stu) as last_day) ld;
$$;
revoke execute on function public.family_window_open(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_window_open(uuid, uuid) is
  'Whether a child''s family still reads his pages and documents: until the school''s days after his recorded last day (child_recorded_last_day + family_leaver_access_days, 90 unless the school chose another number), in India; true with none. The leaving plan, Part 8, check 7; #1187.';

-- The child switcher's list, with each child's last day, the last day his
-- family reads him (the school's days after it) and whether he is still at the
-- school. The same body as 20261202200000 with the school's number in place
-- of 90; create or replace keeps its grants.
create or replace function public.parent_children_display()
returns table (
  student_id uuid, school_id uuid, school_name text, class_label text,
  last_day date, reads_until date, at_school boolean
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.school_id, sch.name, cur.label,
         ld.last_day, ld.last_day + public.family_leaver_access_days(s.school_id),
         public.child_still_at_school(s.school_id, s.id)
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  cross join lateral (select public.child_recorded_last_day(s.school_id, s.id) as last_day) ld
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null
    and public.family_window_open(sg.school_id, sg.student_id);
$$;
revoke execute on function public.parent_children_display() from public, anon;
grant execute on function public.parent_children_display() to authenticated;
comment on function public.parent_children_display() is
  'Display-only projection for the parent child switcher: for each of the CALLER''S OWN confirmed children whose family still reads him (family_window_open), the student_id, school_id, school name and current class label, his recorded last day (empty when he has not left), the last day his family reads him (reads_until, the last day plus the school''s family_leaver_access_days, 90 unless it chose another number) and whether he is still at the school (at_school). Definer because schools, Sections and enrollments admit only staff. Takes no arguments so there is nothing to probe with.';

-- A family's diary and Rahat records at a school are due to go seven days
-- after the school's days: from the (days + 7)th day after their last child's
-- last day, the 97th unless the school chose another number, and never within
-- seven days of a change to that number (the header says why).
create or replace function public.family_leaver_due(s uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    public.family_last_day(s, p_user) + public.family_leaver_access_days(s) + 7 <= (now() at time zone 'Asia/Kolkata')::date,
    false)
    and not exists (
      select 1 from public.school_settings ss
       where ss.school_id = s and ss.key = 'family_leaver_access_days'
         and (ss.updated_at at time zone 'Asia/Kolkata')::date + 7 > (now() at time zone 'Asia/Kolkata')::date
    );
$$;
revoke execute on function public.family_leaver_due(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_leaver_due(uuid, uuid) is
  'Whether a family''s diary and Rahat''s records of them at a school are due to go: seven days after the school''s days that follow their last child''s last day there (family_last_day + family_leaver_access_days + 7, the 97th day unless the school chose another number), in India, and only once the school''s number has stood unchanged for seven days, so a mistaken change can be put right before anything is erased. The leaving plan, Part 8; #453; #1187.';
