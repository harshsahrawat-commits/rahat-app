-- Marks and tests: what the screens need from the database that it does not
-- yet keep (step 1, lane B, docs/build-plan.md section 4.1; #330).
--
-- WHY THIS EXISTS. The tables, Publish and Share were built with the access
-- rule (#64, 20261003180000): a test's marks are its teacher's own until
-- Publish, frozen once published, unpublished to correct, and shared with
-- parents only after Publish. Four things are missing for the screens:
--   - unpublishing a test wipes when it was published and shared, and by whom
--     (assessments_guard), so Rahat forgets that parents had already seen it
--     (docs/memory-plan.md, section 2, calls for "a release history");
--   - nothing says when a mark itself last changed, so a parent cannot be told
--     a mark they saw was corrected;
--   - a test can be published with children still unmarked;
--   - a test has no date by which its marks are due: the principal or another
--     authority above the teacher usually gives one, and the teacher's
--     "Waiting for you" and the bell count from it (the owner, 29 October
--     2026);
--   - nobody can read a test's class average except someone who sees every
--     mark, and the only comparison parents get is the class average, hidden
--     until five marks are in (docs/school-architecture.md, "The parents'
--     dashboard").
--
-- WHAT IT DOES.
--   §1 assessment_releases: every Publish, Unpublish, Share and Un-share of a
--      test, with who and when, written by the database itself after each
--      change and never changed. The tests already published are written in.
--      Read by whoever reads the test.
--   §2 marks.mark_changed_at: when the mark (a number, or absent) was given or
--      last changed; a change to the teacher's note alone leaves it.
--   §3 assessments.marks_due_on, the day the test's marks are due, never
--      before the test is held, and frozen with the rest of a published test.
--      Publish needs every child of the group, on the test's day, to have a
--      mark or "absent", for a signed-in person. Rahat's own loads of past
--      tests are not held to it.
--   §4 test_average(test): how many marks are in and the class average,
--      hidden below five, for staff who read the test.
--   §5 parent_child_results(child): a confirmed parent's shared results, as
--      parent_child_marks gives them, with the class average (hidden below
--      five), the part of assessment in the school's words, when parents
--      first saw the test, when a correction to this child's mark reached
--      them, and the test's session and term, for the parent's chart and its
--      every-session switch. parent_child_marks stays as it is: nothing
--      calls it, and it is retired once the screens read this one.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table, two new nullable
-- columns, three new triggers and two new functions. No screen of the deployed
-- app writes or reads tests or marks, so the Publish rule of §3 changes
-- nothing anyone does today.
--
-- Its reverse is supabase/reverse/20261030120000_marks_release_history.sql.

set lock_timeout = '10s';

-- ─── §1 the release history ─────────────────────────────────────────────────

create table public.assessment_releases (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  assessment_id uuid not null,
  -- Steps taken in the same moment (unpublishing a shared test withdraws the
  -- share too) keep their order by this.
  seq bigint generated always as identity,
  step text not null,
  -- Who took the step: the signed-in member of staff; empty for Rahat's own
  -- writes, and once a person's staff row is removed.
  by_staff uuid references public.staff(id) on delete set null,
  at timestamptz not null default now(),
  foreign key (assessment_id, school_id)
    references public.assessments (id, school_id) on delete restrict,
  constraint assessment_releases_step_check
    check (step in ('published', 'unpublished', 'shared', 'unshared'))
);

comment on table public.assessment_releases is
  'Every Publish, Unpublish, Share with parents and Un-share of a test, with who and when (docs/build-plan.md 4.1; docs/memory-plan.md section 2). Written only by the database (assessments_log_release), never changed or removed. Read by whoever reads the test.';

alter table public.assessment_releases enable row level security;
create index assessment_releases_test_idx on public.assessment_releases (assessment_id, school_id, seq);
create index assessment_releases_school_idx on public.assessment_releases (school_id);
create index assessment_releases_by_idx on public.assessment_releases (by_staff);

revoke all on public.assessment_releases from anon, authenticated, service_role;
grant select on public.assessment_releases to authenticated;

-- Whoever reads the test reads its history: the group's teachers always, and
-- those who see published tests while it is published (assessments_read).
create policy assessment_releases_read on public.assessment_releases
  for select to authenticated
  using (assessment_id in (select a.id from public.assessments a));

create or replace function public.assessments_log_release()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid;
begin
  if (select auth.uid()) is not null then
    v_by := public.my_staff_id(new.school_id);
  end if;
  -- Unpublishing a shared test withdraws the share first.
  if old.shared_with_parents_at is not null and new.shared_with_parents_at is null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'unshared', v_by);
  end if;
  if old.published_at is not null and new.published_at is null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'unpublished', v_by);
  end if;
  if old.published_at is null and new.published_at is not null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'published', coalesce(new.published_by, v_by));
  end if;
  if old.shared_with_parents_at is null and new.shared_with_parents_at is not null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'shared', coalesce(new.shared_by, v_by));
  end if;
  return null;
