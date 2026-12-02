-- What a family keeps after a child leaves the school (the leaving plan,
-- L10a: docs/leaving-plan.md, Part 8, check 7 and section 7.1, question 5;
-- the owner's answer 1a of 29 November 2026).
--
-- Until now nothing on the family side looked at a child's last day: a
-- family whose child had left kept every page of his, the Rahat bar and the
-- whole list of people to write to, for ever. Now, with Aarav's last day on
-- Tuesday 15 December 2026:
--   * His parents read his pages and documents for 90 days after it, until
--     Monday 15 March 2027 (family_window_open). From Tuesday 16 March he is
--     gone from their side of Rahat. The school keeps every record: only the
--     family's reads narrow, and no staff rule changes.
--   * From Wednesday 16 December the Rahat bar, their chats and their diary
--     are off at the school (memory_side_open), and the people they can
--     write to about him are the office and the principal (request_people).
--   * A family with another child still at the school keeps everything for
--     that child, the Rahat bar included: his sister Diya stays at the school.
--
-- The last day is the one the office RECORDED: his newest admission's left_on
-- while he holds no open admission, not counting one entered in error
-- (child_recorded_last_day). A family's own notice of leaving does not start
-- the 90 days; it becomes a last day when the office records it. A child
-- admitted again holds an open admission, so his family keeps everything.
-- "Today" is India's, as everywhere in Rahat.
--
-- How: three small helpers, and the same window added to every parent read
-- that asks about the signed-in parent's own children. Most of them go
-- through is_guardian_of(), guardian_has_confirmed_link() or
-- children_i_may_read(), so they change in one place each. The functions that
-- wrote the confirmed-link test out in full get the same line added:
-- parent_children_display(), parent_meetings(), parent_notices(),
-- parent_welcome_guides(), parent_pending_confirmations(), requests_i_see(),
-- request_writer_name(), request_family_on_rahat(), signing_guardian_of(),
-- notice_people() (a family that no longer reads him is not on Rahat for a
-- notice), and the parent's own link rows (student_guardians_select_parent). send_feedback() keeps a
-- parent's feedback to a school where a child of theirs is still there, as
-- its own comment always said.
--
-- parent_children_display() also answers, for each child, his recorded last
-- day, the last day his family reads him (reads_until) and whether he is
-- still at the school (at_school), so the family's pages can say so and
-- leave the Rahat bar out. It gains three columns, so it is dropped and made
-- again here, the two adjacent in this one transaction; the deployed app
-- reads the four columns it knows by name, so it is unaffected.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: every change narrows what a family
-- reads, or adds columns the deployed app does not ask for.
--
-- Reverse: supabase/reverse/20261202200000_family_keeps_ninety_days.sql.

set lock_timeout = '10s';

-- ─── §1 a child's recorded last day, and the family's 90 days ────────────────

-- The last day the office recorded for a child at a school: his newest
-- admission's left_on, while he holds no open admission (one admitted again
-- is at the school), never one entered in error. Empty for a child who has
-- not left. The same choice as the first leg of transfer_last_day()
-- (20261202120000), without the family's notice.
create or replace function public.child_recorded_last_day(s uuid, stu uuid) returns date
language sql stable security definer set search_path = '' as $$
  select max(a.left_on)
    from public.student_admissions a
   where a.school_id = s and a.student_id = stu
     and a.left_on is not null and a.entered_in_error_at is null
     and not exists (
       select 1 from public.student_admissions o
        where o.school_id = a.school_id and o.student_id = a.student_id
          and o.left_on is null and o.entered_in_error_at is null
     );
