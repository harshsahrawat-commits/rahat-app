-- "My memory" and a child's story by date ask once who the reader reaches.
--
-- WHY THIS EXISTS. Memory's gate (PR #461) timed memory's reads on NextGen,
-- the made-up school of 3,500 children, as the database runs them, against
-- the memory plan's mark of 100 ms (docs/memory-plan.md, section 3). Two
-- reads missed it, for a member of staff who reaches every child:
--   - my_memory_list(), "My memory": about 150 ms, for 88 entries;
--   - child_timeline(), a child's story by date: about 360 ms, for one child.
-- The cause is the same in both. Working out which children the reader
-- reaches (children_in_scope('pupils.details'), about 50 ms at that size)
-- was written once in each function, but PostgreSQL ran it once for every
-- place the answer was used: three times in my_memory_list(), where three
-- output columns read whether the child is in reach, and seven times in
-- child_timeline(), once for each part of the story (admitted, left, each
-- place, each Class teacher, the remarks shared, the notes on record). The
-- plans of both, read on PostgreSQL 16, show the function run 3 and 7 times.
-- memory_about() and place_as_of() already asked once, and took about 50 ms.
--
-- WHAT IT DOES. Each function now works out the reader's reach once, as a
-- materialised step (with ... as materialized), and reads that answer
-- wherever it needs it. Nothing else changes: the same arguments, the same
-- columns, the same rows in the same order, for the same people.
-- my_memory_list() also skips the staff reach on the parent side, where it
-- was never used.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The two functions keep their
-- signatures and their answers; only how fast they answer changes.

set lock_timeout = '10s';

-- The signed-in person's own diary at a school, on one side, newest first:
-- the current version of every entry (every version with p_all). A child the
-- person no longer reaches is masked (decision 2): no id, no name.
create or replace function public.my_memory_list(s uuid, p_side text, p_all boolean default false)
returns table (
  entry_id uuid,
  chain_id uuid,
  kind text,
  body text,
  about_on date,
  until_on date,
  due_on date,
  done_at timestamptz,
  noted_at timestamptz,
  replaced_at timestamptz,
  corrected boolean,
  student_id uuid,
  child_name text,
  child_masked boolean,
  section_id uuid,
  section text,
  application_id uuid,
  staff_id uuid,
  colleague text,
  copy_state text
)
language sql stable security definer set search_path = '' as $$
  -- The children the reader reaches on the staff side, worked out once:
  -- three columns below read it.
  with staff_reach as materialized (
    select c.id from public.children_in_scope('pupils.details') as c(id) where p_side = 'staff'
  )
  select m.id, m.chain_id, m.kind, m.body, m.about_on, m.until_on, m.due_on, m.done_at, m.noted_at, m.replaced_at,
         m.replaces_id is not null,
         case when reach.ok then m.student_id end,
         case when reach.ok then stu.full_name end,
         m.student_id is not null and not reach.ok,
         m.section_id,
         public.section_label(cl.name, cl.short_name, sec.name),
         m.application_id,
         m.staff_id,
         st.full_name,
         m.copy_state
  from public.personal_memory m
  left join public.students stu on stu.id = m.student_id and stu.school_id = m.school_id
  left join public.sections sec on sec.id = m.section_id and sec.school_id = m.school_id
  left join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  left join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
  cross join lateral (
    select m.student_id is not null and (
      (m.side = 'staff' and m.student_id in (select r.id from staff_reach r))
      or (m.side = 'parent' and public.is_guardian_of(m.school_id, m.student_id))
    ) as ok
  ) reach
  where m.school_id = s
    and m.side = p_side
    and m.owner_user_id = (select auth.uid())
    and public.memory_side_open(s, p_side)
    and (p_all or m.replaced_at is null)
  order by m.noted_at desc, m.id;
$$;
revoke execute on function public.my_memory_list(uuid, text, boolean) from public, anon;
grant execute on function public.my_memory_list(uuid, text, boolean) to authenticated;
comment on function public.my_memory_list(uuid, text, boolean) is
  'The signed-in person''s own diary at a school on one side, newest first: current versions, or every version with p_all. Masks a child the person no longer reaches (no id, no name; the memory plan, decision 2). Empty for anyone who does not belong to the school on that side today.';

-- A child's story by date, for staff whose details rule reaches the child:
-- admitted and left, each place in a Section, each Class teacher of those
-- places, each parent-teacher meeting's remarks shared, and each note on
-- record. Newest first.
create or replace function public.child_timeline(s uuid, p_student uuid)
returns table (happened_on date, at timestamptz, what text, detail text, ref_id uuid)
language sql stable security definer set search_path = '' as $$
  -- Whether the reader may see the child, worked out once: every part of the
  -- story below waits on it.
  with ok as materialized (
    select exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
           and p_student in (select public.children_in_scope('pupils.details')) as yes
  ),
  places as (
    select e.id, e.valid_from, e.valid_to, e.section_id,
           public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.school_id = s and e.student_id = p_student
  )
  select t.happened_on, t.at, t.what, t.detail, t.ref_id
  from ok, (
    select a.admitted_on as happened_on, null::timestamptz as at, 'admitted' as what, cl.name as detail, a.id as ref_id
      from public.student_admissions a
      join public.class_levels cl on cl.id = a.class_level_id and cl.school_id = a.school_id
     where a.school_id = s and a.student_id = p_student
    union all
    select a.left_on, null, 'left', a.leaving_reason, a.id
      from public.student_admissions a
     where a.school_id = s and a.student_id = p_student and a.left_on is not null
    union all
    select p.valid_from, null, 'placed', p.label, p.section_id from places p
    union all
    select p.valid_to + 1, null, 'left_section', p.label, p.section_id from places p where p.valid_to is not null
    union all
    select greatest(ra.valid_from, p.valid_from), null, 'class_teacher', st.full_name, ra.id
      from places p
      join public.responsibility_assignments ra
        on ra.school_id = s and ra.code = 'class_teacher' and ra.section_id = p.section_id
       and ra.valid_from <= coalesce(p.valid_to, 'infinity'::date)
       and (ra.valid_to is null or ra.valid_to >= p.valid_from)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    union all
    select (r.shared_at at time zone 'Asia/Kolkata')::date, max(r.shared_at), 'remarks_shared',
           count(*)::text, null::uuid
      from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.shared_at is not null
     group by (r.shared_at at time zone 'Asia/Kolkata')::date
    union all
    select (n.noted_at at time zone 'Asia/Kolkata')::date, n.noted_at, 'note_on_record', n.writer_name, n.chain_id
      from public.record_notes n
     where n.school_id = s and n.student_id = p_student and n.replaces_id is null
  ) t
  where ok.yes
  order by t.happened_on desc, t.at desc nulls last, t.what;
$$;
revoke execute on function public.child_timeline(uuid, uuid) from public, anon;
grant execute on function public.child_timeline(uuid, uuid) to authenticated;
comment on function public.child_timeline(uuid, uuid) is
  'A child''s story by date, newest first, for staff whose details rule reaches the child: admitted (the Class) and left (the reason), each place in a Section and the day after it ended, each Class teacher of those places from the day they and the child overlapped, each day a parent-teacher meeting''s remarks were shared (how many), and each note on record (its writer, from when it was first written). Empty for anyone else.';
