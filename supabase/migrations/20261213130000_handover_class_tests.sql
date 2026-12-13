-- A leaving teacher's handover shows, under each class she hands over, the
-- class's tests this session and how far their marks have got (L16c). The
-- page reads them as the person looking, and the table rule on tests
-- (assessments_read, 20261125000000, with the admin's branch taken out by
-- 20261208110000) hands the admin only published tests. So on her
-- handover the admin could not see the test she held last week and had not
-- published, nor the tests still planned.
--
-- Harsh, 13 December 2026: "if a teacher is leaving, then the admin should be
-- able to see everything inside the handover page, even unpublished." This
-- sets aside the published-only rule (audit F-028 and F-073, migration
-- 20261208110000; for the handover, audit phase 4 F1 of 8 December 2026) on
-- the handover page alone; everywhere else the admin still sees published
-- marks only.
--
-- One read-only function gives the admin, for a class that is a part of a
-- leaver's handover package as the admin sees it (handover_parts_on()), each
-- of its tests not archived that was made by the end of her last day (India's
-- day), with its day, whether it is published or shared, and how many of its
-- children have marks, are absent, or are on its list. A test whoever took the
-- class makes afterwards is theirs, not part of her handover, and stays
-- published-only for the admin. It gives no child's mark. Nothing is written and nothing existing changes.
-- Its reverse, supabase/reverse/20261213130000_handover_class_tests.sql,
-- drops both functions.

create or replace function public.handover_class_tests_on(p_school uuid, p_leaver uuid, p_group uuid, p_today date, p_user uuid)
returns table (id uuid, name text, conducted_on date, published_at timestamptz, shared_at timestamptz, marked integer, absent integer, total integer)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, a.conducted_on, a.published_at, a.shared_with_parents_at,
         (count(*) filter (where m.status is distinct from 'absent' and m.obtained_marks is not null))::integer,
         (count(*) filter (where m.status = 'absent'))::integer,
         count(e.student_id)::integer
    from public.assessments a
    -- The children on the class's list on the test's day (today for a test with no day yet), as the marks page counts them.
    -- status = 'active' matches readGroupTests(); a row with a group can only be active (an exempt row has no group).
    left join lateral (
      select distinct se.student_id
        from public.subject_enrollments se
       where se.school_id = p_school and se.teaching_group_id = p_group and se.status = 'active'
         and se.valid_from <= coalesce(a.conducted_on, p_today)
         and (se.valid_to is null or se.valid_to >= coalesce(a.conducted_on, p_today))
    ) e on true
    left join public.marks m on m.school_id = p_school and m.assessment_id = a.id and m.student_id = e.student_id
    join public.staff lv on lv.id = p_leaver and lv.school_id = p_school
   where a.school_id = p_school and a.teaching_group_id = p_group and a.archived_at is null
     -- Every test of the class made by the end of her last day, whoever made it
     -- (a colleague's test for her class while she was here belongs to her handover too).
     and (a.created_at at time zone 'Asia/Kolkata')::date <= lv.left_on
     -- The school's admin on that day, as handover_parts_on() decides it ...
     and exists (
       select 1 from public.staff st
        where st.school_id = p_school and st.user_id = p_user and st.role = 'admin'
          and (st.joined_on is null or st.joined_on <= p_today)
          and (st.left_on is null or st.left_on >= p_today))
     -- ... and only for a class that is a part of this leaver's package.
     and exists (
       select 1 from public.handover_parts_on(p_school, p_leaver, p_today, p_user) p
        where p.part = 'group' and p.ref = p_group)
   group by a.id
   order by a.conducted_on desc nulls first, a.name;
$$;
revoke execute on function public.handover_class_tests_on(uuid, uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.handover_class_tests_on(uuid, uuid, uuid, date, uuid) is
  'For the admin on a day: the tests of a class that is a part of a leaver''s handover package (handover_parts_on()), each made by the end of her last day whoever made it, published or not, with how many of its children have marks, are absent, or are on its list; never a child''s mark (Harsh, 13 December 2026, setting aside audit F-028/F-073 on the handover page). Empty for anyone else. Called only by handover_class_tests().';

create or replace function public.handover_class_tests(p_school uuid, p_leaver uuid, p_group uuid)
returns table (id uuid, name text, conducted_on date, published_at timestamptz, shared_at timestamptz, marked integer, absent integer, total integer)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.conducted_on, t.published_at, t.shared_at, t.marked, t.absent, t.total
    from public.handover_class_tests_on(p_school, p_leaver, p_group, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid())) t
   where public.is_school_staff(p_school)
   order by t.conducted_on desc nulls first, t.name;
$$;
revoke execute on function public.handover_class_tests(uuid, uuid, uuid) from public, anon;
grant execute on function public.handover_class_tests(uuid, uuid, uuid) to authenticated;
comment on function public.handover_class_tests(uuid, uuid, uuid) is
  'The signed-in admin''s view, today, of a class''s tests on a leaver''s handover page (handover_class_tests_on()), unpublished and planned ones included (L16c).';
