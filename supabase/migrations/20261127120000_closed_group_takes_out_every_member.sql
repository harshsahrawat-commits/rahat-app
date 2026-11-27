-- A group's closing takes out every child it still held, whenever their place
-- in it began and whenever the history was written (#1021), and a test with
-- no date stops a back-dated leaving only for a mark this membership gave
-- (#1007).
--
-- WHY THIS EXISTS. Three rare ways a child stayed where they were not:
--
-- 1. A child placed from a later day. The office records that Riya moves
--    into 3-A from next Monday; today the admin stops teaching Art to the
--    whole of 3-A, so 3-A's Art group closes today. Her Art membership, which
--    starts next Monday, was given an end of next Monday instead of being
--    taken away (teaching_groups_closed_ends_memberships() set the end to
--    greatest(closed_on, valid_from)), so on that one day she alone was in a
--    closed group, and a notice or class sent to it reached her family.
-- 2. A school's history loaded by Rahat's loader. The package says Kabir left
--    on 20 August and 3-A's Art group closed on 1 August. The loader ends
--    Kabir's place, and his Art membership with it, on 20 August, and only
--    then closes the group: a closed group takes no new child, so it closes
--    once everyone who joins it is in (scripts/school-import/school-import.mjs).
--    The closing never moved an end already past, so the loaded history
--    showed Kabir alone in the Art group from 2 to 20 August.
-- 3. The admin ticks Aarav into a club today, and the office then records
--    that his last day was last Friday. That membership never held, so it is
--    removed (left_child_leaves_groups()), unless a mark stands on it. A mark
--    in a test nobody dated counted whenever it was given, so one from an
--    earlier spell of Aarav's in the same club refused the leaving, although
--    removing today's membership leaves that mark where it was.
--
-- WHAT IT DOES.
-- - The closing removes a membership that begins after the closing day, as
--   a leaving removes one that begins after the last day, when no mark stands
--   on it: none of the child's in the group on a test held from its first day
--   on, nor on an undated test that only this membership explains. One a mark
--   stands on is kept with the one-day end it had before, so the closing
--   refuses nothing it allowed. The rest end on the closing day, as before.
-- - A closing Rahat's loader writes while it loads a school's history (the
--   setting rahat.loading, on a connection with no request from the app) also
--   brings an end already past back to the closing day when it is later, and
--   removes a past membership that began after it. The guard lets exactly
--   that through (subject_enrollments_guard()), only from inside the closing.
--   A closing made through the app is today's, so it meets no past end later
--   than it, and a past end stays where it is, as before; so does one an
--   operator writes by hand.
-- - An undated test's mark refuses a removal only when the child has no other
--   membership of that group, which is what Rahat itself asks before it
--   takes a mark on an undated test (marks_guard()).
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant. The three
-- functions are replaced under the same names and stay their triggers' alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: the deployed app closes
-- a group exactly as before, and a child whose membership starts after the
-- closing day is simply not in the group rather than in it for one day. No
-- function refuses anything it allowed before: the closing keeps the one-day
-- end where a mark stands, and a leaving is refused by fewer marks. Nothing
-- already stored is changed: production holds no children.
--
-- The reverse is supabase/reverse/20261127120000_closed_group_takes_out_every_member.sql.

set lock_timeout = '10s';

-- ─── An end brought to the day its group closed ─────────────────────────────
-- As 20261124200000 made it, with one more exception to "ended once", for a
-- school's history as Rahat's loader writes it.
create or replace function public.subject_enrollments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group record;
  v_ses record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  -- Subject choices are recorded by the office (pupils.admit) and the
  -- child's Class teacher; anyone else is refused by the table rules instead
  -- (the test mirrors subject_enrollments_insert and _update). Rahat's own
  -- whole-Section memberships, written from another record's trigger, are
  -- checked whoever set them off.
  if (select auth.uid()) is not null and pg_trigger_depth() = 1
     and not public.has_ability(new.school_id, 'pupils.admit')
     and new.student_id not in (select public.children_i_class_teach()) then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.session_id is distinct from old.session_id
       or new.subject_id is distinct from old.subject_id
       or new.school_id is distinct from old.school_id
       or new.source is distinct from old.source
       or new.status is distinct from old.status
       or new.valid_from is distinct from old.valid_from
       or (old.teaching_group_id is not null and new.teaching_group_id is distinct from old.teaching_group_id)
       -- Ended once. The first exception (#981), for a membership of a
       -- group the child was ticked into: an end day that is today or still
       -- to come may be brought earlier, never later and never taken away.
       -- A child leaving the school on a day ahead leaves such a group on
       -- that day, and the admin may still take them out of it sooner.
       or (old.valid_to is not null and new.valid_to is distinct from old.valid_to
           and not (old.teaching_group_id is not null and old.source = 'chosen' and old.status = 'active'
                    and new.valid_to is not null and new.valid_to < old.valid_to and old.valid_to >= v_today)
           -- And one more (#1006), for Rahat's own whole-Section membership:
           -- an end still to come is brought to the day its group closed, by
           -- the group's closing alone. Nobody signed in writes such a row
           -- (membership_section_default), and only a trigger's write, to
           -- exactly the closing's day, passes here.
           and not (old.teaching_group_id is not null and old.source = 'section_default' and old.status = 'active'
                    and pg_trigger_depth() > 1
                    and new.valid_to is not null and new.valid_to < old.valid_to and old.valid_to >= v_today
                    and exists (
                      select 1
                        from public.teaching_groups g
                        join public.academic_sessions ses on ses.id = old.session_id and ses.school_id = old.school_id
                       where g.id = old.teaching_group_id and g.school_id = old.school_id and g.closed_on is not null
                         and new.valid_to = least(greatest(g.closed_on, old.valid_from), ses.ends_on)))
           -- And one more (#1021), for a school's history as Rahat's loader
           -- writes it (it sets rahat.loading), with no request from the app
           -- at all: a group closed on a past day brings an end already past,
           -- but later than its closing day, back to that day, by the group's
           -- closing alone. A request from the app always carries its claims
           -- (a signed-in person, anon or service_role), so nobody using
           -- Rahat moves a past end this way.
           and not (old.teaching_group_id is not null and old.status = 'active'
                    and pg_trigger_depth() > 1
                    and nullif(current_setting('request.jwt.claims', true), '') is null
                    and current_setting('rahat.loading', true) = 'on'
                    and new.valid_to is not null and new.valid_to < old.valid_to
                    and exists (
                      select 1
                        from public.teaching_groups g
                        join public.academic_sessions ses on ses.id = old.session_id and ses.school_id = old.school_id
                       where g.id = old.teaching_group_id and g.school_id = old.school_id and g.closed_on is not null
                         and new.valid_to = least(greatest(g.closed_on, old.valid_from), ses.ends_on)))) then
      raise exception 'a subject membership is dated: it can be given its group once, and ended once (membership %)', old.id
        using errcode = 'check_violation', hint = 'membership_is_dated';
    end if;
    if new.valid_to is not null and new.valid_to is distinct from old.valid_to and new.teaching_group_id is not null and exists (
      select 1
      from public.marks mk
      join public.assessments a on a.id = mk.assessment_id
      where mk.student_id = new.student_id and a.teaching_group_id = new.teaching_group_id
        and a.conducted_on > new.valid_to
        and not exists (
          select 1 from public.subject_enrollments o
          where o.student_id = new.student_id and o.teaching_group_id = new.teaching_group_id
            and o.id <> new.id and o.status = 'active'
            and a.conducted_on between o.valid_from and coalesce(o.valid_to, a.conducted_on)
        )
    ) then
      raise exception 'this child has marks in that group after that day (membership %)', new.id
        using errcode = 'check_violation', hint = 'membership_would_strand_marks';
    end if;
  end if;

  select ses.starts_on, ses.ends_on into v_ses
  from public.academic_sessions ses where ses.id = new.session_id and ses.school_id = new.school_id;
  if found and (new.valid_from < v_ses.starts_on or new.valid_from > v_ses.ends_on
                or (new.valid_to is not null and new.valid_to > v_ses.ends_on)) then
    raise exception 'a subject membership lies inside its session (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_outside_session';
  end if;

  -- A group (new, or given now) teaches this subject, and draws from a Section
  -- the child is placed in on the membership's first day.
  if new.teaching_group_id is not null
     and (tg_op = 'INSERT' or old.teaching_group_id is null) then
    select g.subject_id, g.closed_on into v_group
    from public.teaching_groups g
    where g.id = new.teaching_group_id and g.school_id = new.school_id;
    if found then
      if v_group.closed_on is not null and new.valid_from > v_group.closed_on then
        raise exception 'that teaching group has closed (child %)', new.student_id
          using errcode = 'check_violation', hint = 'group_closed';
      end if;
      if v_group.subject_id <> new.subject_id then
        raise exception 'that teaching group teaches another subject (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_group_subject';
      end if;
      if not exists (
        select 1
        from public.enrollments e
        join public.teaching_group_sections gs
          on gs.section_id = e.section_id and gs.teaching_group_id = new.teaching_group_id
        where e.student_id = new.student_id
          and new.valid_from between e.valid_from and coalesce(e.valid_to, new.valid_from)
      ) then
        raise exception 'the child is not in a Section that group draws from on that day (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_needs_place';
      end if;
    end if;
  elsif tg_op = 'INSERT' and not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.session_id = new.session_id
      and new.valid_from between e.valid_from and coalesce(e.valid_to, new.valid_from)
  ) then
    raise exception 'the child has no place this session on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_needs_place';
  end if;

  -- One account of each subject at a time: an exemption, or a choice not yet
  -- in a group, stands alone; grouped memberships (theory and a practical
  -- batch) may sit side by side. Rahat's own whole-Section memberships give
  -- way to an exemption (sync above).
  if tg_op = 'INSERT' and new.valid_to is null then
    if new.teaching_group_id is null then
      if exists (
        select 1 from public.subject_enrollments o
        where o.student_id = new.student_id and o.session_id = new.session_id
          and o.subject_id = new.subject_id and o.valid_to is null
          and (o.teaching_group_id is null or o.source = 'chosen' or new.status <> 'exempt')
      ) then
        raise exception 'this child already has that subject recorded this session (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_conflict';
      end if;
    elsif exists (
      select 1 from public.subject_enrollments o
      where o.student_id = new.student_id and o.session_id = new.session_id
        and o.subject_id = new.subject_id and o.valid_to is null and o.teaching_group_id is null
    ) then
      raise exception 'this child is exempt from that subject, or has it recorded without a group (child %)', new.student_id
        using errcode = 'check_violation', hint = 'membership_conflict';
    end if;
  end if;

  -- An exemption cannot start before marks already given in that subject.
  if tg_op = 'INSERT' and new.status = 'exempt' and exists (
    select 1
    from public.marks mk
    join public.assessments a on a.id = mk.assessment_id
    join public.teaching_groups g on g.id = a.teaching_group_id
    where mk.student_id = new.student_id and g.session_id = new.session_id
      and g.subject_id = new.subject_id and a.conducted_on >= new.valid_from
  ) then
    raise exception 'this child has marks in that subject from that day on (child %)', new.student_id
      using errcode = 'check_violation', hint = 'exemption_would_strand_marks';
  end if;
  return new;
end;
$$;

-- ─── A group's closing takes out everyone still in it ───────────────────────
-- As 20261124200000 made it, with two changes: a membership that begins
-- after the closing day is removed instead of given a one-day end when no
-- mark stands on it, and a closing the loader writes into a school's history
-- reaches ends already past as well.
create or replace function public.teaching_groups_closed_ends_memberships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  -- Rahat's loader writing a school's history: its own setting, and no
  -- request from the app.
  v_history boolean := nullif(current_setting('request.jwt.claims', true), '') is null
                       and current_setting('rahat.loading', true) = 'on';
  v_m record;
begin
  -- Begins after the closing day: it never held, so it is removed. Removing
  -- a row runs no guard, so a mark that would be left standing on nothing
  -- keeps it instead, ended below on its own first day as before, where the
  -- guard's own mark check still refuses a test after that day.
  for v_m in
    select se.id, se.student_id, se.valid_from
      from public.subject_enrollments se
     where se.teaching_group_id = new.id and se.school_id = new.school_id
       and se.valid_from > new.closed_on
       and (se.valid_to is null
            or (se.status = 'active' and (se.valid_to >= v_today or v_history)))
     order by se.id
     for update of se
  loop
    continue when exists (
      select 1
        from public.marks mk
        join public.assessments a on a.id = mk.assessment_id
       where mk.student_id = v_m.student_id and a.teaching_group_id = new.id
         and (a.conducted_on >= v_m.valid_from
              or (a.conducted_on is null and not exists (
                    select 1 from public.subject_enrollments o
                     where o.student_id = v_m.student_id and o.teaching_group_id = new.id
                       and o.id <> v_m.id and o.status = 'active')))
    );
    delete from public.subject_enrollments where id = v_m.id;
  end loop;

  -- The rest end on the closing day; subject_enrollments_guard() refuses an
  -- end that would leave a mark standing after it.
  update public.subject_enrollments se
  set valid_to = least(greatest(new.closed_on, se.valid_from), ses.ends_on)
  from public.academic_sessions ses
  where se.teaching_group_id = new.id and se.school_id = new.school_id
    and ses.id = se.session_id and ses.school_id = se.school_id
    and (se.valid_to is null
         or (se.status = 'active'
             and (se.valid_to >= v_today or v_history)
             and se.valid_to > least(greatest(new.closed_on, se.valid_from), ses.ends_on)));
  return null;
end;
$$;

-- ─── A back-dated leaving, and a mark in a test with no date ────────────────
-- As 20261124003000 made it, with one change: a mark in an undated test
-- refuses removing a membership that never held only when no other
-- membership of the child's in that group explains it.
create or replace function public.left_child_leaves_groups(p_school uuid, p_student uuid, p_on date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m record;
begin
  for v_m in
    select se.id, se.valid_from, se.teaching_group_id
      from public.subject_enrollments se
      join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
     where se.student_id = p_student and se.school_id = p_school
       and se.source = 'chosen' and se.status = 'active'
       and se.teaching_group_id is not null and se.valid_to is null
       and p_on between ses.starts_on and ses.ends_on
     order by se.id
     for update of se
  loop
    if v_m.valid_from > p_on then
      -- It began after the child's last day, so it never held. Removing a
      -- row runs no guard, so the rule the guard keeps for one that ends is
      -- kept here: no mark is left standing on it. A mark in a test held
      -- from its first day on can only have come through it; one in a test
      -- not yet given its date only when the child has no other membership
      -- of the group, which is all Rahat asked before taking it (marks_guard()).
      if exists (
        select 1
          from public.marks mk
          join public.assessments a on a.id = mk.assessment_id
         where mk.student_id = p_student and a.teaching_group_id = v_m.teaching_group_id
           and (a.conducted_on >= v_m.valid_from
                or (a.conducted_on is null and not exists (
                      select 1 from public.subject_enrollments o
                       where o.student_id = p_student and o.teaching_group_id = v_m.teaching_group_id
                         and o.id <> v_m.id and o.status = 'active')))
      ) then
        raise exception 'this child has marks in that group after that day (membership %)', v_m.id
          using errcode = 'check_violation', hint = 'membership_would_strand_marks';
      end if;
      delete from public.subject_enrollments where id = v_m.id;
    else
      -- subject_enrollments_guard() refuses it when a mark would be stranded.
      update public.subject_enrollments set valid_to = p_on where id = v_m.id;
    end if;
  end loop;
end;
$$;
revoke execute on function public.left_child_leaves_groups(uuid, uuid, date) from public, anon, authenticated, service_role;
