-- Reverse of migration 20261226000000_a_familys_late_question_skips_the_childs_own_parent.sql:
-- a family's late question climbs to the child's own parent again when they
-- are the department's head, the in-charge or the principal.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES TO PEOPLE. A late question from Aarav's father can stop at
-- Aarav's mother, who heads the office, with nobody else told. Steps already
-- taken stay in request_escalations.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote it
-- like any other. The app needs no change.

set lock_timeout = '10s';

create or replace function public.late_work_above(s uuid, p_request uuid, p_holder uuid, p_asker uuid)
returns table (staff_id uuid, reached_as text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_rr public.request_recipients%rowtype;
  v_about uuid;
  v_about_pay boolean;
  v_rank integer := public.late_work_rank(s, p_holder);
begin
  select rr.* into v_rr from public.request_recipients rr
   where rr.request_id = p_request and rr.school_id = s and rr.current;
  if not found then
    return;
  end if;
  select r.about_section_id, r.about_pay into v_about, v_about_pay from public.requests r where r.id = p_request and r.school_id = s;

  if v_rr.kind in ('office', 'department') then
    return query
      select distinct m.staff_id, 'head'::text
        from public.department_members m
       where m.school_id = s and m.department_id = v_rr.department_id and m.is_head and v_rank < 2
         and public.heads_department_today(s, v_rr.department_id, m.staff_id)
         and m.staff_id is distinct from p_holder and m.staff_id is distinct from p_asker
         -- A salary question's one above reads salary questions (audit F-129).
         and (not v_about_pay or public.reads_salary_questions_today(s, m.staff_id));
    if found then
      return;
    end if;
  else
    return query
      select distinct h.staff_id, 'head'::text
        from public.department_members mine
        join public.departments d on d.id = mine.department_id and d.school_id = mine.school_id and d.is_on
        join public.department_members h on h.department_id = mine.department_id and h.school_id = mine.school_id and h.is_head
       where mine.school_id = s and mine.staff_id = p_holder and v_rank < 2
         and mine.valid_from <= v_today and (mine.valid_to is null or mine.valid_to >= v_today)
         and not public.heads_department_today(s, mine.department_id, p_holder)
         and public.heads_department_today(s, h.department_id, h.staff_id)
         and h.staff_id is distinct from p_holder and h.staff_id is distinct from p_asker
         and (not v_about_pay or public.reads_salary_questions_today(s, h.staff_id));
    if found then
      return;
    end if;

    return query
      with secs as (
        select v_about as id where v_about is not null
        union
        select v_rr.via_section_id where v_rr.via_section_id is not null
        union
        select tgs.section_id from public.teaching_group_sections tgs
         where tgs.school_id = s and tgs.teaching_group_id = v_rr.via_teaching_group_id
      ),
      levels as (
        select sec.class_level_id from public.sections sec join secs on secs.id = sec.id
         where sec.school_id = s and sec.class_level_id is not null
      ),
      charge as (
        select ra.staff_id, (ra.class_level_ids is null) as whole_school
          from public.responsibility_assignments ra
         where ra.school_id = s and ra.code = 'in_charge'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and (ra.class_level_ids is null or ra.class_level_ids && array(select l.class_level_id from levels l))
           -- Only someone higher than the holder: a whole-school in-charge
           -- (2) above anyone below 2, one of some Classes (1) only above 0.
           and (case when ra.class_level_ids is null then 2 else 1 end) > v_rank
           and ra.staff_id is distinct from p_holder and ra.staff_id is distinct from p_asker
           and public.staff_on_rahat_today(s, ra.staff_id)
           and (not v_about_pay or public.reads_salary_questions_today(s, ra.staff_id))
      )
      select distinct c.staff_id, 'in_charge'::text from charge c
       where c.whole_school = not exists (select 1 from charge c2 where not c2.whole_school);
    if found then
      return;
    end if;
  end if;

  return query
    select st.id, 'admin'::text from public.staff st
     where st.school_id = s and st.role = 'admin'
       and public.staff_on_rahat_today(s, st.id)
       and st.id is distinct from p_holder and st.id is distinct from p_asker;
end;
$$;
comment on function public.late_work_above(uuid, uuid, uuid, uuid) is
  'Who is above whoever has a piece of late work: a department''s head; for work to a person, the head of a department they are in and do not head (not for the principal or a whole-school in-charge), else an in-charge of the Class it is about higher than the holder (late_work_rank()), else the admin. On Rahat today, never the holder or the asker. For a salary question, only someone who reads salary questions (reads_salary_questions_today(); audit F-129), so the admin when the head does not.';

create or replace function public.late_work_steps(p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_r record;
  v_late integer;
  v_step integer;
  v_holder uuid;
  v_n integer;
  v_count integer := 0;
begin
  for v_r in
    select w.* from (
      select r.id, r.school_id, r.asker_staff_id, r.sent_at,
             public.request_late_from(r.id, r.school_id) as late_from,
             rr.kind as to_kind, rr.staff_id as to_staff, rr.claimed_by
        from public.requests r
        join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
       where r.state = 'open'
         -- Only these can be late work (request_late_from() decides).
         and ((r.asker_kind = 'staff' and r.needed_by < p_today)
              or (r.asker_kind = 'family' and r.last_message_side = 'asker'))
    ) w
     where w.late_from < p_today
     order by w.sent_at, w.id
  loop
    v_late := public.school_days_late(v_r.school_id, v_r.late_from, p_today);
    if v_late < 1 then
      continue;
    end if;
    v_step := public.late_work_step_days(v_r.school_id);
    v_holder := case when v_r.to_kind = 'staff' then v_r.to_staff else v_r.claimed_by end;

    with put as (
      insert into public.request_escalations (request_id, school_id, step, staff_id, reached_as, late_from, school_days_late)
      values (v_r.id, v_r.school_id, 1, v_holder, 'holder', v_r.late_from, v_late)
      on conflict (request_id, late_from) where step = 1 do nothing
      returning request_id, school_id, step, reached_as
    )
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    select p.school_id, null, 'request', p.request_id, 'request.late',
           jsonb_build_object('step', p.step, 'as', p.reached_as)
      from put p;
    get diagnostics v_n = row_count;
    v_count := v_count + v_n;

    if v_late >= 1 + v_step then
      with put as (
        insert into public.request_escalations (request_id, school_id, step, staff_id, reached_as, late_from, school_days_late)
        select v_r.id, v_r.school_id, 2, a.staff_id, a.reached_as, v_r.late_from, v_late
          from public.late_work_above(v_r.school_id, v_r.id, v_holder, v_r.asker_staff_id) a
         where not exists (
           select 1 from public.request_escalations e where e.request_id = v_r.id and e.late_from = v_r.late_from and e.step = 2
         )
        on conflict (request_id, late_from, staff_id) where step > 1 do nothing
        returning request_id, school_id, step, reached_as
      )
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      select p.school_id, null, 'request', p.request_id, 'request.late',
             jsonb_build_object('step', p.step, 'as', p.reached_as)
        from put p;
      get diagnostics v_n = row_count;
      v_count := v_count + v_n;
    end if;

    if v_late >= 1 + 2 * v_step then
      with put as (
        insert into public.request_escalations (request_id, school_id, step, staff_id, reached_as, late_from, school_days_late)
        select v_r.id, v_r.school_id, 3, p.id, 'principal', v_r.late_from, v_late
          from public.late_work_principals(v_r.school_id, v_holder, v_r.asker_staff_id) as p(id)
         where not exists (
           select 1 from public.request_escalations e where e.request_id = v_r.id and e.late_from = v_r.late_from and e.step = 3
         )
        on conflict (request_id, late_from, staff_id) where step > 1 do nothing
        returning request_id, school_id, step, reached_as
      )
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      select p.school_id, null, 'request', p.request_id, 'request.late',
             jsonb_build_object('step', p.step, 'as', p.reached_as)
        from put p;
      get diagnostics v_n = row_count;
      v_count := v_count + v_n;
    end if;
  end loop;
  return v_count;
end;
$$;

drop function public.request_is_from_family_of(uuid, uuid, uuid);
