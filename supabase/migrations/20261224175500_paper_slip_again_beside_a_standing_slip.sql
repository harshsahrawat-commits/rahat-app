-- A paper slip saved with the wrong answer can be recorded again (should-have
-- a80, #1779; the coordinator's choice of 23 December 2026, for Harsh to
-- overrule). Mr Rao (teacher; Class teacher of 3-A) saves Gave consent for
-- Aarav's slip, which says No consent: record_signed_on_paper() already takes
-- a newer slip for the family, and the newest not marked a mistake counts
-- (paper_form_standing()), but "Signed on paper" showed only beside a family
-- still waiting, because paper_form_families() listed only those. Once
-- Aarav's family was done, nobody who may record his slip could correct the
-- answer. Mistake stays for a slip recorded beside the wrong child.
--
-- paper_form_families() keeps its rule of who follows which family and its
-- three columns, and gains a fourth, record_again: true where the family's
-- slip stands and the notice still takes a slip (not closed past its
-- deadline, not withdrawn), so a screen offers "Signed on paper" again beside
-- the family's answer to whoever may record it, without working out for
-- itself whether the notice is still open. Besides the families not yet done,
-- it now also lists, on a notice still open, the families done by a slip that
-- stands, with signed_on 'paper'. A family that finished signing on Rahat has
-- no slip that stands (record_signed_on_paper() refuses one after, and no copy
-- on Rahat finishes while one stands), so it is never offered a slip again. A
-- closed notice still lists only the families waiting that signed already
-- (owing a file), none of them to record again; a withdrawn notice lists
-- nobody.
--
-- A new column changes what the function returns, so it is dropped and made
-- again in this one transaction, with its grants. No deployed screen reads it
-- yet, and the staff screens of #1772 read only the first three columns and
-- look up only the families still waiting, so the extra rows and the column
-- change nothing there until the button that uses them (#1779).

drop function public.paper_form_families(uuid[]);
create function public.paper_form_families(p_notices uuid[])
returns table (notice_id uuid, student_id uuid, signed_on text, record_again boolean)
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
  -- The families the person follows on each notice, waiting or done, with whether a slip of theirs stands.
  followed as (
    select g.id, g.closed, r.student_id, r.done_at,
           public.paper_form_standing(g.id, r.student_id) is not null as on_paper
      from given g
      join public.notice_recipients r on r.notice_id = g.id and r.student_id is not null
     where g.whole
        or exists (select 1 from my_children m where m.school_id = g.school_id and m.student_id = r.student_id)
  ),
  waiting as (
    select f.id, f.closed, f.student_id, f.on_paper,
           case
             when f.on_paper then 'paper'
             when exists (
               select 1 from public.signed_copies c
                where c.notice_id = f.id and c.student_id = f.student_id and c.completed_at is not null
             ) then 'rahat'
           end as signed_on
      from followed f
     where f.done_at is null
  )
  select w.id, w.student_id, w.signed_on, w.on_paper and not w.closed
    from waiting w
   where not w.closed or w.signed_on is not null
  union all
  -- Done on an open notice by a slip that stands: its answer may be recorded again.
  select f.id, f.student_id, 'paper', true
    from followed f
   where f.done_at is not null and not f.closed and f.on_paper;
$$;
revoke execute on function public.paper_form_families(uuid[]) from public, anon;
grant execute on function public.paper_form_families(uuid[]) to authenticated;
comment on function public.paper_form_families(uuid[]) is
  'Of the notices given that carry a form each family signs and are not withdrawn, the families whose answer the signed-in member of staff follows (paper_form_follower()''s rule, worked out once for all the notices): those not yet done, each with signed_on paper or rahat where the form is signed already and only a file is still to come, otherwise null ("Signed on paper" shows beside those with null); and, on a notice still open, those done whose slip signed on paper stands, with signed_on paper. record_again is true where the family''s slip stands and the notice still takes a slip, so "Signed on paper" is offered again beside its answer, to record a slip saved with the wrong answer (#1779). On a notice closed past its deadline (20261223050000), which takes no slip, only the families waiting that signed already, none to record again.';
