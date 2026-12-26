-- Who may collect a child early, the list of people a school lets collect,
-- and the office recording a collection at reception after checking an ID
-- (should-have b49: office release A5a and A5b; audit F-012 c and F-100 c;
-- Harsh, 30 November and 5 December 2026).
--
-- WHY THIS EXISTS. At 11:40 Aarav's father is at reception to take him to the
-- doctor. Today the office has nowhere to record it: the class attendance
-- page says only Present, Absent or leave, his Class teacher hears nothing,
-- and his mother learns of it only if someone phones her. Harsh decided that
-- a child is collected early at reception after the office checks the
-- person's ID (the school's own parent ID card, or another photo ID; 30
-- November), that whether anyone other than the parents may collect is the
-- school's own choice, settled in its onboarding week, with no default: early
-- collection stays off until the school names who may collect (F-100 c), and
-- that each school also picks whether the office or the parents add names to
-- the list (F-012 c).
--
-- Mrs Gupta (office) at Sunrise School, set to "Parents only", marks Aarav
-- (3-A) collected at 11:42 by his father, Rajesh Kumar, school parent ID card
-- checked; Aarav's family and Mrs Iyer (Class teacher of 3-A) read it at
-- once, and 3-A's attendance register for the day shows "Left early at
-- 11:42". His grandfather, Ramesh Kumar, cannot be marked as collecting him
-- there. At a school set to "Parents and the people the family lists",
-- Sunita (his mother) adds Ramesh to the list from the family's sign-in, and
-- Mrs Gupta marks Aarav collected by him once his photo ID is checked.
--
-- WHAT IT DOES.
--   §1 The setting early_collection (school_settings): "parents_only",
--      "family_list" (the parents and the people the family lists) or
--      "office_list" (the parents and the people the office lists). A school
--      with no row has early collection off (F-100 c): nobody is recorded as
--      collecting. school_setting_is_valid() is widened with it; the admin
--      saves it as every other setting. early_collection_rule() reads it.
--   §2 early_collection_people: the people other than the parents a family's
--      child may be collected by, at a school that keeps a list (name,
--      relation, phone), with who added each and when, and who took them off
--      the list and when (a name taken off stays, so the record keeps who
--      was on the list on any day). When the school changes who keeps the
--      list (Family list and Office list, or either to Parents only or off),
--      everyone on it is taken off, by whoever changed the setting: a name
--      counts only while the side that added it keeps the list, so a person
--      the office never saw is not handed a child at an "office_list" school,
--      and old names do not come back with an old setting. Each name keeps
--      the side that added it, and adding a name holds the school's
--      setting until done, so a name added at the very moment the setting
--      changes is taken off with the rest or refused. Read by the admin, the staff whose reach
--      gives them the child's family or his admission (pupils.family,
--      pupils.admit), and his family. Written only through §4.
--   §3 early_collections: each time a child was collected early: by whom
--      (one of his parents, or a person on the list, the name and relation
--      kept as they were then), the ID the office checked, who recorded it
--      and when; and, if it was recorded in error, who said so and when.
--      Read by whoever reads the list (the admin, pupils.family or
--      pupils.admit reach, his family) and by his Class teacher of the day.
--      Written only through §4.
--   §4 add_collect_person() and remove_collect_person(): at a "family_list"
--      school only the child's family (his confirmed parent, while he is at
--      the school, naming which parent is acting); at an "office_list" school
--      only the office and the admin (pupils.admit within reach). At a
--      "parents_only" school, or one with early collection off, nobody.
--      record_early_collection(): the office and the admin (pupils.admit
--      within reach), on the day itself, once a day, while the child is at
--      the school, once an ID was checked, and only by one of his parents or,
--      at a school that keeps a list, by a person on it.
--      early_collection_in_error(): the office and the admin (pupils.admit
--      within reach), the same day, so a colleague at reception can put right
--      a fresh mistake, as with an admission entered in error (#575).
--   §5 Reads for the screens: child_collect_rule() (the school's rule for a
--      child and what the signed-in person may do with it, for the child's
--      record and the family's page), child_collect_parents() (the parents
--      the office may record as collecting him, for "Collected by"),
--      section_children_collected_early()
--      (the time a child left, for whoever reads the Section's attendance
--      register, never who took him), and early_collections_to_tell_me()
--      (the collections the signed-in member of staff hears of in "For your
--      information": his Class teacher's children).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It widens a check, and adds two tables
-- and functions that the deployed app never reads. Nothing a screen uses
-- today changes.
--
-- Its reverse, supabase/reverse/20261222210000_who_may_collect_a_child_early.sql,
-- deletes the setting's rows, puts school_setting_is_valid() back as
-- 20261209183000 left it, and drops the rest.

set lock_timeout = '10s';

-- ─── §1 the school's rule ────────────────────────────────────────────────────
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
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, and by 20261222210000 with early_collection.';

-- The school's rule for early collection: "parents_only", "family_list" or
-- "office_list", or null while the school has not named who may collect
-- (F-100 c: early collection is off).
create function public.early_collection_rule(p_school uuid) returns text
language sql stable security definer set search_path = '' as $$
  select ss.value #>> '{}'
  from public.school_settings ss
  where ss.school_id = p_school and ss.key = 'early_collection';
$$;
revoke execute on function public.early_collection_rule(uuid) from public, anon, authenticated, service_role;
comment on function public.early_collection_rule(uuid) is
  'A school''s early_collection setting ("parents_only", "family_list", "office_list"), or null while it has named nobody, when early collection is off (audit F-100 c). For the functions of 20261222210000 only.';

-- ─── §2 the list of people who may collect ───────────────────────────────────
create table public.early_collection_people (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  full_name text not null check (char_length(full_name) between 1 and 80),
  relation text not null check (char_length(relation) between 1 and 40),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  -- Who added the person: one of the child's parents (their own pick, at a
  -- "family_list" school) or a member of staff (at an "office_list" school).
  -- The name and relation are kept as they were then.
  added_by_guardian_id uuid,
  added_by_staff_id uuid,
  added_by_name text not null,
  added_by_relation text,
  -- Which side kept the list when the name went in: a name counts only while
  -- that side keeps it (record_early_collection()).
  added_by_side text not null check (added_by_side in ('family', 'office')),
  added_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  removed_by_guardian_id uuid,
  removed_by_staff_id uuid,
  removed_by_name text,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (added_by_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (added_by_guardian_id),
  foreign key (removed_by_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (removed_by_guardian_id),
  foreign key (added_by_staff_id) references public.staff(id) on delete set null,
  foreign key (removed_by_staff_id) references public.staff(id) on delete set null,
  check ((removed_at is null) = (removed_by_name is null))
);
comment on table public.early_collection_people is
  'The people other than his parents a child may be collected early by, at a school that keeps a list (audit F-012 c, F-100 c): name, relation, phone, who added each and when, and who took them off the list and when. Written only through add_collect_person() and remove_collect_person(); 20261222210000.';
create index early_collection_people_student_idx on public.early_collection_people (student_id, added_at);
create index early_collection_people_school_idx on public.early_collection_people (school_id);

alter table public.early_collection_people enable row level security;
grant select on public.early_collection_people to authenticated;
-- No insert, update or delete for anyone signed in: §4 is the only way in.
create policy early_collection_people_read on public.early_collection_people
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('pupils.family'))
    or student_id in (select public.children_in_scope('pupils.admit'))
    or public.is_guardian_of(school_id, student_id)
  );

-- ─── §3 each early collection ────────────────────────────────────────────────
create table public.early_collections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The day and the time, in India.
  collected_on date not null,
  collected_at timestamptz not null default clock_timestamp(),
  -- Who collected him: one of his parents, or a person on the list.
  collector_guardian_id uuid,
  collector_person_id uuid references public.early_collection_people(id) on delete set null,
  collector_name text not null,
  collector_relation text,
  -- The ID the office checked: the school's own parent ID card, or another
  -- photo ID (Harsh, 30 November 2026).
  id_checked text not null check (id_checked in ('parent_card', 'photo_id')),
  recorded_by_staff_id uuid references public.staff(id) on delete set null,
  recorded_by_name text not null,
  in_error_at timestamptz,
  in_error_by_staff_id uuid references public.staff(id) on delete set null,
  in_error_by_name text,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (collector_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (collector_guardian_id),
  check ((in_error_at is null) = (in_error_by_name is null))
);
comment on table public.early_collections is
  'Each time a child was collected early at reception: by whom (a parent or a person on the list, kept as named then), the ID the office checked, who recorded it and when, and whether it was recorded in error (office release A5b; audit F-012 c, F-100 c). Written only through record_early_collection() and early_collection_in_error(); 20261222210000.';
-- Once a day: a second collection of the same child the same day is refused,
-- unless the first was recorded in error.
create unique index early_collections_once_a_day
  on public.early_collections (student_id, collected_on) where in_error_at is null;
create index early_collections_school_day_idx on public.early_collections (school_id, collected_on);

alter table public.early_collections enable row level security;
grant select on public.early_collections to authenticated;
-- No insert, update or delete for anyone signed in: §4 is the only way in.
create policy early_collections_read on public.early_collections
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('pupils.family'))
    or student_id in (select public.children_in_scope('pupils.admit'))
    or public.is_guardian_of(school_id, student_id)
    -- His Class teacher: of the Section he was in on the day.
    or exists (
      select 1
      from public.enrollments e
      where e.school_id = early_collections.school_id
        and e.student_id = early_collections.student_id
        and e.valid_from <= early_collections.collected_on
        and (e.valid_to is null or e.valid_to >= early_collections.collected_on)
        and e.section_id in (select public.registers_i_keep())
    )
  );

