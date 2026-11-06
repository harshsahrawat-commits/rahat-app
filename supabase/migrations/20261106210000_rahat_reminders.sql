-- Reminders: what Rahat reminds a member of staff of, at a time they named
-- (the owner, 6 November 2026, answering #622).
--
-- WHY THIS EXISTS. "Remind me to call Aarav's mother next Friday" became a
-- promise in the person's diary, which has a day but no time, shows two
-- school days early, and never says it reminds anyone. The owner made
-- reminders their own kind of item: when a person says "remind", Rahat sets
-- a reminder, and at its time it shows on whatever Rahat page is open, or on
-- the next one they open, until they press Done. A reminder goes off once,
-- unless the words say daily, weekly or monthly. With no time named it goes
-- off at 8:00 am that day, and it shows only from its own time, never early
-- (the owner, 6 November 2026). A diary promise stays as it is.
--
-- A reminder is the person's own: only they read it, on the staff side,
-- while they are on the school's staff (memory_side_open), as with their
-- diary. It may be about a child they may read (the diary's own check,
-- memory_about_checks), so it shows on that child's card later.
--
-- It is written only through the functions below, under the person's own
-- sign-in: Rahat's server sets one when a reminder is carried out (a card
-- approved, or a one-off set at once), and the page's Done, "In an hour",
-- Stop and Undo call the others. The clock only removes a leaver's, on the
-- day their diary goes, as it does their chats and scheduled tasks; what is
-- due is read by the page at its time.
--
-- Nothing existing changes, and the deployed application uses none of it.

set lock_timeout = '10s';

-- ─── §1 rahat_reminders ─────────────────────────────────────────────────────

create table public.rahat_reminders (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- What to remind them of, in their words ("Call Aarav's mother").
  words text not null,
  -- The child it is about, if any.
  student_id uuid,
  -- When it first goes off, and how it repeats from there: once (null),
  -- every day, every week on the same day, every month on the same date.
  first_at timestamptz not null,
  repeats text,
  -- When it shows next: first_at, a later time after "In an hour", the next
  -- repeat after Done; null once a one-off is done or any reminder stopped.
  due_at timestamptz,
  done_at timestamptz,
  stopped_at timestamptz,
  -- The Rahat card it came from, and the key that makes a repeated set
  -- write once (the card's id).
  card_id uuid,
  request_key uuid not null,
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  unique (id, school_id),
  unique (user_id, request_key),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete set null (student_id),
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  constraint rahat_reminders_words_check check (char_length(words) between 1 and 500 and words = btrim(words)),
  constraint rahat_reminders_repeats_check check (repeats is null or repeats in ('daily', 'weekly', 'monthly')),
  constraint rahat_reminders_stopped_check check (stopped_at is null or due_at is null),
  constraint rahat_reminders_done_check check (repeats is not null or done_at is null or due_at is null)
);

comment on table public.rahat_reminders is
  'A member of staff''s reminders ("Remind me to call Aarav''s mother on Friday"), set by Rahat when the person says "remind": once, or every day, week or month. Each shows at its time on any open Rahat page until Done (the owner, 6 November 2026). Read only by the person while on the school''s staff; written only through rahat_set_reminder(), rahat_reminder_done(), rahat_reminder_later(), rahat_stop_reminder() and rahat_take_back_reminder().';

alter table public.rahat_reminders enable row level security;
revoke all on public.rahat_reminders from anon, authenticated, service_role;
grant select on public.rahat_reminders to authenticated;

create policy rahat_reminders_own on public.rahat_reminders
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, 'staff'));

create index rahat_reminders_owner_idx on public.rahat_reminders (user_id, school_id, due_at);
create index rahat_reminders_school_idx on public.rahat_reminders (school_id);
create index rahat_reminders_student_idx on public.rahat_reminders (student_id, school_id) where student_id is not null;
create index rahat_reminders_card_idx on public.rahat_reminders (card_id) where card_id is not null;

-- ─── §2 the next time a repeating reminder shows ────────────────────────────

-- The first of its times after p_after: first_at plus a whole number of days,
-- weeks or months, so a monthly reminder set for the 31st keeps the 31st in
-- the months that have one. Indian time has no daylight saving, so a day is
-- always 24 hours there.
create or replace function public.rahat_reminder_next(p_first timestamptz, p_repeats text, p_after timestamptz)
returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_step interval := case p_repeats when 'daily' then interval '1 day' when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' end;
  v_n bigint := 0;
  v_next timestamptz := p_first;
