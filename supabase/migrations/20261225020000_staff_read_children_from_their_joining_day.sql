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
--   * is not yet the one that work waits on (§4): not chosen to sign, and not
--     reached by a signing of a child's document already waiting on them,
--     nor shown it in their Waiting list to sign or complete
--     (signing_staff_today(), signing_reaches_me(), signings_waiting_for_me(),
--     signings_passed_for_me()); not the Leave approver,
--     or the principal, who decides a colleague's leave (leave_approvers(),
--     leave_approvers_without()); not the Substitution in Charge who arranges
--     a Class's substitutions (sections_i_arrange(),
--     sections_i_am_reminded_of()). Until they join, a colleague's leave and
--     a Class's substitutions go where they would go if they held nothing,
--     most often to the principal, and the admin is reminded of a Class's
--     substitutions that nobody who has joined arranges. Before it a person
--     can open nothing, so such work would otherwise wait with nobody able to
--     act. A signing already waiting on someone whose joining day the school
--     then moves ahead waits for that day, with nobody told (issue #1980).
--     The admin account counts from the day it is set up here too.
-- From the joining day everything is as before. An account whose joining day
-- is not set (joined_on null) is in force, as every existing account is.
--
-- Not here: the steps that pick another person to hand work on to (the next
-- holder of a signing place or a notice, the Class teacher told of a pattern,
-- the named teacher of an attendance register). They already count a person
-- from their joining day (20261226010000, #1616, live), and this migration
-- re-creates none of them. Nor is who is told of a leaver's lessons
-- (cover_arrangers_on()), which still counts a Substitution in Charge or a
-- principal who has not joined; the admin's reminder here looks past them,
-- and #1760 brings the joining day to it after this change.
-- The relieving-letter checks (staff_letter_being_written(),
-- issued_documents_one_relieving_letter(), 20261223160000) also ask
-- signing_staff_today() of a signing's sender, and are not re-created: a
-- sender whose joining day the school moves ahead after sending counts, until
-- that day, like one who has left. Their letter being signed then stops no
-- other letter about that person, and if another is issued first, completing
-- theirs is refused (documents_letter_standing), as for a sender who left and
-- came back (#1573): at most one letter still stands (issue #1980).
-- Nor are the three keepers'
-- checks already on main that count everyone from their joining day with no
-- exception for the admin account (schools_i_keep_fees(),
-- schools_i_keep_transport(), schools_i_keep_library()): an admin added with
-- a joining day ahead sees a child's fees, bus place and library loans only
-- from that day, issue #1925.
--
-- ORDER. fees_class_teacher_today() is built on 20261224170000's version
-- (#1770, the Class teacher alone, without a school's own "Co-class teacher"
-- duty), live since 26 December 2026 (#1940); this change adds only the
-- joining day to it, and the reverse gives back #1770's version.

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

-- Built on 20261224170000's version (#1770, the Class teacher alone, live),
-- with the joining day added.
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

-- ─── §4 the steps that wait on one person ────────────────────────────────────
--
-- Who signs, who decides a leave and who arranges substitutions count a
-- person from their joining day too: before it they open nothing, so work
-- waiting on them would wait with nobody able to act (part 71's reading).

-- Who may be named a signer, and who signs: current staff from their joining day
-- (the admin account from the day it is set up), as 20261111060000 with that
-- one line.
create or replace function public.signing_staff_today(s uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u is not null and exists (
    select 1 from public.staff st
     where st.user_id = u and st.school_id = s
       and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
       and (st.role = 'admin' or st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
revoke execute on function public.signing_staff_today(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.signing_staff_today(uuid, uuid) is
  'Whether a person is current staff of the school today, from their joining day (the admin account from the day it is set up), as staff_has_joined() asks it of the signed-in person (#1580). Called only by the signing functions.';

-- Who reads a signing: as 20261203090000, and a signing of a document about a
-- child only from the signed-in person's joining day, as the child's own
-- records.
create or replace function public.signing_reaches_me(p_signing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.document_signings g
     where g.id = p_signing and public.is_school_staff(g.school_id)
       -- A signing of a document about a child opens only from the joining day (#1580).
       and (public.staff_has_joined(g.school_id)
            or not exists (select 1 from public.issued_documents i where i.id = g.issue_id and i.student_id is not null))
       and (g.sent_by = (select auth.uid())
            -- A signer of a letter about a member of staff (a relieving letter)
            -- reaches it only while its signing is open: once it is issued it is
            -- the admin's and that person's alone (20261203090000).
            or ((g.completed_at is null and g.withdrawn_at is null
                 or not exists (select 1 from public.issued_documents i where i.id = g.issue_id and i.staff_id is not null))
                and (exists (select 1 from public.document_signers x
                              where x.signing_id = g.id and x.user_id = (select auth.uid()))
                     -- A place someone signed in a leaver's stead stays readable to them.
                     or exists (select 1 from public.document_signatures d
                                 join public.document_signers x on x.id = d.signer_id
                                 where x.signing_id = g.id and d.user_id = (select auth.uid()))))
            -- Whoever holds a leaver's place reaches the signing only while that
            -- place still waits to be signed on an open signing, never what she
            -- signed herself or a signing that is over (L7a).
            or (g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
                and exists (select 1 from public.document_signers x
                             where x.signing_id = g.id
                               and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
                               and public.signing_place_holder(x.id) = (select auth.uid())))
            or public.issued_document_readable(g.issue_id))
  );
$$;
revoke execute on function public.signing_reaches_me(uuid) from public, anon;
grant execute on function public.signing_reaches_me(uuid) to authenticated;
comment on function public.signing_reaches_me(uuid) is
  'Whether the signed-in member of staff may read a signing: its sender, a signer, whoever signed a place on it, whoever holds a leaver''s place still to sign on an open signing (signing_place_holder()), or whoever may read its issue (issued_document_readable()), while current staff of the school, and a signing of a document about a child only from their joining day (#1580). A signer of a letter about a member of staff reaches it only while its signing is open.';

-- What waits for the signed-in person to sign or complete: as 20261201140000,
-- and a signing of a document about a child only from their joining day, as
-- signing_reaches_me() opens it.
create or replace function public.signings_waiting_for_me(p_school_id uuid)
returns table (signing_id uuid, issue_id uuid, number text, title text, waiting_for text, role_label text, sent_by_name text, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, i.id, i.number, i.title, 'sign', x.role_label,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signers x
    join public.document_signings g on g.id = x.signing_id
    join public.issued_documents i on i.id = g.issue_id
   where public.signing_place_holder(x.id) = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
     -- A signing of a document about a child is listed only from the joining day (#1580).
     and (public.staff_has_joined(p_school_id) or i.student_id is null)
     and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
     and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
     and not exists (select 1 from public.document_signers earlier
                      where earlier.signing_id = x.signing_id and earlier.position < x.position
                        and not exists (select 1 from public.document_signatures d where d.signer_id = earlier.id))
  union all
  select g.id, i.id, i.number, i.title, 'complete', null,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id
   where g.sent_by = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
     -- A signing of a document about a child is listed only from the joining day (#1580).
     and (public.staff_has_joined(p_school_id) or i.student_id is null)
     and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
     and not exists (select 1 from public.document_signers x
                      where x.signing_id = g.id and not exists (select 1 from public.document_signatures d where d.signer_id = x.id))
   order by 8;
$$;
revoke execute on function public.signings_waiting_for_me(uuid) from public, anon;
grant execute on function public.signings_waiting_for_me(uuid) to authenticated;
comment on function public.signings_waiting_for_me(uuid) is
  'What waits for the signed-in member of staff at a school: each signing whose turn is theirs (sign), including a place a leaver held that they hold now (signing_place_holder()), and each of their own signings everyone has signed, waiting for their tap or for completion (complete). Oldest first; a signing of a document about a child only from their joining day (#1580).';

-- The sender's signings with a place passed on: the same, as 20261201140000.
create or replace function public.signings_passed_for_me(p_school_id uuid)
returns table (signing_id uuid, issue_id uuid, number text, title text, waiting_for text, role_label text, sent_by_name text, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  -- Their own signing with a place a leaver held still to sign: whoever holds it now signs it (L7a).
  select g.id, i.id, i.number, i.title, 'passed', x.role_label,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id
    join public.document_signers x on x.signing_id = g.id
   where g.sent_by = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
     -- A signing of a document about a child is listed only from the joining day (#1580).
     and (public.staff_has_joined(p_school_id) or i.student_id is null)
     and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
     and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
     and public.signing_place_holder(x.id) is distinct from x.user_id
     and public.signing_place_holder(x.id) is not null
     -- One item a signing: its first such place.
     and not exists (select 1 from public.document_signers y
                      where y.signing_id = g.id and y.position < x.position
                        and not exists (select 1 from public.document_signatures d where d.signer_id = y.id)
                        and public.signing_place_holder(y.id) is distinct from y.user_id
                        and public.signing_place_holder(y.id) is not null)
   order by 8;
$$;
revoke execute on function public.signings_passed_for_me(uuid) from public, anon;
grant execute on function public.signings_passed_for_me(uuid) to authenticated;
comment on function public.signings_passed_for_me(uuid) is
  'On the signed-in member of staff''s own signings at a school, the first place a leaver held that her post''s next holder or the admin now holds, still to sign (passed), so the issuer knows who signs it. Oldest first. L7a, #1107; a signing of a document about a child only from their joining day (#1580).';

-- Who decides one person's leave on a day: as 20261222180000, with a Leave
-- approver, and the principal when nobody holds it for her, counted only from
-- their joining day (the admin account from the day it is set up). Before it
-- they can open nothing, so the leave would wait with nobody able to decide.
create or replace function public.leave_approvers(p_school uuid, p_staff uuid, p_day date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids, ra.department_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
      and (st.role = 'admin' or st.joined_on is null or st.joined_on <= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where (h.class_level_ids is null and h.department_ids is null)
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
       )
       or exists (
         select 1 from public.leave_staff_departments(p_school, p_staff, p_day) as d(dept)
         where d.dept = any (h.department_ids)
       )
  )
  select r.staff_id from reach r
  union
  select st.id from public.staff st
  where not exists (select 1 from reach)
    and st.school_id = p_school and st.role = 'principal' and st.id <> p_staff
    and (st.left_on is null or st.left_on >= p_day)
    and (st.joined_on is null or st.joined_on <= p_day)
    and not exists (
      select 1 from public.responsibility_assignments ra
      where ra.school_id = p_school and ra.staff_id = st.id and ra.code = 'in_charge'
        and ra.class_level_ids is not null
        and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
    );
$$;
revoke execute on function public.leave_approvers(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leave_approvers(uuid, uuid, date) is
  'Whoever approves one person''s leave on a day: the holders of "Leave approver" whose Classes she works in or whose departments she is in, or who hold it for the whole school; else the principal (the owner, 17 November 2026, decision 1; departments, audit F-059). Each counts from their joining day, the admin account from the day it is set up (#1580).';

-- The same with one person left out, for the admin's list before Save, as
-- 20261222180000 with the joining day.
create or replace function public.leave_approvers_without(p_school uuid, p_staff uuid, p_day date, p_leaver uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids, ra.department_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.staff_id is distinct from p_leaver
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
      and (st.role = 'admin' or st.joined_on is null or st.joined_on <= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where (h.class_level_ids is null and h.department_ids is null)
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
       )
       or exists (
         select 1 from public.leave_staff_departments(p_school, p_staff, p_day) as d(dept)
         where d.dept = any (h.department_ids)
       )
  )
  select r.staff_id from reach r
  union
  select st.id from public.staff st
  where not exists (select 1 from reach)
    and st.school_id = p_school and st.role = 'principal' and st.id <> p_staff
    and st.id is distinct from p_leaver
    and (st.left_on is null or st.left_on >= p_day)
    and (st.joined_on is null or st.joined_on <= p_day)
    and not exists (
      select 1 from public.responsibility_assignments ra
      where ra.school_id = p_school and ra.staff_id = st.id and ra.code = 'in_charge'
        and ra.class_level_ids is not null
        and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
    );
$$;
revoke execute on function public.leave_approvers_without(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.leave_approvers_without(uuid, uuid, date, uuid) is
  'Who decides staff member p_staff''s leave on p_day, as leave_approvers() finds them (Classes, departments or the whole school), with p_leaver left out (else the principal). For the admin''s list before Save (staff_leaving_stands()), where the leaver''s last day is only typed. Called only by that function. Each counts from their joining day, the admin account from the day it is set up (#1580).';

-- Who arranges substitutions today: as 20261213160000, with a Substitution in
-- Charge counted only from their joining day (the admin account from the day
-- it is set up), so the principal arranges the Classes of one who has not
-- joined. Who is told of a leaver's lessons (cover_arrangers_on()) is
-- #1760's, after this one; the admin's reminder looks past whoever it names
-- who has not joined.
create or replace function public.sections_i_arrange() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select r.school_id, r.class_level_ids
    from public.my_responsibilities() r
    where r.code = 'arrangement_in_charge'
  ),
  held as (
    select ra.school_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    cross join today
    where ra.code = 'arrangement_in_charge'
      and ra.school_id in (select public.schools_i_principal())
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      and (st.left_on is null or st.left_on >= today.d)
      and (st.role = 'admin' or st.joined_on is null or st.joined_on <= today.d)
  )
  select sec.id from public.sections sec
  where exists (
    select 1 from mine m
    where m.school_id = sec.school_id
      and (m.class_level_ids is null or sec.class_level_id = any (m.class_level_ids))
  )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_principal())
    and not exists (
      select 1 from held h
      where h.school_id = sec.school_id
        and (h.class_level_ids is null or sec.class_level_id = any (h.class_level_ids))
    )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_admin());
$$;
revoke execute on function public.sections_i_arrange() from public, anon;
grant execute on function public.sections_i_arrange() to authenticated;
comment on function public.sections_i_arrange() is
  'The Sections whose substitutions the signed-in person arranges today: by their Arrangement in-charge (its Classes, or the whole school), for the principal every Class nobody holds it for (the owner, 15 November 2026, decision 3a), and for the admin every Section of their school (the owner, 13 December 2026); a Substitution in Charge counts from their joining day (#1580).';

-- Who "Waiting for you" reminds of them: the same, as 20261213160000.
create or replace function public.sections_i_am_reminded_of() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select r.school_id, r.class_level_ids
    from public.my_responsibilities() r
    where r.code = 'arrangement_in_charge'
  ),
  held as (
    select ra.school_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    cross join today
    where ra.code = 'arrangement_in_charge'
      and ra.school_id in (select public.schools_i_principal())
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      and (st.left_on is null or st.left_on >= today.d)
      and (st.role = 'admin' or st.joined_on is null or st.joined_on <= today.d)
  )
  select sec.id from public.sections sec
  where exists (
    select 1 from mine m
    where m.school_id = sec.school_id
      and (m.class_level_ids is null or sec.class_level_id = any (m.class_level_ids))
  )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_principal())
    and not exists (
      select 1 from held h
      where h.school_id = sec.school_id
        and (h.class_level_ids is null or sec.class_level_id = any (h.class_level_ids))
    )
  union
  select sec.id from public.sections sec cross join today
  where sec.school_id in (select public.schools_i_admin())
    -- Someone who has not joined arranges nothing yet, though cover_arrangers_on()
    -- still names them until #1760 (#1580): the admin is reminded only when
    -- nobody it names has joined, and no principal who has joined arranges in
    -- their place, as the principal's part above and cover_arrangers_on() find one.
    -- The principal stands in only where the principal's part gives her the
    -- Section: where no Substitution in Charge who has joined holds its Class,
    -- with a sign-in or without one.
    and not exists (select 1 from public.cover_arrangers_on(sec.school_id, sec.id, today.d, null) as a(staff_id)
                     join public.staff st on st.id = a.staff_id
                    where st.role = 'admin' or st.joined_on is null or st.joined_on <= today.d)
    and not exists (
      select 1 from public.staff st
       where st.school_id = sec.school_id and st.role = 'principal' and st.user_id is not null
         and (st.left_on is null or st.left_on >= today.d)
         and (st.joined_on is null or st.joined_on <= today.d)
         and not exists (
           select 1 from public.responsibility_assignments r
            where r.school_id = sec.school_id and r.staff_id = st.id and r.code = 'in_charge'
              and r.class_level_ids is not null
              and r.valid_from <= today.d and (r.valid_to is null or r.valid_to >= today.d)
         )
         and not exists (
           select 1 from public.responsibility_assignments ra
             join public.staff h on h.id = ra.staff_id and h.school_id = ra.school_id
            where ra.school_id = sec.school_id and ra.code = 'arrangement_in_charge'
              and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
              and (h.left_on is null or h.left_on >= today.d)
              and (h.role = 'admin' or h.joined_on is null or h.joined_on <= today.d)
              and (ra.class_level_ids is null or sec.class_level_id = any (ra.class_level_ids))
         )
    );
$$;
revoke execute on function public.sections_i_am_reminded_of() from public, anon;
grant execute on function public.sections_i_am_reminded_of() to authenticated;
comment on function public.sections_i_am_reminded_of() is
  'The Sections whose substitutions "Waiting for you" reminds the signed-in person of today: as sections_i_arrange() gives them by the Substitution in Charge or as the principal, and for the admin only a Section nobody else arranges (cover_arrangers_on() finds no one), so nobody is reminded twice (the owner, 13 December 2026); a Substitution in Charge counts from their joining day, and the admin is reminded of a Section whose only arrangers have not joined yet, when no principal who has joined stands in (#1580).';
