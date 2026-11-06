-- Reverse of migration 20261106230000_rahat_reminder_done_once.sql: puts
-- rahat_reminder_done() back as 20261106210000 left it, where every Done
-- moves a repeating reminder on, even one pressed twice for the same time.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored. Reminders keep the times they have.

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
  if v.due_at is null then
    return null;
  end if;
  v_next := public.rahat_reminder_next(v.first_at, v.repeats, greatest(now(), v.due_at));
  update public.rahat_reminders
     set due_at = v_next, done_at = clock_timestamp(), changed_at = clock_timestamp()
   where id = v.id;
  return v_next;
end;
$$;
revoke execute on function public.rahat_reminder_done(uuid) from public, anon;
grant execute on function public.rahat_reminder_done(uuid) to authenticated;
comment on function public.rahat_reminder_done(uuid) is
  'Done on one of the signed-in person''s reminders: a one-off is finished, a repeating one moves to its next time. Answers when it shows next, or null.';

reset lock_timeout;