end;
$$;

comment on function public.assessments_log_release() is
  'Writes each Publish, Unpublish, Share and Un-share of a test to assessment_releases, after the change, with the signed-in member of staff. Trigger only.';
revoke execute on function public.assessments_log_release() from public, anon, authenticated, service_role;

create trigger assessments_log_release
  after update on public.assessments
  for each row
  when (old.published_at is distinct from new.published_at
        or old.shared_with_parents_at is distinct from new.shared_with_parents_at)
  execute function public.assessments_log_release();

-- The tests already published, and shared, as their own columns say.
insert into public.assessment_releases (school_id, assessment_id, step, by_staff, at)
select x.school_id, x.id, x.step, x.by_staff, x.at
from (
  select a.school_id, a.id, 'published' as step, a.published_by as by_staff, a.published_at as at, 1 as o
  from public.assessments a where a.published_at is not null
  union all
  select a.school_id, a.id, 'shared', a.shared_by, a.shared_with_parents_at, 2
  from public.assessments a where a.shared_with_parents_at is not null
) x
order by x.at, x.o;

-- ─── §2 when a mark last changed ────────────────────────────────────────────

alter table public.marks add column mark_changed_at timestamptz;

comment on column public.marks.mark_changed_at is
  'When the mark (a number, or absent) was given or last changed; a change to the note alone leaves it. Empty for a mark given before 30 October 2026 and not changed since. Lets a parent be told a shared mark was corrected (parent_child_results).';

create or replace function public.marks_note_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.obtained_marks is distinct from old.obtained_marks
     or new.status is distinct from old.status then
    new.mark_changed_at := now();
  else
    new.mark_changed_at := old.mark_changed_at;
  end if;
  return new;
end;
$$;

comment on function public.marks_note_change() is
  'Stamps marks.mark_changed_at when a mark is given, or its number or absence changes; never from the request. Trigger only.';
revoke execute on function public.marks_note_change() from public, anon, authenticated, service_role;

create trigger marks_note_change
  before insert or update on public.marks
  for each row execute function public.marks_note_change();

-- ─── §3 the day marks are due, and Publish needs every child marked ─────────

alter table public.assessments
  add column marks_due_on date,
  add constraint assessments_marks_due_after_test
    check (marks_due_on is null or conducted_on is null or marks_due_on >= conducted_on);

comment on column public.assessments.marks_due_on is
  'The day the test''s marks are due, as the principal or another authority gave it to the teacher; empty when none was given, and the screens then count a week after the test (the owner, 29 October 2026). Never before the test is held. Frozen once published.';

create or replace function public.assessments_publish_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
  v_missing integer;
begin
  -- Published, the due day is frozen with the rest of the test
  -- (assessments_guard): unpublish to change it.
  if old.published_at is not null and new.published_at is not null
     and new.marks_due_on is distinct from old.marks_due_on then
    raise exception 'a published test does not change; unpublish it first (test %)', old.id
      using errcode = 'check_violation', hint = 'test_published';
  end if;
  -- Only the moment a signed-in person publishes; Rahat's own writes (a load
  -- of past tests) and every other change pass.
  if (select auth.uid()) is null or old.published_at is not null or new.published_at is null then
    return new;
  end if;
  v_day := coalesce(new.conducted_on, (now() at time zone 'Asia/Kolkata')::date);
  select count(*) into v_missing
  from public.subject_enrollments se
  where se.teaching_group_id = new.teaching_group_id
    and se.school_id = new.school_id
    and se.status = 'active'
    and v_day between se.valid_from and coalesce(se.valid_to, v_day)
    and not exists (
      select 1 from public.marks mk
      where mk.assessment_id = new.id
        and mk.student_id = se.student_id
        and (mk.status = 'absent' or mk.obtained_marks is not null)
    );
  if v_missing > 0 then
    raise exception 'every child needs a mark or absent before the test is published (% without)', v_missing
      using errcode = 'check_violation', hint = 'publish_needs_every_mark';
  end if;
  return new;
