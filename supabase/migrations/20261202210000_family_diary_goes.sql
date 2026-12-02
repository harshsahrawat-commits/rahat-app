-- A family's diary and Rahat's records of them at a school go seven days
-- after their 90 days (the leaving plan, L10a part 2: docs/leaving-plan.md,
-- Part 8, "their diary is removed seven days later"; #453; memory's
-- decision 3, which does the same for staff seven days after their last day).
--
-- Until now a parent's diary, chats, cards, scheduled tasks and own skills at
-- a school were hidden once their children had left (20261202200000) but
-- never removed. Now, with Aarav's last day on Tuesday 15 December 2026 and
-- no brother or sister still at the school:
--   * From Wednesday 16 December the family's waiting cards there are
--     cancelled and their scheduled tasks stop, as a member of staff's do
--     after her last day: their Rahat bar is off.
--   * On Monday 22 March 2027, seven days after the 90 days end on Monday
--     15 March, their diary there goes (with its Supermemory copy, which the
--     clock removes first), and so do their chats, steps, cards, scheduled
--     tasks and own skills there. Runs keep their numbers, as for staff.
--   * A family with a child still at the school, or with a child whose last
--     day the office has not recorded, keeps everything. Only the last day the
--     office records counts (child_recorded_last_day, 20261202200000).
--
-- How: family_last_day() is the newest recorded last day of a person's
-- confirmed children at a school, while every one of them has one;
-- family_leaver_due() says when it is 97 days behind. The staff functions are
-- left as they are, so the deployed clock keeps working: the family's diary
-- has two new functions of its own (memory_family_leavers_due,
-- memory_remove_family_leaver), and rahat_records_upkeep() gains the family
-- steps and seven new counts.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: the deployed clock calls only the staff
-- functions, which are unchanged, and reads the upkeep's counts by name.
--
-- Reverse: supabase/reverse/20261202210000_family_diary_goes.sql.

set lock_timeout = '10s';

-- ─── §1 when a family has left a school ─────────────────────────────────────

-- The newest last day the office recorded among a person's confirmed children
-- at a school, while every one of them has one; empty while any of them is
-- still there (or has no recorded last day), and for someone with none.
create function public.family_last_day(s uuid, p_user uuid) returns date
language sql stable security definer set search_path = '' as $$
  select case when count(*) > 0 and count(k.last_day) = count(*) then max(k.last_day) end
  from (
    select public.child_recorded_last_day(sg.school_id, sg.student_id) as last_day
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
     where g.user_id = p_user and sg.school_id = s
       and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ) k;
