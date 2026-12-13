-- Reverse of 20261213160000_admin_arranges_substitutions.sql: sections_i_arrange()
-- goes back to the Substitution in Charge and the principal for any Class
-- nobody holds it for, as 20261115060000_timetable_and_cover.sql set it. The
-- admin then arranges only where they hold the Substitution in Charge.
-- sections_i_am_reminded_of() goes; "Waiting for you" asks it, so run this
-- after that code is gone. Nothing is stored by either function, so nothing
-- else changes.

set lock_timeout = '10s';

drop function if exists public.sections_i_am_reminded_of();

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
    );
$$;
revoke execute on function public.sections_i_arrange() from public, anon;
grant execute on function public.sections_i_arrange() to authenticated;
comment on function public.sections_i_arrange() is
  'The Sections whose cover the signed-in person arranges today: by their Arrangement in-charge (its Classes, or the whole school), and for the principal every Class nobody holds it for (the owner, 15 November 2026, decision 3a).';
