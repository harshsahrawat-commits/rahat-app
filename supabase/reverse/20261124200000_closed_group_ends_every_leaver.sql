-- Reverse of migration 20261124200000_closed_group_ends_every_leaver.sql: a
-- group's closing again passes over a whole Section's membership that already
-- has an end, and such a membership's end is again never changed once set.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the migration adds no table and no column.
-- The whole-Section memberships a closing ended while it was applied stay
-- ended on the closing day: they are ordinary dated rows. A group that closes
-- after this reverse before a leaving child's last day leaves that child in
-- it until their last day, as before #1006.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other. No deployed code calls what it changes.

set lock_timeout = '10s';

-- The guard as 20261124003000 left it.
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
       -- Ended once. The one exception (#981), for a membership of a group
       -- the child was ticked into: an end day that is today or still to
       -- come may be brought earlier, never later and never taken away. A
       -- child leaving the school on a day ahead leaves such a group on
       -- that day, and the admin may still take them out of it sooner.
       or (old.valid_to is not null and new.valid_to is distinct from old.valid_to
           and not (old.teaching_group_id is not null and old.source = 'chosen' and old.status = 'active'
                    and new.valid_to is not null and new.valid_to < old.valid_to and old.valid_to >= v_today)) then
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

-- A group's closing as 20261124003000 left it.
create or replace function public.teaching_groups_closed_ends_memberships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  update public.subject_enrollments se
  set valid_to = least(greatest(new.closed_on, se.valid_from), ses.ends_on)
  from public.academic_sessions ses
  where se.teaching_group_id = new.id and se.school_id = new.school_id
    and ses.id = se.session_id and ses.school_id = se.school_id
    and (se.valid_to is null
         or (se.source = 'chosen' and se.status = 'active'
             and se.valid_to >= v_today
             and se.valid_to > least(greatest(new.closed_on, se.valid_from), ses.ends_on)));
  return null;
end;
$$;
