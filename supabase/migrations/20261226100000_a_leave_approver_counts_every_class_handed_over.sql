-- The plan for a long leave keeps a colleague within the school's limit of
-- extra periods a day, counting the classes other long leaves' plans already
-- gave them (#1743). A Leave approver who arranges no substitutions reads
-- only the rows of people whose leave they approve (leave_plan_changes_read),
-- so the plan they saw could suggest a colleague already at the limit (#1795).
--
-- handed_over_periods() answers whoever may see a plan with the classes
-- handed over on some days, whoever's leave it is for: the class, the days
-- and the lessons, which every member of staff reads in the timetable anyway.
-- Who applied it, who ended it and the Class teacher posts stay with the
-- table's own rule, which does not change.
--
-- Its reverse is
-- supabase/reverse/20261226100000_a_leave_approver_counts_every_class_handed_over.sql.

set lock_timeout = '10s';

create or replace function public.handed_over_periods(p_school uuid, p_from date, p_to date)
returns table (id uuid, leave_staff_id uuid, teaching_group_id uuid, from_on date, to_on date, ended_on date, lesson_ids uuid[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or not (
    public.is_admin(p_school)
    or p_school in (select public.schools_i_arrange())
    or exists (
      select 1 from public.staff st
       where st.school_id = p_school and st.id in (select public.staff_i_approve_leave()))
  ) then
    raise exception 'only whoever approves leave or arranges substitutions reads the classes handed over'
      using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'the days run from a first to a last'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  return query
  select c.id, c.leave_staff_id, c.teaching_group_id, c.from_on, c.to_on, c.ended_on, c.lesson_ids
    from public.leave_plan_changes c
   where c.school_id = p_school and c.kind = 'group'
     and c.from_on <= p_to and c.to_on >= p_from
   order by c.id;
end;
$$;
revoke execute on function public.handed_over_periods(uuid, date, date) from public, anon;
grant execute on function public.handed_over_periods(uuid, date, date) to authenticated;
comment on function public.handed_over_periods(uuid, date, date) is
  'The classes any long leave''s plan handed over that run on some of these days, for whoever sees a plan: the admin, whoever arranges substitutions in the school and whoever approves someone''s leave there today. The plan counts them towards a colleague''s extra periods a day (#1743, #1795).';
