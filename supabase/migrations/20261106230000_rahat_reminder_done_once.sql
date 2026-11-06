-- Done on a reminder counts once for each time it shows (Codex's review of
-- #633, 6 November 2026).
--
-- WHY THIS EXISTS. rahat_reminder_done() in 20261106210000 moved a repeating
-- reminder on to its next time on every call. A Done pressed twice (a
-- double click, the bar in two tabs, a retried request) therefore moved a
-- daily reminder due a minute ago to tomorrow, then on again to the day
-- after, and the person never saw tomorrow's. That migration is already on
-- production, so it is not edited: this one replaces the function.
--
-- WHAT CHANGES. Done acts only on a reminder that is showing, whose time has
-- come (due_at at or before now). One whose next time is still to come was
-- already marked done for this time, or was put off with "In an hour", so
-- Done changes nothing and answers when it shows next. The page offers Done
-- only on a reminder that is showing, so nothing the person can press is
-- refused; a second press simply finds nothing left to do.
--
-- Nothing else changes: the same arguments, answer, owner check, grants and
-- comment's promise, so the deployed application is unaffected.

set lock_timeout = '10s';

create or replace function public.rahat_reminder_done(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v public.rahat_reminders;
  v_next timestamptz;
begin
  select r.* into v from public.rahat_reminders r
   where r.id = p_id and r.user_id = (select auth.uid()) and public.memory_side_open(r.school_id, 'staff')
   for update;
  if v.id is null then
    raise exception 'no such reminder of yours'
      using errcode = 'insufficient_privilege', hint = 'reminder_not_yours';
  end if;
  -- Finished or stopped: nothing to do.
  if v.due_at is null then
    return null;
  end if;
  -- Not showing yet: this time was already marked done, or it was put off.
  if v.due_at > now() then
    return v.due_at;
  end if;
  v_next := public.rahat_reminder_next(v.first_at, v.repeats, now());
  update public.rahat_reminders
     set due_at = v_next, done_at = clock_timestamp(), changed_at = clock_timestamp()
   where id = v.id;
  return v_next;
end;
$$;
revoke execute on function public.rahat_reminder_done(uuid) from public, anon;
grant execute on function public.rahat_reminder_done(uuid) to authenticated;
comment on function public.rahat_reminder_done(uuid) is
  'Done on one of the signed-in person''s reminders that is showing: a one-off is finished, a repeating one moves to its next time. Done again before that time changes nothing. Answers when it shows next, or null.';

reset lock_timeout;
