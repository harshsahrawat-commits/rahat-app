-- A child who leaves the school leaves the groups the admin ticked them into
-- (#981).
--
-- WHY THIS EXISTS. The admin ticks Aarav into the Maths Olympiad group, a
-- group the admin made for the batch (set_group_children(), 20261109120000;
-- a 'chosen' membership in subject_enrollments). Later the office records
-- that Aarav has left the school (withdraw_student(), 20261001120000): his
-- place in his Section ends that day and his admission with it, and Rahat's
-- own whole-Section memberships end with the place (sync_student_subjects()).
-- A ticked membership did not: it stayed open, so Mrs Sharma's Saturday
-- Olympiad class, which invites the group, went on inviting Aarav's family, a
-- notice to the group reached them (audience_children(), 20261029180000), and
-- the admin could not save the group's list until she unticked him by hand,
-- because every child ticked must hold a place (group_child_not_placed).
--
-- WHAT IT DOES. When an admission is given its last day, every membership of
-- a group the child was ticked into, still open in the session that day
-- falls in, ends on that day, as the place does. One that began after that
-- day (ticked today, the leaving recorded for last Friday) never held and is
-- removed, as set_group_children() removes one unticked the day it began. A
-- mark given in the group after that day refuses the leaving
-- (membership_would_strand_marks), as it does today for a whole-Section
-- subject: the office corrects the day or the mark first.
--
-- A last day can be recorded up to sixty days ahead (the leaving form), and
-- the child stays in their groups until it. Two things follow. A child
-- ticked into a group after their leaving is recorded gets a membership that
-- ends on their last day too (subject_enrollments_leaver_ends()), or it
-- would never end. And the admin can still take the child out of a group
-- before that day: the end of a ticked membership, still to come, may be
-- brought earlier (subject_enrollments_guard(), which until now let a
-- membership be ended once and never touched again; an exemption and a
-- choice with no group keep that rule whole). A group that closes before
-- that day takes the child out on its closing day, as it does everyone else
-- (teaching_groups_closed_ends_memberships()).
--
-- It hangs on the admission, not on the place: a place can also end while
-- the child stays at the school (a move to another Section, the end of a
-- session), and this change leaves a ticked membership as it is through
-- those. Whether a move to a Section the group does not draw from should
-- end it is its own question (#1001), and so is a group of a session that
-- has ended (#991). An admission
-- taken back as entered in error has had its memberships removed already
-- (enter_admission_in_error()), so this finds nothing there. A last day is
-- recorded once and never moved (student_admissions_guard()), so nothing is
-- ever to be given back.
--
-- WHO READS AND WRITES. Nobody new: the new functions are called by their
-- triggers alone and granted to no one. The guard's one loosened rule lets
-- those who could already end a membership (the office, the child's Class
-- teacher, the admin through set_group_children()) bring an end still to
-- come earlier; nobody can move one later, take one away, or touch an end
-- already past.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: two new triggers with
-- their functions, and the guard and the group's closing trigger replaced
-- under the same names, refusing nothing they allowed before. The deployed app records a leaving exactly as
-- before; a child who leaves simply stops being in those groups. Children
-- who left before this migration are put right once, at the end of this
-- file; production holds none.
--
-- The reverse is supabase/reverse/20261124003000_withdrawn_child_leaves_groups.sql.

set lock_timeout = '10s';

-- Ends, on p_on, the open memberships of groups one child was ticked into,
-- in the session p_on falls in. Called by the trigger below and by the
-- one-time catch-up at the end of this file.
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
      -- kept here: no mark is left standing on it, a mark in a test not yet
      -- given its date included (it can only have come through this
      -- membership, the child's first in the group since that day).
      if exists (
        select 1
          from public.marks mk
          join public.assessments a on a.id = mk.assessment_id
         where mk.student_id = p_student and a.teaching_group_id = v_m.teaching_group_id
           and (a.conducted_on is null or a.conducted_on >= v_m.valid_from)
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
comment on function public.left_child_leaves_groups(uuid, uuid, date) is
  'Ends, on a child''s last day at the school, their open memberships of groups the admin ticked them into (source chosen) in that day''s session; one that began after the day is removed. Refused when a mark in the group would be stranded (hint membership_would_strand_marks). Called only by the admission''s trigger (#981).';

create or replace function public.student_admissions_left_ends_groups()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.left_child_leaves_groups(new.school_id, new.student_id, new.left_on);
  return null;
end;
$$;
revoke execute on function public.student_admissions_left_ends_groups() from public, anon, authenticated, service_role;
comment on function public.student_admissions_left_ends_groups() is
  'A child''s last day at the school ends their memberships of the groups the admin ticked them into, as it ends their place (#981).';

create trigger student_admissions_left_ends_groups
  after update of left_on on public.student_admissions
  for each row
  when (old.left_on is null and new.left_on is not null)
  execute function public.student_admissions_left_ends_groups();

-- ─── A child ticked in after their leaving is recorded ──────────────────────
-- The trigger above runs once, the moment the last day is recorded. A last
-- day may lie ahead, and until it the child holds a place, so the admin can
-- still tick them into a group (set_group_children()), and a choice of
-- theirs can still be given its group. Such a membership ends on the last
-- day as well, or on the session's last day when that comes first.
--
-- Signed-in writers only: Rahat's loader writes a school's history as the
-- database owner, a choice first and its end after, and ends what a leaver
-- still holds itself (scripts/school-import/school-import.mjs).
--
-- It takes the lock on the child that recording a leaving takes
-- (student_admissions_guard()), so a tick saved at the same moment as the
-- leaving is seen by one of the two. When this one is second and the last
-- day lies before the membership's first day, the guard looked for the
-- child's place before the leaving was there to see, so the row is refused
-- here as the guard would have refused it.
--
-- Only for those the table's own rules let write the row: the school's
-- admin (set_group_children() writes as the admin), whoever admits
-- children there, and the child's Class teacher. A trigger runs before
-- those rules do, so without this test a stranger with a child's id would
-- be told "the child left before that day" on some days and "not allowed"
-- on others, and so learn that the child has left and when. Everyone else
-- passes through untouched, before the child is locked or read, and is
-- refused by the table's rules whatever the day.
create or replace function public.subject_enrollments_leaver_ends()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_left date;
  v_ends date;
begin
  if (select auth.uid()) is null
     or new.source <> 'chosen' or new.status <> 'active'
     or new.teaching_group_id is null or new.valid_to is not null
     or (tg_op = 'UPDATE' and old.teaching_group_id is not null) then
    return new;
  end if;
  if new.school_id not in (select public.schools_i_admin())
     and new.school_id not in (select public.schools_i_hold('pupils.admit'))
     and new.student_id not in (select public.children_i_class_teach()) then
    return new;
  end if;
  perform 1 from public.students stu where stu.id = new.student_id for no key update;
  -- The child's newest admission, as the one-time catch-up below reads it.
  select a.left_on into v_left
    from public.student_admissions a
   where a.student_id = new.student_id and a.school_id = new.school_id and a.entered_in_error_at is null
   order by a.admitted_on desc, a.id desc
   limit 1;
  if v_left is null then
    return new;
  end if;
  if v_left < new.valid_from then
    raise exception 'the child left the school before that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_needs_place';
  end if;
  select ses.ends_on into v_ends
    from public.academic_sessions ses where ses.id = new.session_id and ses.school_id = new.school_id;
  new.valid_to := least(v_left, coalesce(v_ends, v_left));
  return new;
end;
$$;
revoke execute on function public.subject_enrollments_leaver_ends() from public, anon, authenticated, service_role;
comment on function public.subject_enrollments_leaver_ends() is
  'A membership of a group the admin ticks a child into, or a choice given its group, ends on the child''s last day at the school when one is already recorded, and is refused when that day is before its first (hint membership_needs_place) (#981). Only for the signed-in people the table''s rules let write the row (the admin, whoever admits children, the Class teacher), so nobody else learns of a leaving from it; the loader ends a leaver''s choices itself.';

-- After subject_enrollments_guard by name, so the guard checks the row as
-- it was written and this only adds the end day.
create trigger subject_enrollments_leaver_ends
  before insert or update of teaching_group_id on public.subject_enrollments
  for each row execute function public.subject_enrollments_leaver_ends();

-- ─── An end still to come may be brought earlier ────────────────────────────
-- As 20261003230000 made it, with one rule loosened, for a membership of a
-- group the child was ticked into and for no other row: its end day that is
-- today or still to come may be brought earlier (never later, never taken
-- away), and the mark check an ending runs is run for that too. Until now
-- no ticked membership had an end still to come; now a leaving recorded
-- ahead gives it one, set_group_children() ends an unticked child's
-- membership yesterday, and a group that closes ends it on its closing day.
-- An exemption's end stays where it was put: the child is back in the whole
-- Section's group from the day after it (sync_student_subjects()), and
-- moving the end would leave days with neither.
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

-- ─── A group that closes before a leaver's last day ─────────────────────────
-- As 20261001120000 made it (a closed group's memberships end on the day it
-- closes, or on their own first day if that is later, and never after their
-- session's last day), with one more case: a ticked membership whose end is
-- still to come, which only a leaving recorded ahead gives it, is brought to
-- the closing day too. Without it the child who is leaving would alone stay
-- in a closed group until their last day, their family still invited to its
-- classes. Only an end today or later is touched, which is what the guard
-- above lets be brought earlier, so a group closed on a past day (the
-- loader's history) leaves ended memberships as they are.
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

-- ─── Once: children who left before this migration ──────────────────────────
-- Each is put right by the same rule. One with a mark that would be stranded
-- is left as it is, rather than failing the migration: the office sees the
-- child still ticked in the group's list and unticks them there.
do $$
declare
  v_a record;
begin
  for v_a in
    select distinct a.school_id, a.student_id, a.left_on
      from public.student_admissions a
      join public.subject_enrollments se on se.student_id = a.student_id and se.school_id = a.school_id
     where a.left_on is not null and a.entered_in_error_at is null
       and se.source = 'chosen' and se.status = 'active'
       and se.teaching_group_id is not null and se.valid_to is null
       -- Only the child's newest admission, and only when it has ended: one
       -- admitted again since keeps what they were ticked into, and a
       -- membership is never judged by a leaving before the one it ran into.
       and not exists (
         select 1 from public.student_admissions o
          where o.student_id = a.student_id and o.school_id = a.school_id and o.id <> a.id
            and (o.left_on is null or o.admitted_on > a.admitted_on)
       )
     order by a.student_id
  loop
    begin
      perform public.left_child_leaves_groups(v_a.school_id, v_a.student_id, v_a.left_on);
    exception when check_violation then
      raise notice 'left as it is: child % has a mark after % in a group they were ticked into', v_a.student_id, v_a.left_on;
    end;
  end loop;
end;
$$;
