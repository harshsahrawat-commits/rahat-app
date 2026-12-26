-- Reverse of migration 20261225020000_staff_read_children_from_their_joining_day.sql:
-- a member of staff reads the school's children from the day the school adds
-- them again, as before (#1580).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Nothing is left out: the migration changed only
-- functions and read rules, and wrote no rows.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- ─── §3 the rules that asked only "staff of the school", as they were ────────

create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_school_staff(d.school_id) then coalesce(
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
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. While they are current staff of its school: by owning it or its being shared with them; whoever may issue the kind of a document sent to be issued, for its child, may view it. In their last days after leaving (my_leaving_days()): view, for what they owned on their last day, passed on since or not, unless it is in the Deleted list, was made for a child or is about a member of staff.';

create or replace function public.child_note_line_note(p_line uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.note_id from public.child_note_lines l
  where l.id = p_line and public.is_school_staff(l.school_id);
$$;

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
    and public.is_school_staff(stu.school_id);
$$;
comment on function public.child_emergency_card(uuid) is
  'The "In an emergency" box of one child: blood group, conditions, allergies, regular medicines, the family''s main contact (name, relation, phone) and the family''s emergency contacts, for every current member of staff of the child''s school (Harsh, 14 December 2026; 20261222110000); never the health notes, never a parent or another school.';

drop policy section_move_plans_read on public.section_move_plans;
create policy section_move_plans_read on public.section_move_plans for select to authenticated
  using (public.is_school_staff(school_id));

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
   where m.group_id = p_group and public.is_school_staff(m.school_id)
     and coalesce(m.valid_to, t.day) >= t.day
     -- Once, by the place running today, for a child who has another from a later day.
     and not exists (
       select 1 from public.student_group_members o
        where o.group_id = m.group_id and o.student_id = m.student_id
          and o.valid_from < m.valid_from and coalesce(o.valid_to, t.day) >= t.day
     )
   order by cl.sort_order, sec.name, stu.full_name, stu.id;
$$;

drop policy student_group_posts_staff_read on public.student_group_posts;
create policy student_group_posts_staff_read on public.student_group_posts for select to authenticated
  using (public.is_school_staff(school_id));

drop policy student_group_members_staff_read on public.student_group_members;
create policy student_group_members_staff_read on public.student_group_members for select to authenticated
  using (public.is_school_staff(school_id));

drop policy pattern_tellings_mark_wrong on public.pattern_tellings;
create policy pattern_tellings_mark_wrong on public.pattern_tellings
  for update to authenticated
  using (
    state = 'sent' and sent_as = 'rahat' and wrong_at is null
    and public.is_school_staff(school_id)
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

drop policy pattern_tellings_read on public.pattern_tellings;
create policy pattern_tellings_read on public.pattern_tellings
  for select to authenticated
  using (
    public.is_school_staff(school_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
  );

drop policy child_patterns_read on public.child_patterns;
create policy child_patterns_read on public.child_patterns
  for select to authenticated
  using (
    ended_at is null
    and public.is_school_staff(school_id)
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

drop policy enrollments_read on public.enrollments;
create policy enrollments_read on public.enrollments for select to authenticated
  using (public.is_school_staff(school_id));

drop policy students_select_staff on public.students;
create policy students_select_staff on public.students
  for select to authenticated
  using (public.is_school_staff(school_id));

-- ─── §2 what a kind, abilities and responsibilities give, as it was ─────────

-- As 20261224170000 (#1770) left it.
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
  );
$$;

create or replace function public.has_role(s uuid, roles text[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and (st.role = any(roles) or st.role = 'admin')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
comment on function public.has_role(uuid, text[]) is
  'True when the signed-in person holds one of the given roles at school s. An admin passes every list (step 2); health is the one exception, handled in student_health_rw.';

create or replace function public.schools_i_principal() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.school_id from public.staff st
  where st.user_id = (select auth.uid())
    and st.role = 'principal'
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and not exists (
      select 1 from public.my_responsibilities() r
      where r.school_id = st.school_id and r.code = 'in_charge' and r.class_level_ids is not null
    );
$$;
comment on function public.schools_i_principal() is
  'The schools the signed-in person leads today as the Principal kind (staff.role = principal, not past their last day), not an in-charge of only some Classes. They read every notice of the school (Harsh, 3 November 2026).';

create or replace function public.my_staff_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.staff_id from public.my_staffing() me;
$$;
comment on function public.my_staff_ids() is
  'The signed-in person''s staff rows today (not past their last day), one per school.';

create or replace function public.my_staffing()
returns table (staff_id uuid, school_id uuid, codes text[], reach text, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select st.id, st.school_id, coalesce(k.codes, '{}'), coalesce(k.reach, 'own'), st.role = 'admin'
  from public.staff st
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date);
$$;
comment on function public.my_staffing() is null;

-- ─── §1 the joining day, in one place, goes last: nothing calls it now ───────

drop function public.staff_has_joined(uuid);