$$;
revoke execute on function public.child_recorded_last_day(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.child_recorded_last_day(uuid, uuid) is
  'The last day the office recorded for a child at a school: his newest admission''s left_on while he holds no open admission, never one entered in error; empty when he has not left. A family''s notice does not count. Called only by the family functions (the leaving plan, L10a).';

-- Whether a child's family still reads him: up to and including the 90th day
-- after his recorded last day, in India. True for a child with none.
create or replace function public.family_window_open(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.child_recorded_last_day(s, stu) + 90 >= (now() at time zone 'Asia/Kolkata')::date, true);
$$;
revoke execute on function public.family_window_open(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_window_open(uuid, uuid) is
  'Whether a child''s family still reads his pages and documents: until the 90th day after his recorded last day (child_recorded_last_day), in India; true with none. The leaving plan, Part 8, check 7.';

-- Whether a child is still at the school today: no recorded last day, or one
-- from today on. His family's Rahat bar, and the people they write to, follow
-- it.
create or replace function public.child_still_at_school(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.child_recorded_last_day(s, stu) >= (now() at time zone 'Asia/Kolkata')::date, true);
$$;
revoke execute on function public.child_still_at_school(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.child_still_at_school(uuid, uuid) is
  'Whether a child is still at the school today: no recorded last day (child_recorded_last_day), or one from today on, in India. A child is at the school on his last day.';

-- ─── §2 the family's reads end 90 days after the last day ────────────────────
-- Each function below is its latest version with one line added: the child's
-- family window is open.

create or replace function public.is_guardian_of(s uuid, stu uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.school_id = s
      and sg.student_id = stu
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  );
$$;

create or replace function public.guardian_has_confirmed_link(gdn uuid, sch uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.guardian_id = gdn
      and sg.school_id = sch
      and g.user_id = (select auth.uid())
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  );
$$;

create or replace function public.children_i_may_read() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.children_in_scope('pupils.details')
  union
  select sg.student_id
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and public.family_window_open(sg.school_id, sg.student_id);
$$;

create or replace function public.signing_guardian_of(s uuid, stu uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u is not null and exists (
    select 1
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
     where g.user_id = u and sg.school_id = s and sg.student_id = stu
       and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
       and public.family_window_open(sg.school_id, sg.student_id)
  );
$$;

create or replace function public.request_family_on_rahat(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.school_id = s and sg.student_id = p_student
      and g.user_id is not null
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  );
$$;

create or replace function public.request_writer_name(s uuid, p_as text, p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_as
    when 'staff' then (
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
        from public.staff st where st.id = public.my_staff_id(s))
    when 'family' then (
      select coalesce(nullif(btrim(g.full_name), ''), 'A parent')
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
       where g.user_id = (select auth.uid()) and sg.school_id = s and sg.student_id = p_student
         and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
         and not (sg.denied_at is not null and sg.denied_by = g.user_id)
         and public.family_window_open(sg.school_id, sg.student_id)
       order by sg.created_at
       limit 1)
  end;
$$;

create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id from public.staff st
    where st.user_id = (select auth.uid())
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kids as (
    select sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  ),
  depts as (
    select d.department_id, d.school_id from public.my_departments_today() d
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me))
          or (rr.kind in ('office', 'department')
              and (rr.department_id, rr.school_id) in (select depts.department_id, depts.school_id from depts))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)));
$$;

create or replace function public.parent_meetings()
returns table (
  school_id uuid, student_id uuid, meeting_id uuid, title text, note text, link text, place text,
  starts_on date, starts_at time, minutes integer, weekdays smallint[], until_on date,
  organiser_name text, organiser_left_on date,
  invited_at timestamptz, changed_at timestamptz, cancelled_at timestamptz,
  days_off jsonb, family_cant_come date[]
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id and stu.archived_at is null
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  seen as (
    select m.*, mine.student_id as child_id, public.meeting_reaches_child(m.id, m.school_id, mine.student_id) as reached_at
      from mine
      cross join today
      join public.meetings m on m.school_id = mine.school_id
     where coalesce(m.until_on, m.starts_on) >= today.d - 365
  )
  select v.school_id, v.child_id, v.id, v.title, v.note, v.link, v.place,
         v.starts_on, v.starts_at, v.minutes::integer, v.weekdays, v.until_on,
         coalesce(nullif(btrim(org.full_name), ''), 'A member of staff'), org.left_on,
         v.reached_at, v.changed_at, v.cancelled_at,
         coalesce((select jsonb_agg(jsonb_build_object('on', d.on_date, 'at', d.cancelled_at) order by d.on_date)
                     from public.meeting_days_off d where d.meeting_id = v.id), '[]'::jsonb),
         coalesce((select array_agg(c.on_date order by c.on_date)
                     from public.meeting_cant_come c where c.meeting_id = v.id and c.student_id = v.child_id), '{}')
    from seen v
    join public.staff org on org.id = v.organiser_staff_id and org.school_id = v.school_id
   where v.reached_at is not null
   order by v.starts_on, v.starts_at, v.id, v.child_id;
$$;

create or replace function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz,
  reminded_at timestamptz, withdrawn_by_name text
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id and stu.archived_at is null
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  )
  select n.id, n.school_id, r.student_id, n.audience_label, n.sender_name,
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level,
         n.asks_reply,
         case when n.asks_reply then greatest(n.sent_on + 7, coalesce(n.due_on, n.sent_on)) end,
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at,
         n.reminded_at, n.withdrawn_by_name
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;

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
      and public.family_window_open(sg.school_id, sg.student_id)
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

-- A parent who never said yes to a child is not asked to, once the child's
-- family has stopped reading him: confirming would lead nowhere.
create or replace function public.parent_pending_confirmations()
returns table (school_id uuid, school_name text, student_id uuid, student_full_name text, class_label text)
language sql stable security definer set search_path = '' as $$
  select sg.school_id, sch.name, s.id, s.full_name, cur.label
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  -- A child with no place this session must still be answerable for.
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  where g.user_id = (select auth.uid())
    and not (sg.confirmed_at is not null and sg.confirmed_by = g.user_id)
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null
    and public.family_window_open(sg.school_id, sg.student_id);
$$;

-- A notice to a child whose family has stopped reading him counts them as
-- not on Rahat, as remind_notice() (through request_family_on_rahat()) does,
-- since they will never see it.
create or replace function public.notice_people(s uuid, p_audience text, p_targets uuid[], p_sender uuid)
returns table (student_id uuid, staff_id uuid, on_rahat boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, null::uuid,
         exists (
           select 1 from public.student_guardians sg
           join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
           where sg.school_id = s and sg.student_id = c.id
             and g.user_id is not null
             and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
             and not (sg.denied_at is not null and sg.denied_by = g.user_id)
             and public.family_window_open(sg.school_id, sg.student_id)
         )
    from public.audience_children(s, p_audience, coalesce(p_targets, '{}')) as c(id)
   where p_audience in ('school', 'classes', 'section', 'group', 'child')
  union all
  select null::uuid, p.id, true
    from public.audience_staff(s, p_audience, coalesce(p_targets, '{}')) as p(id)
   where p_audience in ('staff', 'staff_classes', 'staff_subject', 'staff_department')
     and p.id is distinct from p_sender;
$$;

-- A parent reads their own link rows only while the child's window is open:
-- is_guardian_of() adds the window to the test the policy already makes.
alter policy student_guardians_select_parent on public.student_guardians
  using (
    exists (
      select 1 from public.guardians g
      where g.id = guardian_id
        and g.school_id = student_guardians.school_id
        and g.user_id = (select auth.uid())
        and student_guardians.confirmed_at is not null
        and student_guardians.confirmed_by = g.user_id
        and not (student_guardians.denied_at is not null and student_guardians.denied_by = g.user_id)
    )
    and public.is_guardian_of(school_id, student_id)
  );

-- The child switcher's list, with each child's last day, the last day his
-- family reads him and whether he is still at the school.
drop function public.parent_children_display();
create function public.parent_children_display()
returns table (
  student_id uuid, school_id uuid, school_name text, class_label text,
  last_day date, reads_until date, at_school boolean
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.school_id, sch.name, cur.label,
         ld.last_day, ld.last_day + 90, public.child_still_at_school(s.school_id, s.id)
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  cross join lateral (select public.child_recorded_last_day(s.school_id, s.id) as last_day) ld
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null
    and public.family_window_open(sg.school_id, sg.student_id);
$$;
revoke execute on function public.parent_children_display() from public, anon;
grant execute on function public.parent_children_display() to authenticated;
comment on function public.parent_children_display() is
  'Display-only projection for the parent child switcher: for each of the CALLER''S OWN confirmed children whose family still reads him (family_window_open), the student_id, school_id, school name and current class label, his recorded last day (empty when he has not left), the last day his family reads him (reads_until, the last day plus 90) and whether he is still at the school (at_school). Definer because schools, Sections and enrollments admit only staff. Takes no arguments so there is nothing to probe with.';

-- ─── §3 from the day after the last day: no Rahat bar, office and principal ──

create or replace function public.memory_side_open(s uuid, p_side text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_side
    when 'staff' then public.is_school_staff(s)
    when 'parent' then exists (
      select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
       where g.user_id = (select auth.uid()) and sg.school_id = s
         and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
         and not (sg.denied_at is not null and sg.denied_by = g.user_id)
         and public.child_still_at_school(sg.school_id, sg.student_id)
    )
    else false
  end;
$$;
comment on function public.memory_side_open(uuid, text) is
  'Whether the signed-in person belongs to the school today on one side of Rahat: ''staff'' (is_school_staff, so not after their last day) or ''parent'' (a confirmed link to a child still at the school, child_still_at_school: so not after his last day, the leaving plan, Part 8). The rule for reading and writing their own diary there, and for the Rahat bar.';

create or replace function public.request_people(s uuid, p_side text, p_student uuid default null)
returns table (
  kind text, staff_id uuid, student_id uuid, name text, label text, via text,
  via_section_id uuid, via_teaching_group_id uuid, sort_order integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid;
  v_all_staff boolean;
  v_child boolean;
  v_left boolean;
begin
  if p_side = 'parent' then
    if p_student is null or not public.is_guardian_of(s, p_student)
       or not exists (
         select 1 from public.students stu where stu.id = p_student and stu.school_id = s and stu.archived_at is null
       ) then
      return;
    end if;
    v_all_staff := coalesce(
      (select ss.value from public.school_settings ss where ss.school_id = s and ss.key = 'parents_may_message'),
      '"all_staff"'::jsonb
    ) = '"all_staff"'::jsonb;
    -- After the child's last day his family writes to the office and the
    -- principal only (the leaving plan, Part 8 and section 7.1, question 5).
    -- His teachers drop out by themselves: request_child_staff() reads his
    -- place and groups today, and both end on his last day
    -- (20261124003000_withdrawn_child_leaves_groups).
    v_left := not public.child_still_at_school(s, p_student);
    return query
      with people as (
        select cs.staff_id, cs.via, cs.via_section_id, cs.via_teaching_group_id, cs.label, cs.sort_order
          from public.request_child_staff(s, p_student) cs
        union all
        select t.staff_id, 'person'::text, null::uuid, null::uuid, t.label,
               case when t.staff_role = 'principal' then 4 else 5 end
          from public.request_staff_today(s) t
         where t.staff_role = 'principal' or (v_all_staff and not v_left)
      ),
      firsts as (
        select distinct on (p.staff_id) p.* from people p order by p.staff_id, p.sort_order
      )
      select 'staff'::text, f.staff_id, null::uuid, t.name, f.label, f.via, f.via_section_id,
             f.via_teaching_group_id, f.sort_order
        from firsts f
        join public.request_staff_today(s) t on t.staff_id = f.staff_id
       where t.user_id is distinct from (select auth.uid())
      union all
      select 'office'::text, null::uuid, null::uuid, 'The office'::text, null::text, 'office'::text,
             null::uuid, null::uuid, 3
       where exists (select 1 from public.request_office_today(s))
      order by 9, 4;
  elsif p_side = 'staff' then
    v_me := public.my_staff_id(s);
    if v_me is null or not public.is_school_staff(s) then
      return;
    end if;
    v_child := p_student is not null and p_student in (select public.children_in_scope('pupils.details'));
    return query
      with people as (
        select cs.staff_id, cs.via, cs.via_section_id, cs.via_teaching_group_id, cs.label, cs.sort_order
          from public.request_child_staff(s, p_student) cs
         where v_child
        union all
        select t.staff_id, 'person'::text, null::uuid, null::uuid, t.label, 4
          from public.request_staff_today(s) t
      ),
      firsts as (
        select distinct on (p.staff_id) p.* from people p order by p.staff_id, p.sort_order
      )
      select 'staff'::text, f.staff_id, null::uuid, t.name, f.label, f.via, f.via_section_id,
             f.via_teaching_group_id, f.sort_order
        from firsts f
        join public.request_staff_today(s) t on t.staff_id = f.staff_id
       where f.staff_id <> v_me
      union all
      select 'office'::text, null::uuid, null::uuid, 'The office'::text, null::text, 'office'::text,
             null::uuid, null::uuid, 3
       where exists (select 1 from public.request_office_today(s))
      union all
      select 'family'::text, null::uuid, stu.id, stu.full_name || '''s parents', null::text, 'family'::text,
             null::uuid, null::uuid, 0
        from public.students stu
       where p_student is not null and stu.id = p_student and stu.school_id = s and stu.archived_at is null
         and p_student in (select public.children_in_scope('notices.send'))
         and public.request_family_on_rahat(s, p_student)
      order by 9, 4;
  end if;
end;
$$;
comment on function public.request_people(uuid, text, uuid) is
  'Who the signed-in person may write to in a school, in the picker''s order. A parent, about one of their children: the child''s Class teachers and subject teachers, the office, the Principal kind, then every other member of staff unless the admin chose "child_staff" (parents_may_message); after the child''s last day, the office and the Principal kind only, for the 90 days his family reads him (the leaving plan, Part 8). Staff: the office and every colleague on Rahat (the child''s teachers first, for a child within their reach), and the child''s family when the child is within their reach for notices and a parent is on Rahat. Nobody is offered themselves, a leaver or a child.';

-- A parent sends feedback to a school while a child of theirs is still there.
create or replace function public.send_feedback(p_school uuid, p_side text, p_words text, p_key uuid)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_words text := btrim(coalesce(p_words, ''));
  v_staff uuid;
  v_guardian uuid;
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_me is null or p_school is null or p_key is null then
    raise exception 'feedback is sent by a signed-in person, to a school, with a key'
      using errcode = 'insufficient_privilege', hint = 'feedback_not_member';
  end if;

  -- Who is sending: a member of the school's staff today, or a parent who
  -- has said yes to a child at the school who is still there.
  if p_side = 'staff' then
    v_staff := public.my_staff_id(p_school);
    if v_staff is null or not public.is_school_staff(p_school) then
      raise exception 'only the school''s staff send feedback as staff'
        using errcode = 'insufficient_privilege', hint = 'feedback_not_member';
    end if;
  elsif p_side = 'parent' then
    select g.id into v_guardian
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
      join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id
     where g.user_id = v_me
       and sg.school_id = p_school
       and sg.confirmed_at is not null
       and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
       and stu.archived_at is null
       and public.child_still_at_school(sg.school_id, sg.student_id)
     order by g.id
     limit 1;
    if v_guardian is null then
      raise exception 'only a parent of a child at the school sends feedback as a parent'
        using errcode = 'insufficient_privilege', hint = 'feedback_not_member';
    end if;
  else
    raise exception 'no such side' using errcode = 'check_violation', hint = 'feedback_side';
  end if;

  -- One person's Sends wait their turn, whatever their keys: so a second press
  -- of the same Send finds the row the first one made, and Sends made at the
  -- same moment are counted one after another against the day's twenty.
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || v_me::text, 0));
  select f.id into v_id from public.feedback_to_rahat f where f.written_by = v_me and f.sent_key = p_key;
  if found then
    return v_id;
  end if;

  if v_words = '' then
    raise exception 'feedback has words' using errcode = 'check_violation', hint = 'feedback_empty';
  end if;
  if char_length(v_words) > 4000 then
    raise exception 'feedback is at most 4,000 characters' using errcode = 'check_violation', hint = 'feedback_too_long';
  end if;
  -- Twenty a day, to one school, is more than anyone writes by hand.
  if (
    select count(*) from public.feedback_to_rahat f
     where f.written_by = v_me and f.school_id = p_school
       and (f.sent_at at time zone 'Asia/Kolkata')::date = v_today
  ) >= 20 then
    raise exception 'twenty pieces of feedback a day is the most'
      using errcode = 'check_violation', hint = 'feedback_too_many';
  end if;

  insert into public.feedback_to_rahat (school_id, side, written_by, staff_id, guardian_id, words, sent_key)
  values (p_school, p_side, v_me, v_staff, v_guardian, v_words, p_key)
  returning id into v_id;
  return v_id;
end;
$$;
