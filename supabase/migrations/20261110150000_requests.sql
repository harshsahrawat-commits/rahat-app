-- Requests: one person asks another through Rahat, the two can write back and
-- forth on it, and it closes when either side marks it done, when the record
-- shows it done, or seven days after the last message.
--
-- WHY THIS EXISTS. Capability 3, people reaching each other through Rahat
-- (docs/communication-plan.md; the build plan's R2, 9 November 2026). Nothing
-- in Rahat holds a conversation yet: notices go one way, "Ask for a reply"
-- takes one answer, and staff and parents still use WhatsApp for the rest.
-- The owner's decisions this follows:
--   - anyone may ask any member of staff; parents never write to parents and
--     nobody writes to a child (decision 4);
--   - a conversation is read by its two sides only; the office's are shared by
--     whoever admits children; the admin and the principal read none; it is
--     kept for good, never deleted (decisions 9, 14);
--   - no reminders and no read state; a question expires seven days after its
--     last message, or on the asker's later "needed by" day (decisions 11, 12,
--     21);
--   - the admin decides who parents may start a message to, and the office is
--     always open to them (decision 13);
--   - a request to a Class teacher moves to the new one on the handover date,
--     one to a leaver to whoever took their post, else to the office, and the
--     asker is told (the build brief, 9 November 2026);
--   - back and forth on one request, every message the writer's own tap
--     (decision 21); standing answers are kept for a window, 36 hours unless
--     the admin changes it (decision 8).
--
-- WHAT IT DOES.
--   §1 requests: one row per request, the asking side, what it is about, its
--      state. A family is one side: any of a child's confirmed parents asks,
--      reads and answers for it, as with notices.
--   §2 request_recipients: who it reached, one row per person or role, the
--      current one and any it moved from; the office's claim; "I'll do it".
--   §3 request_messages: the words each way, and Rahat's own lines (it moved,
--      it expired, the record closed it). Never changed.
--   §4 request_standing_answers: a typed answer kept for others who ask the
--      same, written only by Rahat's server.
--   §5 The two settings in school_setting_is_valid(): parents_may_message
--      ("all_staff" or "child_staff") and standing_answer_hours (0 to 168).
--   §6 The address book: the school's staff on Rahat today, the office today,
--      a child's Class teachers and subject teachers today, and
--      request_people(), who the signed-in person may write to.
--   §7 Reading: requests_i_see() and the three tables' rules.
--   §8 send_request().
--   §9 After sending: reply_to_request(), accept_request(), decline_request(),
--      mark_request_done(), withdraw_request(), claim_request().
--   §10 requests_upkeep(), for Rahat's clock: closing by the record, expiry,
--      moving a request on, and freeing a leaver's office claims.
--
-- LEFT ALONE, on purpose.
--   A request's reference to a child is shown only to a reader who may read
--   the child, by the child's own rules; the words are the writer's own tap.
--   Rahat's prepared reply drafts live in each person's own cards, never on
--   these rows, which the other side reads too.
--   A recipient a request moved from no longer reads it: it is the new one's.
--
-- HINTS raised here: request_not_staff, request_not_parent, request_side,
-- request_key_taken, request_kind, request_title, request_body,
-- request_needed_by, request_about, request_out_of_reach, request_closes_by,
-- request_to, request_to_self, request_nobody, request_not_yours,
-- request_closed, request_choice, request_not_task, request_accepted,
-- request_decline_reason, request_not_office, request_as_sent.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Four new tables and new functions that
-- nothing deployed uses; school_setting_is_valid() only widens, so every
-- stored setting stays valid.
--
-- REVERSE: supabase/reverse/20261110150000_requests.sql.

set lock_timeout = '10s';

