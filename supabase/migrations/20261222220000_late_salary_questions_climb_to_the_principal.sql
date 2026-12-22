-- A late salary question climbs to the principal (audit F-034, pick (b);
-- Harsh, 5 December 2026: "Late items climb to the principal one by one,
-- payslips included: Mrs Kapoor sees Mrs Sharma's name and question").
--
-- WHY. Late work moves up the line (20261128100000): work one member of
-- staff asks of another with a needed-by day reminds its holder once late,
-- then reaches the one above them, then the principal. "Not received" under
-- a payslip sends its question with no needed-by day, so it was never late
-- and closed itself after seven quiet days; and since audit F-129
-- (20261222060000) a late salary question was listed only to those who may
-- open it, so even one that climbed was never shown to the principal.
--
-- WHAT IT DOES.
--   1. salary_question_needed_by(school): the needed-by day "Not received"
--      carries (app/actions/pay-ask.ts): the first school day on or after
--      today, by the calendar late work counts by (first_school_day_from()),
--      so Finance is first late the school day after, as the office is with
--      a family's message, and a question sent on a Sunday counts from
--      Monday. Asked by the signed-in member of staff, for their own school
--      (the same staff send_request() lets send).
--   2. late_work_above(): a salary question's one above reads salary
--      questions (reads_salary_questions_today(): looks after salaries, or
--      the admin), so with Finance's head's payslip view taken off it goes
--      to the admin rather than to her (audit F-129: "Mr Rao never sees it").
--   3. late_work_i_see(): a late salary question is listed to the principal
--      it climbed to as one item, Mrs Sharma's name and its title, how late
--      and with whom, never its words, which she still cannot open
--      (requests_i_see() is unchanged). It now also says whether a row is a
--      salary question and its department, so her "Ask Finance" goes as a
--      salary question to that department (Rahat's Payslips job) and only
--      those there who look after salaries read it. Dropped and made again,
--      since its columns change.
--
-- WHAT IT DOES NOT CHANGE. A salary question still goes to Finance and
-- never to the principal to answer (audit F-128 a); the principal never
-- reads one; a Finance member whose payslip view is taken off is never
-- reminded of one and never shown it; every other piece of late work climbs
-- as before. Each function below is its latest version with only these
-- lines added.
--
-- The way back is supabase/reverse/20261222220000_late_salary_questions_climb_to_the_principal.sql.

set lock_timeout = '10s';

-- ─── §1 the needed-by day of "Not received" ────────────────────────────────

-- The first school day on or after today, for a member of staff of the
-- school who may send a request there; null for anyone else.
create function public.salary_question_needed_by(s uuid) returns date
language sql stable security definer set search_path = '' as $$
  -- The same staff send_request() lets send, so "Not received" works for
  -- everyone it worked for before (a start date still ahead included).
  select public.first_school_day_from(s, (now() at time zone 'Asia/Kolkata')::date)
   where public.my_staff_id(s) is not null and public.is_school_staff(s);
$$;
revoke execute on function public.salary_question_needed_by(uuid) from public, anon;
grant execute on function public.salary_question_needed_by(uuid) to authenticated;
comment on function public.salary_question_needed_by(uuid) is
  'The needed-by day "Not received" under a payslip carries: the first school day on or after today (first_school_day_from()), for the signed-in member of staff send_request() lets send (my_staff_id(), is_school_staff()); null for anyone else. Makes a salary question late work, which climbs to the principal (audit F-034 b).';

-- ─── §2 the one above a salary question ────────────────────────────────────

-- 20261128100000's late_work_above(): a salary question's one above reads
-- salary questions.
create or replace function public.late_work_above(s uuid, p_request uuid, p_holder uuid, p_asker uuid)
returns table (staff_id uuid, reached_as text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_rr public.request_recipients%rowtype;
  v_about uuid;
  v_about_pay boolean;
  v_rank integer := public.late_work_rank(s, p_holder);
begin
  select rr.* into v_rr from public.request_recipients rr
   where rr.request_id = p_request and rr.school_id = s and rr.current;
  if not found then
    return;
  end if;
  select r.about_section_id, r.about_pay into v_about, v_about_pay from public.requests r where r.id = p_request and r.school_id = s;

  if v_rr.kind in ('office', 'department') then
    return query
      select distinct m.staff_id, 'head'::text
        from public.department_members m
       where m.school_id = s and m.department_id = v_rr.department_id and m.is_head and v_rank < 2
         and public.heads_department_today(s, v_rr.department_id, m.staff_id)
         and m.staff_id is distinct from p_holder and m.staff_id is distinct from p_asker
         -- A salary question's one above reads salary questions (audit F-129).
         and (not v_about_pay or public.reads_salary_questions_today(s, m.staff_id));
    if found then
      return;
    end if;
  else
    return query
      select distinct h.staff_id, 'head'::text
        from public.department_members mine
        join public.departments d on d.id = mine.department_id and d.school_id = mine.school_id and d.is_on
        join public.department_members h on h.department_id = mine.department_id and h.school_id = mine.school_id and h.is_head
       where mine.school_id = s and mine.staff_id = p_holder and v_rank < 2
         and mine.valid_from <= v_today and (mine.valid_to is null or mine.valid_to >= v_today)
         and not public.heads_department_today(s, mine.department_id, p_holder)
         and public.heads_department_today(s, h.department_id, h.staff_id)
         and h.staff_id is distinct from p_holder and h.staff_id is distinct from p_asker
         and (not v_about_pay or public.reads_salary_questions_today(s, h.staff_id));
    if found then
      return;
    end if;

    return query
      with secs as (
        select v_about as id where v_about is not null
        union
        select v_rr.via_section_id where v_rr.via_section_id is not null
        union
        select tgs.section_id from public.teaching_group_sections tgs
         where tgs.school_id = s and tgs.teaching_group_id = v_rr.via_teaching_group_id
      ),
      levels as (
        select sec.class_level_id from public.sections sec join secs on secs.id = sec.id
         where sec.school_id = s and sec.class_level_id is not null
      ),
      charge as (
        select ra.staff_id, (ra.class_level_ids is null) as whole_school
          from public.responsibility_assignments ra
         where ra.school_id = s and ra.code = 'in_charge'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and (ra.class_level_ids is null or ra.class_level_ids && array(select l.class_level_id from levels l))
           -- Only someone higher than the holder: a whole-school in-charge
           -- (2) above anyone below 2, one of some Classes (1) only above 0.
           and (case when ra.class_level_ids is null then 2 else 1 end) > v_rank
           and ra.staff_id is distinct from p_holder and ra.staff_id is distinct from p_asker
           and public.staff_on_rahat_today(s, ra.staff_id)
           and (not v_about_pay or public.reads_salary_questions_today(s, ra.staff_id))
      )
      select distinct c.staff_id, 'in_charge'::text from charge c
       where c.whole_school = not exists (select 1 from charge c2 where not c2.whole_school);
    if found then
      return;
    end if;
  end if;

  return query
    select st.id, 'admin'::text from public.staff st
     where st.school_id = s and st.role = 'admin'
       and public.staff_on_rahat_today(s, st.id)
       and st.id is distinct from p_holder and st.id is distinct from p_asker;
end;
$$;

revoke execute on function public.late_work_above(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.late_work_above(uuid, uuid, uuid, uuid) is
  'Who is above whoever has a piece of late work: a department''s head; for work to a person, the head of a department they are in and do not head (not for the principal or a whole-school in-charge), else an in-charge of the Class it is about higher than the holder (late_work_rank()), else the admin. On Rahat today, never the holder or the asker. For a salary question, only someone who reads salary questions (reads_salary_questions_today(); audit F-129), so the admin when the head does not.';

-- ─── §3 what late work a person sees ───────────────────────────────────────

-- 20261222060000's late_work_i_see(): a late salary question is listed to the
-- principal it climbed to too, and each row says whether it is a salary
-- question and its department.
drop function public.late_work_i_see(uuid);

create function public.late_work_i_see(s uuid)
returns table (
  request_id uuid, reached_as text, reached_at timestamptz, kind text, title text, asker_kind text, asker_name text,
  holder_staff_id uuid, holder_name text, department_name text, needed_by date, late_from date,
  school_days_late integer, opens boolean, about_pay boolean, department_id uuid
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  me as (
    select st.id from public.staff st
     where st.user_id = (select auth.uid()) and st.school_id = s
       and public.staff_on_rahat_today(s, st.id)
  ),
  mine as (
    select e.request_id, e.reached_as, e.reached_at
      from public.request_escalations e
      join me on me.id = e.staff_id
     where e.school_id = s and e.step > 1
       and e.late_from = public.request_late_from(e.request_id, s)
    union all
    select e.request_id, 'holder', e.reached_at
      from public.request_escalations e
      join public.request_recipients rr on rr.request_id = e.request_id and rr.school_id = e.school_id and rr.current
      cross join me
     where e.school_id = s and e.step = 1
       and e.late_from = public.request_late_from(e.request_id, s)
       and not exists (
         select 1 from public.requests ra where ra.id = e.request_id and ra.school_id = s and ra.asker_staff_id = me.id
       )
       and ((rr.kind = 'staff' and rr.staff_id = me.id)
            or (rr.kind in ('office', 'department') and rr.claimed_by = me.id)
            or (rr.kind in ('office', 'department') and rr.claimed_by is null
                and me.id in (select public.department_people_today(s, rr.department_id))))
  ),
  -- One item per piece of work: what reached them as the one above or the
  -- principal before what they hold (a head of a department nobody has
  -- taken the work in is both).
  one_each as (
    select distinct on (mine.request_id) mine.request_id, mine.reached_as, mine.reached_at
      from mine
     order by mine.request_id, (mine.reached_as = 'holder'), mine.reached_at
  ),
  seen as (select public.requests_i_see() as id),
  late as (
    select m.*, public.request_late_from(m.request_id, s) as late_from from one_each m
  )
  select r.id, m.reached_as, m.reached_at, r.kind, r.title, r.asker_kind, r.asker_name,
         case when rr.kind = 'staff' then rr.staff_id else rr.claimed_by end,
         case when rr.kind = 'staff' then rr.name
              when rr.claimed_by is not null then coalesce(nullif(btrim(h.full_name), ''), 'A member of staff')
         end,
         case when rr.kind = 'office' then 'The office' when rr.kind = 'department' then d.name end,
         r.needed_by,
         m.late_from,
         public.school_days_late(s, m.late_from, (select today.d from today)),
         r.id in (select seen.id from seen),
         r.about_pay,
         rr.department_id
    from late m
    join public.requests r on r.id = m.request_id and r.school_id = s
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    left join public.staff h on h.id = rr.claimed_by and h.school_id = rr.school_id
    left join public.departments d on d.id = rr.department_id and d.school_id = rr.school_id
   where r.state = 'open' and m.late_from is not null
     -- A late salary question is listed to those who may open it (audit F-129),
     -- and to the principal it climbed to, who sees the item and never its
     -- words (audit F-034 b).
     and (not r.about_pay or r.id in (select seen.id from seen) or m.reached_as = 'principal')
     and public.school_days_late(s, m.late_from, (select today.d from today)) >= 1
   order by m.late_from, r.id;
$$;

revoke execute on function public.late_work_i_see(uuid) from public, anon;
grant execute on function public.late_work_i_see(uuid) to authenticated;
comment on function public.late_work_i_see(uuid) is
  'The signed-in member of staff''s late work at a school while it is open: what they hold that Rahat found late, and what reached them as the one above or the principal, with its title, who asked (a member of staff or a family), who has it, the department, the needed-by day, the day it counts from, the school days late today, when it reached them, whether they may open the conversation, whether it is a salary question, and its department''s id. Never its messages (the owner, 27 November 2026: never monitoring). A salary question is listed to those who may open it and to the principal it climbed to (audit F-129, F-034 b).';

reset lock_timeout;
