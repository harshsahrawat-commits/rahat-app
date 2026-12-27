-- An ability the admin gives one person for one Section ends with that
-- Section's year, once the school has started the next session (#1741). Until
-- now it ran on: Mr Amit Kumar, given "See health" for 3-A in 2026-27, still
-- reached every child whose last place was that 3-A after 2027-28 began. #1720
-- asks the same of a Class teacher's own job; that is a change of its own.
--
-- The access rule works it out each time it asks, in the one list all its
-- functions read (my_abilities()). Nothing is written on the row, so reopening
-- 2026-27 gives the ability back by itself, with the last day the admin gave
-- it; a corrected last day of the year holds at once; and one still to begin
-- never opens a Section whose year is over. Someone whose last day at the
-- school has passed holds nothing either way (my_staffing()). The year ends
-- only when someone starts the next session, never by the calendar alone, and
-- the ability holds through the year's own last day.
--
-- Not touched: an ability for the whole school or for some Classes, which is
-- for no one year; one TAKEN AWAY for a Section, since ending that would open
-- the children again; and "admit children" (pupils.admit), because a leaving
-- of 31 March is typed in April: children_i_admit() (20261223115000) already
-- keeps it, past the Section's year, to a child of that very Section who is
-- still admitted, and the guards and screens of a leaving ask for the
-- permission itself. It holds until the admin ends it, as today.
--
--   1. section_year_over(): the last day of a Section's year, when the school
--      has moved on from it.
--   2. my_abilities(), of 20261226120000, leaves such an ability out from the
--      day after.
--   3. staff_abilities_guard(), of 20261003120000, refuses a new one that
--      would begin after that day (ability_session_over): it would open nothing.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Same functions, same inputs and
-- answers; that app shows such an ability as still held, and says "try again"
-- to the one new refusal, which only a page left open since before the start
-- can meet.
--
-- REVERSE: supabase/reverse/20261226190000_an_ability_for_one_section_ends_with_its_year.sql.

set lock_timeout = '10s';

create function public.section_year_over(p_section uuid) returns date
language sql stable security definer set search_path = '' as $$
  select ses.ends_on
  from public.sections sec
  join public.academic_sessions ses on ses.id = sec.session_id
  join public.schools sch on sch.id = sec.school_id
  join public.academic_sessions now_ses on now_ses.id = sch.current_session_id
  where sec.id = p_section and ses.starts_on < now_ses.starts_on;
$$;
revoke execute on function public.section_year_over(uuid) from public, anon, authenticated, service_role;
comment on function public.section_year_over(uuid) is
  'The last day of a Section''s school year once the school has started a later session; null while that year is the current one, or still to come. Called only by the access rule''s functions (#1741).';

create or replace function public.my_abilities(p_code text)
  returns table (school_id uuid, given boolean, scope text, class_level_ids uuid[], section_id uuid)
  language sql stable security definer set search_path = '' as $$
  select a.school_id, a.given, a.scope, a.class_level_ids, a.section_id
  from public.staff_abilities a
  join public.my_staffing() me on me.staff_id = a.staff_id and me.school_id = a.school_id
  where a.code = p_code
    and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    -- One given for a Section ends with its year (#1741); one taken away stands, and "admit
    -- children" holds on for the children of that Section still to be recorded as left.
    and (not a.given or a.section_id is null or p_code = 'pupils.admit'
         or coalesce(public.section_year_over(a.section_id) >= (now() at time zone 'Asia/Kolkata')::date, true))
    -- Being in the Office wins over "admit children" taken away on the Staff page.
    and (a.given or p_code <> 'pupils.admit' or not public.department_gives(a.school_id, a.staff_id, p_code))
  union all
  select me.school_id, true, 'school', null::uuid[], null::uuid
  from public.my_staffing() me
  where public.department_gives(me.school_id, me.staff_id, p_code);
$$;

create or replace function public.staff_abilities_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.staff_id is distinct from old.staff_id
       or new.school_id is distinct from old.school_id
       or new.code is distinct from old.code
       or new.given is distinct from old.given
       or new.scope is distinct from old.scope
       or new.class_level_ids is distinct from old.class_level_ids
       or new.section_id is distinct from old.section_id
       or new.valid_from is distinct from old.valid_from
       or new.created_by is distinct from old.created_by
    then
      raise exception 'an ability keeps its person, what it is, where it applies and when it starts (ability %)', old.id
        using errcode = 'check_violation', hint = 'ability_moves';
    end if;
    if old.valid_to is not null and new.valid_to is distinct from old.valid_to then
      raise exception 'an ability that has ended stays ended (ability %)', old.id
        using errcode = 'check_violation', hint = 'ability_is_dated';
    end if;
    return new;
  end if;
  -- INSERT
  if exists (
    select 1 from public.staff st join public.staff_kinds k on k.id = st.kind_id
    where st.id = new.staff_id and k.built_in_key = 'admin'
  ) then
    raise exception 'the admin''s reach is the admin kind''s (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_not_for_admin';
  end if;
  if exists (
    select 1 from public.staff st join public.staff_kinds k on k.id = st.kind_id
    where st.id = new.staff_id and k.no_sign_in
  ) then
    raise exception 'a person who never signs in holds no abilities (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_no_sign_in';
  end if;
  if new.class_level_ids is not null and (
    cardinality(new.class_level_ids) <> (select count(distinct x) from unnest(new.class_level_ids) as x)
    or exists (
      select 1 from unnest(new.class_level_ids) as x
      where not exists (
        select 1 from public.class_levels cl where cl.id = x and cl.school_id = new.school_id
      )
    )
  ) then
    raise exception 'the Classes must be this school''s, each once (ability for staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_class_unknown';
  end if;
  -- Said of this school's own Sections alone; another's is refused by the key.
  if new.given and new.section_id is not null and new.code <> 'pupils.admit' and new.valid_from > public.section_year_over(new.section_id)
     and exists (select 1 from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id) then
    raise exception 'the Section''s year was over before this ability begins (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_session_over';
  end if;
  new.created_by := public.my_staff_id(new.school_id);
  return new;
end;
$$;
comment on function public.staff_abilities_guard() is
  'An ability is given or taken from one person who signs in and is not the admin, for this school''s Classes or Section; once recorded only its end date (once) and note change; one given for a Section of a year the school has moved on from begins within that year, "admit children" apart (#1741); the admin who recorded it is stamped (#225).';
