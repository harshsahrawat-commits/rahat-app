-- A brother or sister who has left the school shows on a child's panel with
-- the last day and why they left, never as at school (#1250; decided by
-- Harsh on 8 December 2026).
--
-- WHY THIS EXISTS. remark_child_siblings() (20261208120000) lists the other
-- children of the school who share a parent with the child, under "Brothers
-- and sisters at school". It left out only a child whose record was hidden
-- (students.archived_at), so Riya, Aarav's sister, who passed Class XII and
-- left, was still listed, with no Class beside her name: withdraw_student()
-- (20261001120000) ends her place and her admission but hides nothing, by
-- design. It also found the Class only by a place with no end, so a sister
-- whose family has given notice, or on her last day, showed no Class either.
-- Asked what Mrs Sharma should see, Harsh answered: "show the reason as well
-- (If he passed his Class 12 and basically graduated, then show that.
-- Otherwise, if he transferred to another school, show that.)"
--
-- WHAT IT DOES. remark_child_siblings() answers two more columns, left_on
-- and leaving_reason, once the brother or sister has left: the last day as
-- the family's pages decide it (child_recorded_last_day(), 20261202200000,
-- whose comment now names this function too), when it is before today in
-- India, and the reason the office recorded with it, as the transfer
-- certificate says it ("Passed Class XII", "Transferred to another
-- school"). Until then both are empty and the Class is that of the place
-- they hold today, matched by today's date as children_in_scope() matches
-- it, or else of their next place this session, so the last day itself,
-- the days before it and a first day still to come show the Class. Someone at school comes first, then
-- whoever left, the most recent first. Who sees the list is unchanged: the
-- child's Class teacher today, the principal and the admin (audit F-013).
-- A child entered in error stays left out (students.archived_at).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The function keeps its name and
-- input, and its first two columns; the deployed panel reads only those, so
-- it goes on showing the name alone for someone who has left, as today.
-- The function is dropped and made again inside this migration's one
-- transaction, because Postgres cannot add columns to what a function
-- returns in place.
--
-- The reverse is supabase/reverse/20261208200000_a_brother_or_sister_who_left_shows_when_and_why.sql.

set lock_timeout = '10s';

drop function public.remark_child_siblings(uuid);

create function public.remark_child_siblings(p_student uuid)
returns table (
  full_name text,
  class_label text,
  left_on date,
  leaving_reason text
)
language sql stable security definer set search_path = '' as $$
  select distinct sib.full_name, cur.label, gone.left_on, gone.leaving_reason
  from public.student_guardians mine
  join public.student_guardians sg
    on sg.guardian_id = mine.guardian_id and sg.school_id = mine.school_id
   and sg.student_id <> mine.student_id and sg.denied_at is null
  join public.students sib on sib.id = sg.student_id and sib.school_id = sg.school_id
  join public.schools sch on sch.id = sib.school_id
  cross join (select (now() at time zone 'Asia/Kolkata')::date as today) t
  -- The Class of the place they hold today, or else of the next one this
  -- session (admitted mid-week, the first day next Monday): a place that
  -- has ended is never theirs now.
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = sib.id and e.school_id = sib.school_id
      and e.session_id = sch.current_session_id
      and (e.valid_to is null or e.valid_to >= t.today)
    order by (e.valid_from <= t.today) desc, abs(e.valid_from - t.today)
    limit 1
  ) cur on true
  -- Whether they have left, as the family's pages decide it
  -- (child_recorded_last_day(), 20261202200000: no open admission, never
  -- one entered in error), once that last day is before today; and the
  -- reason recorded with it.
  cross join lateral (select public.child_recorded_last_day(sib.school_id, sib.id) as last_day) ld
  left join lateral (
    select a.left_on, a.leaving_reason
    from public.student_admissions a
    where a.student_id = sib.id and a.school_id = sib.school_id
      and a.left_on = ld.last_day and a.entered_in_error_at is null
    order by a.admitted_on desc
    limit 1
  ) gone on ld.last_day < t.today
  where mine.student_id = p_student
    and mine.denied_at is null
    and sib.archived_at is null
    and p_student in (select public.children_in_scope('remarks.write'))
    and (
      p_student in (select public.children_i_class_teach())
      or exists (
        select 1 from public.my_staffing() me
        join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
        where me.school_id = mine.school_id and (me.is_admin or st.role = 'principal')
      )
    )
  order by gone.left_on desc nulls first, sib.full_name;
$$;
revoke execute on function public.remark_child_siblings(uuid) from public, anon;
grant execute on function public.remark_child_siblings(uuid) to authenticated;
comment on function public.remark_child_siblings(uuid) is
  'For the "About the child" panel of a remark writer (remarks.write reaches the child) who is the child''s Class teacher today, the school''s principal or its admin (audit F-013): the other children of the school who share a parent with the child, by name, with the Class they are in today, or, once they have left, their last day and the reason recorded when they left (#1250, Harsh 8 December 2026). Nothing for a subject teacher or anyone else, and nothing else about them.';

comment on function public.child_recorded_last_day(uuid, uuid) is
  'The last day the office recorded for a child at a school: his newest admission''s left_on while he holds no open admission, never one entered in error; empty when he has not left. A family''s notice does not count. Called only by the family functions (the leaving plan, L10a) and remark_child_siblings() (#1250).';
