-- A teacher can take back a mark she has just made in the register where
-- there was none, so Rahat's Undo can put a register back as it was (the
-- Rahat bar, pull request 9; docs/agent-plan.md, step 9: "the register and
-- the diary").
--
-- WHY THIS EXISTS. Mrs Sharma types "Mark Aarav and Riya absent today" and
-- approves Rahat's card; for 30 minutes she can press Undo (the agent plan,
-- decision 2). Where a child already had a mark, Undo puts the earlier one
-- back through the register's own action. Where the child had none, the way
-- back is no mark at all, and the register cannot remove one: since
-- 20261001120000 the signed-in roles may read, record and change attendance,
-- never delete it. Opening DELETE on the table would let a direct request
-- remove any mark in reach, so this adds one narrow way instead.
--
-- WHAT IT DOES. take_back_attendance_mark(mark) removes one mark only when
-- all of these hold, and otherwise leaves it as it is:
--   - the person may take that Section's register (attendance.mark, the same
--     rule the register's own writes keep: sections_in_scope);
--   - the person made it (marked_by);
--   - it was made where none existed and never changed since: the ledger
--     holds no earlier version of it (attendance_history writes one,
--     attendance.superseded, at every change, a note's included), and it
--     has no note;
--   - it was made in the last 31 minutes (Rahat's Undo is open for 30, from
--     a moment just after the mark), on a day the register can still change
--     (today and the six before, as attendance_guard holds).
-- It answers {"outcome": "taken_back" | "changed_since" | "gone"}, with the
-- mark's Section, child and day when taken back. The deleted row goes into
-- the ledger as every deleted mark does (attendance_history writes
-- attendance.deleted with the whole row and who removed it).
--
-- Nothing in the deployed app calls it, and nothing it changes is read by
-- the deployed app, so it lands before the code that uses it. Its reverse,
-- supabase/reverse/20261104210000_take_back_a_fresh_mark.sql, drops it.
--
-- HINTS raised here (app/actions/attendance.ts puts them into words):
-- attendance_sign_in, attendance_not_yours, attendance_take_back_closed,
-- attendance_locked.

set lock_timeout = '5s';

create or replace function public.take_back_attendance_mark(p_mark uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mark public.attendance%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to take back a mark'
      using errcode = 'insufficient_privilege', hint = 'attendance_sign_in';
  end if;

  select a.* into v_mark from public.attendance a where a.id = p_mark for update;
  if not found then
    return jsonb_build_object('outcome', 'gone');
  end if;

  -- Whoever may take this Section's register, as the register's own writes.
  if not exists (
    select 1 from public.sections_in_scope('attendance.mark') s(section_id) where s.section_id = v_mark.section_id
  ) then
    raise exception 'only someone who takes this register takes back its marks (mark %)', p_mark
      using errcode = 'insufficient_privilege', hint = 'attendance_not_yours';
  end if;

  -- Not as the person made it: made by someone else, given a note, or ever
  -- changed at all (set again, by anyone, or a mark that replaced an earlier
  -- one). Left as it is.
  if v_mark.marked_by is distinct from public.my_staff_id(v_mark.school_id)
     or v_mark.marked_at is null
     or v_mark.notes is not null
     or exists (
       select 1 from public.events e
        where e.school_id = v_mark.school_id and e.entity_type = 'attendance'
          and e.entity_id = v_mark.id and e.action = 'attendance.superseded'
     ) then
    return jsonb_build_object('outcome', 'changed_since');
  end if;

  if v_mark.marked_at < now() - interval '31 minutes' then
    raise exception 'a mark is taken back only in the half hour after it was made (mark %)', p_mark
      using errcode = 'check_violation', hint = 'attendance_take_back_closed';
  end if;
  if v_mark.day < v_today - 6 or v_mark.day > v_today then
    raise exception 'attendance older than seven days is not changed'
      using errcode = 'check_violation', hint = 'attendance_locked';
  end if;

  delete from public.attendance a where a.id = v_mark.id;
  return jsonb_build_object(
    'outcome', 'taken_back',
    'section_id', v_mark.section_id,
    'student_id', v_mark.student_id,
    'day', v_mark.day
  );
end;
$$;
comment on function public.take_back_attendance_mark(uuid) is
  'Removes a mark the signed-in person made where none existed, unchanged since, in the last 31 minutes, on a day the register can still change; otherwise answers changed_since or gone. Rahat''s Undo of a register card (the Rahat bar, pull request 9).';
revoke execute on function public.take_back_attendance_mark(uuid) from public, anon;
grant execute on function public.take_back_attendance_mark(uuid) to authenticated;

reset lock_timeout;
