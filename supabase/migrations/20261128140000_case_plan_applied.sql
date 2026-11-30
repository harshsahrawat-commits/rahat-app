-- Capability 6, A12, part 1: the records that applying a school's week-two
-- plan needs (docs/adapting-plan.md, section 5.5; the plan's database
-- change 4).
--
-- After the heads' go-ahead, the plan goes into the school as one batch, with
-- each record's state before and after kept, so the whole plan can be put
-- back as one step; then code counts whether the school's Rahat matches the
-- school's own lists. The findings the heads accepted become the school's
-- rulebook, which the admin reads and corrects in ordinary words and the
-- Rahat bar reads from; the procedures Rahat wrote down become school
-- skills. Applying itself is code in the next part, which writes through
-- these:
--
--   §1 case_applications: each time a plan version was applied, with the
--      count made after it and, once it was put back, when and by whom. One
--      version applied at a time, only one with the heads' go-ahead, and the
--      go-ahead cannot be taken back while it stands applied.
--      case_applied_changes: each record the batch added or changed, in
--      order, with a line for the Rahat team and the record as it was before
--      and after; on put back, whether it was put back or left because it
--      changed since. Both are case tables like A1's: no grants, read by the
--      Rahat team through case_rows(), written only by the applying.
--   §2 school_rulebook: the school's own rulebook, one line a row, with no
--      names and no trace of who said what: read by the school's staff (the
--      admin also reads the lines taken out), corrected or taken out only by
--      the admin, the line as applied kept beside any correction.
--   §3 rahat_skills.origin takes 'onboarding', for a school skill made from
--      the plan.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new case tables nobody reads
-- yet, a new school table nothing reads yet, one more value a skill's origin
-- may take (the skills screens read any origin other than 'pattern' as
-- 'asked'), one more table name case_rows() takes, and a guard that changes
-- nothing until a plan has been applied. Its reverse is in
-- supabase/reverse/.

set lock_timeout = '10s';

-- ─── §1 the record of applying a plan ───────────────────────────────────────

create table public.case_applications (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- The version applied: the one carrying the heads' go-ahead.
  plan_id uuid not null,
  -- What code counted once the batch was in: the Sections, staff and
  -- children in Rahat against the school's own lists, every Section's Class
  -- teacher, and Finance switched on with someone in it who can sign in
  -- (decision 19). Filled once, when the batch is in, and kept as the
  -- applying made it.
  counted jsonb,
  -- Put back as one step: when, and by whom on the Rahat team.
  put_back_at timestamptz,
  put_back_by uuid references auth.users(id) on delete set null,
  -- When the plan was applied, and by whom.
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (plan_id, case_id) references public.case_plans (id, case_id),
  constraint case_applications_counted_check check (counted is null or (jsonb_typeof(counted) = 'object' and octet_length(counted::text) <= 65536))
);
comment on table public.case_applications is
  'Each time a version of a school''s week-two plan was applied to the school, after the heads'' go-ahead (docs/adapting-plan.md, section 5.5): the version, the count code made once the batch was in, and when it was put back as one step. At most one application of a case stands at a time, only of the version carrying the go-ahead, and that go-ahead cannot be taken back while it stands. Read by the Rahat team through case_rows(); written only by the applying.';
alter table public.case_applications enable row level security;
-- One application stands at a time: a plan put back may be applied again.
create unique index case_applications_in_force_uq on public.case_applications (case_id) where put_back_at is null;
create index case_applications_case_idx on public.case_applications (case_id, school_id);
create index case_applications_plan_idx on public.case_applications (plan_id);
create trigger case_applications_guard before insert or update on public.case_applications
  for each row execute function public.case_row_guard(
    'fixed:plan_id', 'once:counted', 'once:put_back_at', 'mark:put_back_at:put_back_by'
  );

