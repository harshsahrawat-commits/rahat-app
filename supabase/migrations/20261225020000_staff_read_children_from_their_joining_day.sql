-- Staff read the school's children only from their joining day (#1580).
--
-- WHY. A school adds a new member of staff before they start: a Class teacher
-- added on 20 December who joins on 1 January, a principal added a week
-- ahead. Until now every read rule checked only the last day
-- (staff.left_on), so from the moment the school added her the new Class
-- teacher read every child of her Section, and the new principal every child
-- of the school: names, health, families, marks and attendance. Harsh, 22
-- December 2026 (scope (a), by voice): "the rule covers all staff before
-- their first working day. They can sign in and see their own details. The
-- school calendar, the timetable, and the staff list, but no child." The
-- admin account is left out: it sets the school up before anyone's first day
-- (the coordinator's proposal in the same question, not objected to).
--
-- So the joining day mirrors the last day. Before it, a member of staff:
--   * still signs in and is staff of the school (is_school_staff(), is_member()
--     and my_schools() are unchanged), so the school's frame stays open: the
--     calendar, the timetable, the Classes and Sections, the staff list, the
--     school's lists and notices to staff;
--   * still reads their own things (my_staff_ids() now reads the staff rows
--     directly, so their own letters, payslips and leaving notice stay open);
--   * holds nothing their kind, abilities or responsibilities give
--     (my_staffing(), on which has_ability(), my_responsibilities(),
--     children_in_scope(), groups_i_teach(), registers_i_keep() and the rest
--     are built), and is not yet the school's principal (schools_i_principal())
--     or one of the roles has_role() names, nor today's Class teacher for fees
--     (fees_class_teacher_today());
--   * reads no child where a rule asked only "staff of the school": the
--     children's own rows (students), where each child is placed
--     (enrollments), the patterns and lines Rahat drew from their records
--     (child_patterns, pattern_tellings), a child's "In an emergency" box
--     (child_emergency_card()), a note behind one of Rahat's lines
--     (child_note_line_note()), a working document made for a child that a
--     colleague shared with them (document_access()), the children in a house,
--     club or team and their captains (student_group_members,
--     student_group_posts, student_group_children()) and a child's move to
--     another Section planned for a later day (section_move_plans). These now
--     ask staff_has_joined(), which is is_school_staff() with the joining day.
--     How many children each house, club or team holds stays open
--     (student_group_sizes(), houses_by_section()): a count names no child.
-- From the joining day everything is as before. An account whose joining day
-- is not set (joined_on null) is in force, as every existing account is.
--
-- Not here: the steps that pick another person to hand work on to (the next
-- holder of a signing place or a notice, the Class teacher told of a pattern,
-- the named teacher of an attendance register). They already count a person
-- from their joining day (20261226010000, #1616, live), and this migration
-- re-creates none of them. Nor are the three keepers'
-- checks already on main that count everyone from their joining day with no
-- exception for the admin account (schools_i_keep_fees(),
-- schools_i_keep_transport(), schools_i_keep_library()): an admin added with
-- a joining day ahead sees a child's fees, bus place and library loans only
-- from that day, issue #1925.
--
-- ORDER. fees_class_teacher_today() is built on 20261224170000's version
-- (#1770, the Class teacher alone, without a school's own "Co-class teacher"
-- duty), which goes live before this one; this change adds only the joining
-- day to it, and the reverse gives back #1770's version.

set lock_timeout = '10s';

-- ─── §1 the joining day, in one place ────────────────────────────────────────

create function public.staff_has_joined(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
      and (st.role = 'admin' or st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
revoke execute on function public.staff_has_joined(uuid) from public, anon;
grant execute on function public.staff_has_joined(uuid) to authenticated;
comment on function public.staff_has_joined(uuid) is
  'True when the signed-in person is staff of school s today and their joining day has come (or is not set); the admin account counts from the day it is added. What a rule about a child asks in place of is_school_staff(), which stays open before the joining day for the school''s calendar, timetable and staff list (Harsh, 22 December 2026; #1580).';

-- ─── §2 what a kind, abilities and responsibilities give ─────────────────────

create or replace function public.my_staffing()
returns table (staff_id uuid, school_id uuid, codes text[], reach text, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select st.id, st.school_id, coalesce(k.codes, '{}'), coalesce(k.reach, 'own'), st.role = 'admin'
  from public.staff st
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (st.role = 'admin' or st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date);
$$;
comment on function public.my_staffing() is
  'The signed-in person''s staff rows in force today, with their kind''s abilities and reach: from their joining day (the admin account from the day it is added) to their last day (#1580). Every ability, responsibility and scope is built on it.';

-- Their own staff ids stay open before the joining day: an appointment
-- letter, a payslip or a notice about themselves is theirs from the day the
-- school adds them.
create or replace function public.my_staff_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id from public.staff st
  where st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date);
$$;
comment on function public.my_staff_ids() is
  'The signed-in person''s staff rows today (not past their last day), one per school, from the day the school adds them: their own letters, payslips and notices read through it, joining day or not (#1580).';

create or replace function public.schools_i_principal() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.school_id from public.staff st
  where st.user_id = (select auth.uid())
    and st.role = 'principal'
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and not exists (
      select 1 from public.my_responsibilities() r
      where r.school_id = st.school_id and r.code = 'in_charge' and r.class_level_ids is not null
    );
$$;
comment on function public.schools_i_principal() is
  'The schools the signed-in person leads today as the Principal kind (staff.role = principal, from their joining day to their last day, #1580), not an in-charge of only some Classes. They read every notice of the school (Harsh, 3 November 2026).';

create or replace function public.has_role(s uuid, roles text[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and (st.role = any(roles) or st.role = 'admin')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
      and (st.role = 'admin' or st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
comment on function public.has_role(uuid, text[]) is
  'True when the signed-in person holds one of the given roles at school s today, from their joining day to their last day (#1580). An admin passes every list, from the day the account is added (step 2); health is the one exception, handled in student_health_rw.';

-- Built on 20261224170000's version (#1770, the Class teacher alone, which goes
-- live before this one), with the joining day added.
create or replace function public.fees_class_teacher_today(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
    select 1
      from public.enrollments e
      cross join today
      join public.responsibility_assignments ra
        on ra.school_id = e.school_id and ra.section_id = e.section_id
       and ra.code = 'class_teacher'
       and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
     where e.school_id = s and e.student_id = stu
       and e.status <> 'entered_in_error'
       and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
       and st.user_id = (select auth.uid())
       and (st.left_on is null or st.left_on >= today.d)
       and (st.joined_on is null or st.joined_on <= today.d)
  );
$$;

-- ─── §3 the rules that asked only "staff of the school" ──────────────────────

drop policy students_select_staff on public.students;
create policy students_select_staff on public.students
  for select to authenticated
  using (public.staff_has_joined(school_id));

drop policy enrollments_read on public.enrollments;
create policy enrollments_read on public.enrollments for select to authenticated
  using (public.staff_has_joined(school_id));

drop policy child_patterns_read on public.child_patterns;
create policy child_patterns_read on public.child_patterns
  for select to authenticated
  using (
    ended_at is null
    and public.staff_has_joined(school_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
    and not public.child_pattern_hidden_by_me(id)
  );

drop policy pattern_tellings_read on public.pattern_tellings;
create policy pattern_tellings_read on public.pattern_tellings
  for select to authenticated
  using (
    public.staff_has_joined(school_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
  );

-- The update rule repeats the read rule (20261214070000, §8), so it changes
-- with it.
drop policy pattern_tellings_mark_wrong on public.pattern_tellings;
create policy pattern_tellings_mark_wrong on public.pattern_tellings
  for update to authenticated
  using (
    state = 'sent' and sent_as = 'rahat' and wrong_at is null
    and public.staff_has_joined(school_id)
    and public.may_mark_telling_wrong(school_id, student_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
  )
  with check (state = 'sent' and sent_as = 'rahat');

-- A child's place in a house, club or team, the captain's post that place
-- holds, and a move to another Section planned for a later day name a child
-- as a place in a Section does (20261223080000, §1 and §6; 20261222215000).

drop policy student_group_members_staff_read on public.student_group_members;
create policy student_group_members_staff_read on public.student_group_members for select to authenticated
  using (public.staff_has_joined(school_id));

drop policy student_group_posts_staff_read on public.student_group_posts;
create policy student_group_posts_staff_read on public.student_group_posts for select to authenticated
  using (public.staff_has_joined(school_id));

create or replace function public.student_group_children(p_group uuid)
returns table (
  member_id uuid, student_id uuid, full_name text, admission_no text, section_id uuid, roll_no text,
  valid_from date, valid_to date, post text
)
language sql stable security definer set search_path = '' as $$
  select m.id, stu.id, stu.full_name, stu.admission_no, e.section_id, e.roll_no, m.valid_from, m.valid_to, p.post
    from public.student_group_members m
    join public.students stu on stu.id = m.student_id and stu.school_id = m.school_id
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
    left join lateral (
      select en.section_id, en.roll_no
        from public.enrollments en
        join public.schools sch on sch.id = en.school_id and sch.current_session_id = en.session_id
       where en.student_id = m.student_id and en.school_id = m.school_id
         and t.day between en.valid_from and coalesce(en.valid_to, t.day)
       order by en.valid_from desc limit 1
    ) e on true
    left join public.sections sec on sec.id = e.section_id
    left join public.class_levels cl on cl.id = sec.class_level_id
    left join public.student_group_posts p
      on p.member_id = m.id
     and greatest(t.day, m.valid_from) between p.valid_from and coalesce(p.valid_to, 'infinity'::date)
   where m.group_id = p_group and public.staff_has_joined(m.school_id)
     and coalesce(m.valid_to, t.day) >= t.day
     -- Once, by the place running today, for a child who has another from a later day.
     and not exists (
       select 1 from public.student_group_members o
        where o.group_id = m.group_id and o.student_id = m.student_id
          and o.valid_from < m.valid_from and coalesce(o.valid_to, t.day) >= t.day
     )
   order by cl.sort_order, sec.name, stu.full_name, stu.id;
$$;

drop policy section_move_plans_read on public.section_move_plans;
create policy section_move_plans_read on public.section_move_plans for select to authenticated
  using (public.staff_has_joined(school_id));

create or replace function public.child_emergency_card(p_student uuid)
returns table (
  blood_group text,
  conditions text,
  allergies text,
  contact_name text,
  contact_relation text,
  contact_phone text,
  medicines text,
  emergency_contacts jsonb
)
language sql stable security definer set search_path = '' as $$
  select h.blood_group, h.conditions, h.allergies,
         c.full_name, c.relation, c.phone,
         h.medicines,
         coalesce((
           select jsonb_agg(jsonb_build_object('full_name', e.full_name, 'relation', e.relation, 'phone', e.phone) order by e.position)
           from public.student_emergency_contacts e
           where e.student_id = stu.id and e.school_id = stu.school_id
         ), '[]'::jsonb)
  from public.students stu
  left join public.student_health h
    on h.student_id = stu.id and h.school_id = stu.school_id
  -- The family's main contact: a parent with a phone before one without,
  -- since the box is for calling; among those, the one marked main, then by
  -- name. A link the parent denied is no contact.
  left join lateral (
    select g.full_name, sg.relation, g.phone
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = stu.id and sg.school_id = stu.school_id
      and sg.denied_at is null
    order by (g.phone is null), sg.is_primary_contact desc, g.full_name, g.id
    limit 1
  ) c on true
  where stu.id = p_student
    and stu.archived_at is null
    -- Still in the school: no last day recorded, or not yet past it.
    and coalesce(public.child_recorded_last_day(stu.school_id, stu.id) >= (now() at time zone 'Asia/Kolkata')::date, true)
    and public.staff_has_joined(stu.school_id);
$$;
comment on function public.child_emergency_card(uuid) is
  'The "In an emergency" box of one child: blood group, conditions, allergies, regular medicines, the family''s main contact (name, relation, phone) and the family''s emergency contacts, for every current member of staff of the child''s school from their joining day (Harsh, 14 December 2026; 20261222110000; #1580); never the health notes, never a parent or another school.';

create or replace function public.child_note_line_note(p_line uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.note_id from public.child_note_lines l
  where l.id = p_line and public.staff_has_joined(l.school_id);
$$;

-- A working document made for a child opens to a member of staff, by owning
-- it or by a share, only from their joining day; the school's other working
-- documents open as before.
create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_school_staff(d.school_id)
         and (d.student_id is null or public.staff_has_joined(d.school_id)) then coalesce(
      case
        when d.owner_id = (select auth.uid()) then 'own'
        else (select sh.access from public.document_shares sh
               where sh.document_id = d.id and sh.user_id = (select auth.uid()))
      end,
      (select 'view' from public.document_issue_requests r
        where r.document_id = d.id and public.documents_may_issue_kind(r.school_id, r.student_id, r.kind, false)
        limit 1)
    )
    when d.deleted_at is null and d.student_id is null and d.staff_id is null and exists (
      select 1 from public.my_leaving_days() l
       where l.school_id = d.school_id
         and (d.owner_id = (select auth.uid())
              or exists (select 1 from public.leaver_files lf
                          where lf.school_id = l.school_id and lf.staff_id = l.staff_id
                            and d.id = any (lf.passed_documents)))
    ) then 'view'
  end
  from public.workspace_documents d
  where d.id = p_document;
$$;
comment on function public.document_access(uuid) is
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. While they are current staff of its school: by owning it or its being shared with them, a document made for a child only from their joining day (#1580); whoever may issue the kind of a document sent to be issued, for its child, may view it. In their last days after leaving (my_leaving_days()): view, for what they owned on their last day, passed on since or not, unless it is in the Deleted list, was made for a child or is about a member of staff.';
