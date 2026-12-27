-- A Class teacher's job for a Section ends with that Section's year, once the
-- school has started the next session (#1720). Until now a job given with no
-- last day ran on for ever, so on the new session's first day last year's
-- Class teacher still had last year's Section in Your Class, still kept its
-- attendance register and still reached its children, beside the Section that
-- is theirs now.
--
-- Every reader already goes by a job's last day (valid_to), so the last day is
-- what is set, and one reader alone changes: children_i_admit(), below, so that
-- a child who left on that last day can still be recorded. It is set when the
-- session is started, never by the calendar alone: until someone starts the
-- new session, everyone keeps working in this year's Sections. The last day is
-- the year's own, so who may show last year's final report cards
-- (20261225120000) stays the same.
--
-- Reopening an earlier session gives its jobs back as they ran, so what the
-- start changed is written down, in a table only these functions reach.

set lock_timeout = '10s';

create table public.section_jobs_ended_by_session (
  -- The job's own id. No foreign key: a job that never began is taken off.
  assignment_id uuid primary key,
  school_id uuid not null references public.schools (id) on delete cascade,
  section_id uuid not null,
  -- The last day the job had, null when it had none. One that only somebody's
  -- last day at the school had given it is not the job's own: the day it had
  -- before that is what stands here (section_job_own_last_day()).
  valid_to_before date,
  -- The last day the start gave it. While the job still has it, the job is the
  -- start's to give back; another day is someone's own, and stands.
  ended_to date,
  -- The whole job, when it was to begin only after the year's last day.
  removed_row jsonb,
  created_at timestamptz not null default now(),
  foreign key (section_id, school_id) references public.sections (id, school_id) on delete cascade,
  constraint section_jobs_ended_by_session_one check ((ended_to is null) <> (removed_row is null))
);
create index section_jobs_ended_by_session_school_idx on public.section_jobs_ended_by_session (school_id);
create index section_jobs_ended_by_session_section_idx on public.section_jobs_ended_by_session (section_id, school_id);
alter table public.section_jobs_ended_by_session enable row level security;
comment on table public.section_jobs_ended_by_session is
  'What starting a later session changed on the jobs for an earlier session''s Sections (#1720), so that reopening that session gives them back. Read and written by section_jobs_back() and the two triggers of 20261225210000 alone; nobody signed in reaches it.';

-- The last day a job has of its own: p_valid_to, or, where somebody's last day at
-- the school is what gave it that day, or took the job off, the one it had
-- before. A last day at the school is asked for afresh whenever a job is given
-- back, so it is never written down as the job's; and nor is the day an earlier
-- start gave it, which stands for the one written down then.
create or replace function public.section_job_own_last_day(p_assignment uuid, p_valid_to date)
returns date
language sql stable security definer set search_path = '' as $$
  select case when e.assignment_id is null then had.day else e.valid_to_before end
    from (
      select case when l.id is null then p_valid_to else l.ended_from end as day
        from (select 1) one
        left join (public.staff_leaving_ends l join public.staff st on st.id = l.staff_id)
          on l.kind = 'responsibility' and l.row_id = p_assignment and l.open
         -- The second while a last day is being moved: the job has the new one before it is written down.
         and (l.ended_to = p_valid_to or st.left_on = p_valid_to)
    ) had
    left join public.section_jobs_ended_by_session e on e.assignment_id = p_assignment and e.ended_to = had.day;
$$;
revoke execute on function public.section_job_own_last_day(uuid, date) from public, anon, authenticated, service_role;
comment on function public.section_job_own_last_day(uuid, date) is
  'Internal: a job''s own last day, before anybody''s last day at the school shortened it or took it off (staff_leaving_ends), or a start ended it. (#1720)';

-- Its name sorts before responsibility_assignments_guard, so the guard (one
-- Class teacher at a time) checks the days the job really has.
create or replace function public.responsibility_ends_with_session()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ends date;
  v_before date := new.valid_to;
begin
  -- Only a job that gains days can run past its Section's year.
  if new.section_id is null
     or (tg_op = 'UPDATE' and new.valid_to is not null and old.valid_to is not null and new.valid_to < old.valid_to) then
    return new;
  end if;
  -- Whoever is starting a session at this moment holds the school's row: wait
  -- for them, or this job would be saved as if the session had not changed.
  perform 1 from public.schools s where s.id = new.school_id for share;
  select ses.ends_on into v_ends
    from public.sections sec
    join public.academic_sessions ses on ses.id = sec.session_id
    join public.schools sch on sch.id = sec.school_id
    join public.academic_sessions now_ses on now_ses.id = sch.current_session_id
   where sec.id = new.section_id and sec.school_id = new.school_id and ses.starts_on < now_ses.starts_on;
  if v_ends is null or new.valid_to <= v_ends then
    return new;
  end if;
  -- Ended by the start already, on this very day: a job that began after the
  -- year's last day has that first day alone. What it had before is written down.
  if tg_op = 'UPDATE' and new.valid_to = old.valid_to and exists (
    select 1 from public.section_jobs_ended_by_session e where e.assignment_id = new.id and e.ended_to = new.valid_to
  ) then
    return new;
  end if;
  if tg_op = 'INSERT' and new.valid_from > v_ends then
    -- Someone's last day at the school had taken this job off before it began,
    -- and that last day is taken back (leaving_put_back()): it waits here, as
    -- the ones the start itself takes off do, for its session to be reopened.
    if exists (
      select 1 from public.staff_leaving_ends l
       where l.kind = 'responsibility' and l.row_id = new.id and l.school_id = new.school_id and l.open and l.removed_row is not null
    ) then
      insert into public.section_jobs_ended_by_session as e (assignment_id, school_id, section_id, valid_to_before, removed_row)
      values (new.id, new.school_id, new.section_id, public.section_job_own_last_day(new.id, new.valid_to), to_jsonb(new))
      on conflict (assignment_id) do update
        set valid_to_before = excluded.valid_to_before, ended_to = null, removed_row = excluded.removed_row;
      return null;
    end if;
    -- Said only to who may give jobs: to anyone else the table's own rules
    -- refuse the row, and this would tell them another school's dates.
    if (select auth.uid()) is null or public.is_admin(new.school_id)
       or coalesce(current_setting('rahat.checked_writer', true), '') <> '' then
      raise exception 'the Section''s year was over before this job begins (assignment %)', new.id
        using errcode = 'check_violation', hint = 'responsibility_session_over';
    end if;
    return new;
  end if;
  new.valid_to := greatest(new.valid_from, v_ends);
  insert into public.section_jobs_ended_by_session as e (assignment_id, school_id, section_id, valid_to_before, ended_to)
  values (new.id, new.school_id, new.section_id, public.section_job_own_last_day(new.id, v_before), new.valid_to)
  on conflict (assignment_id) do update
    set valid_to_before = excluded.valid_to_before, ended_to = excluded.ended_to, removed_row = null;
  return new;
end;
$$;
revoke execute on function public.responsibility_ends_with_session() from public, anon, authenticated, service_role;
create trigger responsibility_assignments_ends_with_session
  before insert or update on public.responsibility_assignments
  for each row execute function public.responsibility_ends_with_session();

-- Gives back the jobs a start ended, for the sessions beginning on a day or
-- later. Someone's last day at the school holds here as anywhere: the job runs
-- to it, and staff_leaving_ends says so, so that taking the last day back
-- (staff_left_back()) gives the job back in full.
create or replace function public.section_jobs_back(p_school uuid, p_from date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_e record;
  v_l public.staff_leaving_ends;
  v_to date;
  v_run date;
  v_back uuid[] := '{}';
begin
  for v_e in
    select e.assignment_id, e.valid_to_before, e.ended_to, e.removed_row, ra.id as job, ra.valid_to as now_to,
           st.id as staff_id, st.left_on
      from public.section_jobs_ended_by_session e
      join public.sections sec on sec.id = e.section_id
      join public.academic_sessions ses on ses.id = sec.session_id
      left join public.responsibility_assignments ra on ra.id = e.assignment_id
      left join public.staff_leaving_ends off
        on off.kind = 'responsibility' and off.row_id = e.assignment_id and off.open and off.removed_row is not null
      join public.staff st on st.id = coalesce(ra.staff_id, (e.removed_row ->> 'staff_id')::uuid, off.staff_id)
     where e.school_id = p_school and ses.starts_on >= p_from
     order by coalesce(ra.valid_from, (e.removed_row ->> 'valid_from')::date), e.assignment_id
  loop
    begin
      select l.* into v_l from public.staff_leaving_ends l
       where l.kind = 'responsibility' and l.row_id = v_e.assignment_id
       order by l.open desc, l.changed_at desc limit 1;
      v_to := v_e.valid_to_before;
      v_run := least(v_to, v_e.left_on);
      if v_e.removed_row is not null then
        if v_e.job is not null then
          null;
        elsif v_e.left_on < (v_e.removed_row ->> 'valid_from')::date then
          perform public.leaving_removed(p_school, v_e.staff_id, 'responsibility', v_e.assignment_id, v_to, v_e.left_on,
                                         jsonb_build_object('row', v_e.removed_row || jsonb_build_object('valid_to', v_to)));
        else
          insert into public.responsibility_assignments
          select (jsonb_populate_record(null::public.responsibility_assignments,
                                        v_e.removed_row || jsonb_build_object('valid_to', v_run))).*;
          if v_run is distinct from v_to then
            perform public.leaving_ended(p_school, v_e.staff_id, 'responsibility', v_e.assignment_id, v_to, v_run, v_e.left_on);
          end if;
        end if;
      elsif v_e.now_to = v_e.ended_to then
        v_run := case when v_run is null then null else greatest(v_run, v_e.ended_to) end;
        update public.responsibility_assignments set valid_to = v_run where id = v_e.assignment_id;
        if v_run is distinct from v_to then
          perform public.leaving_ended(p_school, v_e.staff_id, 'responsibility', v_e.assignment_id, v_to, v_run, v_e.left_on);
        end if;
      elsif v_l.open and v_l.ended_from = v_e.ended_to
            and (v_l.ended_to = v_e.now_to or (v_l.removed_row is not null and v_e.job is null)) then
        -- Their last day at the school came before the year's, or before the
        -- job began and took it off: it stays the job's, and taking it back
        -- gives the job what it had before the start.
        update public.staff_leaving_ends set ended_from = v_e.valid_to_before where id = v_l.id;
      end if;
    exception when check_violation or unique_violation then
      -- Someone else has the Section on those days now: theirs stands.
      null;
    end;
    delete from public.section_jobs_ended_by_session e where e.assignment_id = v_e.assignment_id;
    v_back := v_back || v_e.assignment_id;
  end loop;
  -- A Class teacher back early from a long leave while their Section's year
  -- was over: their stand-in's job had ended with the year, so nothing could
  -- be handed back (leave_plan_end()). Now it can.
  for v_e in
    select a.id as absence, coalesce(a.withdrawn_by, a.shortened_by, c.applied_by) as by_id, c.to_on,
           case when a.withdrawn_at is null then a.ends_on + 1
                else coalesce((select min(l.back_on) from public.staff_leaves l where l.absence_id = a.id and l.school_id = a.school_id),
                              (a.withdrawn_at at time zone 'Asia/Kolkata')::date) end as back_on
      from public.leave_plan_changes c
      join public.staff_absences a on a.id = c.absence_id and a.school_id = c.school_id
     where c.school_id = p_school and c.kind = 'class_teacher' and c.ended_on is null and c.post_id = any (v_back)
     order by c.id
  loop
    if v_e.back_on <= v_e.to_on then
      perform public.leave_plan_end(v_e.absence, v_e.back_on, v_e.by_id);
    end if;
  end loop;
end;
$$;
revoke execute on function public.section_jobs_back(uuid, date) from public, anon, authenticated, service_role;

create or replace function public.session_change_ends_section_jobs()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_from date;
  v_writer text := coalesce(current_setting('rahat.checked_writer', true), '');
begin
  select a.starts_on into v_from from public.academic_sessions a where a.id = new.current_session_id;
  if v_from is null then
    return null;
  end if;
  -- The principal may be the one who presses, so every check is asked for
  -- (responsibility_assignments_guard()).
  perform set_config('rahat.checked_writer', 'session', true);
  perform public.section_jobs_back(new.id, v_from);
  -- A job for an earlier session's Section that was to begin only after its
  -- year's last day, and has no full day behind it, never begins: a Class
  -- teacher coming back to it in April from a leave that began in March, say.
  with gone as (
    delete from public.responsibility_assignments ra
     using public.sections sec, public.academic_sessions ses
     where ra.school_id = new.id and sec.id = ra.section_id and ses.id = sec.session_id and ses.starts_on < v_from
       and ra.valid_from > ses.ends_on and ra.valid_from >= (now() at time zone 'Asia/Kolkata')::date
    returning ra.id, ra.school_id, ra.section_id, ra.valid_to, to_jsonb(ra) as whole
  )
  insert into public.section_jobs_ended_by_session (assignment_id, school_id, section_id, valid_to_before, removed_row)
  select g.id, g.school_id, g.section_id, public.section_job_own_last_day(g.id, g.valid_to), g.whole from gone g
  on conflict (assignment_id) do update
    set valid_to_before = excluded.valid_to_before, ended_to = null, removed_row = excluded.removed_row;
  -- Every other one ends with that year: the trigger above sets the day.
  update public.responsibility_assignments ra
     set valid_to = ra.valid_to
    from public.sections sec
    join public.academic_sessions ses on ses.id = sec.session_id
   where ra.school_id = new.id and sec.id = ra.section_id and ses.starts_on < v_from
     and (ra.valid_to is null or ra.valid_to > ses.ends_on);
  perform set_config('rahat.checked_writer', v_writer, true);
  return null;
end;
$$;
revoke execute on function public.session_change_ends_section_jobs() from public, anon, authenticated, service_role;
create trigger schools_session_ends_section_jobs
  after update of current_session_id on public.schools
  for each row when (old.current_session_id is distinct from new.current_session_id)
  execute function public.session_change_ends_section_jobs();

-- The admin corrects the last day of a year that is over: the jobs that ended
-- with it end on the corrected day, or last year's Class teacher would no
-- longer count as its Class teacher at the end (shows_last_years_cards()).
create or replace function public.session_end_moves_section_jobs()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_e record;
  v_run date;
  v_day date;
begin
  -- A job somebody's last day at the school took off after the start: the day it
  -- goes back to moves with the year.
  for v_e in
    select e.assignment_id, l.id as leaving,
           greatest((l.removed_row -> 'row' ->> 'valid_from')::date, least(e.valid_to_before, new.ends_on)) as day
      from public.section_jobs_ended_by_session e
      join public.sections sec on sec.id = e.section_id and sec.session_id = new.id
      join public.staff_leaving_ends l
        on l.kind = 'responsibility' and l.row_id = e.assignment_id and l.open and l.removed_row is not null
       and l.ended_from = e.ended_to
     order by e.assignment_id
  loop
    update public.section_jobs_ended_by_session e set ended_to = v_e.day where e.assignment_id = v_e.assignment_id;
    update public.staff_leaving_ends set ended_from = v_e.day where id = v_e.leaving;
  end loop;
  for v_e in
    select e.assignment_id, ra.staff_id, ra.school_id, ra.valid_from, st.left_on, l.id as leaving,
           greatest(ra.valid_from, least(e.valid_to_before, new.ends_on)) as day
      from public.section_jobs_ended_by_session e
      join public.sections sec on sec.id = e.section_id and sec.session_id = new.id
      join public.responsibility_assignments ra on ra.id = e.assignment_id
      join public.staff st on st.id = ra.staff_id
      -- Their last day at the school, before the year's own, cut the job shorter
      -- after the start: the day it goes back to moves with the year.
      left join public.staff_leaving_ends l
        on l.kind = 'responsibility' and l.row_id = ra.id and l.open and l.removed_row is null
       and l.ended_to = ra.valid_to and l.ended_from = e.ended_to
     where ra.valid_to = e.ended_to or l.id is not null
     order by e.assignment_id
  loop
    update public.section_jobs_ended_by_session e set ended_to = v_e.day where e.assignment_id = v_e.assignment_id;
    -- Never past someone's last day at the school, which then is what ends it.
    v_run := greatest(v_e.valid_from, least(v_e.day, v_e.left_on));
    update public.responsibility_assignments ra set valid_to = v_run where ra.id = v_e.assignment_id;
    if v_e.leaving is not null and v_run < v_e.day then
      update public.staff_leaving_ends set ended_from = v_e.day, ended_to = v_run where id = v_e.leaving;
    elsif v_e.leaving is not null then
      -- The year now ends no later than they left, so the year is what ends the job.
      delete from public.staff_leaving_ends where id = v_e.leaving;
    elsif v_run < v_e.day then
      perform public.leaving_ended(v_e.school_id, v_e.staff_id, 'responsibility', v_e.assignment_id, v_e.day, v_run, v_e.left_on);
    end if;
  end loop;
  -- A later last day than before: one that never began may begin by it, with
  -- the last day of its own; the trigger above ends it with the year.
  for v_e in
    select e.assignment_id, e.valid_to_before, e.removed_row, (e.removed_row ->> 'valid_from')::date as valid_from,
           st.id as staff_id, st.left_on
      from public.section_jobs_ended_by_session e
      join public.sections sec on sec.id = e.section_id and sec.session_id = new.id
      join public.staff st on st.id = (e.removed_row ->> 'staff_id')::uuid
     where (e.removed_row ->> 'valid_from')::date <= new.ends_on
       and not exists (select 1 from public.responsibility_assignments ra where ra.id = e.assignment_id)
     order by e.assignment_id
  loop
    -- They leave before it begins: their last day is what keeps it off.
    if v_e.left_on < v_e.valid_from then
      perform public.leaving_removed(new.school_id, v_e.staff_id, 'responsibility', v_e.assignment_id, v_e.valid_to_before, v_e.left_on,
                                     jsonb_build_object('row', v_e.removed_row || jsonb_build_object('valid_to', v_e.valid_to_before)));
      delete from public.section_jobs_ended_by_session e where e.assignment_id = v_e.assignment_id;
      continue;
    end if;
    begin
      insert into public.responsibility_assignments
      select (jsonb_populate_record(null::public.responsibility_assignments,
                                    v_e.removed_row || jsonb_build_object('valid_to', v_e.valid_to_before))).*
      returning valid_to into v_day;
    exception when check_violation or unique_violation then
      -- Someone else has the Section on those days now: theirs stands.
      continue;
    end;
    -- One whose own last day comes by then runs to it, and the start ended nothing.
    delete from public.section_jobs_ended_by_session e where e.assignment_id = v_e.assignment_id and e.removed_row is not null;
    if v_e.left_on < v_day then
      update public.responsibility_assignments ra set valid_to = v_e.left_on where ra.id = v_e.assignment_id;
      perform public.leaving_ended(new.school_id, v_e.staff_id, 'responsibility', v_e.assignment_id, v_day, v_e.left_on, v_e.left_on);
    end if;
  end loop;
  -- An earlier one: jobs with a last day of their own past it end by it.
  update public.responsibility_assignments ra set valid_to = ra.valid_to
    from public.sections sec
   where sec.id = ra.section_id and sec.session_id = new.id and ra.valid_to > new.ends_on;
  return null;
end;
$$;
revoke execute on function public.session_end_moves_section_jobs() from public, anon, authenticated, service_role;
create trigger academic_sessions_end_moves_section_jobs
  after update of ends_on on public.academic_sessions
  for each row when (old.ends_on is distinct from new.ends_on)
  execute function public.session_end_moves_section_jobs();

-- A child who left on 31 March is often recorded in April, by the Class teacher
-- where their kind of account admits its own children. Until now their job for
-- last year's Section still ran then; ended with its year, it would leave them
-- unable to. So children_i_admit(), of 20261223115000, keeps the children of
-- that Section who are still admitted and sit in no newer Section, as #1741
-- (20261226190000) keeps them to someone given "admit children" for one
-- Section. Nothing else of last year's opens: every other reader goes by the
-- job's last day. The function is that version with "ended" and the last part added.
create or replace function public.children_i_admit()
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities('pupils.admit')),
  resp as (select * from public.my_responsibilities()),
  my_groups as (select public.groups_i_teach() as id),
  -- The Sections whose session has not ended. A Class teacher post and a
  -- permission given for one Section are often given no last day, and the Class
  -- goes on when the Section does not, so past that day neither brings a child
  -- but one of that very Section who is still admitted.
  live as (
    select sec.id, sec.school_id, sec.class_level_id
      from public.sections sec
      join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
     where (now() at time zone 'Asia/Kolkata')::date <= ses.ends_on
  ),
  -- The Classes of the Sections they are Class teacher of, or teach.
  my_classes as (
    select l.school_id, l.class_level_id
      from live l
     where l.id in (select x.section_id from resp x where x.code = 'class_teacher')
        or l.id in (select gs.section_id from public.teaching_group_sections gs
                     where gs.teaching_group_id in (select g.id from my_groups g))
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as day),
  placed as (
    select distinct e.student_id
      from public.enrollments e
      join me on me.school_id = e.school_id
     cross join today
     where e.valid_from <= today.day and (e.valid_to is null or e.valid_to >= today.day)
  ),
  -- Every other child, with the stay at the school that says where they
  -- belong: the open or newest one, one entered in error only when there is
  -- no other.
  rest as (
    select stu.id, stu.school_id, me.codes, me.reach, me.is_admin, place.section_id, place.on_day, adm.left_on,
           coalesce(place.class_level_id, adm.class_level_id) as class_level_id
      from public.students stu
      join me on me.school_id = stu.school_id
     cross join today
      left join lateral (
        select a.id, a.class_level_id, a.left_on
          from public.student_admissions a
         where a.student_id = stu.id and a.school_id = stu.school_id
         order by (a.entered_in_error_at is not null), a.admitted_on desc, a.id
         limit 1
      ) adm on true
      left join lateral (
        select e.section_id, sec.class_level_id,
               case when e.valid_from <= today.day then e.valid_to else e.valid_from end as on_day
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
         where e.admission_id = adm.id and e.school_id = stu.school_id
         -- The last Section they sat in; before their first day, the first
         -- one they are to join.
         order by (e.status = 'entered_in_error'), (e.valid_from > today.day),
                  case when e.valid_from <= today.day then e.valid_from end desc, e.valid_from
         limit 1
      ) place on true
     where stu.id not in (select p.student_id from placed p)
  ),
  -- The Sections of a year the school has moved on from whose Class teacher they
  -- would still be today, had starting the next session not ended the job.
  ended as (
    select e.section_id
      from public.section_jobs_ended_by_session e
      join public.responsibility_assignments ra on ra.id = e.assignment_id and ra.valid_to = e.ended_to
      join me on me.staff_id = ra.staff_id and me.school_id = ra.school_id
      join public.sections sec on sec.id = e.section_id
     cross join today
     where ra.code = 'class_teacher' and me.reach = 'own' and 'pupils.admit' = any(me.codes)
       and (e.valid_to_before is null or e.valid_to_before >= today.day)
       and not exists (
         select 1 from abil a
          where a.school_id = ra.school_id and not a.given
            and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id))
  )
  -- In a Section today: the rule every other permission follows.
  select c.id from public.children_in_scope('pupils.admit') as c(id)
   where c.id in (select p.student_id from placed p)
  union all
  select r.id from rest r
   where r.is_admin
      or case
           when r.class_level_id is not null then
             not exists (
               select 1 from abil a
                where a.school_id = r.school_id and not a.given
                  and (a.scope = 'school' or r.class_level_id = any(a.class_level_ids) or a.section_id = r.section_id))
             and (
               exists (
                 select 1 from abil a
                  where a.school_id = r.school_id and a.given
                    and (a.scope = 'school' or r.class_level_id = any(a.class_level_ids)
                         -- Given for one Section: the child's own, also past its session while the
                         -- child is still admitted (a leaving of 31 March is typed in April, and
                         -- withdraw_student() ends the place before the admission), or, for a child
                         -- with none yet, one of their Class, where they may still be placed.
                         or (a.section_id = r.section_id and r.left_on is null)
                         or exists (
                           select 1 from live l
                            where l.id = a.section_id and l.school_id = r.school_id
                              and (l.id = r.section_id
                                   or (r.section_id is null and l.class_level_id = r.class_level_id)))))
               or ('pupils.admit' = any(r.codes) and (
                 (r.reach = 'school' and not exists (
                   select 1 from resp x where x.school_id = r.school_id and x.code = 'in_charge'))
                 or exists (
                   select 1 from resp x
                    where x.school_id = r.school_id and x.code = 'in_charge'
                      and (x.class_level_ids is null or r.class_level_id = any(x.class_level_ids)))
                 or (r.reach = 'own' and case
                   when r.section_id is null then exists (
                     select 1 from my_classes c where c.school_id = r.school_id and c.class_level_id = r.class_level_id)
                   else exists (
                       select 1 from resp x
                        where x.school_id = r.school_id and x.code = 'class_teacher' and x.section_id = r.section_id
                          and (r.left_on is null or x.section_id in (select l.id from live l)))
                     or exists (
                       select 1 from public.subject_enrollments se
                        where se.student_id = r.id and se.school_id = r.school_id and se.status = 'active'
                          and se.teaching_group_id in (select g.id from my_groups g)
                          -- For a child still to join a Section, a group of that Section: an old place
                          -- can stay open. One who sat here may have kept a group of an earlier Section.
                          and (r.on_day <= (select t.day from today t)
                               or exists (select 1 from public.teaching_group_sections gs
                                           where gs.teaching_group_id = se.teaching_group_id and gs.section_id = r.section_id))
                          and (r.on_day between se.valid_from and coalesce(se.valid_to, r.on_day)
                               -- While the child is still admitted, one still open counts whatever its first
                               -- day: withdraw_student() ends the Section's place before the admission.
                               or (se.valid_to is null and r.left_on is null)))
                 end)
               ))
             )
           else r.school_id in (select public.schools_i_hold('pupils.admit'))
         end
  union
  -- Last year's Class teacher, for a child whose last Section is that one and
  -- who is still admitted: until the leaving is recorded, and nothing after it.
  select e.student_id
    from ended
    join public.enrollments e on e.section_id = ended.section_id
    join public.student_admissions a on a.id = e.admission_id and a.left_on is null and a.entered_in_error_at is null
   cross join today
   where e.status <> 'entered_in_error' and e.valid_from <= today.day
     and not exists (
       select 1 from public.enrollments n
        where n.student_id = e.student_id and n.school_id = e.school_id and n.status <> 'entered_in_error'
          and n.valid_from <= today.day and n.valid_from > e.valid_from);
$$;
comment on function public.children_i_admit() is
  'The children the signed-in person admits (pupils.admit), at every school they work at: the admin all of them, anyone else by the Section the child sits in today, else the last one of their newest stay at the school, else the one they are to join, else the Class they were admitted to; a child with none of these, by whoever admits children at all. The table rules and the functions that record a child as left, take an admission back, type an APAAR ID or PEN and send a transfer package ask it (#1814). Last year''s Class teacher keeps the children of that Section still admitted and in no newer one, although the job ended with its year (#1720).';

-- The jobs of sessions the schools have already moved on from.
update public.responsibility_assignments ra
   set valid_to = ra.valid_to
  from public.sections sec
  join public.academic_sessions ses on ses.id = sec.session_id
  join public.schools sch on sch.id = sec.school_id
  join public.academic_sessions now_ses on now_ses.id = sch.current_session_id
 where sec.id = ra.section_id and ses.starts_on < now_ses.starts_on
   and (ra.valid_to is null or ra.valid_to > ses.ends_on);