end;
$$;

comment on function public.assessments_publish_complete() is
  'Keeps a published test''s marks_due_on (hint test_published), and refuses a signed-in person''s Publish while a child of the test''s group, on the test''s day, has neither a mark nor absent (hint publish_needs_every_mark). Trigger only.';
revoke execute on function public.assessments_publish_complete() from public, anon, authenticated, service_role;

create trigger assessments_publish_complete
  before update on public.assessments
  for each row execute function public.assessments_publish_complete();

-- ─── §4 a test's class average, for staff ───────────────────────────────────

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

-- ─── §5 a parent's results ──────────────────────────────────────────────────

create or replace function public.parent_child_results(stu uuid)
returns table (
  test_id uuid,
  test_name text,
  subject text,
  component text,
  conducted_on date,
  max_marks numeric,
  obtained_marks numeric,
  status text,
  class_average numeric,
  first_shared_at timestamptz,
  corrected_at timestamptz,
  session_name text,
  term_name text
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select a.id, a.school_id, a.name, sub.name as subject, a.component, a.conducted_on, a.max_marks,
           a.shared_with_parents_at, mk.obtained_marks, mk.status, mk.mark_changed_at,
           ses.name as session_name, t.name as term_name
    from public.marks mk
    join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
    join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
    join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
    -- Every join carries school_id, so a row never borrows another school's names.
    join public.academic_sessions ses on ses.id = a.session_id and ses.school_id = a.school_id
    left join public.session_terms t on t.id = a.term_id and t.school_id = a.school_id
    where mk.student_id = stu
      and public.is_guardian_of(mk.school_id, stu)
      and a.published_at is not null
      and a.shared_with_parents_at is not null
      and a.archived_at is null
  ),
  firsts as (
    select r.assessment_id, min(r.at) as first_shared
    from public.assessment_releases r
    where r.step = 'shared' and r.assessment_id in (select m.id from mine m)
    group by r.assessment_id
  )
  select m.id, m.name, m.subject,
         -- The part of assessment in the school's words: its own label for
         -- the code, else Rahat's, as the teacher's form lists them.
         coalesce(
           (select v.label from public.vocab v
             where v.domain = 'assessment_component' and v.code = m.component
               and (v.school_id = m.school_id or v.school_id is null)
             order by v.school_id is null
             limit 1),
           m.component),
         m.conducted_on, m.max_marks,
         m.obtained_marks, m.status,
         (select case when count(*) >= 5 then round(avg(o.obtained_marks), 1) end
            from public.marks o
           where o.assessment_id = m.id and o.status = 'submitted' and o.obtained_marks is not null),
         coalesce(f.first_shared, m.shared_with_parents_at),
         -- Shared again after this child's mark changed: the day the
         -- corrected mark reached the parent.
         case when f.first_shared is not null and m.mark_changed_at > f.first_shared
              then m.shared_with_parents_at end,
         m.session_name, m.term_name
  from mine m
  left join firsts f on f.assessment_id = m.id
  order by m.conducted_on desc nulls last, m.subject, m.name;
$$;

comment on function public.parent_child_results(uuid) is
  'A confirmed parent''s view of one child''s results: only tests the teacher published and shared with parents, never archived ones, never notes; with the part of assessment in the school''s words, the class average (empty below five marks, absent children not counted), when parents first saw the test, when this child''s mark was corrected after that and the correction was shared, and the session and term the test belongs to.';
revoke execute on function public.parent_child_results(uuid) from public, anon;
grant execute on function public.parent_child_results(uuid) to authenticated;
