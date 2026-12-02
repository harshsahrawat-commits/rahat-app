-- Reverse of 20261202210000_family_diary_goes.sql: the upkeep back to
-- 20261104120000's version, and the four family functions dropped. A diary or
-- record the clock already removed is not brought back.

set lock_timeout = '10s';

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
    'leaver_skills_removed', v_leaver_skills
  );
end;
$$;
revoke execute on function public.rahat_records_upkeep() from public, anon, authenticated;
grant execute on function public.rahat_records_upkeep() to service_role;
comment on function public.rahat_records_upkeep() is
  'For Rahat''s clock only: expires cards after 7 days; cancels a leaver''s waiting cards and stops their scheduled tasks after their last day; removes chats 30 days after their last message, steps 30 days after they were taken and cards 30 days after they were decided; and removes a leaver''s chats, steps, cards, scheduled tasks and own skills at a school on the day their diary goes. Runs keep their numbers. Answers counts only.';

drop function public.memory_remove_family_leaver(uuid, uuid);
drop function public.memory_family_leavers_due();
drop function public.family_leaver_due(uuid, uuid);
drop function public.family_last_day(uuid, uuid);

reset lock_timeout;
