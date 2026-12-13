-- The admin arranges substitutions too (the owner, 13 December 2026: "Let the
-- admin also arrange substitutions"). Until now sections_i_arrange() answered
-- the Substitution in Charge of some Classes and the principal for any Class
-- nobody holds it for (decision 3a, 15 November 2026), so an admin who held
-- no such responsibility was told on the Substitution page that others
-- arrange it, although the admin may do anything inside the school. Now the
-- admin arranges for every Section of their school, beside whoever holds it.
--
-- Only this function changes. Everything that asks it follows: the Substitution
-- page and its side menu row, marking a teacher absent, confirming and
-- calling off substitutes (arranges_for_lesson(), arranges_for_staff()), the
-- school's absences (schools_i_arrange()) and the rulebook lines for
-- Substitution in Charge. Who is told about a leaver's lessons
-- (cover_arrangers_on()) does not ask it, so the admin is not added there.
--
-- Being able to arrange is not being reminded. "Waiting for you" asks
-- sections_i_am_reminded_of() below: whoever holds the job, the principal for
-- the Classes nobody holds, and the admin only for a Section nobody else
-- arranges (no Substitution in Charge and no principal with a sign-in, as
-- cover_arrangers_on() finds them), so nobody is reminded twice and a school
-- run by its admin alone still has someone told.
-- Reverse: supabase/reverse/20261213160000_admin_arranges_substitutions.sql.

create or replace function public.sections_i_arrange() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select r.school_id, r.class_level_ids
    from public.my_responsibilities() r
    where r.code = 'arrangement_in_charge'
  ),
  held as (
    select ra.school_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    cross join today
    where ra.code = 'arrangement_in_charge'
      and ra.school_id in (select public.schools_i_principal())
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  )
  select sec.id from public.sections sec
  where exists (
    select 1 from mine m
    where m.school_id = sec.school_id
      and (m.class_level_ids is null or sec.class_level_id = any (m.class_level_ids))
  )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_principal())
    and not exists (
      select 1 from held h
      where h.school_id = sec.school_id
        and (h.class_level_ids is null or sec.class_level_id = any (h.class_level_ids))
    )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_admin());
$$;
revoke execute on function public.sections_i_arrange() from public, anon;
grant execute on function public.sections_i_arrange() to authenticated;
comment on function public.sections_i_arrange() is
  'The Sections whose substitutions the signed-in person arranges today: by their Arrangement in-charge (its Classes, or the whole school), for the principal every Class nobody holds it for (the owner, 15 November 2026, decision 3a), and for the admin every Section of their school (the owner, 13 December 2026).';

-- The Sections whose substitutions "Waiting for you" reminds the signed-in
-- person of today: those sections_i_arrange() gives them by the job or as
-- the principal, and, for the admin, each Section of their school that
-- nobody else arranges (cover_arrangers_on() finds no one for it today).
create function public.sections_i_am_reminded_of() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select r.school_id, r.class_level_ids
    from public.my_responsibilities() r
    where r.code = 'arrangement_in_charge'
  ),
  held as (
    select ra.school_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    cross join today
    where ra.code = 'arrangement_in_charge'
      and ra.school_id in (select public.schools_i_principal())
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  )
  select sec.id from public.sections sec
  where exists (
    select 1 from mine m
    where m.school_id = sec.school_id
      and (m.class_level_ids is null or sec.class_level_id = any (m.class_level_ids))
  )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_principal())
    and not exists (
      select 1 from held h
      where h.school_id = sec.school_id
        and (h.class_level_ids is null or sec.class_level_id = any (h.class_level_ids))
    )
  union
  select sec.id from public.sections sec cross join today
  where sec.school_id in (select public.schools_i_admin())
    and not exists (select 1 from public.cover_arrangers_on(sec.school_id, sec.id, today.d, null));
$$;
revoke execute on function public.sections_i_am_reminded_of() from public, anon;
grant execute on function public.sections_i_am_reminded_of() to authenticated;
comment on function public.sections_i_am_reminded_of() is
  'The Sections whose substitutions "Waiting for you" reminds the signed-in person of today: as sections_i_arrange() gives them by the Substitution in Charge or as the principal, and for the admin only a Section nobody else arranges (cover_arrangers_on() finds no one), so nobody is reminded twice (the owner, 13 December 2026).';
