-- The school's welcome guide, for a parent: for each child they have
-- confirmed, the guide the child's school wrote, the child's Class teacher and
-- the newest book list of the child's Class.
--
-- WHY THIS EXISTS. Step 11 of the paperless admissions plan
-- (docs/admissions.md). Step 10 let the admin write the guide and upload each
-- Class's book list, readable by the school's staff only. The owner decided (6
-- October 2026) that every parent can open the guide from their menu, and that
-- it opens by itself once for the parent of a newly admitted child; and that
-- it names the child's Class teacher once the child is placed in a Section.
-- A parent reads none of the tables it needs (the guide, the book lists,
-- places, Sections, Classes, responsibilities and staff all admit staff only),
-- so, as with parent_children_display (20260805130000), the ruling is one
-- narrow projection rather than more policies.
--
-- WHAT IT DOES.
--   parent_welcome_guides()  for the signed-in person: one row per child they
--     have confirmed (their own yes, not denied, child not archived), across
--     every school; no argument to probe with. Each row carries:
--       the child's name, school and Section label (null when not placed in
--       the school's current session, exactly as parent_children_display);
--       the Class the book list is for: the place's Class, or else the Class
--       of the child's open admission (a child not yet placed);
--       the Class teacher's name today, only for a placed child;
--       the guide's four parts and when it was saved (all null when the school
--       has written none);
--       the newest book list of that Class as [{n, path, type}] with when it
--       was uploaded, or null. Only the newest: the earlier ones are the
--       school's records. Paths are for Rahat's server, which turns them into
--       short-lived links; the files stay in the private bucket.
--
-- Safe for the app deployed before it: one new function, nothing changed.

set lock_timeout = '5s';

create or replace function public.parent_welcome_guides()
returns table (
  student_id uuid,
  student_name text,
  school_id uuid,
  school_name text,
  class_label text,
  class_name text,
  class_teacher text,
  timings text,
  first_day text,
  uniform text,
  contacts text,
  guide_updated_at timestamptz,
  book_list jsonb,
  book_list_uploaded_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    -- The caller's own confirmed children: the same rule as parent_children_display.
    select s.id, s.full_name, s.school_id, sch.name as school_name, sch.current_session_id
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students s
      on s.id = sg.student_id and s.school_id = sg.school_id
    join public.schools sch on sch.id = s.school_id
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and s.archived_at is null
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select m.id, m.full_name, m.school_id, m.school_name,
         place.label,
         cl.name,
         ct.full_name,
         gd.timings, gd.first_day, gd.uniform, gd.contacts, gd.updated_at,
         bl.pages, bl.uploaded_at
  from mine m
  cross join today
  -- The child's place in the school's current session, as the child's page shows it.
  left join lateral (
    select public.section_label(c.name, c.short_name, sec.name) as label, sec.id as section_id, c.id as class_level_id
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels c on c.id = sec.class_level_id and c.school_id = sec.school_id
    where e.student_id = m.id and e.school_id = m.school_id
      and e.session_id = m.current_session_id and e.valid_to is null
    limit 1
  ) place on true
  -- A child not placed yet still has the Class they were admitted to.
  left join lateral (
    select a.class_level_id
    from public.student_admissions a
    where a.student_id = m.id and a.school_id = m.school_id and a.left_on is null
    order by a.admitted_on desc
    limit 1
  ) adm on true
  left join public.class_levels cl
    on cl.id = coalesce(place.class_level_id, adm.class_level_id) and cl.school_id = m.school_id
  -- The Class teacher of the child's Section today, who has not left.
  left join lateral (
    select st.full_name
    from public.responsibility_assignments r
    join public.staff st on st.id = r.staff_id and st.school_id = r.school_id
    where r.school_id = m.school_id and r.code = 'class_teacher' and r.section_id = place.section_id
      and r.valid_from <= today.d and (r.valid_to is null or r.valid_to >= today.d)
      and (st.left_on is null or st.left_on >= today.d)
    order by r.valid_from desc
    limit 1
  ) ct on true
  left join public.school_welcome_guides gd on gd.school_id = m.school_id
  -- The newest book list of that Class: its pages, in order.
  left join lateral (
    select jsonb_agg(jsonb_build_object('n', l.n, 'path', l.storage_path, 'type', l.content_type) order by l.n) as pages,
           max(l.uploaded_at) as uploaded_at
    from public.class_book_lists l
    where l.school_id = m.school_id
      and l.list_id = (
        select l2.list_id
        from public.class_book_lists l2
        where l2.school_id = m.school_id and l2.class_level_id = cl.id
        order by l2.uploaded_at desc, l2.list_id
        limit 1
      )
  ) bl on true;
$$;
revoke execute on function public.parent_welcome_guides() from public, anon;
grant execute on function public.parent_welcome_guides() to authenticated;
comment on function public.parent_welcome_guides() is
  'For a parent: per child they have confirmed, the school''s welcome guide, the child''s Class teacher today and the newest book list of the child''s Class (paths for the server to sign). Self-scoped to auth.uid(). docs/admissions.md, step 11.';

reset lock_timeout;
