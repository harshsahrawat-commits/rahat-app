-- Rahat's records (capability 2, the Rahat bar): the chats a person has with
-- Rahat, each question Rahat answers and what it cost, every step it took,
-- the cards it puts in front of the person, their scheduled tasks and their
-- skills, and the school's quiet hours.
--
-- WHY THIS EXISTS. The Rahat bar (the build plan, step 5, agreed with the
-- owner on 3 and 4 November 2026; docs/agent-plan.md) lets a teacher type
-- "who in 3-A was absent more than twice in October?" or "mark Aarav and Riya
-- absent" and get an answer, or a card to approve, from Rahat. Every later
-- piece of the bar stands on these records: the panel and "Your chats" show
-- the chat; "Waiting for you", the bell and the chat show the same card, so
-- deciding it once clears it everywhere; "What Rahat did for you" lists the
-- changes with a 30-minute Undo; the race and, later, the economics session
-- read the cost of every question by school and person; scheduled tasks and
-- skills run on the clock. This is the plan's first database change of three.
-- The decisions it enforces:
--   - chats are the person's alone and are kept 30 days; a leaver's go with
--     their diary, on the seventh day after their last day (answer 9);
--   - a card waits 7 days, then expires; once decided it stays decided
--     (October; answer 8);
--   - a run records the model, the effort and how the router chose them, the
--     steps, the tokens and the cost, and nothing the person typed: the words
--     live in chats, steps and cards, which the clock clears (answer S);
--   - a step that changed a record keeps the state before it, so Undo can put
--     it back, and records an Undo once;
--   - skills: a person's own, or the school's once the admin approves; each
--     version is kept as it was written (answer 4).
--
-- WHO WRITES WHAT. Rahat's server writes its own record of what it did (the
-- chats and messages, runs, steps, cards, scheduled tasks, skills and their
-- versions) with the service role, so nobody can rewrite what Rahat did or
-- what it cost. A person's own taps that change those records go through the
-- functions of §9, which check that the record is theirs (or, for a school's
-- skill, that they are its admin). Everyone else reads nothing: each person
-- reads only their own rows while they belong to the school on that side
-- (memory_side_open, as the diary does), and the school's approved skills
-- are read by its staff.
--
-- WHAT IT DOES.
--   §1 rahat_chats: one row per chat; the model picked once, at its start.
--   §2 rahat_runs: one row per question or scheduled run; numbers only.
--   §3 rahat_messages: the chat's messages, in order, never changed.
--   §4 rahat_cards: what Rahat proposes to change; Approve, Edit, Decline.
--   §5 rahat_steps: each step of a run; a change keeps its before-state.
--   §6 rahat_skills and rahat_skill_versions.
--   §7 rahat_scheduled_tasks.
--   §8 The guards: a finished run, a decided card, a recorded Undo and a
--      stopped skill stay as they are.
--   §9 A person's taps: rahat_decide_card(), rahat_stop_task(),
--      rahat_skill_new_version(), rahat_skill_use_version(),
--      rahat_stop_skill(), rahat_decide_school_skill(); and removing one's
--      own chat (a delete rule on rahat_chats).
--   §10 rahat_records_upkeep(): the clock's housekeeping, for the service
--      role only: cards past 7 days expire, a leaver's waiting cards and
--      scheduled tasks stop, words older than 30 days go, and a leaver's
--      records go on the day their diary does.
--   §11 The quiet-hours setting in school_setting_is_valid().
--
-- HINTS raised here: rahat_not_yours, rahat_not_admin, rahat_card_decided,
-- rahat_card_expired, rahat_card_decision, rahat_card_final,
-- rahat_task_stopped, rahat_skill_state, rahat_skill_steps,
-- rahat_skill_version, rahat_run_ended, rahat_run_counts, rahat_step_undone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Eight new tables and new functions,
-- which nothing deployed uses; school_setting_is_valid() only widens, so
-- every stored setting stays valid.
--
-- REVERSE: supabase/reverse/20261104120000_rahat_records.sql.

set lock_timeout = '10s';

-- ─── §1 rahat_chats ─────────────────────────────────────────────────────────

create table public.rahat_chats (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- A person who is both staff and a parent keeps two sets of chats.
  side text not null,
  -- Named from the chat's first question.
  title text not null,
  -- The model picked once, from the first message, and kept for the whole
  -- chat (answer 5). Empty when the first message needed no model (going
  -- to a page). The ids themselves live in lib/ai-models.ts.
  model text,
  -- The page the chat started on, so the panel knows the screen.
  started_place text,
  started_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (id, school_id),
  constraint rahat_chats_side_check check (side in ('staff', 'parent')),
  constraint rahat_chats_title_check check (char_length(title) between 1 and 120 and title = btrim(title)),
  constraint rahat_chats_model_check check (model is null or model ~ '^[a-z0-9][a-z0-9.\-]{0,79}$'),
  constraint rahat_chats_place_check check (started_place is null or char_length(started_place) <= 300),
  constraint rahat_chats_times_check check (last_message_at >= started_at)
);

comment on table public.rahat_chats is
  'A person''s chats with Rahat at one school, on the staff or the parent side (the Rahat bar plan, answers 5, 8 and 9): the model is picked once, at the start. Read only by the person while they belong to the school on that side; removed by them, or by the clock 30 days after the last message (rahat_records_upkeep). Written by Rahat''s server.';

