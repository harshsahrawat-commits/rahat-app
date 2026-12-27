-- No class average that gives away a mark closed to the person (#1713).
--
-- WHY THIS EXISTS. test_average() works out the whole group's average, marks
-- the person may not read among them. Beside the marks they do read, that
-- gives a lone closed mark away: Mrs Sharma, with marks taken away for 3-B,
-- could work out Meera's from the average of a group of 3-A and 3-B, and so
-- could the Class teacher of 3-A, who reads only her own Section's marks of
-- such a test. Now a person from whom one to four of the counted marks are
-- closed gets no average. From five closed marks on, the average says no one
-- child's mark, as the average of five already does for a family.
--
-- WHAT COUNTS AS CLOSED. A mark the person could not read in the marks table:
-- the three lines below are the marks_read policy of 20261225130000, written
-- again because this function reads past the table's rules. A change to that
-- policy changes them too; the database tests compare the two.
--
-- ONE MARK MORE COUNTS AS OPEN. The table goes by the Section a child sits in
-- today, so a leaver's old mark is closed to their Class teacher, and nearly
-- every Section loses a child in a year. A Class teacher or in-charge of the
-- Section the child sat in on the test's day had read that mark, so it takes
-- no average from them. An ability taken away still closes it.
--
-- The count of marks entered is as before. The screens tell "not enough marks
-- yet" from "not for you" by it.

set lock_timeout = '10s';

create or replace function public.test_average(p_test uuid)
returns table (marks_entered integer, class_average numeric)
language sql stable security definer set search_path = '' as $$
  select count(*)::integer,
         case when count(*) >= 5
               -- None closed to the person, or so many that no one mark shows.
               and count(*) filter (where (
                     (p_test in (select public.tests_i_mark())
                       and mk.student_id not in (select public.children_closed_to_me('marks.enter')))
                     or (p_test in (select public.published_tests_i_see_whole())
                       and mk.student_id not in (select public.children_closed_to_me('marks.see_published')))
                     or (mk.student_id in (select public.children_in_scope('marks.see_published'))
                       and mk.student_id not in (select public.children_closed_to_me('marks.see_published'))
                       and p_test in (select public.tests_published()))
                   ) is not true
                     -- A Class teacher or in-charge read the mark of a child who
                     -- sat in their Section on the day of the test: the child
                     -- leaving or moving since closes nothing.
                     and not (
                       p_test in (select public.tests_published())
                       and mk.student_id not in (select public.children_closed_to_me('marks.see_published'))
                       and exists (
                         select 1
                           from public.assessments t
                           join public.enrollments e
                             on e.school_id = t.school_id and e.student_id = mk.student_id
                            and e.status <> 'entered_in_error' and e.valid_from <= t.conducted_on
                            and (e.valid_to is null or e.valid_to >= t.conducted_on)
                           join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
                           join public.my_responsibilities() r on r.school_id = t.school_id
                          where t.id = p_test
                            and e.section_id not in (select public.sections_closed_to_me('marks.see_published'))
                            and (
                              (r.code = 'class_teacher' and r.section_id = e.section_id)
                              or (r.code = 'in_charge'
                                and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
                                and exists (
                                  select 1 from public.my_staffing() m
                                   where m.school_id = t.school_id and 'marks.see_published' = any(m.codes)
                                ))
                            )
                       )
                     )) not between 1 and 4
              then round(avg(mk.obtained_marks), 1) end
  from public.marks mk
  where mk.assessment_id = p_test
    and mk.status = 'submitted'
    and mk.obtained_marks is not null
    and (
      p_test in (select public.tests_i_mark())
      or exists (
        select 1 from public.assessments a
        where a.id = p_test
          and a.published_at is not null
          and a.teaching_group_id in (select public.groups_i_see_published())
      )
    );
$$;

comment on function public.test_average(uuid) is
  'For a member of staff who reads the test (its group''s teachers; once published, those who see published tests): how many marks are in, absent children not counted, and the class average, empty below five marks and empty when one to four of the counted marks are ones the person may not read (#1713). Nothing for anyone else. Otherwise the whole group''s, so a Class teacher from whom five or more are closed gets the true average.';
revoke execute on function public.test_average(uuid) from public, anon;
grant execute on function public.test_average(uuid) to authenticated;

reset lock_timeout;