$$;
revoke execute on function public.family_last_day(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_last_day(uuid, uuid) is
  'The newest recorded last day (child_recorded_last_day) among a person''s confirmed children at a school, while every one of them has one; empty otherwise. The leaving plan, L10a.';

-- A family's diary and Rahat records at a school are due to go seven days
-- after the 90 days: from the 97th day after their last child's last day.
create function public.family_leaver_due(s uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.family_last_day(s, p_user) + 97 <= (now() at time zone 'Asia/Kolkata')::date, false);
$$;
revoke execute on function public.family_leaver_due(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_leaver_due(uuid, uuid) is
  'Whether a family''s diary and Rahat''s records of them at a school are due to go: seven days after the 90 days that follow their last child''s last day there (family_last_day + 97), in India. The leaving plan, Part 8; #453.';

-- ─── §2 the family's diary ──────────────────────────────────────────────────

create function public.memory_family_leavers_due()
returns table (school_id uuid, owner_user_id uuid, entries integer)
language sql stable security definer set search_path = '' as $$
  select m.school_id, m.owner_user_id, count(*)::integer
  from public.personal_memory m
  where m.side = 'parent' and public.family_leaver_due(m.school_id, m.owner_user_id)
  group by m.school_id, m.owner_user_id
  order by m.school_id, m.owner_user_id;
$$;
revoke execute on function public.memory_family_leavers_due() from public, anon, authenticated;
grant execute on function public.memory_family_leavers_due() to service_role;
comment on function public.memory_family_leavers_due() is
  'For Rahat''s clock only: the parents whose diary at a school is due to go (family_leaver_due), with how many versions it holds.';

-- Removes one family's parent-side diary at one school, every version, after
-- checking again that it is due.
create function public.memory_remove_family_leaver(s uuid, p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_removed integer;
begin
  if not public.family_leaver_due(s, p_user) then
    raise exception 'this diary is not due for removal'
      using errcode = 'insufficient_privilege', hint = 'memory_not_due';
  end if;
  delete from public.personal_memory m
   where m.school_id = s and m.owner_user_id = p_user and m.side = 'parent';
  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;
revoke execute on function public.memory_remove_family_leaver(uuid, uuid) from public, anon, authenticated;
grant execute on function public.memory_remove_family_leaver(uuid, uuid) to service_role;
comment on function public.memory_remove_family_leaver(uuid, uuid) is
  'For Rahat''s clock only: removes a family''s parent-side diary at one school for good, once family_leaver_due says so, and answers how many versions went. Their copies are removed with their Supermemory namespace first.';

-- ─── §3 Rahat's records of the family ───────────────────────────────────────

-- As 20261104120000 made it, with the family's steps: cancelled cards and
-- stopped tasks from the day after their last child's last day, and their
-- records removed on the day their diary goes.
create or replace function public.rahat_records_upkeep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_expired integer;
  v_cancelled integer;
  v_tasks_stopped integer;
  v_chats integer;
  v_steps integer;
  v_cards integer;
  v_leaver_chats integer := 0;
  v_leaver_steps integer := 0;
  v_leaver_cards integer := 0;
  v_leaver_tasks integer := 0;
  v_leaver_skills integer := 0;
  v_family_cancelled integer;
  v_family_tasks_stopped integer;
  v_family_chats integer := 0;
  v_family_steps integer := 0;
  v_family_cards integer := 0;
  v_family_tasks integer := 0;
  v_family_skills integer := 0;
  v_family record;
  v_n integer;
  v_leaver record;
begin
  -- A card nobody answered in 7 days expires (decision 12).
  update public.rahat_cards set status = 'expired', decided_at = greatest(expires_at, created_at)
   where status = 'waiting' and expires_at <= now();
  get diagnostics v_expired = row_count;

  -- After a member of staff's last day, their waiting cards are cancelled
  -- and their scheduled tasks stop.
  update public.rahat_cards c set status = 'cancelled', decided_at = now()
   where c.status = 'waiting' and c.side = 'staff'
     and exists (
       select 1 from public.staff st
        where st.school_id = c.school_id and st.user_id = c.user_id and st.left_on < v_today
     );
  get diagnostics v_cancelled = row_count;
  update public.rahat_scheduled_tasks t set stopped_at = now(), next_run_at = null
   where t.stopped_at is null and t.side = 'staff'
     and exists (
       select 1 from public.staff st
        where st.school_id = t.school_id and st.user_id = t.user_id and st.left_on < v_today
     );
  get diagnostics v_tasks_stopped = row_count;

  -- After a family's last child at a school has left (the day after his last
  -- day, family_last_day), their waiting cards there are cancelled and their
  -- scheduled tasks stop, as a member of staff's do: their Rahat bar is off.
  update public.rahat_cards c set status = 'cancelled', decided_at = now()
   where c.status = 'waiting' and c.side = 'parent'
     and public.family_last_day(c.school_id, c.user_id) < v_today;
  get diagnostics v_family_cancelled = row_count;
  update public.rahat_scheduled_tasks t set stopped_at = now(), next_run_at = null
   where t.stopped_at is null and t.side = 'parent'
     and public.family_last_day(t.school_id, t.user_id) < v_today;
  get diagnostics v_family_tasks_stopped = row_count;

  -- Words are kept 30 days (answer 9): a chat after its last message, a
  -- step after it was taken, a card after it was decided.
  delete from public.rahat_chats where last_message_at < now() - interval '30 days';
  get diagnostics v_chats = row_count;
  delete from public.rahat_steps where done_at < now() - interval '30 days';
  get diagnostics v_steps = row_count;
  delete from public.rahat_cards where decided_at < now() - interval '30 days';
  get diagnostics v_cards = row_count;

  -- A leaver's chats, steps, cards, scheduled tasks and own skills at a
  -- school go on the day their diary does (memory_leaver_due).
  for v_leaver in
    select distinct st.school_id, st.user_id from public.staff st
     where st.user_id is not null and public.memory_leaver_due(st.school_id, st.user_id)
       and (
         exists (select 1 from public.rahat_chats c
                  where c.school_id = st.school_id and c.user_id = st.user_id and c.side = 'staff')
         or exists (select 1 from public.rahat_cards c
                     where c.school_id = st.school_id and c.user_id = st.user_id and c.side = 'staff')
         or exists (select 1 from public.rahat_scheduled_tasks t
                     where t.school_id = st.school_id and t.user_id = st.user_id and t.side = 'staff')
         or exists (select 1 from public.rahat_skills k
                     where k.school_id = st.school_id and k.owner_user_id = st.user_id and k.side = 'staff')
         or exists (select 1 from public.rahat_steps s join public.rahat_runs r on r.id = s.run_id
                     where r.school_id = st.school_id and r.user_id = st.user_id and r.side = 'staff')
       )
  loop
    delete from public.rahat_chats
     where school_id = v_leaver.school_id and user_id = v_leaver.user_id and side = 'staff';
    get diagnostics v_n = row_count;
    v_leaver_chats := v_leaver_chats + v_n;
    delete from public.rahat_steps s using public.rahat_runs r
     where r.id = s.run_id and r.school_id = v_leaver.school_id and r.user_id = v_leaver.user_id and r.side = 'staff';
    get diagnostics v_n = row_count;
    v_leaver_steps := v_leaver_steps + v_n;
    delete from public.rahat_scheduled_tasks
     where school_id = v_leaver.school_id and user_id = v_leaver.user_id and side = 'staff';
    get diagnostics v_n = row_count;
    v_leaver_tasks := v_leaver_tasks + v_n;
    delete from public.rahat_cards
     where school_id = v_leaver.school_id and user_id = v_leaver.user_id and side = 'staff';
    get diagnostics v_n = row_count;
    v_leaver_cards := v_leaver_cards + v_n;
    delete from public.rahat_skills
     where school_id = v_leaver.school_id and owner_user_id = v_leaver.user_id and side = 'staff' and scope = 'personal';
    get diagnostics v_n = row_count;
    v_leaver_skills := v_leaver_skills + v_n;
  end loop;

  -- A family's chats, steps, cards, scheduled tasks and own skills at a
  -- school go on the day their diary does (family_leaver_due): seven days
  -- after the 90 days that follow their last child's last day there.
  for v_family in
    select distinct x.school_id, x.user_id from (
      select c.school_id, c.user_id from public.rahat_chats c where c.side = 'parent'
      union select c.school_id, c.user_id from public.rahat_cards c where c.side = 'parent'
      union select t.school_id, t.user_id from public.rahat_scheduled_tasks t where t.side = 'parent'
      union select k.school_id, k.owner_user_id from public.rahat_skills k where k.side = 'parent'
      -- Steps through their run, as for staff: runs are kept, so a run on its
      -- own would bring a family already cleared back every hour.
      union select r.school_id, r.user_id from public.rahat_steps s join public.rahat_runs r on r.id = s.run_id
             where r.side = 'parent'
    ) x
     where public.family_leaver_due(x.school_id, x.user_id)
  loop
    delete from public.rahat_chats
     where school_id = v_family.school_id and user_id = v_family.user_id and side = 'parent';
    get diagnostics v_n = row_count;
    v_family_chats := v_family_chats + v_n;
    delete from public.rahat_steps s using public.rahat_runs r
     where r.id = s.run_id and r.school_id = v_family.school_id and r.user_id = v_family.user_id and r.side = 'parent';
    get diagnostics v_n = row_count;
    v_family_steps := v_family_steps + v_n;
    delete from public.rahat_scheduled_tasks
     where school_id = v_family.school_id and user_id = v_family.user_id and side = 'parent';
    get diagnostics v_n = row_count;
    v_family_tasks := v_family_tasks + v_n;
    delete from public.rahat_cards
     where school_id = v_family.school_id and user_id = v_family.user_id and side = 'parent';
    get diagnostics v_n = row_count;
    v_family_cards := v_family_cards + v_n;
    -- A parent's skills are all their own: the table holds no school skill
    -- on the parent side (rahat_skills_side_check).
    delete from public.rahat_skills
     where school_id = v_family.school_id and owner_user_id = v_family.user_id and side = 'parent';
    get diagnostics v_n = row_count;
    v_family_skills := v_family_skills + v_n;
  end loop;

  return jsonb_build_object(
    'cards_expired', v_expired,
    'cards_cancelled', v_cancelled,
    'tasks_stopped', v_tasks_stopped,
    'chats_removed', v_chats,
    'steps_removed', v_steps,
    'cards_removed', v_cards,
    'leaver_chats_removed', v_leaver_chats,
    'leaver_steps_removed', v_leaver_steps,
    'leaver_cards_removed', v_leaver_cards,
    'leaver_tasks_removed', v_leaver_tasks,
    'leaver_skills_removed', v_leaver_skills,
    'family_cards_cancelled', v_family_cancelled,
    'family_tasks_stopped', v_family_tasks_stopped,
    'family_chats_removed', v_family_chats,
    'family_steps_removed', v_family_steps,
    'family_cards_removed', v_family_cards,
    'family_tasks_removed', v_family_tasks,
    'family_skills_removed', v_family_skills
  );
end;
$$;
revoke execute on function public.rahat_records_upkeep() from public, anon, authenticated;
grant execute on function public.rahat_records_upkeep() to service_role;
comment on function public.rahat_records_upkeep() is
  'For Rahat''s clock only: expires cards after 7 days; cancels a leaver''s waiting cards and stops their scheduled tasks after their last day, and a family''s after their last child''s last day at the school; removes chats 30 days after their last message, steps 30 days after they were taken and cards 30 days after they were decided; and removes a leaver''s chats, steps, cards, scheduled tasks and own skills at a school on the day their diary goes, and a family''s seven days after their 90 days (family_leaver_due). Runs keep their numbers. Answers counts only.';

reset lock_timeout;