alter table public.rahat_chats enable row level security;
revoke all on public.rahat_chats from anon, authenticated, service_role;
grant select, delete on public.rahat_chats to authenticated;
grant select, insert, delete on public.rahat_chats to service_role;
grant update (title, model, last_message_at) on public.rahat_chats to service_role;

create policy rahat_chats_own on public.rahat_chats
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

-- "Remove this chat": a person's own, while they can read it. Its messages
-- go with it; its runs keep their numbers and its cards stay where they are.
create policy rahat_chats_remove_own on public.rahat_chats
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

create index rahat_chats_owner_idx on public.rahat_chats (user_id, school_id, side, last_message_at desc);
create index rahat_chats_school_idx on public.rahat_chats (school_id);
create index rahat_chats_last_message_idx on public.rahat_chats (last_message_at);

-- ─── §2 rahat_runs ──────────────────────────────────────────────────────────

create table public.rahat_runs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Emptied, and the numbers kept for the school's cost, if the person's
  -- sign-in is ever removed.
  user_id uuid references auth.users(id) on delete set null,
  side text not null,
  chat_id uuid,
  scheduled_task_id uuid,
  -- The skill version handed to the run, when one applied.
  skill_version_id uuid,
  -- Asked by the person; prepared on their arrival; or run while they are
  -- away under the one-minute pass (the agent plan, decision 5).
  started_by text not null,
  -- How the model and effort were chosen: the router on a chat's first
  -- message (JEV), the fallback when JEV did not answer, kept from the
  -- chat's first message, or fixed by the caller (a scheduled run, a test).
  routed_by text not null,
  -- The router's reading of the first message (the plan, section 3):
  -- going to a page, one fact, counting or comparing, a job that drafts or
  -- changes, long or hard. Empty when the run was not routed.
  kind text,
  provider text,
  model text,
  effort text,
  step_count integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cache_read_tokens bigint not null default 0,
  cache_write_tokens bigint not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  -- Done; stopped at the step stop; no model answered ("Rahat can't answer
  -- right now. Everything else works."); failed; or cancelled by the person.
  outcome text,
  -- A short code for why it stopped or failed: never the person's words.
  reason text,
  first_text_at timestamptz,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  -- The caller's own key for this run, so a retried request or a second
  -- tick of the clock starts one run, not two.
  request_key uuid not null unique,
  unique (id, school_id),
  foreign key (chat_id, school_id) references public.rahat_chats (id, school_id) on delete set null (chat_id),
  constraint rahat_runs_side_check check (side in ('staff', 'parent')),
  constraint rahat_runs_started_by_check check (started_by in ('asked', 'on_arrival', 'while_away')),
  constraint rahat_runs_routed_by_check check (routed_by in ('router', 'fallback', 'chat', 'fixed')),
  constraint rahat_runs_kind_check check (kind is null or kind in ('go', 'fact', 'count', 'job', 'long')),
  constraint rahat_runs_provider_check check (provider is null or provider in ('anthropic', 'openai')),
  constraint rahat_runs_model_check check (model is null or model ~ '^[a-z0-9][a-z0-9.\-]{0,79}$'),
  -- Anthropic's effort words (low to max) and OpenAI's reasoning ones.
  constraint rahat_runs_effort_check check (effort is null or effort ~ '^[a-z]{2,12}$'),
  constraint rahat_runs_model_pair_check check ((provider is null) = (model is null)),
  -- Twice the step stop (about 25, answer S), as a ceiling nobody can raise.
  constraint rahat_runs_steps_check check (step_count between 0 and 50),
  constraint rahat_runs_tokens_check check (
    input_tokens >= 0 and output_tokens >= 0 and cache_read_tokens >= 0 and cache_write_tokens >= 0
  ),
  constraint rahat_runs_cost_check check (cost_usd >= 0),
  constraint rahat_runs_outcome_check check (
    outcome is null or outcome in ('done', 'stopped', 'unavailable', 'failed', 'cancelled')
  ),
  constraint rahat_runs_reason_check check (reason is null or reason ~ '^[a-z][a-z0-9_]{0,59}$'),
  constraint rahat_runs_ended_check check ((ended_at is null) = (outcome is null)),
  constraint rahat_runs_times_check check (
    (ended_at is null or ended_at >= started_at) and (first_text_at is null or first_text_at >= started_at)
  )
);

comment on table public.rahat_runs is
  'One row per question Rahat answers or scheduled run it makes: the model, the effort and how they were chosen, the steps, the tokens and the cost (the Rahat bar plan, answers 5 and S). Numbers only, never the person''s words, so it is kept when the chat goes. Read only by the person while they belong to the school on that side. Written by Rahat''s server; a finished run stays as it was.';

alter table public.rahat_runs enable row level security;
revoke all on public.rahat_runs from anon, authenticated, service_role;
grant select on public.rahat_runs to authenticated;
grant select, insert on public.rahat_runs to service_role;
grant update (
  step_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd,
  outcome, reason, first_text_at, ended_at
) on public.rahat_runs to service_role;

create policy rahat_runs_own on public.rahat_runs
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