-- A plan is applied only from the version carrying the heads' go-ahead. The
-- version's row is locked first, so a go-ahead taken back at the same moment
-- waits for this and is then refused by the guard on case_plans below. An
-- application is never born put back, and once put back its count is not
-- filled any more: what was put back stays as it was put back.
create or replace function public.case_application_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.put_back_at is not null then
      raise exception 'a plan is applied before it can be put back'
        using errcode = 'check_violation', hint = 'case_application_put_back';
    end if;
    perform 1 from public.case_plans p
     where p.id = new.plan_id and p.case_id = new.case_id and p.go_ahead_at is not null
       for update;
    if not found then
      raise exception 'a plan is applied only from the version that carries the heads'' go-ahead'
        using errcode = 'check_violation', hint = 'case_plan_no_go_ahead';
    end if;
  elsif old.put_back_at is not null and new.counted is distinct from old.counted then
    raise exception 'a plan put back is not counted again'
      using errcode = 'check_violation', hint = 'case_application_put_back';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_application_check() from public, anon, authenticated, service_role;
comment on function public.case_application_check() is
  'Refuses an application of a plan version that does not carry the heads'' go-ahead (hint case_plan_no_go_ahead), locking the version first; an application born put back, or counted after it was put back (hint case_application_put_back). Fired only by its trigger on case_applications.';
create trigger case_applications_check before insert or update on public.case_applications
  for each row execute function public.case_application_check();

-- The go-ahead stays while the plan stands applied: it is what the batch
-- was applied on. Putting the plan back frees it again.
create or replace function public.case_plan_applied_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.go_ahead_at is not null
     and (new.go_ahead_at is distinct from old.go_ahead_at or new.go_ahead_from is distinct from old.go_ahead_from)
     and exists (select 1 from public.case_applications a where a.plan_id = old.id and a.put_back_at is null) then
    raise exception 'the go-ahead stays while the plan stands applied: put the plan back first'
      using errcode = 'check_violation', hint = 'case_plan_applied';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_plan_applied_guard() from public, anon, authenticated, service_role;
comment on function public.case_plan_applied_guard() is
  'Refuses taking back or changing the heads'' go-ahead on a plan version while an application of it stands (hint case_plan_applied). Fired only by its trigger on case_plans.';
create trigger case_plans_applied_guard before update on public.case_plans
  for each row execute function public.case_plan_applied_guard();

create table public.case_applied_changes (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  application_id uuid not null,
  -- The order the batch wrote it in; put back goes the other way.
  position integer not null,
  -- The school's record: its table and the columns that find the row.
  table_name text not null,
  row_key jsonb not null,
  -- One plain line for the Rahat team: "Added Mrs Sharma to the staff".
  summary text not null,
  -- The row as it was before, null when the batch added it; and as the
  -- batch left it, null when the batch took it out.
  before jsonb,
  after jsonb,
  -- Once the plan was put back: put back, or left as it was because it
  -- changed after the batch wrote it.
  put_back text,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (application_id, position),
  foreign key (application_id, case_id) references public.case_applications (id, case_id) on delete cascade,
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  constraint case_applied_changes_position_check check (position >= 1),
  -- A record of the school's own Rahat, never the case file's or the team's.
  constraint case_applied_changes_table_check check (
    table_name ~ '^[a-z][a-z0-9_]{0,62}$'
    and table_name !~ '^case_'
    and table_name not in ('onboarding_cases', 'rahat_team_members')
  ),
  constraint case_applied_changes_key_check check (
    jsonb_typeof(row_key) = 'object' and row_key <> '{}'::jsonb and octet_length(row_key::text) <= 2048
  ),
  constraint case_applied_changes_summary_check check (summary = btrim(summary) and char_length(summary) between 1 and 500),
  constraint case_applied_changes_rows_check check (
    (before is not null or after is not null)
    and (before is null or (jsonb_typeof(before) = 'object' and octet_length(before::text) <= 262144))
    and (after is null or (jsonb_typeof(after) = 'object' and octet_length(after::text) <= 262144))
  ),
  -- A row of another school's never enters this school's record: a row
  -- that names a school names this one, and the school's own row is only
  -- this school's. A table whose rows name no school (a link between two of
  -- the school's records) is the applying's to keep inside the school.
  constraint case_applied_changes_school_check check (
    (before is null or not before ? 'school_id' or before ->> 'school_id' is not distinct from school_id::text)
    and (after is null or not after ? 'school_id' or after ->> 'school_id' is not distinct from school_id::text)
    and (table_name <> 'schools' or row_key ->> 'id' is not distinct from school_id::text)
  ),
  constraint case_applied_changes_put_back_check check (put_back is null or put_back in ('put_back', 'changed_since'))
);
comment on table public.case_applied_changes is
  'Each record of the school''s Rahat that applying a plan added or changed (docs/adapting-plan.md, section 5.5), in the order it was written: its table and key, a plain line for the Rahat team, and the row as it was before and after, so the plan can be put back as one step; then whether put back did so, or left it because it changed since. Never changes but for that outcome, filled once. Read by the Rahat team through case_rows(); written only by the applying.';