-- ─── §1 requests ─────────────────────────────────────────────────────────────

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The form's or the card's own id for one press of Send: a second press
  -- finds this row.
  request_key uuid not null,
  -- The asking side: a member of staff, or a child's family.
  asker_kind text not null,
  asker_staff_id uuid,
  asker_student_id uuid,
  -- Who pressed Send, and their name as the other side saw it that day.
  sent_by uuid references auth.users(id) on delete set null,
  asker_name text not null,
  -- A question, or something to do ("Could you take 3-A's attendance?").
  kind text not null,
  title text not null,
  -- What it is about: a child, a Section, a day.
  about_student_id uuid,
  about_section_id uuid,
  about_on date,
  -- 'register': it closes as done once that Section's register for that day
  -- is taken (a cover request).
  closes_by text,
  needed_by date,
  state text not null default 'open',
  sent_at timestamptz not null default now(),
  sent_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  last_message_at timestamptz not null default now(),
  last_message_side text not null default 'asker',
  -- The last day it stays open with nothing more written: seven days after
  -- the last message, or the needed-by day when that is later.
  expires_on date not null,
  closed_at timestamptz,
  closed_by uuid references auth.users(id) on delete set null,
  closed_side text,
  decline_reason text,
  decline_words text,
  unique (id, school_id),
  unique (school_id, request_key),
  foreign key (asker_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (asker_staff_id),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (asker_student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (about_student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (about_section_id, school_id)
    references public.sections (id, school_id) on delete set null (about_section_id),
  constraint requests_asker_check check (
    (asker_kind = 'staff' and asker_student_id is null)
    or (asker_kind = 'family' and asker_student_id is not null and asker_staff_id is null)
  ),
  constraint requests_family_about_check check (asker_kind <> 'family' or about_student_id = asker_student_id),
  constraint requests_kind_check check (kind in ('question', 'task')),
  constraint requests_task_check check (kind <> 'task' or asker_kind = 'staff'),
  constraint requests_name_check check (char_length(asker_name) between 1 and 200),
  constraint requests_title_check check (char_length(title) between 1 and 120 and title = btrim(title)),
  constraint requests_closes_by_check check (
    closes_by is null or (closes_by = 'register' and kind = 'task' and about_on is not null)
  ),
  constraint requests_state_check check (state in ('open', 'done', 'declined', 'expired', 'withdrawn')),
  constraint requests_side_check check (last_message_side in ('asker', 'recipient')),
  constraint requests_closed_check check (
    (state = 'open') = (closed_at is null)
    and (state = 'open') = (closed_side is null)
    and (closed_side is null or closed_side in ('asker', 'recipient', 'rahat'))
  ),
  constraint requests_decline_check check (
    (state = 'declined') = (decline_reason is not null)
    and (decline_reason is null or decline_reason in ('not_mine', 'ask_office', 'later_this_week', 'cant_today', 'other'))
    and (decline_words is null or (decline_reason is not null and char_length(decline_words) between 1 and 500))
  ),
  constraint requests_dates_check check (
    (needed_by is null or needed_by >= sent_on) and expires_on >= sent_on
  )
);

comment on table public.requests is
  'One request between people (docs/communication-plan.md, capability 3): the asking side (a member of staff, or a child''s family), who pressed Send and their name that day, a question or something to do, what it is about, its needed-by day and its state. Read by its two sides only (requests_i_see); written only by the request functions. Kept for good.';

alter table public.requests enable row level security;
create index requests_school_sent_idx on public.requests (school_id, sent_at desc);
create index requests_asker_staff_idx on public.requests (asker_staff_id, school_id);
create index requests_asker_student_idx on public.requests (asker_student_id, school_id);
create index requests_about_student_idx on public.requests (about_student_id, school_id);
create index requests_about_section_idx on public.requests (about_section_id, school_id);
create index requests_sent_by_idx on public.requests (sent_by);
create index requests_closed_by_idx on public.requests (closed_by);
create index requests_open_idx on public.requests (expires_on) where state = 'open';

-- ─── §2 request_recipients: who a request reached ───────────────────────────

create table public.request_recipients (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- A member of staff, the office (whoever admits children), or a child's
  -- family.
  kind text not null,
  staff_id uuid,
  student_id uuid,
  -- How they were found, so the clock can move it on: one named person, a
  -- Section's Class teacher, a teaching group's teacher, the office, a family.
  via text not null,
  via_section_id uuid,
  via_teaching_group_id uuid,
  -- The words the asker saw: "Ritu Sharma" and "Class teacher of 3-A".
  name text not null,
  label text,
  -- One current row per request; a row it moved from keeps when and why.
  current boolean not null default true,
  reached_at timestamptz not null default now(),
  moved_at timestamptz,
  moved_reason text,
  -- The office: the first clerk to open it, or to answer, takes it.
  claimed_by uuid,
  claimed_at timestamptz,
  -- "I'll do it", on something to do.
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  -- Their first answer of any kind, for the counters (time to first reply).
  first_reply_at timestamptz,
  unique (id, school_id),
  foreign key (request_id, school_id) references public.requests (id, school_id) on delete cascade,
  foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete set null (staff_id),
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (via_section_id, school_id)
    references public.sections (id, school_id) on delete set null (via_section_id),
  foreign key (via_teaching_group_id, school_id)
    references public.teaching_groups (id, school_id) on delete set null (via_teaching_group_id),
  foreign key (claimed_by, school_id)
    references public.staff (id, school_id) on delete set null (claimed_by),
  constraint request_recipients_kind_check check (
    (kind = 'staff' and student_id is null and via in ('person', 'class_teacher', 'subject_teacher'))
    or (kind = 'office' and staff_id is null and student_id is null and via = 'office')
    or (kind = 'family' and staff_id is null and student_id is not null and via = 'family')
  ),
  constraint request_recipients_name_check check (
    char_length(name) between 1 and 200 and (label is null or char_length(label) between 1 and 200)
  ),
  constraint request_recipients_moved_check check (
    current = (moved_at is null)
    and (moved_at is null) = (moved_reason is null)
    and (moved_reason is null or moved_reason in ('handover', 'left'))
  ),
  constraint request_recipients_claim_check check (
    (claimed_at is null or kind = 'office') and (claimed_by is null or claimed_at is not null)
  ),
  constraint request_recipients_accept_check check (accepted_by is null or accepted_at is not null)
);

comment on table public.request_recipients is
  'Who a request reached: one current row (a member of staff, the office, or a child''s family), and any it moved from, with when and why (a Class teacher handed over, or the person left). The office''s claim, "I''ll do it" and the first answer''s time. No read state, by the owner''s decision.';

alter table public.request_recipients enable row level security;
create unique index request_recipients_one_current on public.request_recipients (request_id) where current;
create index request_recipients_request_idx on public.request_recipients (request_id, school_id);
create index request_recipients_staff_idx on public.request_recipients (staff_id, school_id);
create index request_recipients_student_idx on public.request_recipients (student_id, school_id);
create index request_recipients_section_idx on public.request_recipients (via_section_id, school_id);
create index request_recipients_group_idx on public.request_recipients (via_teaching_group_id, school_id);
create index request_recipients_claimed_idx on public.request_recipients (claimed_by, school_id);
create index request_recipients_accepted_idx on public.request_recipients (accepted_by);
create index request_recipients_office_idx on public.request_recipients (school_id) where current and kind = 'office';

-- ─── §3 request_messages: the words each way ────────────────────────────────

create table public.request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The asking side, the other side, or Rahat's own line.
  side text not null,
  author_user_id uuid references auth.users(id) on delete set null,
  author_staff_id uuid,
  author_name text,
  body text not null,
  -- A button the writer pressed in place of words, kept beside the words.
  choice text,
  -- Rahat wrote the draft and the writer tapped Send.
  drafted boolean not null default false,
  -- Rahat's own lines: 'moved', 'expired', 'closed_by_record'.
  line text,
  -- The screen's own id for one press: a second press finds this row.
  message_key uuid,
  -- The moment it was written, not the moment its transaction began, so the
  -- words keep their order even when two are written in one go.
  sent_at timestamptz not null default clock_timestamp(),
  unique (id, school_id),
  unique (request_id, message_key),
  foreign key (request_id, school_id) references public.requests (id, school_id) on delete cascade,
  foreign key (author_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (author_staff_id),
  constraint request_messages_side_check check (side in ('asker', 'recipient', 'rahat')),
  constraint request_messages_author_check check (
    (side = 'rahat' and line is not null and author_user_id is null and author_staff_id is null
     and author_name is null and choice is null and not drafted and message_key is null)
    or (side <> 'rahat' and line is null and author_name is not null and message_key is not null)
  ),
  constraint request_messages_line_check check (line is null or line in ('moved', 'expired', 'closed_by_record')),
  constraint request_messages_name_check check (author_name is null or char_length(author_name) between 1 and 200),
  constraint request_messages_body_check check (char_length(body) between 1 and 2000),
  constraint request_messages_choice_check check (choice is null or choice ~ '^[a-z][a-z_]{0,39}$')
);

comment on table public.request_messages is
  'The words of a request, each way, in order: the asker''s, the other side''s, and Rahat''s own lines (it moved, it expired, the record closed it). Each written by the writer''s own tap through the request functions; never changed or deleted.';

alter table public.request_messages enable row level security;
create index request_messages_request_idx on public.request_messages (request_id, sent_at);
create index request_messages_request_school_idx on public.request_messages (request_id, school_id);
create index request_messages_author_staff_idx on public.request_messages (author_staff_id, school_id);
create index request_messages_author_user_idx on public.request_messages (author_user_id);
create index request_messages_school_idx on public.request_messages (school_id);

-- ─── §4 request_standing_answers ────────────────────────────────────────────

create table public.request_standing_answers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The request and the typed answer it came from.
  request_id uuid not null,
  message_id uuid not null,
  author_staff_id uuid,
  author_name text not null,
  -- Who it may be reused for: the parents of one Section, or of one
  -- teaching group's children.
  audience text not null,
  section_id uuid,
  teaching_group_id uuid,
  question text not null,
  answer text not null,
  answered_at timestamptz not null,
  until_at timestamptz not null,
  reuse_count integer not null default 0,
  not_what_asked_count integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (request_id, school_id) references public.requests (id, school_id) on delete cascade,
  foreign key (message_id, school_id) references public.request_messages (id, school_id) on delete cascade,
  foreign key (author_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (author_staff_id),
  foreign key (section_id, school_id)
    references public.sections (id, school_id) on delete set null (section_id),
  foreign key (teaching_group_id, school_id)
    references public.teaching_groups (id, school_id) on delete set null (teaching_group_id),
  constraint request_standing_answers_audience_check check (
    (audience = 'section' and teaching_group_id is null) or (audience = 'group' and section_id is null)
  ),
  constraint request_standing_answers_words_check check (
    char_length(author_name) between 1 and 200
    and char_length(question) between 1 and 2000
    and char_length(answer) between 1 and 2000
  ),
  constraint request_standing_answers_window_check check (until_at > answered_at),
  constraint request_standing_answers_counts_check check (reuse_count >= 0 and not_what_asked_count >= 0)
);

comment on table public.request_standing_answers is
  'A typed answer kept for the next parents of the same audience who ask the same (decision 8): its author and their name, the audience (a Section''s or a teaching group''s parents), the question, the answer, until when, and how often it was reused or met "Not what you asked?". Written and counted only by Rahat''s server; its author reads their own.';

alter table public.request_standing_answers enable row level security;
create index request_standing_answers_school_idx on public.request_standing_answers (school_id, until_at desc);
create index request_standing_answers_request_idx on public.request_standing_answers (request_id, school_id);
create index request_standing_answers_message_idx on public.request_standing_answers (message_id, school_id);
create index request_standing_answers_author_idx on public.request_standing_answers (author_staff_id, school_id);
create index request_standing_answers_section_idx on public.request_standing_answers (section_id, school_id);
create index request_standing_answers_group_idx on public.request_standing_answers (teaching_group_id, school_id);

-- ─── kept as written ─────────────────────────────────────────────────────────
-- Only the functions below write these rows, and these guards keep even those
-- to their own changes. A reference may still be emptied, as a foreign key
-- does when the row it names is deleted.

create or replace function public.requests_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_empty text[] := array['asker_staff_id', 'sent_by', 'about_section_id', 'closed_by'];
  v_open text[] := array['state', 'closed_at', 'closed_side', 'decline_reason', 'decline_words',
                         'last_message_at', 'last_message_side', 'expires_on'];
begin
  if exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_empty) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
         and not (e.key = 'closed_by' and old.state = 'open' and new.state <> 'open')
     )
     or (to_jsonb(new) - v_empty - v_open) is distinct from (to_jsonb(old) - v_empty - v_open)
     or (old.state <> 'open' and (to_jsonb(new) - v_empty) is distinct from (to_jsonb(old) - v_empty)) then
    raise exception 'a request is kept as it was sent (request %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.requests_guard() from public, anon, authenticated, service_role;