create index rahat_runs_owner_idx on public.rahat_runs (user_id, school_id, started_at desc);
create index rahat_runs_school_idx on public.rahat_runs (school_id, started_at desc);
create index rahat_runs_chat_idx on public.rahat_runs (chat_id) where chat_id is not null;
create index rahat_runs_task_idx on public.rahat_runs (scheduled_task_id) where scheduled_task_id is not null;
create index rahat_runs_skill_version_idx on public.rahat_runs (skill_version_id) where skill_version_id is not null;

-- ─── §3 rahat_messages ──────────────────────────────────────────────────────

create table public.rahat_messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  chat_id uuid not null,
  -- The message's place in its chat, from 1.
  n integer not null,
  author text not null,
  -- What the person sees. One of Rahat's may be only a card, so empty.
  body text not null,
  -- Rahat's own format for what a message carries besides its words: the
  -- cards and links it shows, and the tool calls and results the next
  -- question replays to the model.
  parts jsonb not null default '[]'::jsonb,
  -- The run that wrote one of Rahat's messages, or that the person's
  -- question started.
  run_id uuid,
  sent_at timestamptz not null default now(),
  unique (chat_id, n),
  foreign key (chat_id, school_id) references public.rahat_chats (id, school_id) on delete cascade,
  foreign key (run_id, school_id) references public.rahat_runs (id, school_id) on delete set null (run_id),
  constraint rahat_messages_n_check check (n >= 1),
  constraint rahat_messages_author_check check (author in ('person', 'rahat')),
  constraint rahat_messages_body_check check (
    case author
      when 'person' then char_length(body) between 1 and 4000 and body = btrim(body)
      else char_length(body) <= 20000
    end
  ),
  constraint rahat_messages_parts_check check (jsonb_typeof(parts) = 'array')
);

comment on table public.rahat_messages is
  'The messages of a chat with Rahat, in order: the person''s and Rahat''s (the Rahat bar plan, answer 8). Never changed once written; removed with their chat. Read by whoever reads the chat (its owner), through rahat_chats'' own rule. Written by Rahat''s server.';

alter table public.rahat_messages enable row level security;
revoke all on public.rahat_messages from anon, authenticated, service_role;
grant select on public.rahat_messages to authenticated;
grant select, insert on public.rahat_messages to service_role;

-- The chat's own rule decides: the subquery reads rahat_chats as the
-- signed-in person, so only their own chats' messages pass.
create policy rahat_messages_own on public.rahat_messages
  for select to authenticated
  using (exists (select 1 from public.rahat_chats c where c.id = chat_id));

create index rahat_messages_school_idx on public.rahat_messages (school_id);
create index rahat_messages_run_idx on public.rahat_messages (run_id) where run_id is not null;

-- ─── §4 rahat_cards ─────────────────────────────────────────────────────────

create table public.rahat_cards (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  side text not null,
  run_id uuid,
  -- The chat it shows in. A removed chat leaves the card in "Waiting for
  -- you" and the bell until it is decided or expires.
  chat_id uuid,
  -- The Rahat tool that carries it out once approved, and its title on the
  -- card ("Mark 3 absent in 3-A").
  tool text not null,
  title text not null,
  -- The tool's input as Rahat proposed it, and the version the person
  -- approved: their edit, or the proposal as it was.
  proposal jsonb not null,
  final jsonb,
  edited boolean not null default false,
  -- An email already sent or a public list already seen cannot be undone,
  -- and the card says so before the tap (the agent plan, decision 2).
  cannot_undo boolean not null default false,
  status text not null default 'waiting',
  decided_at timestamptz,
  -- After an approval: carried out, or failed (with a short code).
  outcome text,
  outcome_reason text,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  unique (id, school_id),
  foreign key (run_id, school_id) references public.rahat_runs (id, school_id) on delete set null (run_id),
  foreign key (chat_id, school_id) references public.rahat_chats (id, school_id) on delete set null (chat_id),
  constraint rahat_cards_side_check check (side in ('staff', 'parent')),
  constraint rahat_cards_tool_check check (tool ~ '^[a-z][a-z0-9_.]{0,99}$'),
  constraint rahat_cards_title_check check (char_length(title) between 1 and 200 and title = btrim(title)),
  constraint rahat_cards_proposal_check check (jsonb_typeof(proposal) = 'object'),
  constraint rahat_cards_status_check check (status in ('waiting', 'approved', 'declined', 'expired', 'cancelled')),
  constraint rahat_cards_decided_check check ((status = 'waiting') = (decided_at is null)),
  constraint rahat_cards_final_check check (
    (status = 'approved') = (final is not null) and (final is null or jsonb_typeof(final) = 'object')
  ),
  constraint rahat_cards_edited_check check (not edited or status = 'approved'),
  constraint rahat_cards_outcome_check check (
    (outcome is null or (outcome in ('done', 'failed') and status = 'approved'))
    and ((outcome is null) = (done_at is null))
    and (outcome_reason is null or (outcome = 'failed' and outcome_reason ~ '^[a-z][a-z0-9_]{0,59}$'))
  ),
  constraint rahat_cards_times_check check (
    expires_at > created_at and (decided_at is null or decided_at >= created_at)
  )
);

