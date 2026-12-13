-- A leaving teacher's handover shows, in a "Class teacher of 6-B" part, one
-- line for each subject taught in the Section, counting its tests this
-- session without naming them: "Hindi, 6-B: 3 tests held, 2 published; 2 to
-- come" (L16c). The page reads tests as the person looking, and the table
-- rule on tests (assessments_read) hands whoever does not teach the class,
-- the admin and the new Class teacher alike, only published tests. So the
-- line would read "2 tests held, 2 published; 0 to come", which looks
-- complete and hides the unpublished test and the planned ones.
--
-- Harsh, 13 December 2026, on the handover page: "the admin should be able to
-- see everything inside the handover page, even unpublished" (migration
-- 20261213130000 did it for a class part). For the Class teacher part,
-- Harsh's answer of 13 December 2026, option (a): whoever holds the part (the
-- admin, the leaver up to her last day, the new Class teacher from the day
-- she takes it) sees the true counts for each subject; counts only, never a
-- test's name or a child's mark.
--
-- One read-only function gives, for a Section that is a "Class teacher" part
-- of a leaver's handover package as the person looking sees it
-- (handover_parts_on(): the admin, the leaver up to her last day, the new
-- Class teacher from the day she took it), each class taught in the Section
-- with how many of its tests made by the end of the leaver's last day
-- (India's day), whoever made them and not archived, are held, how many of
-- those are published, and how many are still to come. Counts only: never a
-- test's name or a child's mark. Nothing is written and nothing existing
-- changes.
--
-- Its reverse, supabase/reverse/20261213150000_handover_section_test_counts.sql,
-- drops both functions.

create or replace function public.handover_section_tests_on(p_school uuid, p_leaver uuid, p_section uuid, p_today date, p_user uuid)
returns table (teaching_group_id uuid, held integer, published integer, to_come integer)
language sql stable security definer set search_path = '' as $$
  select tgs.teaching_group_id,
         -- Held: a test whose day is on or before today; to come: a later day, or no day yet.
         (count(a.id) filter (where a.conducted_on <= p_today))::integer,
         (count(a.id) filter (where a.conducted_on <= p_today and a.published_at is not null))::integer,
         (count(a.id) filter (where a.conducted_on is null or a.conducted_on > p_today))::integer
    -- Every class taught in the Section, one with no test counted too (0, 0, 0).
    from public.teaching_group_sections tgs
    join public.staff lv on lv.id = p_leaver and lv.school_id = p_school
    -- A closed class keeps its Section row, so it is left out by the class parts' own rule (handover_parts_on()):
    -- a class closed by the day after her last day was no longer taught when the part passed on.
    join public.teaching_groups tg
      on tg.id = tgs.teaching_group_id and tg.school_id = p_school
     and (tg.closed_on is null or tg.closed_on > lv.left_on + 1)
    left join public.assessments a
      on a.school_id = p_school and a.teaching_group_id = tgs.teaching_group_id and a.archived_at is null
     -- Every test made by the end of her last day, whoever made it.
     and (a.created_at at time zone 'Asia/Kolkata')::date <= lv.left_on
   where tgs.school_id = p_school and tgs.section_id = p_section
     -- Only for a Section that is a Class teacher part of this leaver's package, to whoever the package shows it.
     and exists (
       select 1 from public.handover_parts_on(p_school, p_leaver, p_today, p_user) p
        where p.part = 'class_teacher' and p.ref = p_section)
   group by tgs.teaching_group_id;
$$;
revoke execute on function public.handover_section_tests_on(uuid, uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.handover_section_tests_on(uuid, uuid, uuid, date, uuid) is
  'For whoever a leaver''s handover package shows a Class teacher part to on a day (handover_parts_on()): for each class taught in that Section, how many of its tests made by the end of her last day are held, published and still to come; never a test''s name or a child''s mark (Harsh, 13 December 2026). Empty for anyone else. Called only by handover_section_tests().';

create or replace function public.handover_section_tests(p_school uuid, p_leaver uuid, p_section uuid)
returns table (teaching_group_id uuid, held integer, published integer, to_come integer)
language sql stable security definer set search_path = '' as $$
  select t.teaching_group_id, t.held, t.published, t.to_come
    from public.handover_section_tests_on(p_school, p_leaver, p_section, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid())) t
   where public.is_school_staff(p_school);
$$;
revoke execute on function public.handover_section_tests(uuid, uuid, uuid) from public, anon;
grant execute on function public.handover_section_tests(uuid, uuid, uuid) to authenticated;
comment on function public.handover_section_tests(uuid, uuid, uuid) is
  'The signed-in person''s view, today, of how many tests each class of a Class teacher part''s Section holds on a leaver''s handover page (handover_section_tests_on()), unpublished and planned ones counted (L16c).';
