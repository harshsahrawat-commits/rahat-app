-- Whoever arranges next year's list of a Class sees the published marks of
-- the children coming up into it (should-have c46 + b52, audit F-172 a; plan
-- version 2 of 22 December 2026, piece M).
--
-- WHY THIS EXISTS. Mrs Rao holds Section allotment for Class IV. In March
-- she arranges Class IV's list for next year: which of this year's Class III
-- children go into 4-A and which into 4-B (20261224230000). To mix the
-- Sections well she needs to see how each child is doing, and today she sees
-- no Class III child's marks unless she teaches them. The owner decided she
-- may (22 December 2026, 14:54Z: "the Section allotment holder may look at
-- the marks of the children in detail"). The limits are the coordinator's,
-- not the owner's words (22 December 2026, 14:54Z): published marks only, of
-- the children coming up only, only while she holds the responsibility, and
-- never drafts, remarks or another Class's children.
--
-- WHAT IT CHANGES.
--   §1 next_year_incoming_children() and next_year_incoming_sections(), two
--      inner helpers no signed-in person runs: for every list of next year
--      that is not yet done, in a Class the signed-in person holds Section
--      allotment for (my_responsibilities(), so the responsibility's own
--      days and the person's own place decide it) and still arranges (no
--      taken-away pupils.place there, as next_year_list_arranger() asks),
--      the children on it (next_year_list_members()) who come up to it from
--      another Class, and their Sections this year. A child starts on the
--      list of the first Class after theirs that has a Section next year
--      (20261224230000), so that is the Class just before it, or an earlier
--      one when the school adds a Class between.
--      A child marked as repeating leaves the list for their own Class's,
--      and a child whose leaving is recorded leaves every list, so their
--      marks close again; a repeater handed to a list is of the list's own
--      Class, so their marks stay closed: the page says so (plan v2). The
--      school's last Class, which lists its own children as leaving, opens
--      nothing either.
--   §2 children_in_scope() and sections_in_scope(), as 20261124210000 left
--      them, with one more way in beside them for marks.see_published:
--      those children and those Sections. The marks table's rule, the
--      published tests a person reads (groups_i_see_published()) and what a
--      child's record shows (codes_for_child()) follow from these two, so
--      published marks open and nothing else does: a test that is not yet
--      published stays its teachers' alone (marks_read, assessments_read),
--      and remarks need remarks.write. Beside them, not inside: an "or" in
--      the old filter crosses Postgres's JIT threshold (20261124210000).
--
-- A list is made the first time its holder opens it, so the marks open then,
-- and close when the first day has carried the list out (done), when the
-- responsibility ends, or when the child is no longer on the list.
--
-- WHO READS AND WRITES. Nobody writes anything new. The two helpers are
-- called only by children_in_scope() and sections_in_scope().
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It only widens who reads published
-- marks, for people who hold Section allotment while a list of next year is
-- open; the app deployed before it opens no list.
--
-- The reverse is supabase/reverse/20261225003000_section_allotment_holder_sees_incoming_childrens_published_marks.sql.

set lock_timeout = '10s';

-- ─── §1 the children coming up, for the person arranging their list ─────────

create or replace function public.next_year_incoming_children()
returns table (school_id uuid, student_id uuid, section_id uuid, class_level_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct l.school_id, m.student_id, m.this_year_section_id, m.this_year_class_level_id
    from public.my_responsibilities() r
    join public.next_year_lists l
      on l.school_id = r.school_id and l.status <> 'done'
     and (r.class_level_ids is null or l.class_level_id = any(r.class_level_ids))
   cross join lateral public.next_year_list_members(l.id) m
   where r.code = 'section_allotment'
     -- Coming up from another Class: not a child handed back to the list's
     -- own Class as repeating, nor the last Class's own leavers.
     and m.this_year_class_level_id <> l.class_level_id
     -- While they still arrange it: putting children into a Section of the
     -- list's Class next year is not taken away from them there, as
     -- next_year_list_arranger() asks it of a Section allotment holder.
     and exists (
       select 1 from public.sections ns
        where ns.school_id = l.school_id and ns.class_level_id = l.class_level_id and ns.session_id = l.session_id
          and not exists (
            select 1 from public.my_abilities('pupils.place') a
             where a.school_id = ns.school_id and not a.given
               and (a.scope = 'school' or ns.class_level_id = any(a.class_level_ids) or a.section_id = ns.id)
          )
     );
$$;
revoke execute on function public.next_year_incoming_children() from public, anon, authenticated, service_role;
comment on function public.next_year_incoming_children() is
  'Internal: the children on each list of next year, not yet done, that the signed-in person arranges as its Section allotment holder, who are coming up to it from another Class, with this year''s Section and Class (next_year_list_members()). For children_in_scope(''marks.see_published''). Lane 2 (c46 + b52, piece M).';

create or replace function public.next_year_incoming_sections()
returns table (school_id uuid, section_id uuid, class_level_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct i.school_id, i.section_id, i.class_level_id from public.next_year_incoming_children() i;
$$;
revoke execute on function public.next_year_incoming_sections() from public, anon, authenticated, service_role;
comment on function public.next_year_incoming_sections() is
  'Internal: this year''s Sections of the children in next_year_incoming_children(). For sections_in_scope(''marks.see_published''). Lane 2 (c46 + b52, piece M).';

-- ─── §2 the two scope functions, with the children coming up ────────────────

-- sections_in_scope() of 20261124210000, unchanged, with one more way in
-- beside it: the Sections coming up to whoever arranges their list, for
-- published marks, unless that ability was taken away from them there.
create or replace function public.sections_in_scope(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities(p_code)),
  resp as (select * from public.my_responsibilities()),
  taught as (
    select gs.section_id
    from public.teaching_group_sections gs
    where gs.teaching_group_id in (select public.groups_i_teach())
  )
  select sec.id
  from public.sections sec
  join me on me.school_id = sec.school_id
  where not exists (
      select 1 from abil a
      where a.school_id = sec.school_id and not a.given
        and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
    )
    and (
      exists (
        select 1 from abil a
        where a.school_id = sec.school_id and a.given
          and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
      )
      or (p_code = any(me.codes) and (
        (me.reach = 'own' and p_code in ('attendance.mark', 'attendance.see'))
        or (me.reach = 'school' and (
          not exists (select 1 from resp r where r.school_id = sec.school_id and r.code = 'in_charge')
          or exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
          )
        ))
        or (me.reach = 'own' and (
          exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'class_teacher' and r.section_id = sec.id
          )
          or exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
          )
          or sec.id in (select section_id from taught)
        ))
      ))
      or (p_code = 'pupils.place' and exists (
        select 1 from resp r
        where r.school_id = sec.school_id and r.code = 'section_allotment'
          and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
      ))
      or (p_code = 'marks.see_published' and exists (
        select 1 from resp r
        where r.school_id = sec.school_id
          and (r.code = 'examination_in_charge'
               or (r.code = 'class_teacher' and r.section_id = sec.id))
      ))
    )
  union
  select sec.id
  from public.sections sec
  join public.my_staffing() adm on adm.school_id = sec.school_id
  where adm.is_admin and public.admin_holds(p_code)
  union
  select inc.section_id
  from public.next_year_incoming_sections() inc
  where p_code = 'marks.see_published'
    and not exists (
      select 1 from abil a
      where a.school_id = inc.school_id and not a.given
        and (a.scope = 'school' or inc.class_level_id = any(a.class_level_ids) or a.section_id = inc.section_id)
    );