begin
  if v_step is null then
    return null;
  end if;
  if p_first > p_after then
    return p_first;
  end if;
  if p_repeats <> 'monthly' then
    -- Straight to the step before p_after, then on.
    v_n := floor(extract(epoch from (p_after - p_first)) / extract(epoch from v_step))::bigint;
  end if;
  loop
    v_next := (p_first at time zone 'Asia/Kolkata' + v_n * v_step) at time zone 'Asia/Kolkata';
    exit when v_next > p_after;
    v_n := v_n + 1;
  end loop;
  return v_next;
end;
$$;
revoke execute on function public.rahat_reminder_next(timestamptz, text, timestamptz) from public, anon;
grant execute on function public.rahat_reminder_next(timestamptz, text, timestamptz) to authenticated;
comment on function public.rahat_reminder_next(timestamptz, text, timestamptz) is
  'The first time a repeating reminder shows after a moment: its first time plus whole days, weeks or months in Indian time (a monthly one keeps its date where the month has it). Null for a reminder that goes off once.';

-- ─── §3 setting one ─────────────────────────────────────────────────────────

-- The signed-in person's own reminder at a school, as Rahat's server carries
-- one out: their words, when it first goes off (no earlier than five
-- minutes ago, so a reminder for "now" still sets), how it repeats, the child
-- it is about if any, and the card it came from. The same key answers the
-- same reminder, so a repeated Approve sets one.
create or replace function public.rahat_set_reminder(
  s uuid, p_key uuid, p_words text, p_first_at timestamptz,
  p_repeats text default null, p_student uuid default null, p_card uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid;
begin
  if v_me is null or p_key is null then
    raise exception 'sign in to set a reminder'
      using errcode = 'insufficient_privilege', hint = 'reminder_not_staff';
  end if;
  select r.id into v_id from public.rahat_reminders r where r.user_id = v_me and r.request_key = p_key;
  if v_id is not null then
    return v_id;
  end if;
  if s is null or not public.memory_side_open(s, 'staff') then
    raise exception 'only the school''s staff keep reminders here'
      using errcode = 'insufficient_privilege', hint = 'reminder_not_staff';
  end if;
  if p_words is null or char_length(btrim(p_words)) not between 1 and 500 then
    raise exception 'a reminder says what it is for, in 1 to 500 characters'
      using errcode = 'check_violation', hint = 'reminder_words';
  end if;
  if p_repeats is not null and p_repeats not in ('daily', 'weekly', 'monthly') then
    raise exception 'a reminder goes off once, or every day, week or month'
      using errcode = 'check_violation', hint = 'reminder_repeats';
  end if;
  if p_first_at is null or p_first_at < now() - interval '5 minutes' then
    raise exception 'that time has passed'
      using errcode = 'check_violation', hint = 'reminder_past';
  end if;
  perform public.memory_about_checks(s, 'staff', p_student, null, null, null);
  if p_card is not null and not exists (
       select 1 from public.rahat_cards c where c.id = p_card and c.school_id = s and c.user_id = v_me
     ) then
    raise exception 'that card is not yours'
      using errcode = 'insufficient_privilege', hint = 'reminder_card';
  end if;
  insert into public.rahat_reminders (school_id, user_id, words, student_id, first_at, repeats, due_at, card_id, request_key)
  values (s, v_me, btrim(p_words), p_student, p_first_at, p_repeats, p_first_at, p_card, p_key)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.rahat_set_reminder(uuid, uuid, text, timestamptz, text, uuid, uuid) from public, anon;
grant execute on function public.rahat_set_reminder(uuid, uuid, text, timestamptz, text, uuid, uuid) to authenticated;
comment on function public.rahat_set_reminder(uuid, uuid, text, timestamptz, text, uuid, uuid) is
  'A new reminder for the signed-in member of staff at a school: their words (1 to 500 characters), when it first goes off (not more than five minutes ago), once or daily, weekly or monthly, about a child they may read or nothing, from one of their own Rahat cards or none. The same key answers the same reminder.';

-- ─── §4 Done, "In an hour", Stop and Undo ──────────────────────────────────

-- Each works on the signed-in person's own reminder only, locked, while they
-- are on the school's staff.

-- Done: a one-off is finished; a repeating one moves on to its next time
-- after now (or after a time it was put off to). Answers when it shows next,
-- or null. Done on a stopped or finished reminder changes nothing.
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

-- "In an hour": shows again at a later time, within the next week. Not for
-- a reminder that is finished or stopped.
create or replace function public.rahat_reminder_later(p_id uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.rahat_reminders;
begin
  select r.* into v from public.rahat_reminders r
   where r.id = p_id and r.user_id = (select auth.uid()) and public.memory_side_open(r.school_id, 'staff')
   for update;
  if v.id is null then
    raise exception 'no such reminder of yours'
      using errcode = 'insufficient_privilege', hint = 'reminder_not_yours';
  end if;
  if v.due_at is null then
    raise exception 'this reminder has finished'
      using errcode = 'check_violation', hint = 'reminder_finished';
  end if;
  if p_until is null or p_until <= now() or p_until > now() + interval '7 days' then
    raise exception 'put a reminder off to a time in the next week'
      using errcode = 'check_violation', hint = 'reminder_later';
  end if;
  update public.rahat_reminders set due_at = p_until, changed_at = clock_timestamp() where id = v.id;
end;
$$;
revoke execute on function public.rahat_reminder_later(uuid, timestamptz) from public, anon;
grant execute on function public.rahat_reminder_later(uuid, timestamptz) to authenticated;
comment on function public.rahat_reminder_later(uuid, timestamptz) is
  'Puts one of the signed-in person''s reminders off to a later time in the next week ("In an hour"), while it has not finished.';

-- Stop: it never shows again, and stays on the list as stopped.
create or replace function public.rahat_stop_reminder(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.rahat_reminders;
begin
  select r.* into v from public.rahat_reminders r
   where r.id = p_id and r.user_id = (select auth.uid()) and public.memory_side_open(r.school_id, 'staff')
   for update;
  if v.id is null then
    raise exception 'no such reminder of yours'
      using errcode = 'insufficient_privilege', hint = 'reminder_not_yours';
  end if;
  if v.stopped_at is not null then
    return;
  end if;
  update public.rahat_reminders set stopped_at = clock_timestamp(), due_at = null, changed_at = clock_timestamp() where id = v.id;
end;
$$;
revoke execute on function public.rahat_stop_reminder(uuid) from public, anon;
grant execute on function public.rahat_stop_reminder(uuid) to authenticated;
comment on function public.rahat_stop_reminder(uuid) is
  'Stops one of the signed-in person''s reminders for good: it never shows again.';

-- Undo of setting it (Rahat's 30 minutes, lib/agent/changes/): takes the
-- reminder away while nobody has touched it since. Answers false, leaving it
-- as it is, once it was done, put off or stopped.
create or replace function public.rahat_take_back_reminder(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v public.rahat_reminders;
begin
  select r.* into v from public.rahat_reminders r
   where r.id = p_id and r.user_id = (select auth.uid()) and public.memory_side_open(r.school_id, 'staff')
   for update;
  if v.id is null then
    raise exception 'no such reminder of yours'
      using errcode = 'insufficient_privilege', hint = 'reminder_not_yours';
  end if;
  if v.changed_at <> v.created_at then
    return false;
  end if;
  delete from public.rahat_reminders where id = v.id;
  return true;
end;
$$;
revoke execute on function public.rahat_take_back_reminder(uuid) from public, anon;
grant execute on function public.rahat_take_back_reminder(uuid) to authenticated;
comment on function public.rahat_take_back_reminder(uuid) is
  'Undo of setting one of the signed-in person''s reminders: removes it while it was not done, put off or stopped since; answers false and leaves it otherwise.';

-- ─── §5 the clock's housekeeping ────────────────────────────────────────────

-- A leaver's reminders at a school go on the day their diary does
-- (memory_leaver_due), as rahat_records_upkeep() does their chats, cards and
-- scheduled tasks. From their last day they are already out of sight, since
-- only the school's staff read theirs. For Rahat's clock only
-- (lib/agent/clock.ts); answers a count, never a name.
create or replace function public.rahat_reminders_upkeep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  delete from public.rahat_reminders r where public.memory_leaver_due(r.school_id, r.user_id);
  get diagnostics v_n = row_count;
  return jsonb_build_object('leaver_reminders_removed', v_n);
end;
$$;
revoke execute on function public.rahat_reminders_upkeep() from public, anon, authenticated;
grant execute on function public.rahat_reminders_upkeep() to service_role;
comment on function public.rahat_reminders_upkeep() is
  'For Rahat''s clock only: removes a leaver''s reminders at a school on the day their diary goes (memory_leaver_due). Answers a count only.';