comment on table public.rahat_cards is
  'What Rahat proposes to change, waiting for the person''s Approve, Edit or Decline (the agent plan; the Rahat bar plan, answer 8): one row, shown in the chat, in "Waiting for you" and in the bell, so deciding it once clears it everywhere. Waits 7 days, then expires; once decided it stays decided. Read only by the person while they belong to the school on that side. Created by Rahat''s server; decided through rahat_decide_card().';

alter table public.rahat_cards enable row level security;
revoke all on public.rahat_cards from anon, authenticated, service_role;
grant select on public.rahat_cards to authenticated;
grant select, insert, delete on public.rahat_cards to service_role;
grant update (status, decided_at, outcome, outcome_reason, done_at) on public.rahat_cards to service_role;

create policy rahat_cards_own on public.rahat_cards
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

create index rahat_cards_waiting_idx on public.rahat_cards (user_id, school_id, side, created_at desc)
  where status = 'waiting';
create index rahat_cards_owner_idx on public.rahat_cards (user_id, school_id, created_at desc);
create index rahat_cards_expiry_idx on public.rahat_cards (expires_at) where status = 'waiting';
create index rahat_cards_decided_idx on public.rahat_cards (decided_at) where decided_at is not null;
create index rahat_cards_school_idx on public.rahat_cards (school_id);
create index rahat_cards_run_idx on public.rahat_cards (run_id) where run_id is not null;
create index rahat_cards_chat_idx on public.rahat_cards (chat_id) where chat_id is not null;

-- ─── §5 rahat_steps ─────────────────────────────────────────────────────────

