-- "What changed" on a child's page says what Rahat filled in itself, as
-- "First admission" and certificates do (#2030).
--
-- WHY THIS EXISTS. 20261227140000 (#1895) marks, on each admission, the day
-- (admitted_on_filled_in) and the Class (class_level_filled_in) that Rahat
-- filled in when it loaded the school's list, because the list did not say.
-- Certificates and "First admission" follow the marks, but child_timeline(),
-- the child's story behind "What changed", still said "Admitted to Class VII"
-- for Kabir, whose list gave no Class joined, as if the school's own records
-- said so, and gave Aarav's stand-in day as his first day with no word that
-- Rahat had chosen it. And an admission with no Class yet was left out of the
-- story altogether, because its Class was joined in, not looked up.
--
-- WHAT IT DOES. child_timeline() as 20261120200000 left it, with the
-- "admitted" event changed in three ways:
--   - its Class (detail) is left out when Rahat filled the Class in, as
--     certificates leave it out;
--   - a new last column, day_filled_in, is true on it when Rahat filled the
--     day in, and false on every other event;
--   - an admission with no Class is in the story too, with no Class.
-- Every other part of the story, and who may read it, is unchanged.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The function keeps its name, its
-- arguments and its five columns, in order; Postgres cannot add a column to
-- what a function returns in place, so it is dropped and made again in this
-- one transaction, with its grants as they stood (signed-in people only: not
-- public, anon or the server's own key, as 20261216190000 left it) and its
-- comment. The deployed app reads the five columns it knows: it says
-- "Admitted" with no Class where Rahat filled the Class in, and shows a day
-- Rahat filled in without its note until the new code reads day_filled_in.
-- Nothing else in the database calls child_timeline().
--
-- The reverse is supabase/reverse/20261227200000_what_changed_says_what_rahat_filled_in.sql.

set lock_timeout = '10s';

drop function public.child_timeline(uuid, uuid);

create function public.child_timeline(s uuid, p_student uuid)
returns table (happened_on date, at timestamptz, what text, detail text, ref_id uuid, day_filled_in boolean)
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
      -- A place entered in error never stood: it ends the day before it
      -- began, which would read as a move from the Section to itself.
      and e.status <> 'entered_in_error'
  )
  select t.happened_on, t.at, t.what, t.detail, t.ref_id, t.day_filled_in
  from ok, (
    -- The Class only where the school's list or the office gave it: one Rahat
    -- filled in is left out, and an admission with no Class yet still counts.
    select a.admitted_on as happened_on, null::timestamptz as at, 'admitted' as what,
           case when a.class_level_filled_in then null else cl.name end as detail,
           a.id as ref_id, a.admitted_on_filled_in as day_filled_in
      from public.student_admissions a
      left join public.class_levels cl on cl.id = a.class_level_id and cl.school_id = a.school_id
     where a.school_id = s and a.student_id = p_student
    union all
    select a.left_on, null, 'left', a.leaving_reason, a.id, false
      from public.student_admissions a
     where a.school_id = s and a.student_id = p_student and a.left_on is not null
    union all
    select p.valid_from, null, 'placed', p.label, p.section_id, false from places p
    union all
    select p.valid_to + 1, null, 'left_section', p.label, p.section_id, false from places p where p.valid_to is not null
    union all
    select greatest(ra.valid_from, p.valid_from), null, 'class_teacher', st.full_name, ra.id, false
      from places p
      join public.responsibility_assignments ra
        on ra.school_id = s and ra.code = 'class_teacher' and ra.section_id = p.section_id
       and ra.valid_from <= coalesce(p.valid_to, 'infinity'::date)
       and (ra.valid_to is null or ra.valid_to >= p.valid_from)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    union all
    select (r.shared_at at time zone 'Asia/Kolkata')::date, max(r.shared_at), 'remarks_shared',
           count(*)::text, null::uuid, false
      from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.shared_at is not null
     group by (r.shared_at at time zone 'Asia/Kolkata')::date
    union all
    select (n.noted_at at time zone 'Asia/Kolkata')::date, n.noted_at, 'note_on_record', n.writer_name, n.chain_id, false
      from public.record_notes n
     where n.school_id = s and n.student_id = p_student and n.replaces_id is null
  ) t
  where ok.yes
  order by t.happened_on desc, t.at desc nulls last, t.what;
$$;

revoke execute on function public.child_timeline(uuid, uuid) from public, anon, service_role;
grant execute on function public.child_timeline(uuid, uuid) to authenticated;
comment on function public.child_timeline(uuid, uuid) is
  'A child''s story by date, newest first, for staff whose details rule reaches the child: admitted (the Class, left out where Rahat filled it in; day_filled_in is true where Rahat filled in the day) and left (the reason), each place in a Section and the day after it ended (never a place entered in error), each Class teacher of those places from the day they and the child overlapped, each day a parent-teacher meeting''s remarks were shared (how many), and each note on record (its writer, from when it was first written). Empty for anyone else.';
