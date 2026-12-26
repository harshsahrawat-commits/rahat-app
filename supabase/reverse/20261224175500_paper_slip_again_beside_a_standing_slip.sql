-- Reverses 20261224175500_paper_slip_again_beside_a_standing_slip.sql:
-- paper_form_families() as 20261223060000 left it, with three columns and
-- only the families not yet done, so "Signed on paper" is no longer offered
-- again beside a family whose slip stands; the column record_again goes, so
-- the function is dropped and made again. Slips recorded again meanwhile
-- stay; the newest not marked a mistake still counts.

set lock_timeout = '10s';

drop function public.paper_form_families(uuid[]);
create function public.paper_form_families(p_notices uuid[])
returns table (notice_id uuid, student_id uuid, signed_on text)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  given as materialized (
    select n.id, n.school_id, n.closed_at is not null as closed,
           (n.id in (select public.notices_i_sent())
            or n.id in (select public.notices_i_hold())
            or n.school_id in (select public.schools_i_admin())
            or n.school_id in (select public.schools_i_principal())) as whole
      from public.notices n
      join public.notice_attachments a on a.notice_id = n.id and a.families_sign is not null
     where n.id = any (p_notices) and n.withdrawn_at is null
       and public.is_school_staff(n.school_id)
  ),
  my_children as materialized (
    select distinct e.school_id, e.student_id
      from public.my_responsibilities() mr
      join public.enrollments e on e.school_id = mr.school_id and e.section_id = mr.section_id
      join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
      cross join today
     where mr.code = 'class_teacher'
       and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
       and e.school_id in (select g.school_id from given g where not g.whole)
  ),
  waiting as (
    select g.id, g.closed, r.student_id,
           case
             when public.paper_form_standing(g.id, r.student_id) is not null then 'paper'
             when exists (
               select 1 from public.signed_copies c
                where c.notice_id = g.id and c.student_id = r.student_id and c.completed_at is not null
             ) then 'rahat'
           end as signed_on
      from given g
      join public.notice_recipients r on r.notice_id = g.id and r.student_id is not null and r.done_at is null
     where g.whole
        or exists (select 1 from my_children m where m.school_id = g.school_id and m.student_id = r.student_id)
  )
  select w.id, w.student_id, w.signed_on
    from waiting w
   where not w.closed or w.signed_on is not null;
$$;
revoke execute on function public.paper_form_families(uuid[]) from public, anon;
grant execute on function public.paper_form_families(uuid[]) to authenticated;
comment on function public.paper_form_families(uuid[]) is
  'Of the notices given that carry a form each family signs and are not withdrawn, the families not yet done whose answer the signed-in member of staff follows (paper_form_follower()''s rule, worked out once for all the notices), each with signed_on: paper or rahat where the form is signed already and only a file is still to come, otherwise null; "Signed on paper" shows beside those with null. On a notice closed past its deadline (20261223050000), which takes no slip, only those signed already.';
