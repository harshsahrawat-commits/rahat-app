-- A run records whether it followed its skill (issue #599).
--
-- WHY THIS EXISTS. "Your skills" says how often the person used each skill
-- ("Used 3 times, last on 6 November"), and counted every run stamped with
-- one of the skill's versions. A question that only talks about a skill is
-- stamped too, because it names it: "Change my Morning check skill so it
-- also lists who is on leave" counted as a use (the Mac check of 5 November
-- 2026). Telling the two apart from the run's steps does not last: the
-- clock deletes a run's steps after 30 days and keeps the run, so a month
-- later the change would count again.
--
-- So the run says it once, as it ends: Rahat's server sets followed_skill
-- when a run with a skill took at least one step that is not one of the
-- skill tools (habits_skill_tools(): keeping, reading, changing, going back
-- on, stopping or answering a skill) nor one of the scheduled task tools
-- (putting a job on a schedule, listing or stopping one: "Run my Friday
-- absences skill every Friday" names the skill without doing its job; each
-- run of that task does it). The stamp itself stays as it was, so a chat
-- still keeps its skill for its later questions. Like the rest of a
-- finished run, the flag is then kept as it was (rahat_runs_guard).
--
-- Existing runs are filled in from their steps, which are all still kept
-- (skills began on 4 November 2026). The application deployed before this
-- migration never reads or writes the column, and its default keeps a new
-- run unflagged until the code that sets it is deployed.

-- ─── §1 the flag ────────────────────────────────────────────────────────────

alter table public.rahat_runs add column followed_skill boolean not null default false;

comment on column public.rahat_runs.followed_skill is
  'Whether the run did its skill''s job: set by Rahat''s server as the run ends, when it has a skill version and took a step other than the skill tools (habits_skill_tools()) and the scheduled task tools (schedule_task, my_scheduled_tasks, stop_scheduled_task). "Your skills" counts these as the skill''s uses (issue #599). Kept as it was once the run has ended.';

-- Before the guard below freezes it on finished runs.
update public.rahat_runs r
   set followed_skill = true
 where r.skill_version_id is not null
   and exists (
     select 1 from public.rahat_steps s
      where s.run_id = r.id
        and not s.tool = any (public.habits_skill_tools() || array['schedule_task', 'my_scheduled_tasks', 'stop_scheduled_task'])
   );

grant update (followed_skill) on public.rahat_runs to service_role;

-- ─── §2 a finished run stays as it was, its flag included ──────────────────

-- A finished run stays as it was, and its counts only ever grow. Its
-- references (the person, the chat, the scheduled task, the skill version)
-- may still be emptied, as their foreign keys do when what they name goes.
create or replace function public.rahat_runs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ended_at is not null
     and (new.step_count, new.input_tokens, new.output_tokens, new.cache_read_tokens, new.cache_write_tokens,
          new.cost_usd, new.outcome, new.reason, new.first_text_at, new.ended_at, new.followed_skill)
         is distinct from
         (old.step_count, old.input_tokens, old.output_tokens, old.cache_read_tokens, old.cache_write_tokens,
          old.cost_usd, old.outcome, old.reason, old.first_text_at, old.ended_at, old.followed_skill) then
    raise exception 'a finished run is kept as it was (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_run_ended';
  end if;
  if new.step_count < old.step_count or new.input_tokens < old.input_tokens
     or new.output_tokens < old.output_tokens or new.cache_read_tokens < old.cache_read_tokens
     or new.cache_write_tokens < old.cache_write_tokens or new.cost_usd < old.cost_usd then
    raise exception 'a run''s counts only grow (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_run_counts';
  end if;
  return new;
end;
$$;
revoke execute on function public.rahat_runs_guard() from public, anon, authenticated, service_role;