-- ─── §4 the writes ───────────────────────────────────────────────────────────

-- Which side may add or take names off a child's list now: 'family' at a
-- "family_list" school when the signed-in person is his family and he is at
-- the school; 'office' at an "office_list" school when the signed-in person
-- reaches his admission (the office, the admin) and he is at the school; else
-- null. Returns the side with the school, for the two writes below.
create function public.collect_list_keeper(p_student uuid)
returns table (school_id uuid, side text)
language sql stable security definer set search_path = '' as $$
  select s.school_id,
         case public.early_collection_rule(s.school_id)
           when 'family_list' then
             case when public.family_may_change(s.id) is not null then 'family' end
           when 'office_list' then
             case when s.id in (select public.children_in_scope('pupils.admit')) then 'office' end
         end
  from public.students s
  where s.id = p_student
    and s.archived_at is null
    and public.child_still_at_school(s.school_id, s.id);
$$;
revoke execute on function public.collect_list_keeper(uuid) from public, anon, authenticated, service_role;
comment on function public.collect_list_keeper(uuid) is
  'Which side the signed-in person keeps a child''s list of people who may collect him on: ''family'' at a "family_list" school (his family, while he is at the school), ''office'' at an "office_list" school (pupils.admit within reach), else null (audit F-012 c). For add_collect_person() and remove_collect_person() only; 20261222210000.';