create trigger requests_guard before update on public.requests
  for each row execute function public.requests_guard();

create or replace function public.request_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.request_id, new.school_id, new.kind, new.student_id, new.via, new.name, new.label, new.reached_at)
       is distinct from (old.request_id, old.school_id, old.kind, old.student_id, old.via, old.name, old.label, old.reached_at)
     or (new.staff_id is not null and new.staff_id is distinct from old.staff_id)
     or (new.via_section_id is not null and new.via_section_id is distinct from old.via_section_id)
     or (new.via_teaching_group_id is not null and new.via_teaching_group_id is distinct from old.via_teaching_group_id)
     or (new.current and not old.current)
     or (old.moved_at is not null and (new.moved_at, new.moved_reason) is distinct from (old.moved_at, old.moved_reason))
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at)
     or (old.accepted_by is not null and new.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.first_reply_at is not null and new.first_reply_at is distinct from old.first_reply_at) then
    raise exception 'who a request reached stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.request_recipients_guard() from public, anon, authenticated, service_role;
create trigger request_recipients_guard before update on public.request_recipients
  for each row execute function public.request_recipients_guard();

create or replace function public.request_messages_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (to_jsonb(new) - 'author_user_id' - 'author_staff_id') is distinct from (to_jsonb(old) - 'author_user_id' - 'author_staff_id')
     or (new.author_user_id is not null and new.author_user_id is distinct from old.author_user_id)
     or (new.author_staff_id is not null and new.author_staff_id is distinct from old.author_staff_id) then
    raise exception 'a message is kept as it was written (message %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.request_messages_guard() from public, anon, authenticated, service_role;
create trigger request_messages_guard before update on public.request_messages
  for each row execute function public.request_messages_guard();

-- ─── §5 the two settings ─────────────────────────────────────────────────────
-- parents_may_message: whom a parent may start a message to. "all_staff" (the
-- default): any member of staff on Rahat. "child_staff": the child's Class
-- teachers and subject teachers and the Principal kind. The office is always
-- open to parents, and a teacher cannot switch parents off (decision 13).
-- standing_answer_hours: how long a typed answer is reused for the same
-- audience, in whole hours from 0 (never) to 168; 36 by default (decision 8).
-- Widened only: every setting stored before stays valid. Mirrors
-- lib/settings/registry.ts.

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
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, and by 20261110150000 with parents_may_message and standing_answer_hours.';

-- ─── §6 the address book ─────────────────────────────────────────────────────
-- Read live, at the moment of asking, by the date in India. Staff count from
-- the day they join to their last day, with a sign-in; nobody reaches a
-- leaver, another school or a child.

