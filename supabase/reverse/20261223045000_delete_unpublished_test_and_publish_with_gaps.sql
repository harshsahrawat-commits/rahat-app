-- Reverse of 20261223045000_delete_unpublished_test_and_publish_with_gaps.sql.
--
-- Takes away delete_test(), blank_marks_i_see() and test_blanks(), puts back
-- Publish waiting for every child's mark or absent, and parent_child_results
-- giving a line for a row with only the teacher's note and dating every mark
-- from the test's first share, each as 20261030120000 left them; and
-- marks_note_change as 20261030210000 left it, before the column
-- marks.mark_first_given_at goes.
--
-- A test published with gaps while the change was live stays published:
-- the old rule only held Publish back, and its screens show a gap as a dash.
-- Tests deleted while it was live stay deleted, their marks with them, by
-- Harsh's answer; nothing here can bring them back.

set lock_timeout = '10s';

drop function public.delete_test(uuid);
drop function public.blank_marks_i_see(uuid[]);
drop function public.test_blanks(uuid);

-- marks_note_change as 20261030210000 left it, so it no longer names the
-- column that goes below.
create or replace function public.marks_note_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     and new.mark_changed_at is not null
     and (tg_op = 'INSERT' or new.mark_changed_at is distinct from old.mark_changed_at) then
    return new;
  end if;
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
  'Stamps marks.mark_changed_at when a mark is given, or its number or absence changes; never from the request. With nobody signed in (the school loader), a given moment is kept. Trigger only.';
revoke execute on function public.marks_note_change() from public, anon, authenticated, service_role;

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

alter table public.marks drop column mark_first_given_at;