-- The name and relation of the parent of the child the family says is acting,
-- when the signed-in family may speak for that parent; else no row.
create function public.collect_list_family_actor(p_student uuid, p_who uuid)
returns table (full_name text, relation text)
language sql stable security definer set search_path = '' as $$
  select g.full_name, sg.relation
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student and sg.guardian_id = p_who and sg.denied_at is null
    and public.family_speaks_for(p_student, p_who);
$$;
revoke execute on function public.collect_list_family_actor(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.collect_list_family_actor(uuid, uuid) is
  'The name and relation of the child''s parent the signed-in family names as acting, when the family may speak for them (family_speaks_for()). For add_collect_person() and remove_collect_person() only; 20261222210000.';

create function public.add_collect_person(
  p_student uuid,
  p_name text,
  p_relation text,
  p_phone text,
  p_who uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_keeper record;
  v_name text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
  v_relation text := nullif(btrim(regexp_replace(coalesce(p_relation, ''), '\s+', ' ', 'g')), '');
  v_phone text := public.family_phone(p_phone);
  v_by_name text;
  v_by_relation text;
  v_by_staff uuid;
  v_id uuid;
begin
  -- Hold the school's setting while the name goes in, so an admin changing
  -- who keeps the list at the same moment either waits for this name and
  -- then takes it off with the rest, or goes first and this side is refused.
  perform 1
  from public.school_settings ss
  join public.students s on s.school_id = ss.school_id
  where s.id = p_student and ss.key = 'early_collection'
  for share of ss;

  select * into v_keeper from public.collect_list_keeper(p_student);
  if v_keeper.side is null then
    raise exception 'this school''s setting does not let you add people who may collect this child'
      using errcode = 'insufficient_privilege';
  end if;

  if v_keeper.side = 'family' then
    select a.full_name, a.relation into v_by_name, v_by_relation
    from public.collect_list_family_actor(p_student, p_who) a;
    if v_by_name is null then
      raise exception 'say which of the child''s parents is adding the person'
        using errcode = 'invalid_parameter_value', hint = 'who';
    end if;
  else
    select st.id, st.full_name into v_by_staff, v_by_name
    from public.staff st
    where st.id = public.my_staff_id(v_keeper.school_id);
  end if;

  if v_name is null or char_length(v_name) > 80 then
    raise exception 'write the person''s name, at most 80 letters'
      using errcode = 'invalid_parameter_value', hint = 'name';
  end if;
  if v_relation is null or char_length(v_relation) > 40 then
    raise exception 'write how the person is related to the child, at most 40 letters'
      using errcode = 'invalid_parameter_value', hint = 'relation';
  end if;
  if v_phone is null then
    raise exception 'write the person''s mobile number, ten digits'
      using errcode = 'invalid_parameter_value', hint = 'phone';
  end if;
  -- A list a reception desk can read at a glance.
  if (select count(*) from public.early_collection_people p
      where p.student_id = p_student and p.removed_at is null
        and p.added_by_side = v_keeper.side) >= 10 then
    raise exception 'a child''s list holds at most ten people'
      using errcode = 'check_violation', hint = 'full';
  end if;

  insert into public.early_collection_people (
    school_id, student_id, full_name, relation, phone,
    added_by_guardian_id, added_by_staff_id, added_by_name, added_by_relation, added_by_side
  ) values (
    v_keeper.school_id, p_student, v_name, v_relation, v_phone,
    case when v_keeper.side = 'family' then p_who end, v_by_staff, v_by_name,
    case when v_keeper.side = 'family' then v_by_relation end, v_keeper.side
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.add_collect_person(uuid, text, text, text, uuid) from public, anon, service_role;
grant execute on function public.add_collect_person(uuid, text, text, text, uuid) to authenticated;
comment on function public.add_collect_person(uuid, text, text, text, uuid) is
  'Adds a person who may collect a child early (name, relation, mobile): at a "family_list" school only his family, naming which parent is acting (p_who); at an "office_list" school only the office and the admin (pupils.admit within reach); while he is at the school; at most ten on the list (audit F-012 c). Returns the new row''s id; 20261222210000.';

create function public.remove_collect_person(p_person uuid, p_who uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid;
  v_keeper record;
  v_by_name text;
  v_by_staff uuid;
begin
  select p.student_id into v_student
  from public.early_collection_people p
  where p.id = p_person and p.removed_at is null;

  select * into v_keeper from public.collect_list_keeper(v_student);
  if v_student is null or v_keeper.side is null then
    raise exception 'this school''s setting does not let you take people off this child''s list'
      using errcode = 'insufficient_privilege';
  end if;

  if v_keeper.side = 'family' then
    select a.full_name into v_by_name from public.collect_list_family_actor(v_student, p_who) a;
    if v_by_name is null then
      raise exception 'say which of the child''s parents is taking the person off'
        using errcode = 'invalid_parameter_value', hint = 'who';
    end if;
  else
    select st.id, st.full_name into v_by_staff, v_by_name
    from public.staff st
    where st.id = public.my_staff_id(v_keeper.school_id);
  end if;

  update public.early_collection_people p
     set removed_at = clock_timestamp(),
         removed_by_guardian_id = case when v_keeper.side = 'family' then p_who end,
         removed_by_staff_id = v_by_staff,
         removed_by_name = v_by_name
   where p.id = p_person and p.removed_at is null;
end;
$$;
revoke execute on function public.remove_collect_person(uuid, uuid) from public, anon, service_role;
grant execute on function public.remove_collect_person(uuid, uuid) to authenticated;
comment on function public.remove_collect_person(uuid, uuid) is
  'Takes a person off a child''s list of people who may collect him, by the same side that adds them (add_collect_person()). The row stays, with who took it off and when, so the record keeps who was on the list on any day; 20261222210000.';

-- When the school changes who keeps the list, everyone on it is taken off
-- (audit F-012 c): a name counts only while the side that added it keeps the
-- list. Family list to Office list (or back), and either of them to Parents
-- only or off (the setting's row removed), each empty the list; saving the
-- same choice again changes nothing. The rows stay, taken off by whoever
-- changed the setting, so the record keeps who was on the list on any day.
-- A school being deleted takes its lists with it, so nothing is done then.
create function public.early_collection_list_ends_with_its_keeper()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_before text;
  v_after text;
  v_by_staff uuid;
  v_by_name text;
begin
  v_before := case old.value #>> '{}' when 'family_list' then 'family' when 'office_list' then 'office' end;
  if tg_op = 'UPDATE' and new.key = 'early_collection' then
    v_after := case new.value #>> '{}' when 'family_list' then 'family' when 'office_list' then 'office' end;
  end if;
  if v_before is null or v_before is not distinct from v_after then
    return null;
  end if;
  if not exists (select 1 from public.schools sc where sc.id = old.school_id) then
    return null;
  end if;

  select st.id, st.full_name into v_by_staff, v_by_name
  from public.staff st
  where st.id = public.my_staff_id(old.school_id);

  update public.early_collection_people p
     set removed_at = clock_timestamp(),
         removed_by_staff_id = v_by_staff,
         removed_by_name = coalesce(v_by_name, 'the school')
   where p.school_id = old.school_id and p.removed_at is null;
  return null;
end;
$$;
revoke execute on function public.early_collection_list_ends_with_its_keeper() from public, anon, authenticated, service_role;
comment on function public.early_collection_list_ends_with_its_keeper() is
  'Takes everyone off a school''s lists of people who may collect a child early when the school changes who keeps the list (family_list, office_list, or neither), taken off by whoever changed the setting (audit F-012 c). Trigger on school_settings; 20261222210000.';
create trigger early_collection_list_ends_with_its_keeper
  after update or delete on public.school_settings
  for each row when (old.key = 'early_collection')
  execute function public.early_collection_list_ends_with_its_keeper();

create function public.record_early_collection(
  p_student uuid,
  p_parent uuid,
  p_person uuid,
  p_id_checked text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_rule text;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_name text;
  v_relation text;
  v_by_staff uuid;
  v_by_name text;
  v_id uuid;
begin
  -- The office and the admin, for a child their reach gives them, while he
  -- is at the school.
  select s.school_id into v_school
  from public.students s
  where s.id = p_student
    and s.archived_at is null
    and s.id in (select public.children_in_scope('pupils.admit'))
    and public.child_still_at_school(s.school_id, s.id);
  if v_school is null then
    raise exception 'only the office records a child collected early, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;

  v_rule := public.early_collection_rule(v_school);
  if v_rule is null then
    raise exception 'early collection is off until the school names who may collect'
      using errcode = 'insufficient_privilege', hint = 'off';
  end if;

  if (p_parent is null) = (p_person is null) then
    raise exception 'say who is collecting the child: one of his parents or a person on his list'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;

  if p_parent is not null then
    select g.full_name, sg.relation into v_name, v_relation
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and sg.school_id = v_school
      and sg.guardian_id = p_parent and sg.denied_at is null;
    if v_name is null then
      raise exception 'that person is not one of the child''s parents'
        using errcode = 'invalid_parameter_value', hint = 'who';
    end if;
  else
    if v_rule = 'parents_only' then
      raise exception 'only the child''s parents may collect him at this school'
        using errcode = 'insufficient_privilege', hint = 'parents_only';
    end if;
    -- Only a name added by the side that keeps the list now.
    select p.full_name, p.relation into v_name, v_relation
    from public.early_collection_people p
    where p.id = p_person and p.student_id = p_student and p.school_id = v_school
      and p.removed_at is null
      and p.added_by_side = case v_rule when 'family_list' then 'family' when 'office_list' then 'office' end;
    if v_name is null then
      raise exception 'that person is not on the child''s list'
        using errcode = 'insufficient_privilege', hint = 'not_listed';
    end if;
  end if;

  if p_id_checked is null or p_id_checked not in ('parent_card', 'photo_id') then
    raise exception 'check the person''s ID first: the school''s parent ID card or another photo ID'
      using errcode = 'invalid_parameter_value', hint = 'id_checked';
  end if;

  if exists (
    select 1 from public.early_collections c
    where c.student_id = p_student and c.collected_on = v_today and c.in_error_at is null
  ) then
    raise exception 'the child was already collected early today'
      using errcode = 'unique_violation', hint = 'already';
  end if;

  select st.id, st.full_name into v_by_staff, v_by_name
  from public.staff st
  where st.id = public.my_staff_id(v_school);

  insert into public.early_collections (
    school_id, student_id, collected_on, collector_guardian_id, collector_person_id,
    collector_name, collector_relation, id_checked, recorded_by_staff_id, recorded_by_name
  ) values (
    v_school, p_student, v_today, p_parent, p_person,
    v_name, v_relation, p_id_checked, v_by_staff, coalesce(v_by_name, 'The office')
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.record_early_collection(uuid, uuid, uuid, text) from public, anon, service_role;
grant execute on function public.record_early_collection(uuid, uuid, uuid, text) to authenticated;
comment on function public.record_early_collection(uuid, uuid, uuid, text) is
  'Records a child collected early at reception, now (office release A5b; audit F-012 c, F-100 c): by the office or the admin (pupils.admit within reach), while he is at the school, once a day, once the person''s ID was checked (parent_card or photo_id), by one of his parents (p_parent, a link not denied) or, at a "family_list" or "office_list" school, a person on his list added by the side that keeps it now (p_person). Refused while the school has not named who may collect. Returns the new row''s id; 20261222210000.';

create function public.early_collection_in_error(p_collection uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.early_collections;
  v_me uuid;
  v_name text;
begin
  select * into v_row from public.early_collections c
  where c.id = p_collection and c.in_error_at is null;
  v_me := public.my_staff_id(v_row.school_id);

  -- The same reach child_collect_rule() calls may_mark_wrong, so the screen
  -- offers "Wrong entry" to exactly those this lets through.
  if v_row.id is null
     or v_row.collected_on <> (now() at time zone 'Asia/Kolkata')::date
     or v_me is null
     or not (v_row.school_id in (select public.schools_i_admin())
             or v_row.student_id in (select public.children_in_scope('pupils.admit')))
  then
    raise exception 'only the office or the admin says it was recorded in error, on the same day'
      using errcode = 'insufficient_privilege';
  end if;

  select st.full_name into v_name from public.staff st where st.id = v_me;
  update public.early_collections c
     set in_error_at = clock_timestamp(),
         in_error_by_staff_id = v_me,
         in_error_by_name = coalesce(v_name, 'The office')
   where c.id = p_collection;
end;
$$;
revoke execute on function public.early_collection_in_error(uuid) from public, anon, service_role;
grant execute on function public.early_collection_in_error(uuid) to authenticated;
comment on function public.early_collection_in_error(uuid) is
  'Marks an early collection recorded in error (the wrong child, say): by the office or the admin (pupils.admit within reach), on the same day, as with an admission entered in error (#575). The row stays, with who said so and when; the register''s line and the Class teacher''s item go, and the family reads that it was recorded in error; 20261222210000.';

-- ─── §5 the reads ────────────────────────────────────────────────────────────

-- The school's rule for a child, and what the signed-in person may do with
-- it, for the child's record and the family's page. A row only for whoever
-- reads the list (the admin, pupils.family or pupils.admit reach, his
-- family).
create function public.child_collect_rule(p_student uuid)
returns table (rule text, keeps_list text, may_add boolean, may_record boolean, may_mark_wrong boolean)
language sql stable security definer set search_path = '' as $$
  select r.rule,
         case r.rule when 'family_list' then 'family' when 'office_list' then 'office' end,
         coalesce((select k.side is not null from public.collect_list_keeper(s.id) k), false),
         (r.rule is not null
          and s.archived_at is null
          and s.id in (select public.children_in_scope('pupils.admit'))
          and public.child_still_at_school(s.school_id, s.id)),
         -- early_collection_in_error()'s reach; the day is on each collection.
         (s.school_id in (select public.schools_i_admin())
          or s.id in (select public.children_in_scope('pupils.admit')))
  from public.students s
  cross join lateral (select public.early_collection_rule(s.school_id) as rule) r
  where s.id = p_student
    and (
      s.school_id in (select public.schools_i_admin())
      or s.id in (select public.children_in_scope('pupils.family'))
      or s.id in (select public.children_in_scope('pupils.admit'))
      or public.is_guardian_of(s.school_id, s.id)
    );
$$;
revoke execute on function public.child_collect_rule(uuid) from public, anon, service_role;
grant execute on function public.child_collect_rule(uuid) to authenticated;
comment on function public.child_collect_rule(uuid) is
  'A child''s school''s rule for early collection (null: off, F-100 c), who keeps his list (''family'' or ''office'', F-012 c), whether the signed-in person may add or take off names now, whether they may record a collection, and whether they may mark one of today''s recorded in error; a row only for whoever reads his list; 20261222210000.';

-- The parents the office may record as collecting a child, for "Collected
-- by": his parents and guardians, as record_early_collection() accepts them,
-- leaving out one whose sign-in answered that the child is not theirs (only
-- that sign-in sets denied_at; the office clears it by correcting the
-- sign-in). Only for whoever may record a
-- collection for him now (child_collect_rule()'s may_record), who need not
-- read his family's contacts; names and relations only.
create function public.child_collect_parents(p_student uuid)
returns table (guardian_id uuid, full_name text, relation text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, sg.relation
  from public.students s
  join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id and sg.denied_at is null
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where s.id = p_student
    and exists (select 1 from public.child_collect_rule(s.id) r where r.may_record)
  order by sg.is_primary_contact desc, g.full_name;
$$;
revoke execute on function public.child_collect_parents(uuid) from public, anon, service_role;
grant execute on function public.child_collect_parents(uuid) to authenticated;
comment on function public.child_collect_parents(uuid) is
  'A child''s parents and guardians (id, name, relation), leaving out one whose sign-in answered that the child is not theirs until the office corrects the sign-in, for "Collected by" when the office records an early collection: only for whoever child_collect_rule() says may record one for him now; 20261222210000.';

-- When each child of a Section was collected early on a day, for the class
-- attendance page's "Left early at 11:42": to whoever reads that Section's
-- attendance register that day (as section_children_on_leave()), never who
-- took him or which ID was checked.
create function public.section_children_collected_early(p_section uuid, p_day date)
returns table (student_id uuid, collected_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.student_id, c.collected_at
  from public.sections sec
  join public.enrollments e
    on e.section_id = sec.id and e.school_id = sec.school_id
   and e.valid_from <= p_day and (e.valid_to is null or e.valid_to >= p_day)
  join public.early_collections c
    on c.student_id = e.student_id and c.school_id = e.school_id
   and c.collected_on = p_day and c.in_error_at is null
  where sec.id = p_section
    and (
      sec.school_id in (select public.schools_i_admin())
      or sec.id in (select public.sections_in_scope('attendance.see'))
      or sec.id in (select public.sections_in_scope('attendance.mark'))
      or sec.id in (select public.registers_i_keep())
      or (sec.id, p_day) in (select rc.section_id, rc.day from public.registers_i_cover() rc)
    );
$$;
revoke execute on function public.section_children_collected_early(uuid, date) from public, anon, service_role;
grant execute on function public.section_children_collected_early(uuid, date) to authenticated;
comment on function public.section_children_collected_early(uuid, date) is
  'When each child of a Section was collected early on a day (not recorded in error), for the class attendance page''s "Left early at 11:42": to whoever reads that Section''s register that day, never who took him; 20261222210000.';

-- The early collections the signed-in member of staff hears of in "For your
-- information" (office release A5b: "3-A's Class teacher is told at once"):
-- those of the children of the Sections she is Class teacher of, on the day.
-- The admin is told nothing item by item. A collection recorded in error
-- comes with in_error_at, so the item can go.
create function public.early_collections_to_tell_me(p_since timestamptz)
returns table (
  id uuid,
  school_id uuid,
  student_id uuid,
  student_name text,
  section_id uuid,
  collected_at timestamptz,
  collector_name text,
  collector_relation text,
  in_error_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select distinct on (c.id)
         c.id, c.school_id, c.student_id, s.full_name, e.section_id, c.collected_at,
         c.collector_name, c.collector_relation, c.in_error_at
  from public.early_collections c
  join public.students s on s.id = c.student_id and s.school_id = c.school_id
  join public.enrollments e
    on e.school_id = c.school_id and e.student_id = c.student_id
   and e.valid_from <= c.collected_on and (e.valid_to is null or e.valid_to >= c.collected_on)
  join public.my_responsibilities() r
    on r.school_id = c.school_id and r.code = 'class_teacher' and r.section_id = e.section_id
  where c.collected_at >= p_since
  order by c.id;
$$;
revoke execute on function public.early_collections_to_tell_me(timestamptz) from public, anon, service_role;
grant execute on function public.early_collections_to_tell_me(timestamptz) to authenticated;
comment on function public.early_collections_to_tell_me(timestamptz) is
  'The early collections since a time that the signed-in member of staff hears of in "For your information": her own Sections'' children, as their Class teacher (office release A5b). The admin is told nothing item by item; 20261222210000.';

reset lock_timeout;