-- The words for what a person was found as: "Class teacher of 3-A",
-- "English teacher". Called only by the functions below.
create or replace function public.request_via_label(s uuid, p_via text, p_section uuid, p_group uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select case p_via
    when 'class_teacher' then (
      select 'Class teacher of ' || public.section_label(cl.name, cl.short_name, sec.name)
        from public.sections sec
        join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
       where sec.id = p_section and sec.school_id = s)
    when 'subject_teacher' then (
      select subj.name || ' teacher'
        from public.teaching_groups g
        join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
       where g.id = p_group and g.school_id = s)
  end;
$$;
revoke execute on function public.request_via_label(uuid, text, uuid, uuid) from public, anon, authenticated, service_role;

-- The school's staff on Rahat today, with their name and the words for what
-- they do: the Section they are Class teacher of, else their designation,
-- else their kind. Called only by the functions below.
create or replace function public.request_staff_today(s uuid)
returns table (staff_id uuid, user_id uuid, staff_role text, name text, label text)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select st.id, st.user_id, st.role,
         coalesce(nullif(btrim(st.full_name), ''), 'A member of staff'),
         coalesce(
           (select 'Class teacher of ' || public.section_label(cl.name, cl.short_name, sec.name)
              from public.responsibility_assignments ra
              join public.sections sec on sec.id = ra.section_id and sec.school_id = ra.school_id
              join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
              join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
             where ra.school_id = s and ra.staff_id = st.id and ra.code = 'class_teacher'
               and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
             order by cl.sort_order, sec.name
             limit 1),
           des.name,
           k.name,
           initcap(st.role))
  from public.staff st
  cross join today
  left join public.staff_designations des on des.id = st.designation_id and des.school_id = st.school_id
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.school_id = s and st.user_id is not null
    and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
    and (st.joined_on is null or st.joined_on <= today.d)
    and (st.left_on is null or st.left_on >= today.d);
$$;
revoke execute on function public.request_staff_today(uuid) from public, anon, authenticated, service_role;

-- The office today: staff on Rahat who admit children (pupils.admit by their
-- kind or an ability given to them, and not taken away for the whole
-- school), the rule has_ability() keeps for that code. Called only by the
-- functions below.
create or replace function public.request_office_today(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select t.staff_id
  from public.request_staff_today(s) t
  join public.staff st on st.id = t.staff_id and st.school_id = s
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  cross join today
  where not exists (
      select 1 from public.staff_abilities a
       where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit'
         and not a.given and a.scope = 'school'
         and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
    )
    and (
      'pupils.admit' = any(coalesce(k.codes, '{}'))
      or exists (
        select 1 from public.staff_abilities a
         where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit' and a.given
           and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
      )
    );
$$;
revoke execute on function public.request_office_today(uuid) from public, anon, authenticated, service_role;

-- A child's Class teachers (and co-Class teachers) and subject teachers today,
-- on Rahat: one row per person, a Class teacher's row first. Called only by
-- the functions below.
create or replace function public.request_child_staff(s uuid, p_student uuid)
returns table (staff_id uuid, via text, via_section_id uuid, via_teaching_group_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  place as (
    select e.section_id
    from public.enrollments e
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    cross join today
    where e.school_id = s and e.student_id = p_student
      and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  ),
  held as (
    select ra.staff_id, 'class_teacher'::text as via, place.section_id as via_section_id,
           null::uuid as via_teaching_group_id,
           case ra.code when 'class_teacher' then public.request_via_label(s, 'class_teacher', place.section_id, null)
                else 'Co-' || public.request_via_label(s, 'class_teacher', place.section_id, null) end as label,
           1 as sort_order
    from public.responsibility_assignments ra
    join place on place.section_id = ra.section_id
    cross join today
    where ra.school_id = s and ra.code in ('class_teacher', 'co_class_teacher')
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
    union all
    select ta.staff_id, 'subject_teacher', null, se.teaching_group_id,
           public.request_via_label(s, 'subject_teacher', null, se.teaching_group_id), 2
    from public.subject_enrollments se
    join public.teaching_assignments ta on ta.teaching_group_id = se.teaching_group_id and ta.school_id = se.school_id
    cross join today
    where se.school_id = s and se.student_id = p_student and se.status = 'active'
      and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
  )
  select distinct on (f.staff_id) f.staff_id, f.via, f.via_section_id, f.via_teaching_group_id, f.label, f.sort_order
  from held f
  where f.staff_id in (select t.staff_id from public.request_staff_today(s) t)
  order by f.staff_id, f.sort_order, f.label;
$$;
revoke execute on function public.request_child_staff(uuid, uuid) from public, anon, authenticated, service_role;

-- Whether a child has a parent on Rahat: a confirmed link with a sign-in,
-- not denied. Called only by the functions below.
create or replace function public.request_family_on_rahat(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.school_id = s and sg.student_id = p_student
      and g.user_id is not null
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;
revoke execute on function public.request_family_on_rahat(uuid, uuid) from public, anon, authenticated, service_role;

-- Who the signed-in person may write to in one school, with the words the
-- picker shows and its order (decisions 4 and 13, and the build brief's
-- picker).
--   p_side 'parent', about one of their children: the child's Class teachers
--     and subject teachers, the office, the Principal kind, then every other
--     member of staff unless the admin chose "child_staff".
--   p_side 'staff': the office and every colleague on Rahat; with a child
--     within their reach for the details, the child's teachers first; and the
--     child's family, when the child is within their reach for notices (the
--     reach of a notice to one child's parents) and a parent is on Rahat.
-- Nobody is offered themselves.
create or replace function public.request_people(s uuid, p_side text, p_student uuid default null)
returns table (
  kind text, staff_id uuid, student_id uuid, name text, label text, via text,
  via_section_id uuid, via_teaching_group_id uuid, sort_order integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid;
  v_all_staff boolean;
  v_child boolean;
begin
  if p_side = 'parent' then
    if p_student is null or not public.is_guardian_of(s, p_student)
       or not exists (
         select 1 from public.students stu where stu.id = p_student and stu.school_id = s and stu.archived_at is null
       ) then
      return;
    end if;
    v_all_staff := coalesce(
      (select ss.value from public.school_settings ss where ss.school_id = s and ss.key = 'parents_may_message'),
      '"all_staff"'::jsonb
    ) = '"all_staff"'::jsonb;
    return query
      with people as (
        select cs.staff_id, cs.via, cs.via_section_id, cs.via_teaching_group_id, cs.label, cs.sort_order
          from public.request_child_staff(s, p_student) cs
        union all
        select t.staff_id, 'person'::text, null::uuid, null::uuid, t.label,
               case when t.staff_role = 'principal' then 4 else 5 end
          from public.request_staff_today(s) t
         where t.staff_role = 'principal' or v_all_staff
      ),
      firsts as (
        select distinct on (p.staff_id) p.* from people p order by p.staff_id, p.sort_order
      )
      select 'staff'::text, f.staff_id, null::uuid, t.name, f.label, f.via, f.via_section_id,
             f.via_teaching_group_id, f.sort_order
        from firsts f
        join public.request_staff_today(s) t on t.staff_id = f.staff_id
       where t.user_id is distinct from (select auth.uid())
      union all
      select 'office'::text, null::uuid, null::uuid, 'The office'::text, null::text, 'office'::text,
             null::uuid, null::uuid, 3
       where exists (select 1 from public.request_office_today(s))
      order by 9, 4;
  elsif p_side = 'staff' then
    v_me := public.my_staff_id(s);
    if v_me is null or not public.is_school_staff(s) then
      return;
    end if;
    v_child := p_student is not null and p_student in (select public.children_in_scope('pupils.details'));
    return query
      with people as (
        select cs.staff_id, cs.via, cs.via_section_id, cs.via_teaching_group_id, cs.label, cs.sort_order
          from public.request_child_staff(s, p_student) cs
         where v_child
        union all
        select t.staff_id, 'person'::text, null::uuid, null::uuid, t.label, 4
          from public.request_staff_today(s) t
      ),
      firsts as (
        select distinct on (p.staff_id) p.* from people p order by p.staff_id, p.sort_order
      )
      select 'staff'::text, f.staff_id, null::uuid, t.name, f.label, f.via, f.via_section_id,
             f.via_teaching_group_id, f.sort_order
        from firsts f
        join public.request_staff_today(s) t on t.staff_id = f.staff_id
       where f.staff_id <> v_me
      union all
      select 'office'::text, null::uuid, null::uuid, 'The office'::text, null::text, 'office'::text,
             null::uuid, null::uuid, 3
       where exists (select 1 from public.request_office_today(s))
      union all
      select 'family'::text, null::uuid, stu.id, stu.full_name || '''s parents', null::text, 'family'::text,
             null::uuid, null::uuid, 0
        from public.students stu
       where p_student is not null and stu.id = p_student and stu.school_id = s and stu.archived_at is null
         and p_student in (select public.children_in_scope('notices.send'))
         and public.request_family_on_rahat(s, p_student)
      order by 9, 4;
  end if;
end;
$$;
revoke execute on function public.request_people(uuid, text, uuid) from public, anon;
grant execute on function public.request_people(uuid, text, uuid) to authenticated;
comment on function public.request_people(uuid, text, uuid) is
  'Who the signed-in person may write to in a school, in the picker''s order. A parent, about one of their children: the child''s Class teachers and subject teachers, the office, the Principal kind, then every other member of staff unless the admin chose "child_staff" (parents_may_message). Staff: the office and every colleague on Rahat (the child''s teachers first, for a child within their reach), and the child''s family when the child is within their reach for notices and a parent is on Rahat. Nobody is offered themselves, a leaver or a child.';

-- ─── §7 reading ──────────────────────────────────────────────────────────────

-- The requests the signed-in person is a side of today: as their asker (the
-- member of staff, while still on the school's staff; or any confirmed parent
-- of the asking family), or as the current recipient (that member of staff;
-- anyone in the office, for the office's; any confirmed parent of the
-- family). The admin and the principal read no one else's.
create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id from public.staff st
    where st.user_id = (select auth.uid())
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kids as (
    select sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ),
  office as (
    select me.school_id from me where me.id in (select public.request_office_today(me.school_id))
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me))
          or (rr.kind = 'office' and rr.school_id in (select office.school_id from office))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)));
$$;
revoke execute on function public.requests_i_see() from public, anon;
grant execute on function public.requests_i_see() to authenticated;
comment on function public.requests_i_see() is
  'The requests the signed-in person is a side of today: their own as asker (staff until their last day; any confirmed parent of an asking family), and those whose current recipient is them, their office (pupils.admit today) or their family. The admin and the principal see no one else''s (decision 9).';

-- Which side of one request the signed-in person is on today: 'asker',
-- 'recipient', or nothing. The asking side wins for someone on both. Called
-- only by the functions below.
create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id)) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
              or (rr.kind = 'office' and public.my_staff_id(r.school_id) in (select public.request_office_today(r.school_id)))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;
revoke execute on function public.request_side_of_me(uuid) from public, anon, authenticated, service_role;

-- The name a person writes under on one side: their staff name, or, for a
-- family, their own name as the school records the parent. Called only by
-- the functions below.
create or replace function public.request_writer_name(s uuid, p_as text, p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_as
    when 'staff' then (
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
        from public.staff st where st.id = public.my_staff_id(s))
    when 'family' then (
      select coalesce(nullif(btrim(g.full_name), ''), 'A parent')
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
       where g.user_id = (select auth.uid()) and sg.school_id = s and sg.student_id = p_student
         and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
         and not (sg.denied_at is not null and sg.denied_by = g.user_id)
       order by sg.created_at
       limit 1)
  end;
$$;
revoke execute on function public.request_writer_name(uuid, text, uuid) from public, anon, authenticated, service_role;

-- Read: the two sides, through requests_i_see(). Nobody writes directly; the
-- functions below do. Rahat's server reads them for the clock and the
-- counters.
revoke all on public.requests from anon, authenticated, service_role;
revoke all on public.request_recipients from anon, authenticated, service_role;
revoke all on public.request_messages from anon, authenticated, service_role;
revoke all on public.request_standing_answers from anon, authenticated, service_role;
grant select on public.requests to authenticated, service_role;
grant select on public.request_recipients to authenticated, service_role;
grant select on public.request_messages to authenticated, service_role;
grant select on public.request_standing_answers to authenticated, service_role;
grant insert on public.request_standing_answers to service_role;
grant update (reuse_count, not_what_asked_count) on public.request_standing_answers to service_role;

create policy requests_two_sides_read on public.requests for select
  to authenticated
  using (id in (select public.requests_i_see()));

create policy request_recipients_two_sides_read on public.request_recipients for select
  to authenticated
  using (request_id in (select public.requests_i_see()));

create policy request_messages_two_sides_read on public.request_messages for select
  to authenticated
  using (request_id in (select public.requests_i_see()));

-- A standing answer's author reads their own, while on the school's staff.
create policy request_standing_answers_author_read on public.request_standing_answers for select
  to authenticated
  using (author_staff_id = public.my_staff_id(school_id) and public.is_school_staff(school_id));

-- ─── §8 send_request() ───────────────────────────────────────────────────────

create or replace function public.send_request(
  p_school_id uuid,
  p_request_key uuid,
  p_side text,
  p_to_kind text,
  p_to_staff_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_about_student_id uuid default null,
  p_about_section_id uuid default null,
  p_about_on date default null,
  p_needed_by date default null,
  p_closes_by text default null,
  p_drafted boolean default false
) returns table (request_id uuid, recipient_name text, recipient_label text)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_name text;
  v_existing public.requests%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_to record;
  v_id uuid := gen_random_uuid();
begin
  -- The asking side: a member of staff of this school today, or a confirmed
  -- parent of the child the request is about.
  if p_side = 'staff' then
    v_me := public.my_staff_id(p_school_id);
    if v_me is null or not public.is_school_staff(p_school_id) then
      raise exception 'only the school''s staff ask as staff'
        using errcode = 'insufficient_privilege', hint = 'request_not_staff';
    end if;
    v_name := public.request_writer_name(p_school_id, 'staff', null);
  elsif p_side = 'parent' then
    if p_about_student_id is null
       or not exists (
         select 1 from public.students stu
          where stu.id = p_about_student_id and stu.school_id = p_school_id and stu.archived_at is null
       ) then
      v_name := null;
    else
      v_name := public.request_writer_name(p_school_id, 'family', p_about_student_id);
    end if;
    if v_name is null then
      raise exception 'only a child''s parent asks about the child'
        using errcode = 'insufficient_privilege', hint = 'request_not_parent';
    end if;
  else
    raise exception 'no such side' using errcode = 'check_violation', hint = 'request_side';
  end if;

  -- A second press of the same Send finds the request the first one made.
  -- Two presses at once wait their turn on the key, so the second looks only
  -- once the first has finished, and finds its request rather than failing
  -- on the unique key.
  if p_request_key is null then
    raise exception 'a request needs the form''s key' using errcode = 'check_violation', hint = 'request_key_taken';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('request:' || p_school_id::text || ':' || p_request_key::text, 0));
  select r.* into v_existing from public.requests r
   where r.school_id = p_school_id and r.request_key = p_request_key;
  if found then
    if v_existing.sent_by is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another request' using errcode = 'check_violation', hint = 'request_key_taken';
    end if;
    return query
      select v_existing.id, rr.name, rr.label from public.request_recipients rr
       where rr.request_id = v_existing.id and rr.school_id = v_existing.school_id
       order by rr.reached_at, rr.id
       limit 1;
    return;
  end if;

  -- The words and the dates.
  if p_kind is null or p_kind not in ('question', 'task') or (p_kind = 'task' and p_side <> 'staff') then
    raise exception 'a request is a question, or something to do asked by staff'
      using errcode = 'check_violation', hint = 'request_kind';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a request needs a title of up to 120 characters' using errcode = 'check_violation', hint = 'request_title';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  if p_needed_by is not null and p_needed_by < v_today then
    raise exception 'needed by cannot be before today' using errcode = 'check_violation', hint = 'request_needed_by';
  end if;

  -- What it is about, within the asker's reach. A parent writes about their
  -- own child, nothing else. A member of staff writes to a child's family
  -- within their reach for notices, as request_people() offers it, and to a
  -- colleague or the office about a child within their reach for the details.
  if p_side = 'parent' and p_about_section_id is not null then
    raise exception 'a parent writes about their own child' using errcode = 'check_violation', hint = 'request_about';
  end if;
  if p_side = 'staff' and p_about_student_id is not null
     and not (p_about_student_id in (
       select public.children_in_scope(case when p_to_kind = 'family' then 'notices.send' else 'pupils.details' end)
     )) then
    raise exception 'that child is not within your reach' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;
  if p_about_section_id is not null
     and not exists (select 1 from public.sections sec where sec.id = p_about_section_id and sec.school_id = p_school_id) then
    raise exception 'that Section is not the school''s' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;
  if p_closes_by is not null
     and (p_closes_by <> 'register' or p_kind <> 'task' or p_about_section_id is null or p_about_on is null) then
    raise exception 'only something to do about one Section''s register on one day closes by the register'
      using errcode = 'check_violation', hint = 'request_closes_by';
  end if;

  -- Who it goes to: someone the address book offers the asker.
  if p_to_kind is null or p_to_kind not in ('staff', 'office', 'family')
     or (p_to_kind = 'staff') <> (p_to_staff_id is not null) then
    raise exception 'a request goes to a member of staff, the office or a family'
      using errcode = 'check_violation', hint = 'request_to';
  end if;
  if p_to_kind = 'staff' and p_to_staff_id = v_me then
    raise exception 'a request goes to someone else' using errcode = 'check_violation', hint = 'request_to_self';
  end if;
  select p.* into v_to
    from public.request_people(p_school_id, p_side, p_about_student_id) p
   where p.kind = p_to_kind
     and (p_to_kind <> 'staff' or p.staff_id = p_to_staff_id)
     and (p_to_kind <> 'family' or p.student_id = p_about_student_id)
   order by p.sort_order
   limit 1;
  if not found then
    if p_to_kind = 'office'
       or (p_to_kind = 'family' and p_side = 'staff' and p_about_student_id is not null
           and p_about_student_id in (select public.children_in_scope('notices.send'))) then
      raise exception 'nobody is there to answer it today' using errcode = 'check_violation', hint = 'request_nobody';
    end if;
    raise exception 'that person is not someone you may write to'
      using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;

  insert into public.requests (
    id, school_id, request_key, asker_kind, asker_staff_id, asker_student_id, sent_by, asker_name,
    kind, title, about_student_id, about_section_id, about_on, closes_by, needed_by, sent_on, expires_on
  ) values (
    v_id, p_school_id, p_request_key,
    case when p_side = 'staff' then 'staff' else 'family' end,
    v_me,
    case when p_side = 'parent' then p_about_student_id end,
    (select auth.uid()), v_name,
    p_kind, v_title, p_about_student_id, p_about_section_id, p_about_on, p_closes_by, p_needed_by,
    v_today, greatest(v_today + 7, coalesce(p_needed_by, v_today))
  );

  insert into public.request_recipients (
    request_id, school_id, kind, staff_id, student_id, via, via_section_id, via_teaching_group_id, name, label
  ) values (
    v_id, p_school_id, v_to.kind, v_to.staff_id, v_to.student_id, v_to.via, v_to.via_section_id,
    v_to.via_teaching_group_id, v_to.name, v_to.label
  );

  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, drafted, message_key
  ) values (
    v_id, p_school_id, 'asker', (select auth.uid()), v_me, v_name, v_body, coalesce(p_drafted, false), p_request_key
  );

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_me, 'request', v_id, 'request.sent',
          jsonb_build_object('to', v_to.kind, 'via', v_to.via, 'kind', p_kind, 'drafted', coalesce(p_drafted, false)));

  return query select v_id, v_to.name, v_to.label;
end;
$$;
revoke execute on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean) from public, anon;
grant execute on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean) to authenticated;
comment on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean) is
  'Sends a request as the signed-in person, on the staff side or as a parent about their own child: checks what it is about is within their reach and that the address book offers them its recipient (request_people), and records the request, who it reached and the first message. The same key sends once. Returns the request and the recipient''s name and words.';

-- ─── §9 after sending ────────────────────────────────────────────────────────

-- Either side writes on an open request. The first answer from the office
-- takes it for the clerk who wrote, if nobody had. Each message moves the
-- day it expires to seven days on, or to the needed-by day if later.
create or replace function public.reply_to_request(
  p_request_id uuid, p_message_key uuid, p_body text, p_choice text default null, p_drafted boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_side text := public.request_side_of_me(p_request_id);
  v_as text;
  v_me uuid;
  v_name text;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_author uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or v_side is null then
    raise exception 'you are not a side of that request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if p_message_key is null then
    raise exception 'a message needs the screen''s key' using errcode = 'check_violation', hint = 'request_key_taken';
  end if;
  -- Two presses at once wait their turn on the key, as send_request()'s do.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('request_message:' || p_request_id::text || ':' || p_message_key::text, 0));
  select m.id, m.author_user_id into v_id, v_author from public.request_messages m
   where m.request_id = p_request_id and m.message_key = p_message_key;
  if found then
    if v_author is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another message' using errcode = 'check_violation', hint = 'request_key_taken';
    end if;
    return v_id;
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  if p_choice is not null and p_choice !~ '^[a-z][a-z_]{0,39}$' then
    raise exception 'no such button' using errcode = 'check_violation', hint = 'request_choice';
  end if;

  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  v_as := case when v_side = 'asker' then v_req.asker_kind when v_rr.kind = 'family' then 'family' else 'staff' end;
  if v_as = 'staff' then
    v_me := public.my_staff_id(v_req.school_id);
    v_name := public.request_writer_name(v_req.school_id, 'staff', null);
  else
    v_name := public.request_writer_name(v_req.school_id, 'family',
                case when v_side = 'asker' then v_req.asker_student_id else v_rr.student_id end);
  end if;

  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, choice, drafted, message_key
  ) values (
    p_request_id, v_req.school_id, v_side, (select auth.uid()), v_me, v_name, v_body, p_choice,
    coalesce(p_drafted, false), p_message_key
  ) returning id into v_id;

  update public.requests
     set last_message_at = now(), last_message_side = v_side,
         expires_on = greatest(v_today + 7, coalesce(needed_by, v_today))
   where id = p_request_id;

  if v_side = 'recipient' then
    update public.request_recipients rr
       set first_reply_at = coalesce(rr.first_reply_at, now()),
           claimed_by = case when rr.kind = 'office' and rr.claimed_by is null then v_me else rr.claimed_by end,
           claimed_at = case when rr.kind = 'office' and rr.claimed_by is null then now() else rr.claimed_at end
     where rr.id = v_rr.id;
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.replied',
          jsonb_build_object('side', v_side, 'drafted', coalesce(p_drafted, false)));

  return v_id;
end;
$$;
revoke execute on function public.reply_to_request(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.reply_to_request(uuid, uuid, text, text, boolean) to authenticated;
comment on function public.reply_to_request(uuid, uuid, text, text, boolean) is
  'The signed-in person writes on an open request they are a side of: the asker (or any parent of an asking family), or the current recipient (that member of staff, anyone in the office, any parent of the family). The same key writes once. Moves its expiry to seven days on, or the needed-by day if later.';

-- "I'll do it", on something to do: the current recipient takes it on. It
-- stays open until it is done, or the record closes it.
create or replace function public.accept_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or public.request_side_of_me(p_request_id) is distinct from 'recipient' then
    raise exception 'only its recipient takes a request on' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if v_req.kind <> 'task' then
    raise exception 'only something to do is taken on' using errcode = 'check_violation', hint = 'request_not_task';
  end if;
  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  if v_rr.accepted_at is not null then
    raise exception 'that request is already taken on' using errcode = 'check_violation', hint = 'request_accepted';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  update public.request_recipients rr
     set accepted_at = now(), accepted_by = (select auth.uid()),
         first_reply_at = coalesce(rr.first_reply_at, now()),
         claimed_by = case when rr.kind = 'office' and rr.claimed_by is null then v_me else rr.claimed_by end,
         claimed_at = case when rr.kind = 'office' and rr.claimed_by is null then now() else rr.claimed_at end
   where rr.id = v_rr.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.accepted', '{}'::jsonb);
end;
$$;
revoke execute on function public.accept_request(uuid) from public, anon;
grant execute on function public.accept_request(uuid) to authenticated;
comment on function public.accept_request(uuid) is
  '"I''ll do it": the current recipient of an open request to do something takes it on, once.';

-- The recipient declines, with one of the short reasons (and their own words
-- for "Other"). The request closes; the asker sees the reason.
create or replace function public.decline_request(p_request_id uuid, p_reason text, p_words text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_words text := nullif(btrim(coalesce(p_words, '')), '');
  v_me uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or public.request_side_of_me(p_request_id) is distinct from 'recipient' then
    raise exception 'only its recipient declines a request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if p_reason is null or p_reason not in ('not_mine', 'ask_office', 'later_this_week', 'cant_today', 'other')
     or (p_reason = 'other' and v_words is null)
     or char_length(coalesce(v_words, '')) > 500 then
    raise exception 'a decline needs one of the reasons, and words for Other (up to 500 characters)'
      using errcode = 'check_violation', hint = 'request_decline_reason';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  update public.requests
     set state = 'declined', closed_at = now(), closed_by = (select auth.uid()), closed_side = 'recipient',
         decline_reason = p_reason, decline_words = v_words
   where id = p_request_id;
  update public.request_recipients rr
     set first_reply_at = coalesce(rr.first_reply_at, now())
   where rr.request_id = p_request_id and rr.current;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.declined', jsonb_build_object('reason', p_reason));
end;
$$;
revoke execute on function public.decline_request(uuid, text, text) from public, anon;
grant execute on function public.decline_request(uuid, text, text) to authenticated;
comment on function public.decline_request(uuid, text, text) is
  'The current recipient declines an open request with a short reason (not_mine, ask_office, later_this_week, cant_today, or other with their own words), which closes it.';

-- Either side marks an open request done.
create or replace function public.mark_request_done(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_side text := public.request_side_of_me(p_request_id);
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or v_side is null then
    raise exception 'you are not a side of that request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  update public.requests
     set state = 'done', closed_at = now(), closed_by = (select auth.uid()), closed_side = v_side
   where id = p_request_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, public.my_staff_id(v_req.school_id), 'request', p_request_id, 'request.done',
          jsonb_build_object('side', v_side));
end;
$$;
revoke execute on function public.mark_request_done(uuid) from public, anon;
grant execute on function public.mark_request_done(uuid) to authenticated;
comment on function public.mark_request_done(uuid) is
  'Either side of an open request marks it done, which closes it (decision 21).';

-- The asking side takes an open request back. Its words stay, kept for good.
create or replace function public.withdraw_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or public.request_side_of_me(p_request_id) is distinct from 'asker' then
    raise exception 'only its asker withdraws a request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  update public.requests
     set state = 'withdrawn', closed_at = now(), closed_by = (select auth.uid()), closed_side = 'asker'
   where id = p_request_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, public.my_staff_id(v_req.school_id), 'request', p_request_id, 'request.withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_request(uuid) from public, anon;
grant execute on function public.withdraw_request(uuid) to authenticated;
comment on function public.withdraw_request(uuid) is
  'The asking side withdraws an open request, which closes it. Its words are kept.';

-- The office: opening a request to the office takes it, if nobody has; a
-- second clerk is told who has it, and is not locked out. Returns who has it
-- and whether that is the signed-in clerk. A closed request is not taken.
create or replace function public.claim_request(p_request_id uuid)
returns table (claimed_by_name text, mine boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
  v_n integer;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if found then
    select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  end if;
  if v_req.id is null or v_rr.kind is distinct from 'office' then
    raise exception 'that request is not the office''s' using errcode = 'check_violation', hint = 'request_not_office';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  if v_me is null or not (v_me in (select public.request_office_today(v_req.school_id))) then
    raise exception 'only the office takes the office''s requests' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state = 'open' and v_rr.claimed_by is null then
    update public.request_recipients rr set claimed_by = v_me, claimed_at = now()
     where rr.id = v_rr.id and rr.claimed_by is null;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_req.school_id, v_me, 'request', p_request_id, 'request.claimed', '{}'::jsonb);
    end if;
  end if;
  return query
    select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff'), rr.claimed_by = v_me
      from public.request_recipients rr
      left join public.staff st on st.id = rr.claimed_by and st.school_id = rr.school_id
     where rr.id = v_rr.id and rr.claimed_by is not null;
end;
$$;
revoke execute on function public.claim_request(uuid) from public, anon;
grant execute on function public.claim_request(uuid) to authenticated;
comment on function public.claim_request(uuid) is
  'A clerk of the office opens one of the office''s requests: if it is open and nobody has it, it becomes theirs. Returns who has it and whether that is them (no row when nobody does); a second clerk is warned, never locked out.';

-- ─── §10 the clock's upkeep ──────────────────────────────────────────────────

create or replace function public.requests_upkeep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_closed integer;
  v_expired integer;
  v_moved integer := 0;
  v_freed integer;
  v_r record;
  v_present boolean;
  v_holds boolean;
  v_new uuid;
  v_reason text;
  v_office boolean;
  v_name text;
  v_label text;
begin
  -- A cover request closes as done once that Section's register for that
  -- day has every child placed in it marked.
  with done as (
    update public.requests r
       set state = 'done', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.closes_by = 'register'
       and r.about_section_id is not null and r.about_on <= v_today
       and exists (
         select 1 from public.enrollments e
         join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
          where e.school_id = r.school_id and e.section_id = r.about_section_id
            and e.valid_from <= r.about_on and (e.valid_to is null or e.valid_to >= r.about_on)
       )
       and not exists (
         select 1 from public.enrollments e
         join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
          where e.school_id = r.school_id and e.section_id = r.about_section_id
            and e.valid_from <= r.about_on and (e.valid_to is null or e.valid_to >= r.about_on)
            and not exists (
              select 1 from public.attendance a
               where a.school_id = e.school_id and a.student_id = e.student_id and a.day = r.about_on
            )
       )
    returning r.id, r.school_id
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select d.id, d.school_id, 'rahat', 'The register for that day was taken, so Rahat closed this.', 'closed_by_record'
      from done d
    returning request_id, school_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select s.school_id, null, 'request', s.request_id, 'request.closed_by_record', '{}'::jsonb from said s;
  get diagnostics v_closed = row_count;

  -- Nothing written for seven days, and past its needed-by day: it expires.
  with gone as (
    update public.requests r
       set state = 'expired', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.expires_on < v_today
    returning r.id, r.school_id
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select g.id, g.school_id, 'rahat', 'Nothing more was written in time, so Rahat closed this.', 'expired'
      from gone g
    returning request_id, school_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select s.school_id, null, 'request', s.request_id, 'request.expired', '{}'::jsonb from said s;
  get diagnostics v_expired = row_count;

  -- An open request to a member of staff moves on: one to a Section's Class
  -- teacher to the new Class teacher on the handover date; one to a teaching
  -- group's teacher to its new teacher; and one to someone who has left, when
  -- nobody took their post, to the office. The asker is told by Rahat's line.
  for v_r in
    select r.id, r.school_id, r.asker_staff_id, rr.id as rr_id, rr.staff_id, rr.via,
           rr.via_section_id, rr.via_teaching_group_id
      from public.requests r
      join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
     where r.state = 'open' and rr.kind = 'staff'
     order by r.sent_at
  loop
    v_present := v_r.staff_id is not null and exists (
      select 1 from public.staff st
       where st.id = v_r.staff_id and st.school_id = v_r.school_id and st.user_id is not null
         and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
         and (st.left_on is null or st.left_on >= v_today)
    );
    v_new := null;
    v_office := false;

    if v_r.via = 'class_teacher' and v_r.via_section_id is not null then
      v_holds := v_present and exists (
        select 1 from public.responsibility_assignments ra
         where ra.school_id = v_r.school_id and ra.staff_id = v_r.staff_id and ra.section_id = v_r.via_section_id
           and ra.code in ('class_teacher', 'co_class_teacher')
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
      );
      if not v_holds then
        select ra.staff_id into v_new
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where ra.school_id = v_r.school_id and ra.section_id = v_r.via_section_id and ra.code = 'class_teacher'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ra.staff_id is distinct from v_r.staff_id
           and ra.staff_id is distinct from v_r.asker_staff_id
         order by ra.valid_from desc
         limit 1;
      end if;
    elsif v_r.via = 'subject_teacher' and v_r.via_teaching_group_id is not null then
      v_holds := v_present and exists (
        select 1 from public.teaching_assignments ta
         where ta.school_id = v_r.school_id and ta.staff_id = v_r.staff_id
           and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
      );
      if not v_holds then
        select ta.staff_id into v_new
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
         where ta.school_id = v_r.school_id and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id is distinct from v_r.staff_id
           and ta.staff_id is distinct from v_r.asker_staff_id
         order by ta.valid_from desc
         limit 1;
      end if;
    else
      v_holds := v_present;
    end if;

    if v_holds then
      continue;
    end if;
    if v_new is null then
      if v_present then
        continue;
      end if;
      v_office := true;
    end if;
    v_reason := case when v_present then 'handover' else 'left' end;

    update public.request_recipients set current = false, moved_at = now(), moved_reason = v_reason
     where id = v_r.rr_id;
    if v_office then
      v_name := 'The office';
      v_label := null;
      insert into public.request_recipients (request_id, school_id, kind, via, name)
      values (v_r.id, v_r.school_id, 'office', 'office', v_name);
    else
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_name
        from public.staff st where st.id = v_new and st.school_id = v_r.school_id;
      v_label := public.request_via_label(v_r.school_id, v_r.via, v_r.via_section_id, v_r.via_teaching_group_id);
      insert into public.request_recipients (
        request_id, school_id, kind, staff_id, via, via_section_id, via_teaching_group_id, name, label
      ) values (
        v_r.id, v_r.school_id, 'staff', v_new, v_r.via, v_r.via_section_id, v_r.via_teaching_group_id, v_name, v_label
      );
    end if;
    insert into public.request_messages (request_id, school_id, side, body, line)
    values (v_r.id, v_r.school_id, 'rahat', 'Rahat moved this to ' || v_name || coalesce(', ' || v_label, '') || '.', 'moved');
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_r.school_id, null, 'request', v_r.id, 'request.moved',
            jsonb_build_object('reason', v_reason, 'to', case when v_office then 'office' else 'staff' end));
    v_moved := v_moved + 1;
  end loop;

  -- An office request taken by a clerk who has since left is nobody's again.
  update public.request_recipients rr
     set claimed_by = null, claimed_at = null
   where rr.current and rr.kind = 'office' and rr.claimed_by is not null
     and exists (
       select 1 from public.requests r where r.id = rr.request_id and r.state = 'open'
     )
     and not exists (
       select 1 from public.staff st
        where st.id = rr.claimed_by and st.school_id = rr.school_id
          and (st.left_on is null or st.left_on >= v_today)
     );
  get diagnostics v_freed = row_count;

  return jsonb_build_object('closed_by_record', v_closed, 'expired', v_expired, 'moved', v_moved, 'freed', v_freed);
end;
$$;
revoke execute on function public.requests_upkeep() from public, anon, authenticated;
grant execute on function public.requests_upkeep() to service_role;
comment on function public.requests_upkeep() is
  'For Rahat''s clock only: closes a cover request once its register is taken; expires a request seven days after its last message, or after its needed-by day if later; moves an open request on from a Class teacher who handed over, a group''s teacher who no longer teaches it, or a leaver (to the office, when nobody took their post), telling the asker in Rahat''s own line; frees an office request a leaver had taken. Answers counts only.';

reset lock_timeout;
