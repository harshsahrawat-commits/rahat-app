-- A leaving refused by a mark in a test with no date says so (#1063).
--
-- WHY THIS EXISTS. The admin ticks Aarav into a club today, and a teacher
-- gives him a mark in a club quiz that has no date yet. The office then
-- records that his last day was yesterday. Rahat rightly refuses (today's
-- tick is the only thing that explains the mark), but it gave the hint of a
-- test held after the day, so the office read "The child has marks in a test
-- held after that day. Choose a later day". No test was held after the day,
-- and dating the quiz does not help either (a test is dated only on a day the
-- child was in the group). What helps is a last day on or after the day he
-- was ticked in, or the teacher correcting the mark.
--
-- WHAT IT DOES. left_child_leaves_groups(), as 20261127120000 made it, now
-- checks a membership that never held in two steps: a mark in a test held
-- from its first day on refuses as before (membership_would_strand_marks);
-- otherwise a mark in an undated test that only this membership explains
-- refuses with a hint of its own, membership_has_undated_marks, which the
-- child's page puts in words of its own. The undated refusal waits until
-- every membership has been looked at, so a dated test in any group is the
-- one named. Which leavings are refused is unchanged. Ending a membership that held (subject_enrollments_guard())
-- never counted an undated test, so it is untouched.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Same signature, same refusals; the one
-- the deployed app does not know yet reads there as "That day is before the
-- child's place or admission began", as any other check refusal does, until
-- the code that comes with this migration is deployed.
--
-- Reverse: supabase/reverse/20261216180000_undated_mark_refuses_leaving_in_its_own_words.sql.

create or replace function public.left_child_leaves_groups(p_school uuid, p_student uuid, p_on date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m record;
  v_undated uuid;
begin
  for v_m in
    select se.id, se.valid_from, se.teaching_group_id
      from public.subject_enrollments se
      join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
     where se.student_id = p_student and se.school_id = p_school
       and se.source = 'chosen' and se.status = 'active'
       and se.teaching_group_id is not null and se.valid_to is null
       and p_on between ses.starts_on and ses.ends_on
     order by se.id
     for update of se
  loop
    if v_m.valid_from > p_on then
      -- It began after the child's last day, so it never held. Removing a
      -- row runs no guard, so the rule the guard keeps for one that ends is
      -- kept here: no mark is left standing on it. A mark in a test held
      -- from its first day on can only have come through it; one in a test
      -- not yet given its date only when the child has no other membership
      -- of the group, which is all Rahat asked before taking it (marks_guard()).
      -- A dated test is named first, in this group or any other: a later day
      -- is its cure. So an undated one is only noted here, and refuses the
      -- leaving after the loop, once no dated test has (#1063).
      if exists (
        select 1
          from public.marks mk
          join public.assessments a on a.id = mk.assessment_id
         where mk.student_id = p_student and a.teaching_group_id = v_m.teaching_group_id
           and a.conducted_on >= v_m.valid_from
      ) then
        raise exception 'this child has marks in that group after that day (membership %)', v_m.id
          using errcode = 'check_violation', hint = 'membership_would_strand_marks';
      end if;
      if exists (
        select 1
          from public.marks mk
          join public.assessments a on a.id = mk.assessment_id
         where mk.student_id = p_student and a.teaching_group_id = v_m.teaching_group_id
           and a.conducted_on is null
           and not exists (
                 select 1 from public.subject_enrollments o
                  where o.student_id = p_student and o.teaching_group_id = v_m.teaching_group_id
                    and o.id <> v_m.id and o.status = 'active')
      ) then
        v_undated := coalesce(v_undated, v_m.id);
        continue;
      end if;
      delete from public.subject_enrollments where id = v_m.id;
    else
      -- subject_enrollments_guard() refuses it when a mark would be stranded.
      update public.subject_enrollments set valid_to = p_on where id = v_m.id;
    end if;
  end loop;
  if v_undated is not null then
    raise exception 'this child has a mark in a test of that group with no date yet (membership %)', v_undated
      using errcode = 'check_violation', hint = 'membership_has_undated_marks';
  end if;
end;
$$;
revoke execute on function public.left_child_leaves_groups(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.left_child_leaves_groups(uuid, uuid, date) is
  'Ends, on a child''s last day at the school, their open memberships of groups the admin ticked them into (source chosen) in that day''s session; one that began after the day is removed. Refused when a mark in the group would be stranded: a test held from its first day on (hint membership_would_strand_marks), or a test with no date that only this membership explains (hint membership_has_undated_marks, #1063). Called only by the admission''s trigger (#981).';