create table public.rahat_steps (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  run_id uuid not null,
  n integer not null,
  -- The Rahat tool the step used, and what kind of step it was: a read, a
  -- page opened, words drafted, or a change to a record.
  tool text not null,
  does text not null,
  -- What the tool was asked, and a short line of what came back.
  input jsonb not null default '{}'::jsonb,
  result text,
  -- For a change: its line in "What Rahat did for you" ("Marked Aarav absent
  -- in 3-A for 4 November"), the card it carried out, the record's state
  -- before and after (so Undo can put it back, and can see a colleague
  -- changed it since), and how to undo it through the same operations.
  summary text,
  card_id uuid,
  before_state jsonb,
  after_state jsonb,
  undo_with jsonb,
  cannot_undo boolean not null default false,
  done_at timestamptz not null default now(),
  -- An Undo, recorded once: put back, or left because the record changed
  -- since. Undo is offered for 30 minutes; Rahat's server keeps that rule.
  undo_at timestamptz,
  undo_outcome text,
  unique (run_id, n),
  foreign key (run_id, school_id) references public.rahat_runs (id, school_id) on delete cascade,
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  -- Twice the step stop, as for the run.
  constraint rahat_steps_n_check check (n between 1 and 50),
  constraint rahat_steps_tool_check check (tool ~ '^[a-z][a-z0-9_.]{0,99}$'),
  constraint rahat_steps_does_check check (does in ('read', 'go', 'draft', 'change')),
  constraint rahat_steps_input_check check (jsonb_typeof(input) = 'object'),
  constraint rahat_steps_result_check check (result is null or char_length(result) <= 2000),
  constraint rahat_steps_change_check check (
    case does
      when 'change' then summary is not null and char_length(summary) between 1 and 300 and summary = btrim(summary)
      else summary is null and card_id is null and before_state is null and after_state is null
        and undo_with is null and not cannot_undo
    end
  ),
  constraint rahat_steps_undo_check check (
    (undo_at is null) = (undo_outcome is null)
    and (undo_outcome is null or (undo_outcome in ('undone', 'changed_since') and does = 'change' and not cannot_undo))
    and (undo_at is null or undo_at >= done_at)
  )
);

comment on table public.rahat_steps is
  'Each step of a Rahat run (the agent plan, "The record of what the agent did"): the tool, what it was asked and what came back; for a change, its line in "What Rahat did for you", the state before and after and how to undo it. An Undo is recorded once. Removed by the clock 30 days after the step. Read by whoever reads the run (its person), through rahat_runs'' own rule. Written by Rahat''s server.';

alter table public.rahat_steps enable row level security;
revoke all on public.rahat_steps from anon, authenticated, service_role;
grant select on public.rahat_steps to authenticated;
grant select, insert, delete on public.rahat_steps to service_role;
grant update (undo_at, undo_outcome) on public.rahat_steps to service_role;

create policy rahat_steps_own on public.rahat_steps
  for select to authenticated
  using (exists (select 1 from public.rahat_runs r where r.id = run_id));

create index rahat_steps_school_idx on public.rahat_steps (school_id);
create index rahat_steps_done_idx on public.rahat_steps (done_at);
create index rahat_steps_changes_idx on public.rahat_steps (run_id, done_at desc) where does = 'change';
create index rahat_steps_card_idx on public.rahat_steps (card_id) where card_id is not null;

-- ─── §6 rahat_skills and rahat_skill_versions ───────────────────────────────

create table public.rahat_skills (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- A person's own, or the school's (approved by its admin).
  scope text not null,
  -- For a person's own skill: whose it is and on which side. A school's
  -- skill is for its staff, and keeps who proposed it while they exist.
  owner_user_id uuid references auth.users(id) on delete cascade,
  side text not null default 'staff',
  proposed_by uuid references auth.users(id) on delete set null,
  name text not null,
  -- Kept when the person asked ("keep this as a skill"), or offered by the
  -- habits engine's nightly count and accepted.
  origin text not null,
  -- In use; waiting for the admin (a school's skill); declined by the
  -- admin; or stopped.
  status text not null,
  current_version integer not null default 1,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  stopped_at timestamptz,
  unique (id, school_id),
  constraint rahat_skills_scope_check check (scope in ('personal', 'school')),
  constraint rahat_skills_owner_check check ((scope = 'personal') = (owner_user_id is not null)),
  constraint rahat_skills_side_check check (side in ('staff', 'parent') and (scope = 'personal' or side = 'staff')),
  constraint rahat_skills_name_check check (char_length(name) between 1 and 80 and name = btrim(name)),
  constraint rahat_skills_origin_check check (origin in ('asked', 'pattern')),
  constraint rahat_skills_status_check check (
    status in ('active', 'waiting', 'declined', 'stopped') and (scope = 'school' or status in ('active', 'stopped'))
  ),
  constraint rahat_skills_version_check check (current_version >= 1),
  constraint rahat_skills_decided_check check (decided_by is null or decided_at is not null),
  constraint rahat_skills_stopped_check check ((status = 'stopped') = (stopped_at is not null))
);

create unique index rahat_skills_personal_name_uq on public.rahat_skills (owner_user_id, school_id, side, lower(name))
  where scope = 'personal' and status <> 'stopped';
create unique index rahat_skills_school_name_uq on public.rahat_skills (school_id, lower(name))
  where scope = 'school' and status in ('active', 'waiting');

comment on table public.rahat_skills is
  'A skill: steps Rahat follows by name or on a schedule (the agent plan, decision 6; the Rahat bar plan, answer 4). A person''s own, read only by them while they belong to the school on that side; or the school''s, read by its staff once the admin approves it, and by the admin before. Created by Rahat''s server; changed through the functions of migration 20261104120000.';

alter table public.rahat_skills enable row level security;
revoke all on public.rahat_skills from anon, authenticated, service_role;
grant select on public.rahat_skills to authenticated;
grant select, insert, delete on public.rahat_skills to service_role;

create policy rahat_skills_read on public.rahat_skills
  for select to authenticated
  using (
    case scope
      when 'personal' then owner_user_id = (select auth.uid()) and public.memory_side_open(school_id, side)
      else public.is_admin(school_id)
        or (status = 'active' and public.is_school_staff(school_id))
        or (proposed_by = (select auth.uid()) and public.is_school_staff(school_id))
    end
  );

create index rahat_skills_owner_idx on public.rahat_skills (owner_user_id, school_id) where owner_user_id is not null;
create index rahat_skills_school_idx on public.rahat_skills (school_id, scope, status);
create index rahat_skills_proposed_by_idx on public.rahat_skills (proposed_by) where proposed_by is not null;
create index rahat_skills_decided_by_idx on public.rahat_skills (decided_by) where decided_by is not null;

create table public.rahat_skill_versions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  skill_id uuid not null,
  n integer not null,
  -- The skill's steps, in plain words: what is handed to the run.
  steps text not null,
  written_by uuid references auth.users(id) on delete set null,
  written_at timestamptz not null default now(),
  unique (id, school_id),
  unique (skill_id, n),
  foreign key (skill_id, school_id) references public.rahat_skills (id, school_id) on delete cascade,
  constraint rahat_skill_versions_n_check check (n >= 1),
  constraint rahat_skill_versions_steps_check check (char_length(steps) between 1 and 8000 and steps = btrim(steps))
);

comment on table public.rahat_skill_versions is
  'Every version of a skill, kept as it was written, so "Older versions" can go back to one (the agent plan, decision 6). Read by whoever reads the skill, through rahat_skills'' own rule. Written by Rahat''s server or rahat_skill_new_version(); never changed.';

alter table public.rahat_skill_versions enable row level security;
revoke all on public.rahat_skill_versions from anon, authenticated, service_role;
grant select on public.rahat_skill_versions to authenticated;
grant select, insert on public.rahat_skill_versions to service_role;

create policy rahat_skill_versions_read on public.rahat_skill_versions
  for select to authenticated
  using (exists (select 1 from public.rahat_skills k where k.id = skill_id));

create index rahat_skill_versions_school_idx on public.rahat_skill_versions (school_id);
create index rahat_skill_versions_written_by_idx on public.rahat_skill_versions (written_by) where written_by is not null;

alter table public.rahat_runs
  add foreign key (skill_version_id, school_id)
    references public.rahat_skill_versions (id, school_id) on delete set null (skill_version_id);

-- ─── §7 rahat_scheduled_tasks ───────────────────────────────────────────────

create table public.rahat_scheduled_tasks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  side text not null,
  -- Its name on the scheduled tasks page ("Friday absences"), and what
  -- Rahat does each time, in the person's words.
  title text not null,
  words text not null,
  skill_id uuid,
  -- When, in Indian time: on given days of the week (1 Monday to 7 Sunday)
  -- or once, on one date; at one time of day. School holidays are skipped
  -- (read from the school calendar), and quiet hours are kept.
  weekdays smallint[] not null default '{}',
  on_date date,
  at_time time not null,
  -- The "Schedule it" card it came from.
  card_id uuid,
  next_run_at timestamptz,
  last_run_at timestamptz,
  last_run_id uuid,
  created_at timestamptz not null default now(),
  stopped_at timestamptz,
  unique (id, school_id),
  foreign key (skill_id, school_id) references public.rahat_skills (id, school_id) on delete set null (skill_id),
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  foreign key (last_run_id, school_id) references public.rahat_runs (id, school_id) on delete set null (last_run_id),
  constraint rahat_scheduled_tasks_side_check check (side in ('staff', 'parent')),
  constraint rahat_scheduled_tasks_title_check check (char_length(title) between 1 and 120 and title = btrim(title)),
  constraint rahat_scheduled_tasks_words_check check (char_length(words) between 1 and 2000 and words = btrim(words)),
  constraint rahat_scheduled_tasks_when_check check (
    (on_date is null) <> (cardinality(weekdays) = 0)
    and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]
    and array_position(weekdays, null) is null
  ),
  constraint rahat_scheduled_tasks_stopped_check check (stopped_at is null or next_run_at is null)
);