alter table public.case_applied_changes enable row level security;
create index case_applied_changes_case_idx on public.case_applied_changes (case_id, school_id);

-- A change is recorded only into an application that stands: one put back
-- takes no more, so nothing is written that putting back would miss. The
-- application's row is locked first, so a put back at the same moment waits.
create or replace function public.case_applied_change_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.case_applications a
   where a.id = new.application_id and a.case_id = new.case_id and a.put_back_at is null
     for update;
  if not found then
    raise exception 'a change is recorded only into a plan that stands applied'
      using errcode = 'check_violation', hint = 'case_application_put_back';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_applied_change_check() from public, anon, authenticated, service_role;
comment on function public.case_applied_change_check() is
  'Refuses a change recorded into an application that has been put back (hint case_application_put_back), locking the application first. Fired only by its trigger on case_applied_changes.';
create trigger case_applied_changes_check before insert on public.case_applied_changes
  for each row execute function public.case_applied_change_check();
create trigger case_applied_changes_guard before insert or update on public.case_applied_changes
  for each row execute function public.case_row_guard(
    'fixed:application_id', 'fixed:position', 'fixed:table_name', 'fixed:row_key', 'fixed:summary',
    'fixed:before', 'fixed:after', 'once:put_back'
  );

-- Nobody holds a right on either table, as on every case table.
revoke all on public.case_applications, public.case_applied_changes from anon, authenticated, service_role;

-- The team reads both; nothing on a screen adds to them or changes them.
create or replace function public.case_table_takes(p_table text, p_what text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_what
    when 'read' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies', 'case_proposals',
      'case_files', 'case_readings', 'case_findings', 'case_contradictions', 'case_contradiction_findings',
      'case_question_findings', 'case_plans', 'case_emails', 'case_email_questions',
      'case_applications', 'case_applied_changes'
    ])
    when 'add' then p_table = any (array[
      'onboarding_cases', 'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies',
      'case_proposals', 'case_files', 'case_readings', 'case_findings', 'case_contradictions',
      'case_contradiction_findings', 'case_question_findings', 'case_plans', 'case_emails', 'case_email_questions'
    ])
    when 'change' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_proposals', 'case_findings',
      'case_contradictions', 'case_plans', 'case_emails'
    ])
    when 'unlink' then p_table = any (array['case_contradiction_findings', 'case_question_findings'])
    else false
  end;
$$;
revoke execute on function public.case_table_takes(text, text) from public, anon, authenticated, service_role;

-- ─── §2 the school's rulebook ───────────────────────────────────────────────