$$;
revoke execute on function public.sections_in_scope(text) from public, anon;
grant execute on function public.sections_in_scope(text) to authenticated;
comment on function public.sections_in_scope(text) is
  'The Sections, in every school the signed-in person works at, within their reach for a permission code: every Section of the admin''s school for a code admin_holds() lists; for published marks, the Sections coming up to whoever arranges their list for next year (next_year_incoming_sections()); otherwise taken-away abilities first, then given ones, then the kind''s ticks and reach (limited to an in-charge''s Classes), then responsibilities. #64, #1025, lane 2.';

-- children_in_scope() of 20261124210000, unchanged, with the same way in
-- beside it: the children coming up to whoever arranges their list, for
-- published marks, judged on the child's place today.
create or replace function public.children_in_scope(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities(p_code)),
  resp as (select * from public.my_responsibilities()),
  taught as (
    select se.student_id
    from public.subject_enrollments se
    where se.teaching_group_id in (select public.groups_i_teach())
      and se.status = 'active'
      and se.valid_from <= (now() at time zone 'Asia/Kolkata')::date
      and (se.valid_to is null or se.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kid as (
    select stu.id, stu.school_id, me.codes, me.reach, place.section_id, place.class_level_id
    from public.students stu
    join me on me.school_id = stu.school_id
    left join lateral (
      select e.section_id, sec.class_level_id
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      where e.student_id = stu.id and e.school_id = stu.school_id
        and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
        and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
      order by e.valid_from desc
      limit 1
    ) as place on true
  )
  select kid.id
  from kid
  where not exists (
      select 1 from abil a
      where a.school_id = kid.school_id and not a.given
        and (a.scope = 'school' or kid.class_level_id = any(a.class_level_ids) or a.section_id = kid.section_id)
    )
    and (
      exists (
        select 1 from abil a
        where a.school_id = kid.school_id and a.given
          and (a.scope = 'school' or kid.class_level_id = any(a.class_level_ids) or a.section_id = kid.section_id)
      )
      or (p_code = any(kid.codes) and (
        (kid.reach = 'own' and p_code in ('attendance.mark', 'attendance.see'))
        or (kid.reach = 'school' and (
          not exists (select 1 from resp r where r.school_id = kid.school_id and r.code = 'in_charge')
          or exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
          )
        ))
        or (kid.reach = 'own' and (
          exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'class_teacher'
              and r.section_id = kid.section_id
          )
          or exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
          )
          or kid.id in (select student_id from taught)
        ))
      ))
      or (p_code = 'pupils.place' and exists (
        select 1 from resp r
        where r.school_id = kid.school_id and r.code = 'section_allotment'
          and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
      ))
      or (p_code = 'marks.see_published' and exists (
        select 1 from resp r
        where r.school_id = kid.school_id
          and (r.code = 'examination_in_charge'
               or (r.code = 'class_teacher' and r.section_id = kid.section_id))
      ))
    )
  union
  select stu.id
  from public.students stu
  join public.my_staffing() adm on adm.school_id = stu.school_id
  where adm.is_admin and public.admin_holds(p_code)
  union
  select inc.student_id
  from public.next_year_incoming_children() inc
  where p_code = 'marks.see_published'
    and not exists (
      select 1 from abil a
      where a.school_id = inc.school_id and not a.given
        and (a.scope = 'school' or inc.class_level_id = any(a.class_level_ids) or a.section_id = inc.section_id)
    );
$$;
revoke execute on function public.children_in_scope(text) from public, anon;
grant execute on function public.children_in_scope(text) to authenticated;
comment on function public.children_in_scope(text) is
  'The children, in every school the signed-in person works at, within their reach for a permission code, judged on each child''s place in a Section today (the same order as sections_in_scope): every child of the admin''s school for a code admin_holds() lists; for published marks, the children coming up to whoever arranges their list for next year (next_year_incoming_children()). #64, #1025, lane 2.';