comment on table public.rahat_scheduled_tasks is
  'A person''s scheduled tasks ("every Monday at 7:30, tell me who was absent last week"), made through a "Schedule it" card and run by Rahat''s clock, skipping holidays and quiet hours (the Rahat bar plan, answer 3). Read only by the person while they belong to the school on that side; stopped by them through rahat_stop_task(). Written by Rahat''s server.';

alter table public.rahat_scheduled_tasks enable row level security;
revoke all on public.rahat_scheduled_tasks from anon, authenticated, service_role;
grant select on public.rahat_scheduled_tasks to authenticated;
grant select, insert, delete on public.rahat_scheduled_tasks to service_role;
grant update (next_run_at, last_run_at, last_run_id, stopped_at) on public.rahat_scheduled_tasks to service_role;

create policy rahat_scheduled_tasks_own on public.rahat_scheduled_tasks
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

create index rahat_scheduled_tasks_owner_idx on public.rahat_scheduled_tasks (user_id, school_id, side);
create index rahat_scheduled_tasks_due_idx on public.rahat_scheduled_tasks (next_run_at)
  where stopped_at is null and next_run_at is not null;
create index rahat_scheduled_tasks_school_idx on public.rahat_scheduled_tasks (school_id);
create index rahat_scheduled_tasks_skill_idx on public.rahat_scheduled_tasks (skill_id) where skill_id is not null;
create index rahat_scheduled_tasks_card_idx on public.rahat_scheduled_tasks (card_id) where card_id is not null;
create index rahat_scheduled_tasks_last_run_idx on public.rahat_scheduled_tasks (last_run_id) where last_run_id is not null;

alter table public.rahat_runs
  add foreign key (scheduled_task_id, school_id)
    references public.rahat_scheduled_tasks (id, school_id) on delete set null (scheduled_task_id);

-- ─── §8 the guards ──────────────────────────────────────────────────────────
-- The grants above already keep who, what and when out of reach; these keep
-- what may still change from going backwards.

-- A finished run stays as it was, and its counts only ever grow. Its
-- references (the person, the chat, the scheduled task, the skill version)
-- may still be emptied, as their foreign keys do when what they name goes.
create or replace function public.rahat_runs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ended_at is not null
     and (new.step_count, new.input_tokens, new.output_tokens, new.cache_read_tokens, new.cache_write_tokens,
          new.cost_usd, new.outcome, new.reason, new.first_text_at, new.ended_at)
         is distinct from
         (old.step_count, old.input_tokens, old.output_tokens, old.cache_read_tokens, old.cache_write_tokens,
          old.cost_usd, old.outcome, old.reason, old.first_text_at, old.ended_at) then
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
create trigger rahat_runs_guard before update on public.rahat_runs
  for each row execute function public.rahat_runs_guard();

-- A decided card stays decided: waiting may become approved, declined,
-- expired or cancelled, once; an approved card's outcome is recorded once.
create or replace function public.rahat_cards_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'waiting'
     and (new.status, new.decided_at, new.final, new.edited) is distinct from (old.status, old.decided_at, old.final, old.edited) then
    raise exception 'a decided card stays decided (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_card_decided';
  end if;
  if old.outcome is not null
     and (new.outcome, new.outcome_reason, new.done_at) is distinct from (old.outcome, old.outcome_reason, old.done_at) then
    raise exception 'a card''s outcome is recorded once (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_card_decided';
  end if;
  return new;
end;
$$;
revoke execute on function public.rahat_cards_guard() from public, anon, authenticated, service_role;
create trigger rahat_cards_guard before update on public.rahat_cards
  for each row execute function public.rahat_cards_guard();

-- An Undo is recorded once. The card it names may still be emptied.
create or replace function public.rahat_steps_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.undo_at is not null
     and (new.undo_at, new.undo_outcome) is distinct from (old.undo_at, old.undo_outcome) then
    raise exception 'this step''s Undo is already recorded (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_step_undone';
  end if;
  return new;
end;
$$;
revoke execute on function public.rahat_steps_guard() from public, anon, authenticated, service_role;
create trigger rahat_steps_guard before update on public.rahat_steps
  for each row execute function public.rahat_steps_guard();