create table public.school_rulebook (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Where in Rahat the line belongs (a place of the plan, such as
  -- 'attendance_rules' or 'setting.pass_mark_percent'), or 'procedure' for
  -- how the school does something.
  place text not null,
  -- The line as the school reads it now, in ordinary words and with no
  -- names of who said it; and as it was applied, kept beside a correction.
  words text not null,
  applied_words text not null,
  added_at timestamptz not null default now(),
  -- The admin's last correction of the words, stamped here.
  changed_at timestamptz,
  changed_by uuid references auth.users(id) on delete set null,
  -- Taken out by the admin (or by putting the plan back): kept, never deleted.
  removed_at timestamptz,
  removed_by uuid references auth.users(id) on delete set null,
  unique (id, school_id),
  constraint school_rulebook_place_check check (place ~ '^[a-z][a-z0-9_.]{0,79}$'),
  constraint school_rulebook_words_check check (words = btrim(words) and char_length(words) between 1 and 2000),
  constraint school_rulebook_applied_words_check check (
    applied_words = btrim(applied_words) and char_length(applied_words) between 1 and 2000
  )
);
comment on table public.school_rulebook is
  'The school''s rulebook (docs/adapting-plan.md, section 6): the reasons and the informal who-does-what the heads accepted in the week-two plan, one line a row, with no names of who said what. Read by the school''s staff, the lines taken out by the admin only; the admin corrects a line''s words or takes it out, and the words as applied are kept beside the correction. Added only by applying the plan. Nothing is deleted.';
alter table public.school_rulebook enable row level security;
revoke all on public.school_rulebook from anon, authenticated, service_role;
grant select on public.school_rulebook to authenticated;
grant update (words, removed_at) on public.school_rulebook to authenticated;

create policy school_rulebook_read on public.school_rulebook
  for select to authenticated
  using (public.is_admin(school_id) or (removed_at is null and public.is_school_staff(school_id)));

create policy school_rulebook_admin_corrects on public.school_rulebook
  for update to authenticated
  using (public.is_admin(school_id))
  with check (public.is_admin(school_id));

create index school_rulebook_school_idx on public.school_rulebook (school_id, place);
create index school_rulebook_changed_by_idx on public.school_rulebook (changed_by) where changed_by is not null;
create index school_rulebook_removed_by_idx on public.school_rulebook (removed_by) where removed_by is not null;

-- The stamps: a line is born uncorrected, with its words as applied kept;
-- a correction of the words and taking a line out (or back in) are stamped
-- with who and when; what a line is and where it belongs never change.
-- With nobody signed in (the applying, on its own connection) a stamp stays
-- as given.
create or replace function public.school_rulebook_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    new.applied_words := new.words;
    new.changed_at := null;
    new.changed_by := null;
    if new.removed_at is null then
      new.removed_by := null;
    end if;
    return new;
  end if;
  if new.id is distinct from old.id or new.school_id is distinct from old.school_id
     or new.place is distinct from old.place or new.applied_words is distinct from old.applied_words
     or new.added_at is distinct from old.added_at then
    raise exception 'a line of the rulebook keeps what it is and where it belongs; only its words change'
      using errcode = 'check_violation', hint = 'school_rulebook_fixed';
  end if;
  if new.words is distinct from old.words then
    new.changed_at := now();
    new.changed_by := coalesce(v_me, new.changed_by);
  elsif v_me is not null then
    new.changed_at := old.changed_at;
    new.changed_by := old.changed_by;
  end if;
  if new.removed_at is distinct from old.removed_at then
    -- Taken out now, by whoever is signed in: never on a day of their choosing.
    if v_me is not null and new.removed_at is not null then
      new.removed_at := now();
    end if;
    new.removed_by := case when new.removed_at is null then null else coalesce(v_me, new.removed_by) end;
  elsif v_me is not null then
    new.removed_by := old.removed_by;
  end if;
  return new;
end;
$$;
revoke execute on function public.school_rulebook_guard() from public, anon, authenticated, service_role;
comment on function public.school_rulebook_guard() is
  'The stamps on the school''s rulebook: a line is born uncorrected with its words as applied kept; a correction of the words and taking a line out or back in are stamped with who and when; a line''s place and its words as applied never change (hint school_rulebook_fixed). Fired only by its trigger.';
create trigger school_rulebook_guard before insert or update on public.school_rulebook
  for each row execute function public.school_rulebook_guard();

-- ─── §3 a school skill made from the plan ───────────────────────────────────

alter table public.rahat_skills drop constraint rahat_skills_origin_check;
alter table public.rahat_skills add constraint rahat_skills_origin_check
  check (origin in ('asked', 'pattern', 'onboarding'));

reset lock_timeout;
