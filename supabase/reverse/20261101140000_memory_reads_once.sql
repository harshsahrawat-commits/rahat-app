-- Reverse of migration 20261101140000_memory_reads_once.sql: puts back the
-- definitions 20261031120000 gave my_memory_list() and child_timeline(),
-- which ask for the reader's reach once per place they use it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: it changes only how fast two reads answer.
-- "My memory" and a child's story by date answer the same rows, slower again
-- (about 150 ms and 360 ms for a principal at NextGen's size).

set lock_timeout = '10s';

-- As 20261031120000 created them.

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
      (m.side = 'staff' and m.student_id in (select public.children_in_scope('pupils.details')))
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
  with ok as (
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