-- A stopped or declined skill stays so, and its version is one it has.
-- Who proposed or decided it may still be emptied, as their foreign keys do.
create or replace function public.rahat_skills_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status in ('stopped', 'declined')
     and (new.status, new.current_version, new.stopped_at, new.decided_at)
         is distinct from (old.status, old.current_version, old.stopped_at, old.decided_at) then
    raise exception 'a skill that was stopped or declined stays so (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_skill_state';
  end if;
  if new.current_version is distinct from old.current_version and not exists (
       select 1 from public.rahat_skill_versions v where v.skill_id = new.id and v.n = new.current_version
     ) then
    raise exception 'a skill uses one of its own versions (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_skill_version';
  end if;
  return new;
end;
$$;
revoke execute on function public.rahat_skills_guard() from public, anon, authenticated, service_role;
create trigger rahat_skills_guard before update on public.rahat_skills
  for each row execute function public.rahat_skills_guard();

-- ─── §9 a person's taps ─────────────────────────────────────────────────────

-- Approve (with the person's edit, or the proposal as it was) or Decline a
-- waiting card of their own. Answers the card's new status. Rahat's server
-- then carries out exactly the approved version under the person's own
-- sign-in and records the outcome.
create or replace function public.rahat_decide_card(p_card uuid, p_decision text, p_final jsonb default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_card public.rahat_cards;
  v_final jsonb;
begin
  select * into v_card from public.rahat_cards c where c.id = p_card for update;
  if not found or v_card.user_id is distinct from (select auth.uid())
     or not public.memory_side_open(v_card.school_id, v_card.side) then
    raise exception 'this card is not yours'
      using errcode = 'insufficient_privilege', hint = 'rahat_not_yours';
  end if;
  if v_card.status <> 'waiting' then
    raise exception 'this card was already decided'
      using errcode = 'check_violation', hint = 'rahat_card_decided';
  end if;
  if v_card.expires_at <= now() then
    raise exception 'this card has expired'
      using errcode = 'check_violation', hint = 'rahat_card_expired';
  end if;
  if p_decision = 'decline' then
    if p_final is not null then
      raise exception 'a declined card carries no version'
        using errcode = 'check_violation', hint = 'rahat_card_final';
    end if;
    update public.rahat_cards set status = 'declined', decided_at = now() where id = p_card;
    return 'declined';
  elsif p_decision = 'approve' then
    v_final := coalesce(p_final, v_card.proposal);
    if jsonb_typeof(v_final) <> 'object' then
      raise exception 'an approved card carries the version to carry out'
        using errcode = 'check_violation', hint = 'rahat_card_final';
    end if;
    update public.rahat_cards
       set status = 'approved', decided_at = now(), final = v_final, edited = v_final is distinct from v_card.proposal
     where id = p_card;
    return 'approved';
  end if;
  raise exception 'a card is approved or declined'
    using errcode = 'check_violation', hint = 'rahat_card_decision';
end;
$$;
revoke execute on function public.rahat_decide_card(uuid, text, jsonb) from public, anon;
grant execute on function public.rahat_decide_card(uuid, text, jsonb) to authenticated;
comment on function public.rahat_decide_card(uuid, text, jsonb) is
  'A person''s Approve (with their edited version, or the proposal as it was) or Decline on a waiting card of their own, before it expires. Answers ''approved'' or ''declined''; one decision clears the card everywhere it shows.';

-- Stop one of the person's own scheduled tasks. Stopping a stopped task is
-- refused, so a second tap says so.
create or replace function public.rahat_stop_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.rahat_scheduled_tasks;
begin
  select * into v_task from public.rahat_scheduled_tasks t where t.id = p_task for update;
  if not found or v_task.user_id is distinct from (select auth.uid())
     or not public.memory_side_open(v_task.school_id, v_task.side) then
    raise exception 'this scheduled task is not yours'
      using errcode = 'insufficient_privilege', hint = 'rahat_not_yours';
  end if;
  if v_task.stopped_at is not null then
    raise exception 'this scheduled task is already stopped'
      using errcode = 'check_violation', hint = 'rahat_task_stopped';
  end if;
  update public.rahat_scheduled_tasks set stopped_at = now(), next_run_at = null where id = p_task;
end;
$$;
revoke execute on function public.rahat_stop_task(uuid) from public, anon;
grant execute on function public.rahat_stop_task(uuid) to authenticated;
comment on function public.rahat_stop_task(uuid) is
  'Stops one of the signed-in person''s own scheduled tasks for good.';

-- The skill the signed-in person may change, locked: their own, while they
-- belong to the school on that side; or the school's, if they are its admin.
-- A skill that was stopped or declined is refused.
create or replace function public.rahat_skill_to_change(p_skill uuid) returns public.rahat_skills
language plpgsql security definer set search_path = '' as $$
declare
  v_skill public.rahat_skills;
begin
  select * into v_skill from public.rahat_skills k where k.id = p_skill for update;
  if not found then
    raise exception 'this skill is not yours'
      using errcode = 'insufficient_privilege', hint = 'rahat_not_yours';
  end if;
  if v_skill.scope = 'personal' and (
       v_skill.owner_user_id is distinct from (select auth.uid())
       or not public.memory_side_open(v_skill.school_id, v_skill.side)
     ) then
    raise exception 'this skill is not yours'
      using errcode = 'insufficient_privilege', hint = 'rahat_not_yours';
  end if;
  if v_skill.scope = 'school' and not public.is_admin(v_skill.school_id) then
    raise exception 'only the school''s admin changes the school''s skills'
      using errcode = 'insufficient_privilege', hint = 'rahat_not_admin';
  end if;
  if v_skill.status in ('stopped', 'declined') then
    raise exception 'this skill was stopped or declined'
      using errcode = 'check_violation', hint = 'rahat_skill_state';
  end if;
  return v_skill;
end;
$$;
revoke execute on function public.rahat_skill_to_change(uuid) from public, anon, authenticated, service_role;
comment on function public.rahat_skill_to_change(uuid) is
  'For the skill functions of migration 20261104120000 only: the skill the signed-in person may change, locked, or a refusal that says why.';

-- Edit: a new version of the steps, which the skill then uses. The older
-- versions stay, for "Older versions".
create or replace function public.rahat_skill_new_version(p_skill uuid, p_steps text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_skill public.rahat_skills;
  v_n integer;
begin
  v_skill := public.rahat_skill_to_change(p_skill);
  if p_steps is null or char_length(btrim(p_steps)) not between 1 and 8000 then
    raise exception 'a skill''s steps have between 1 and 8000 characters'
      using errcode = 'check_violation', hint = 'rahat_skill_steps';
  end if;
  select coalesce(max(v.n), 0) + 1 into v_n from public.rahat_skill_versions v where v.skill_id = p_skill;
  insert into public.rahat_skill_versions (school_id, skill_id, n, steps, written_by)
  values (v_skill.school_id, p_skill, v_n, btrim(p_steps), (select auth.uid()));
  update public.rahat_skills set current_version = v_n where id = p_skill;
  return v_n;
end;
$$;
revoke execute on function public.rahat_skill_new_version(uuid, text) from public, anon;
grant execute on function public.rahat_skill_new_version(uuid, text) to authenticated;
comment on function public.rahat_skill_new_version(uuid, text) is
  'Edit: writes a new version of a skill''s steps and makes it the one in use, for the skill''s owner or, for a school''s skill, its admin. Answers the new version''s number.';

-- Go back: use an older version (or a newer one again).
create or replace function public.rahat_skill_use_version(p_skill uuid, p_n integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.rahat_skill_to_change(p_skill);
  if not exists (select 1 from public.rahat_skill_versions v where v.skill_id = p_skill and v.n = p_n) then
    raise exception 'this skill has no such version'
      using errcode = 'check_violation', hint = 'rahat_skill_version';
  end if;
  update public.rahat_skills set current_version = p_n where id = p_skill;
end;
$$;
revoke execute on function public.rahat_skill_use_version(uuid, integer) from public, anon;
grant execute on function public.rahat_skill_use_version(uuid, integer) to authenticated;
comment on function public.rahat_skill_use_version(uuid, integer) is
  'Go back: makes one of a skill''s own versions the one in use, for its owner or, for a school''s skill, its admin.';

-- Stop using it, for good. Its scheduled tasks lose it and run on their
-- words alone; the person can stop those too.
create or replace function public.rahat_stop_skill(p_skill uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.rahat_skill_to_change(p_skill);
  update public.rahat_skills set status = 'stopped', stopped_at = now() where id = p_skill;
end;
$$;
revoke execute on function public.rahat_stop_skill(uuid) from public, anon;
grant execute on function public.rahat_stop_skill(uuid) to authenticated;
comment on function public.rahat_stop_skill(uuid) is
  'Stop using it: stops a skill for good, for its owner or, for a school''s skill, its admin.';

-- The admin's answer on a skill proposed for the whole school.
create or replace function public.rahat_decide_school_skill(p_skill uuid, p_approve boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_skill public.rahat_skills;
begin
  v_skill := public.rahat_skill_to_change(p_skill);
  if v_skill.scope <> 'school' or v_skill.status <> 'waiting' or p_approve is null then
    raise exception 'only a school''s skill waiting for the admin is approved or declined'
      using errcode = 'check_violation', hint = 'rahat_skill_state';
  end if;
  update public.rahat_skills
     set status = case when p_approve then 'active' else 'declined' end,
         decided_at = now(), decided_by = (select auth.uid())
   where id = p_skill;
  return case when p_approve then 'active' else 'declined' end;
end;
$$;
revoke execute on function public.rahat_decide_school_skill(uuid, boolean) from public, anon;
grant execute on function public.rahat_decide_school_skill(uuid, boolean) to authenticated;
comment on function public.rahat_decide_school_skill(uuid, boolean) is
  'The school''s admin approves (''active'') or declines (''declined'') a skill proposed for all its staff.';

-- ─── §10 the clock's housekeeping ───────────────────────────────────────────
-- One call per tick, for the service role only. "Today" is India's. Runs
-- keep their numbers throughout: only words go.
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

-- ─── §11 the school's quiet hours ───────────────────────────────────────────
-- The admin's setting: between "from" and "to" (24-hour, Indian time; "to"
-- may be the next morning) Rahat starts no scheduled work. Widened only:
-- every setting stored before stays valid. Mirrors lib/settings/registry.ts.

create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours.';
