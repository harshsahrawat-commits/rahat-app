-- Reverse of migration 20261225200000_no_class_average_that_gives_away_a_closed_mark.sql:
-- test_average() as 20261030120000 made it, giving every reader of a test the
-- average of five marks or more.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- It reopens #1713. No data is touched.

set lock_timeout = '10s';

create or replace function public.test_average(p_test uuid)
returns table (marks_entered integer, class_average numeric)
language sql stable security definer set search_path = '' as $$
  select count(*)::integer,
         case when count(*) >= 5 then round(avg(mk.obtained_marks), 1) end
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
  'For a member of staff who reads the test (its group''s teachers; once published, those who see published tests): how many marks are in, absent children not counted, and the class average, empty below five marks. Nothing for anyone else. The whole group''s, so a Class teacher who sees only her Section''s children gets the true average.';
revoke execute on function public.test_average(uuid) from public, anon;
grant execute on function public.test_average(uuid) to authenticated;

reset lock_timeout;
