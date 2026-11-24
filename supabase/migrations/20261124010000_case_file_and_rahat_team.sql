-- The school case file and the Rahat team's own sign-in: the first pull
-- request of capability 6, "Rahat adapts and molds itself to your school"
-- (docs/adapting-plan.md, A1; the owner's decisions of 20 to 22 November
-- 2026, numbered there).
--
-- WHY THIS EXISTS. The owner meets a school's heads, and for a week Rahat
-- learns how that school works: the office hands over its staff list and a
-- phone photo of the lunch-duty rota, Mrs Sharma tells him on a visit that
-- nobody has followed that rota for two years, and the handbook says the
-- rota is the rule. Until now Rahat had nowhere to keep any of it: nothing
-- held what a school said, who said it and when, so nothing could set the
-- handbook beside Mrs Sharma and ask the vice principal which is right.
-- This is that place, one per school: the school case file (section 5.1).
--
-- It is also the most private thing Rahat holds about a school's staff. The
-- owner's decision 8: "I don't want the principal or any school head to see
-- what the staff said or what different employees of the school said." And
-- decision 18 (21 November 2026), after the admin became the all-powerful
-- user of each school: the case file stays the Rahat team's alone; the
-- admin, like the principal, reads the plan and the rulebook with no names.
-- So the Rahat team gets an account of its own kind, the first in Rahat
-- that belongs to no school and no family, and every table here is read and
-- written by that team and by nobody at any school.
--
-- WHAT IT DOES.
--   §1 rahat_team_members and is_rahat_team(): who is on the Rahat team.
--      An account is put on the team, and taken off it, only by Rahat's own
--      tools (add_rahat_team_member(), end_rahat_team_member(); the service
--      role), never from a screen. An account that is a school's staff or a
--      parent cannot be put on the team, and an account on the team cannot
--      be made a school's staff or a parent (rahat_team_account_guard(), on
--      staff and guardians). 'team', the team's own address, is one more
--      name no school's web address may take.
--   §2 The stamps every case table shares: case_row_guard() fixes what must
--      never change on a row, stamps who added it, stamps who made each
--      mark (checked, removed, approved, the go-ahead), and stamps a
--      correction itself, the moment the words change.
--   §3 onboarding_cases: one case per school. case_people: the people the
--      owner chose for Rahat to ask, with their role and email address.
--   §4 case_nights: each night's notes, the brief Rahat leaves the owner.
--      case_questions: what was asked, of whom, how, and why, and the
--      source that answered it.
--   §5 case_sources: everything learned, each kept whole with its date and
--      where it came from: a document, a photo, an emailed answer, a note
--      the owner typed or spoke after a visit. case_source_replies: the
--      questions of the email a reply came back to. One reply can answer
--      several questions; each question names the one source that answered
--      it (case_questions_answer()). case_proposals: what one of Rahat's
--      readers made of a file (the year planner, the timetable, a report
--      card, the staff list), kept as proposed set-up and saved to nothing.
--      case_files: the files of a source, in page order, and the pictures
--      of a proposal. case_readings: each time Rahat read a source, with
--      what it cost.
--   §6 case_findings: one plain sentence each, with its source, its page
--      and what kind of statement it is; as Rahat first read it, kept
--      beside the team's correction; and how the nightly run sorted it (it
--      fits, it is written down, it is a gap). case_contradictions: two or
--      more findings that disagree, never settled by Rahat.
--   §7 case_plans: the week-two plan, each version, with the owner's check
--      and the heads' go-ahead.
--   §8 Who reads what: every case table is the Rahat team's; the team's
--      list of schools (team_schools()); a case's files are read by the
--      team and kept by the clock.
--
-- THE RULES.
--   One case per school, and every row of a case carries that case and its
--     school: a row can never sit in one school's case and point into
--     another's.
--   A source is kept whole: its kind, who said it, its words and its date
--     never change. Added by mistake, it is marked removed, with why, and
--     the questions it had answered are open again.
--   A question's words and the way it is asked are fixed once the owner has
--     approved it, and for good once it is sent: what a person was asked is
--     what the case says they were asked.
--   Who added a row, and who made a mark on it, is stamped here and never
--     written or emptied by hand; it goes empty only when that account is
--     deleted.
--   What Rahat first read stays beside what the team corrected it to
--     (read_sentence, read_kind).
--   Nothing is deleted. The only delete here unlinks a finding from a
--     question or a contradiction.
--   A case file's bytes live in workspace-files under <school>/case/<case>/
--     and nowhere else, so nothing here can reach a file of the school's
--     own; and the clock never erases one (documents_file_in_use()).
--   A plan is fixed once made: a change is a new version. At most one
--     version carries the heads' go-ahead, and only a version the owner
--     checked (decision 4).
--   Nothing here writes the school's ledger (events): the school's people
--     can never learn from it that somebody answered.
--
-- WHO SEES WHAT. The Rahat team: everything here, for every school. For
-- the first five schools the team is the owner. Everyone else, the school's
-- admin and principal included: nothing, not even whether a case exists.
-- The service role: nothing yet; the nightly run (A6) and the reading of
-- replies (A9, A10) each grant what they need in their own migration.
--
-- HINTS raised here: case_row_fixed, case_file_place, case_answer_source,
-- team_member_account, team_member_name, team_member_school_account,
-- rahat_team_account.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Fifteen new tables that app never
-- reads and new functions it never calls. Four existing things change, each
-- without changing an answer that app gets today: documents_file_in_use()
-- also counts a case's files, of which there are none; files gains a second
-- read rule that is true for nobody until someone is on the Rahat team;
-- school_slug_is_allowed() refuses 'team', which no school holds; and staff
-- and guardians each gain a trigger that refuses only an account on the
-- Rahat team, of which there are none.
--
-- REVERSE: supabase/reverse/20261124010000_case_file_and_rahat_team.sql.

set lock_timeout = '10s';

-- ─── §1 the Rahat team ──────────────────────────────────────────────────────

create table public.rahat_team_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  added_at timestamptz not null default now(),
  -- When the person left the team. The row stays as the record of who once
  -- read the cases; from this moment they read nothing.
  ended_at timestamptz,
  constraint rahat_team_members_name_check check (
    full_name = btrim(full_name) and char_length(full_name) between 1 and 200
  )
);
comment on table public.rahat_team_members is
  'Who is on the Rahat team: the accounts that belong to no school and no family, and read and write every school''s case file (docs/adapting-plan.md, section 5.1; the owner''s decisions 8 and 18). For the first five schools that is the owner. Read by the team itself. Written only by add_rahat_team_member() and end_rahat_team_member(), which only Rahat''s own tools reach; never deleted, a member who leaves is marked ended.';
alter table public.rahat_team_members enable row level security;

-- Whether the signed-in person is on the Rahat team today.
create or replace function public.is_rahat_team() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rahat_team_members m
     where m.user_id = (select auth.uid()) and m.ended_at is null
  );
$$;
revoke execute on function public.is_rahat_team() from public, anon;
grant execute on function public.is_rahat_team() to authenticated;
comment on function public.is_rahat_team() is
  'Whether the signed-in person is on the Rahat team today: a row in rahat_team_members that has not ended. Answers for the caller alone. Every case table''s rule rests on it (docs/adapting-plan.md, section 5.1).';

-- Put an account on the Rahat team, or bring back one that had left. For
-- Rahat's own tools only (npm run team:add). An account that works at a
-- school or is a parent's is refused: the team's account is its own kind.
create or replace function public.add_rahat_team_member(p_user uuid, p_full_name text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := nullif(btrim(p_full_name), '');
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'no such account'
      using errcode = 'no_data_found', hint = 'team_member_account';
  end if;
  if v_name is null or char_length(v_name) > 200 then
    raise exception 'a name is one to 200 characters'
      using errcode = 'check_violation', hint = 'team_member_name';
  end if;
  -- One at a time for an account, with rahat_team_account_guard(): a school
  -- giving this account a place at this very moment waits here, and then
  -- sees the team's row, or is seen by the check below.
  perform pg_advisory_xact_lock(hashtextextended('rahat_team_account:' || p_user::text, 0));
  if exists (select 1 from public.staff st where st.user_id = p_user)
     or exists (select 1 from public.guardians g where g.user_id = p_user) then
    raise exception 'an account that belongs to a school or a family is never put on the Rahat team'
      using errcode = 'check_violation', hint = 'team_member_school_account';
  end if;
  insert into public.rahat_team_members (user_id, full_name)
  values (p_user, v_name)
  on conflict (user_id) do update set full_name = excluded.full_name, ended_at = null;
  return p_user;
end;
$$;
revoke execute on function public.add_rahat_team_member(uuid, text) from public, anon, authenticated;
grant execute on function public.add_rahat_team_member(uuid, text) to service_role;
comment on function public.add_rahat_team_member(uuid, text) is
  'Puts an account on the Rahat team with the name the team sees, or brings back a member who had left. Refuses an account that has a staff record at any school or is a parent''s (hint team_member_school_account); rahat_team_account_guard() refuses the same the other way round. The service role only: Rahat''s own tools call it, never a screen (docs/operations.md, "The Rahat team''s accounts").';

-- The other half of that rule: an account on the Rahat team is never made a
-- school's staff or a parent. Without it a school's admin could add the
-- team's address as a member of staff, and one account would then read
-- every school's case file from inside a school.
create or replace function public.rahat_team_account_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.user_id is not distinct from old.user_id then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rahat_team_account:' || new.user_id::text, 0));
  if exists (
    select 1 from public.rahat_team_members m
     where m.user_id = new.user_id and m.ended_at is null
  ) then
    raise exception 'an account on the Rahat team is never a school''s or a family''s'
      using errcode = 'check_violation', hint = 'rahat_team_account';
  end if;
  return new;
end;
$$;
revoke execute on function public.rahat_team_account_guard() from public, anon, authenticated, service_role;
comment on function public.rahat_team_account_guard() is
  'Refuses giving a member of staff or a guardian the sign-in of an account that is on the Rahat team today (hint rahat_team_account), whoever writes it: the team''s account belongs to no school and no family (docs/adapting-plan.md, section 5.1). Takes the same per-account lock as add_rahat_team_member(), so the two cannot pass each other. Fired only by the triggers on staff and guardians.';
create trigger staff_rahat_team_account before insert or update of user_id on public.staff
  for each row execute function public.rahat_team_account_guard();
create trigger guardians_rahat_team_account before insert or update of user_id on public.guardians
  for each row execute function public.rahat_team_account_guard();

-- Take an account off the Rahat team: from this moment it reads no case.
create or replace function public.end_rahat_team_member(p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.rahat_team_members m set ended_at = now()
   where m.user_id = p_user and m.ended_at is null;
  return found;
end;
$$;
revoke execute on function public.end_rahat_team_member(uuid) from public, anon, authenticated;
grant execute on function public.end_rahat_team_member(uuid) to service_role;
comment on function public.end_rahat_team_member(uuid) is
  'Takes an account off the Rahat team: the row is marked ended and kept, and the account reads no case from this moment. True when it was a member. The service role only.';

-- As 20261103120000 made it, and 'team': the Rahat team's own address.
create or replace function public.school_slug_is_allowed(slug text) returns boolean
  language sql immutable set search_path = '' as $$
  select slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and char_length(slug) <= 63
    and slug <> all (array[
      'api', 'app', 'apply', 'auth', 'check', 'login', 'log-in', 'marketing', 'meet-rahat',
      'our-journey', 'parent', 'privacy', 'register', 'sign-in', 'sign-up',
      'signin', 'signup', 'team', 'terms', 'trust'
    ]);
$$;
comment on function public.school_slug_is_allowed(text) is
  'A school''s web address: lowercase letters, digits and single hyphens, at most 63 characters, and not one of Rahat''s own page names (the same list as lib/school/reserved-slugs.ts) (#32).';
revoke execute on function public.school_slug_is_allowed(text) from public, anon;
grant execute on function public.school_slug_is_allowed(text) to authenticated;

-- ─── §2 the stamps every case table shares ──────────────────────────────────

-- One guard for every case table, told each table's own rules as words:
--   fixed:<column>        the column never changes once the row is made.
--   once:<column>         the column is filled once, and then never changes.
--   keep:<column>:<kept>  <kept> is <column> as the row was first made, and
--                         never changes: what Rahat read, beside a correction.
--   lock:<column>:<at>…   the column never changes while any <at> is filled:
--                         a question's words, once approved or sent.
--   mark:<at>:<by>        <by> is whoever set or changed <at>, stamped here;
--                         cleared with it; never set by hand.
--   edit:<at>:<by>:<column>…  a change to any <column> is a correction: <at>
--                         and <by> are stamped here the moment one changes,
--                         and are never set by hand.
-- For every table: id, case_id, school_id and added_at never change, and
-- added_by is whoever made the row, stamped here. A "who" column is never
-- written or emptied by hand: it goes empty only once that account is
-- deleted, which is what the tie to the account then does to it. With
-- nobody signed in (Rahat's own server) a new stamp stays as given.
--
-- It runs with its owner's rights for one reason: to see whether an account
-- still exists, which the Rahat team's own role cannot read.
create or replace function public.case_row_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_new jsonb := to_jsonb(new);
  v_old jsonb;
  v_set jsonb := '{}'::jsonb;
  -- The "who" columns this change did not stamp: each must stay as it was.
  v_who text[] := '{}';
  v_part text[];
  v_col text;
  v_changed boolean;
  i integer;
  j integer;
begin
  if tg_op = 'INSERT' then
    if v_new ? 'added_by' and v_me is not null then
      v_set := v_set || jsonb_build_object('added_by', v_me);
    end if;
  else
    v_old := to_jsonb(old);
    foreach v_col in array array['id', 'case_id', 'school_id', 'added_at'] loop
      if v_new -> v_col is distinct from v_old -> v_col then
        raise exception 'a case row never changes its %', v_col
          using errcode = 'check_violation', hint = 'case_row_fixed';
      end if;
    end loop;
    if v_new ? 'added_by' then
      v_who := v_who || 'added_by'::text;
    end if;
  end if;

  for i in 0 .. tg_nargs - 1 loop
    v_part := string_to_array(tg_argv[i], ':');
    if v_part[1] = 'fixed' then
      if tg_op = 'UPDATE' and v_new -> v_part[2] is distinct from v_old -> v_part[2] then
        raise exception 'a case row never changes its %', v_part[2]
          using errcode = 'check_violation', hint = 'case_row_fixed';
      end if;
    elsif v_part[1] = 'once' then
      if tg_op = 'UPDATE' and v_new -> v_part[2] is distinct from v_old -> v_part[2]
         and v_old ->> v_part[2] is not null then
        raise exception 'a case row''s % is filled once', v_part[2]
          using errcode = 'check_violation', hint = 'case_row_fixed';
      end if;
    elsif v_part[1] = 'keep' then
      if tg_op = 'INSERT' then
        v_set := v_set || jsonb_build_object(v_part[3], v_new -> v_part[2]);
      elsif v_new -> v_part[3] is distinct from v_old -> v_part[3] then
        raise exception 'a case row never changes its %', v_part[3]
          using errcode = 'check_violation', hint = 'case_row_fixed';
      end if;
    elsif v_part[1] = 'lock' then
      if tg_op = 'UPDATE' and v_new -> v_part[2] is distinct from v_old -> v_part[2] then
        for j in 3 .. array_length(v_part, 1) loop
          if v_old ->> v_part[j] is not null then
            raise exception 'a case row''s % never changes once its % is set', v_part[2], v_part[j]
              using errcode = 'check_violation', hint = 'case_row_fixed';
          end if;
        end loop;
      end if;
    elsif v_part[1] = 'mark' then
      if tg_op = 'INSERT' or v_new -> v_part[2] is distinct from v_old -> v_part[2] then
        v_set := v_set || jsonb_build_object(
          v_part[3],
          case when v_new ->> v_part[2] is null then null else coalesce(v_me::text, v_new ->> v_part[3]) end
        );
      else
        v_who := v_who || v_part[3];
      end if;
    elsif v_part[1] = 'edit' then
      if tg_op = 'INSERT' then
        -- A row is never born corrected.
        v_set := v_set || jsonb_build_object(v_part[2], null, v_part[3], null);
      else
        v_changed := false;
        for j in 4 .. array_length(v_part, 1) loop
          v_changed := v_changed or v_new -> v_part[j] is distinct from v_old -> v_part[j];
        end loop;
        if v_changed then
          v_set := v_set || jsonb_build_object(
            v_part[2], now(),
            v_part[3], case
              when v_me is not null then v_me::text
              when v_new -> v_part[3] is distinct from v_old -> v_part[3] then v_new ->> v_part[3]
            end
          );
        else
          if v_new -> v_part[2] is distinct from v_old -> v_part[2] then
            raise exception 'a case row''s % is stamped when its words change, never set by hand', v_part[2]
              using errcode = 'check_violation', hint = 'case_row_fixed';
          end if;
          v_who := v_who || v_part[3];
        end if;
      end if;
    end if;
  end loop;

  foreach v_col in array v_who loop
    if v_new -> v_col is distinct from v_old -> v_col
       and (
         v_new ->> v_col is not null
         or exists (select 1 from auth.users u where u.id = (v_old ->> v_col)::uuid)
       ) then
      raise exception 'a case row''s % is stamped by Rahat, never written or emptied by hand', v_col
        using errcode = 'check_violation', hint = 'case_row_fixed';
    end if;
  end loop;

  if v_set <> '{}'::jsonb then
    new := jsonb_populate_record(new, v_set);
  end if;
  return new;
end;
$$;
revoke execute on function public.case_row_guard() from public, anon, authenticated, service_role;
comment on function public.case_row_guard() is
  'The guard on every case table (docs/adapting-plan.md, section 5.1): stamps who added a row, who made each mark on it and who corrected it, and refuses a change to what must stay as it was, a stamp written or emptied by hand included (hint case_row_fixed). Each table names its own rules where the trigger is made. Fired only by those triggers.';

-- ─── §3 the case and the people chosen ──────────────────────────────────────

create table public.onboarding_cases (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- When the case was opened, and by whom on the Rahat team.
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (school_id),
  unique (id, school_id)
);
comment on table public.onboarding_cases is
  'The school case file: one private place per school that holds everything Rahat learned about it during onboarding, and the feedback after go-live (docs/adapting-plan.md, section 5.1). One case per school. Read and written by the Rahat team only (is_rahat_team()); nobody at the school, the admin and the principal included, learns that it exists (the owner''s decisions 8 and 18).';
alter table public.onboarding_cases enable row level security;
create trigger onboarding_cases_guard before insert or update on public.onboarding_cases
  for each row execute function public.case_row_guard();

create table public.case_people (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- For the Rahat team's eyes only: the plan never names a person.
  full_name text not null,
  -- The role as the owner writes it ("Class teacher"), and its plural when
  -- adding an s would not do ("PGTs (Maths)"). The plan shows a role only
  -- where at least three of the chosen people hold it (section 5.5).
  role text not null,
  role_plural text,
  -- Where Rahat may write to them. Empty: asked in person only.
  email text,
  -- One of the school's heads, whom the owner shows the plan to.
  is_head boolean not null default false,
  -- The person said stop: no more emailed questions.
  stopped_at timestamptz,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  -- Named by mistake, or no longer one of the chosen people.
  removed_at timestamptz,
  removed_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  constraint case_people_name_check check (full_name = btrim(full_name) and char_length(full_name) between 1 and 200),
  constraint case_people_role_check check (role = btrim(role) and char_length(role) between 1 and 80),
  constraint case_people_plural_check check (
    role_plural is null or (role_plural = btrim(role_plural) and char_length(role_plural) between 1 and 80)
  ),
  constraint case_people_email_check check (
    email is null or (email = lower(btrim(email)) and char_length(email) between 3 and 320 and email ~ '^[^@[:space:]]+@[^@[:space:]]+$')
  )
);
comment on table public.case_people is
  'The people the owner chose, after his meeting with the school''s heads, for Rahat to ask how the school works (the owner''s decision 5): their name, role and email address, whether they are one of the heads, and whether they said stop. Never a parent (decision 7). Read and written by the Rahat team only; a person named by mistake is marked removed, never deleted.';
alter table public.case_people enable row level security;
create unique index case_people_email_uq on public.case_people (case_id, email)
  where removed_at is null and email is not null;
create index case_people_case_idx on public.case_people (case_id, school_id);
create trigger case_people_guard before insert or update on public.case_people
  for each row execute function public.case_row_guard('mark:removed_at:removed_by');

-- ─── §4 each night's notes, and the questions ───────────────────────────────

create table public.case_nights (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- The evening the run started, by the date in India.
  night_on date not null,
  -- What Rahat leaves the owner for the morning: what was learned, what is
  -- contradicted, what is still open, what Rahat cannot do. For the Rahat
  -- team, so it may name people.
  brief jsonb not null,
  -- What the night's thinking used, for the case's cost line.
  model text,
  input_tokens integer,
  output_tokens integer,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  unique (case_id, night_on),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  constraint case_nights_brief_check check (jsonb_typeof(brief) = 'object' and octet_length(brief::text) <= 262144),
  constraint case_nights_model_check check (model is null or char_length(model) between 1 and 100),
  constraint case_nights_tokens_check check (
    (input_tokens is null or input_tokens >= 0) and (output_tokens is null or output_tokens >= 0)
  )
);
comment on table public.case_nights is
  'Each night''s notes on a case (docs/adapting-plan.md, section 5.3): one row for a night, with the brief Rahat leaves the owner for the morning and what the night''s thinking used. The record of the run itself comes with the nightly run (A6). Read and written by the Rahat team only.';
alter table public.case_nights enable row level security;
create index case_nights_case_idx on public.case_nights (case_id, school_id);
create trigger case_nights_guard before insert or update on public.case_nights
  for each row execute function public.case_row_guard('fixed:night_on');

create table public.case_questions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- Whom it is for: one of the chosen people.
  person_id uuid not null,
  body text not null,
  -- Why Rahat asks it, in one sentence, for the Rahat team.
  why text,
  -- By email from Rahat, or in person through the owner (decisions 5, 6).
  via text not null,
  -- The night that wrote it. Empty: the Rahat team wrote it by hand.
  night_id uuid,
  -- The owner saw it before it went (the first five schools, section 5.3).
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  -- When it was emailed, or asked in person.
  sent_at timestamptz,
  -- The source that answered it: the person's emailed reply, or the owner's
  -- note of what was said. One reply can answer several questions; a
  -- question has one answer. Tied to case_sources below, once that exists.
  answered_by_source_id uuid,
  -- Not to be asked after all: a document answered it, or it was a mistake.
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users(id) on delete set null,
  withdrawn_why text,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (person_id, case_id) references public.case_people (id, case_id),
  foreign key (night_id, case_id) references public.case_nights (id, case_id),
  constraint case_questions_body_check check (body = btrim(body) and char_length(body) between 1 and 2000),
  constraint case_questions_why_check check (why is null or (why = btrim(why) and char_length(why) between 1 and 500)),
  constraint case_questions_via_check check (via in ('email', 'in_person')),
  constraint case_questions_withdrawn_check check (
    (withdrawn_why is null or withdrawn_at is not null)
    and (withdrawn_why is null or (withdrawn_why = btrim(withdrawn_why) and char_length(withdrawn_why) between 1 and 500))
  )
);
comment on table public.case_questions is
  'Every question of a case (docs/adapting-plan.md, sections 5.1 and 5.4): what was asked, of which chosen person, by email or in person, why, which night wrote it, the owner''s look before it went, when it was sent, and the source that answered it. Its words and the way it is asked are fixed once the owner has approved it, and for good once it is sent. Questions are about how the school works, never about a colleague. Read and written by the Rahat team only; a question not to be asked is marked withdrawn.';
alter table public.case_questions enable row level security;
create index case_questions_case_idx on public.case_questions (case_id, school_id);
create index case_questions_person_idx on public.case_questions (person_id);
create index case_questions_night_idx on public.case_questions (night_id) where night_id is not null;
create index case_questions_answer_idx on public.case_questions (answered_by_source_id)
  where answered_by_source_id is not null;
-- What the owner approved is what goes, and what went is what the case says
-- was asked: the words and the way are fixed while the question is approved
-- (taking the approval back opens them again) and for good once it is sent.
create trigger case_questions_guard before insert or update on public.case_questions
  for each row execute function public.case_row_guard(
    'fixed:person_id', 'fixed:night_id',
    'lock:body:approved_at:sent_at', 'lock:via:approved_at:sent_at', 'once:sent_at',
    'mark:approved_at:approved_by', 'mark:withdrawn_at:withdrawn_by'
  );

-- ─── §5 sources, proposals, files and readings ──────────────────────────────

create table public.case_sources (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- document: a file the school handed over. photo: a photo of paper (the
  -- owner's decision 16). email_answer: a reply to Rahat. owner_note: what
  -- the owner typed or spoke after a visit.
  kind text not null,
  -- How it reached Rahat: handed over as a document, by email, told to the
  -- owner in person, or the owner's own observation.
  via text not null,
  -- Who said it: one of the chosen people. Empty for a document nobody in
  -- particular gave, and for the owner's own observation.
  person_id uuid,
  -- A document's title, an email's subject, a note's heading.
  title text,
  -- An answer's or a note's words, whole. A document's and a photo's
  -- content is in its files and its findings.
  body text,
  -- When it was said or received, which may be before it was added: a note
  -- typed in the evening about a morning visit.
  received_at timestamptz not null default now(),
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  -- Added by mistake (another school's file, a wrong person): marked, kept.
  removed_at timestamptz,
  removed_by uuid references auth.users(id) on delete set null,
  removed_why text,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (person_id, case_id) references public.case_people (id, case_id),
  constraint case_sources_kind_check check (kind in ('document', 'photo', 'email_answer', 'owner_note')),
  constraint case_sources_via_check check (
    case kind
      when 'email_answer' then via = 'email'
      when 'owner_note' then via in ('in_person', 'owner')
      else via in ('document', 'email')
    end
  ),
  -- An emailed answer is always somebody's: a reply from an address Rahat
  -- does not know never enters a case by itself (section 5.4).
  constraint case_sources_person_check check (
    (kind <> 'email_answer' or person_id is not null) and (via <> 'owner' or person_id is null)
  ),
  constraint case_sources_title_check check (title is null or (title = btrim(title) and char_length(title) between 1 and 300)),
  constraint case_sources_body_check check (
    (body is null or char_length(body) between 1 and 100000)
    and (kind not in ('email_answer', 'owner_note') or body is not null)
  ),
  constraint case_sources_removed_check check (
    (removed_why is null or removed_at is not null)
    and (removed_why is null or (removed_why = btrim(removed_why) and char_length(removed_why) between 1 and 500))
  )
);
comment on table public.case_sources is
  'Everything learned about a school, each source kept whole with its date and where it came from (docs/adapting-plan.md, section 5.1): a document, a photo of paper, an emailed answer, a note the owner typed or spoke after a visit, with who said it. A question names the source that answered it (case_questions.answered_by_source_id), and a reply names the questions of the email it came back to (case_source_replies). Its kind, who said it, its words and its date never change; added by mistake, it is marked removed, and the questions it had answered are open again. Read and written by the Rahat team only: this is where who said what is kept, and nobody at the school reads it (the owner''s decisions 8 and 18).';
alter table public.case_sources enable row level security;
create index case_sources_case_idx on public.case_sources (case_id, school_id);
create index case_sources_person_idx on public.case_sources (person_id) where person_id is not null;
create trigger case_sources_guard before insert or update on public.case_sources
  for each row execute function public.case_row_guard(
    'fixed:kind', 'fixed:via', 'fixed:person_id', 'fixed:body', 'fixed:received_at',
    'mark:removed_at:removed_by'
  );

-- A question's answer is a source of its own case: the reply of the person
-- who was asked, or the owner's note of what was said (he may have heard it
-- from someone else on a visit). Never a source marked removed.
alter table public.case_questions
  add foreign key (answered_by_source_id, case_id) references public.case_sources (id, case_id);

create or replace function public.case_questions_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.answered_by_source_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.answered_by_source_id is not distinct from old.answered_by_source_id then
    return new;
  end if;
  -- The source is held still while this is decided, so that marking it
  -- removed at the same moment waits, and then opens this question again.
  perform 1 from public.case_sources s
    where s.id = new.answered_by_source_id and s.case_id = new.case_id
      and s.removed_at is null
      and (s.kind = 'owner_note' or (s.kind = 'email_answer' and s.person_id = new.person_id))
      for share;
  if not found then
    raise exception 'a question is answered by a reply from the person asked, or by the owner''s note'
      using errcode = 'check_violation', hint = 'case_answer_source';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_questions_answer() from public, anon, authenticated, service_role;
comment on function public.case_questions_answer() is
  'Refuses an answer to a question that is not a source of the same case, still in the case, and either an emailed reply from the person who was asked or an owner''s note (hint case_answer_source). The answer may be taken off a question and given again: which source answered what is the nightly run''s reading, and the Rahat team corrects it. Fired only by the trigger on case_questions.';
create trigger case_questions_answer before insert or update of answered_by_source_id on public.case_questions
  for each row execute function public.case_questions_answer();

-- A source marked removed answers nothing: its questions are open again.
create or replace function public.case_sources_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.case_questions q set answered_by_source_id = null
   where q.answered_by_source_id = new.id;
  return null;
end;
$$;
revoke execute on function public.case_sources_removed() from public, anon, authenticated, service_role;
comment on function public.case_sources_removed() is
  'When a source is marked removed, the questions it had answered are open again. Fired only by the trigger on case_sources.';
create trigger case_sources_removed after update of removed_at on public.case_sources
  for each row when (old.removed_at is null and new.removed_at is not null)
  execute function public.case_sources_removed();

create table public.case_source_replies (
  source_id uuid not null,
  question_id uuid not null,
  case_id uuid not null,
  school_id uuid not null,
  added_at timestamptz not null default now(),
  primary key (source_id, question_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (source_id, case_id) references public.case_sources (id, case_id),
  foreign key (question_id, case_id) references public.case_questions (id, case_id)
);
comment on table public.case_source_replies is
  'The questions of the email a reply came back to: Rahat''s morning email asks a person up to three questions, and the reply to it may answer any of them (docs/adapting-plan.md, section 5.4). Filled when the reply is matched to the email it answers; which of those questions it did answer is on each question (case_questions.answered_by_source_id). A record: read and added by the Rahat team only, never changed.';
alter table public.case_source_replies enable row level security;
create index case_source_replies_question_idx on public.case_source_replies (question_id);
create index case_source_replies_case_idx on public.case_source_replies (case_id, school_id);

create table public.case_proposals (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  source_id uuid not null,
  -- Which reader made it: the five that exist (lib/adapting/proposals.ts),
  -- the staff list and the student list.
  kind text not null,
  -- What the reader proposes, in its own shape. Saved to nothing in the
  -- school: applied only with the plan, after the heads' go-ahead.
  body jsonb not null,
  -- The Rahat team checked it against the file.
  checked_at timestamptz,
  checked_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  -- Read again with the team's corrections, or wrong: marked, kept.
  removed_at timestamptz,
  removed_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (source_id, case_id) references public.case_sources (id, case_id),
  constraint case_proposals_kind_check check (
    kind in ('calendar', 'timetable', 'report_card', 'document', 'letterhead', 'salary_sheet', 'staff_list', 'student_list')
  ),
  constraint case_proposals_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 4194304)
);
comment on table public.case_proposals is
  'What one of Rahat''s readers made of a file in the case, kept as a proposed piece of set-up and saved to nothing in the school (docs/adapting-plan.md, section 5.2): the year planner, the timetable sheet, a report card or another document''s layout, the letterhead, the salary sheet''s layout, the staff list and the student list. A proposal never changes: a reading with the team''s corrections is a new row, and the old one is marked removed. A student list holds children''s and parents'' details. Read and written by the Rahat team only.';
alter table public.case_proposals enable row level security;
create index case_proposals_case_idx on public.case_proposals (case_id, school_id);
create index case_proposals_source_idx on public.case_proposals (source_id);
create trigger case_proposals_guard before insert or update on public.case_proposals
  for each row execute function public.case_row_guard(
    'fixed:source_id', 'fixed:kind', 'fixed:body', 'mark:checked_at:checked_by', 'mark:removed_at:removed_by'
  );

create table public.case_files (
  file_id uuid primary key,
  case_id uuid not null,
  -- Tied to the school itself as well as to the case: a school that is
  -- deleted takes its files rows with it at once, and this row has to go
  -- in that same step, or the tie to files below refuses the delete (the
  -- case's own tie would remove it only a step later).
  school_id uuid not null references public.schools(id) on delete cascade,
  -- A source's file, and its place among that source's files: several
  -- photos of one paper are one document, in page order (section 5.2).
  source_id uuid,
  part_no smallint,
  -- Or a picture a reader cut out for a proposal: the school's logo.
  proposal_id uuid,
  role text,
  added_at timestamptz not null default now(),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (file_id, school_id) references public.files (id, school_id),
  foreign key (source_id, case_id) references public.case_sources (id, case_id),
  foreign key (proposal_id, case_id) references public.case_proposals (id, case_id),
  unique (source_id, part_no),
  unique (proposal_id, role),
  constraint case_files_one_check check (
    (source_id is not null and part_no is not null and proposal_id is null and role is null)
    or (source_id is null and part_no is null and proposal_id is not null and role is not null)
  ),
  constraint case_files_part_check check (part_no is null or part_no between 1 and 200),
  constraint case_files_role_check check (role is null or role ~ '^[a-z_]{1,40}$')
);
comment on table public.case_files is
  'The files of a case: a source''s document or photos in page order, and a proposal''s pictures. Each is a row of files whose bytes Rahat''s server put in workspace-files under <school>/case/<case>/, and nowhere else (case_files_place()). While a row here names a file the Rahat team reads it and the clock never erases it (documents_file_in_use()): the photo stays in the case file (the owner''s decision 16). Read and added by the Rahat team only; never changed.';
alter table public.case_files enable row level security;
create index case_files_case_idx on public.case_files (case_id, school_id);

-- A case's file is one Rahat's server stored for that case: in the case's
-- own folder, never a file of the school's own (a teacher's upload, an
-- issued report card). Without this a row here could open any file of the
-- school to the Rahat team's read.
create or replace function public.case_files_place() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.files f
     where f.id = new.file_id and f.school_id = new.school_id
       and split_part(f.storage_path, '/', 2) = 'case'
       and split_part(f.storage_path, '/', 3) = new.case_id::text
  ) then
    raise exception 'a case holds only the files stored in its own folder'
      using errcode = 'check_violation', hint = 'case_file_place';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_files_place() from public, anon, authenticated, service_role;
comment on function public.case_files_place() is
  'Refuses a case file whose bytes are not in workspace-files under <school>/case/<case>/ (hint case_file_place), so a case can never hold, or open to the Rahat team, a file of the school''s own. Fired only by the trigger on case_files.';
create trigger case_files_place before insert on public.case_files
  for each row execute function public.case_files_place();

create table public.case_readings (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  source_id uuid not null,
  -- findings: the general reader (lib/adapting/document-reader.ts). The
  -- rest are the readers that propose set-up.
  reader text not null,
  -- 'read', or why it could not be: no_key, refused, too_long, failed.
  outcome text not null,
  -- What the document is, in a few words, as Rahat read it.
  title text,
  -- The document says more than one reading holds, and is read in parts.
  cut_short boolean not null default false,
  -- What the call used, for the case's cost line; empty when code read it.
  model text,
  input_tokens integer,
  output_tokens integer,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (source_id, case_id) references public.case_sources (id, case_id),
  constraint case_readings_reader_check check (
    reader in ('findings', 'calendar', 'timetable', 'report_card', 'document', 'letterhead', 'salary_sheet', 'staff_list', 'student_list')
  ),
  constraint case_readings_outcome_check check (outcome ~ '^[a-z_]{1,40}$'),
  constraint case_readings_title_check check (title is null or (title = btrim(title) and char_length(title) between 1 and 300)),
  constraint case_readings_model_check check (model is null or char_length(model) between 1 and 100),
  constraint case_readings_tokens_check check (
    (input_tokens is null or input_tokens >= 0) and (output_tokens is null or output_tokens >= 0)
  )
);
comment on table public.case_readings is
  'Each time Rahat read a source of a case: which reader, whether it read it or why not, whether the document said more than one reading holds, and what the call used, for the case''s cost line (docs/adapting-plan.md, sections 5.2 and 7). A record: added by the Rahat team''s own actions and never changed. Read by the Rahat team only.';
alter table public.case_readings enable row level security;
create index case_readings_case_idx on public.case_readings (case_id, school_id);
create index case_readings_source_idx on public.case_readings (source_id);
create trigger case_readings_guard before insert on public.case_readings
  for each row execute function public.case_row_guard();

-- ─── §6 findings and contradictions ─────────────────────────────────────────

create table public.case_findings (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  source_id uuid not null,
  -- The page it is on, counted from 1; empty when the source has no pages.
  page integer,
  -- What kind of statement it is (section 5.1): written policy, what people
  -- do today, one person's preference, or a wish.
  kind text not null,
  -- One plain sentence ("Half-day leave needs the vice principal's
  -- sign-off"), as it stands now.
  sentence text not null,
  -- The source's own words it rests on, as written.
  words text not null default '',
  -- Why it needs a person's eye; empty when the reading is sure.
  unsure text,
  -- The sentence and the kind as Rahat first read them, kept beside the
  -- Rahat team's correction.
  read_sentence text not null,
  read_kind text not null,
  corrected_at timestamptz,
  corrected_by uuid references auth.users(id) on delete set null,
  -- The Rahat team marked it wrong: it is in nothing from here on.
  struck_at timestamptz,
  struck_by uuid references auth.users(id) on delete set null,
  -- How the nightly run sorted it (section 6): it fits a place Rahat
  -- already has, it is written down as a procedure, or it is a gap.
  outcome text,
  -- For "it fits": where Rahat already holds it, as a key from the list
  -- the nightly run's code keeps (a setting's key, or departments, staff…).
  place text,
  -- For a gap: what Rahat would need, and the owner's answer.
  gap_why text,
  owner_answer text,
  -- An earlier finding of the case that says the same: the people behind a
  -- group of findings are counted together (section 5.5).
  same_as uuid,
  -- The night that sorted it.
  night_id uuid,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (source_id, case_id) references public.case_sources (id, case_id),
  foreign key (same_as, case_id) references public.case_findings (id, case_id),
  foreign key (night_id, case_id) references public.case_nights (id, case_id),
  constraint case_findings_page_check check (page is null or page >= 1),
  constraint case_findings_kind_check check (
    kind in ('written_policy', 'practice', 'preference', 'wish')
    and read_kind in ('written_policy', 'practice', 'preference', 'wish')
  ),
  constraint case_findings_sentence_check check (
    sentence = btrim(sentence) and char_length(sentence) between 1 and 2000
    and char_length(read_sentence) between 1 and 2000
  ),
  constraint case_findings_words_check check (char_length(words) <= 8000),
  constraint case_findings_unsure_check check (unsure is null or (unsure = btrim(unsure) and char_length(unsure) between 1 and 2000)),
  constraint case_findings_outcome_check check (outcome is null or outcome in ('fits', 'written_down', 'gap')),
  constraint case_findings_place_check check (
    place is null or (outcome is not distinct from 'fits' and place ~ '^[a-z0-9_.]{1,80}$')
  ),
  constraint case_findings_gap_check check (
    (gap_why is null or (outcome is not distinct from 'gap' and gap_why = btrim(gap_why) and char_length(gap_why) between 1 and 1000))
    and (owner_answer is null or (outcome is not distinct from 'gap' and owner_answer in ('build_for_every_school', 'not_planned')))
  ),
  constraint case_findings_same_check check (same_as is null or same_as <> id)
);
comment on table public.case_findings is
  'Every finding of a case: one plain sentence about how the school works, the source and page it came from, the source''s own words, what kind of statement it is, and why it needs a person''s eye when Rahat was not sure (docs/adapting-plan.md, section 5.1). The sentence and kind as Rahat first read them stay beside the Rahat team''s correction, which is stamped with who made it the moment either changes; a wrong finding is marked struck. The nightly run sorts each into fits, written down or gap (section 6), and links one that says the same as an earlier one. Read and written by the Rahat team only.';
alter table public.case_findings enable row level security;
create index case_findings_case_idx on public.case_findings (case_id, school_id);
create index case_findings_source_idx on public.case_findings (source_id);
create index case_findings_same_idx on public.case_findings (same_as) where same_as is not null;
create index case_findings_night_idx on public.case_findings (night_id) where night_id is not null;
create trigger case_findings_guard before insert or update on public.case_findings
  for each row execute function public.case_row_guard(
    'fixed:source_id', 'fixed:page', 'fixed:words',
    'keep:sentence:read_sentence', 'keep:kind:read_kind',
    'edit:corrected_at:corrected_by:sentence:kind', 'mark:struck_at:struck_by'
  );

create table public.case_contradictions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- One sentence on what disagrees.
  what text not null,
  -- The night that found it. Empty: the Rahat team noted it by hand.
  night_id uuid,
  -- Rahat never settles one (section 10): the heads choose in the plan.
  chosen_finding_id uuid,
  chosen_at timestamptz,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (night_id, case_id) references public.case_nights (id, case_id),
  foreign key (chosen_finding_id, case_id) references public.case_findings (id, case_id),
  constraint case_contradictions_what_check check (what = btrim(what) and char_length(what) between 1 and 1000),
  constraint case_contradictions_chosen_check check ((chosen_finding_id is null) = (chosen_at is null))
);
comment on table public.case_contradictions is
  'Where a school said two things: a sentence on what disagrees, and the findings set against each other (case_contradiction_findings). Rahat lists a contradiction and never settles it; the school''s heads choose in the week-two plan (docs/adapting-plan.md, sections 5.3, 5.5 and 10). Read and written by the Rahat team only.';
alter table public.case_contradictions enable row level security;
create index case_contradictions_case_idx on public.case_contradictions (case_id, school_id);
create trigger case_contradictions_guard before insert or update on public.case_contradictions
  for each row execute function public.case_row_guard('fixed:night_id');

create table public.case_contradiction_findings (
  contradiction_id uuid not null,
  finding_id uuid not null,
  case_id uuid not null,
  school_id uuid not null,
  primary key (contradiction_id, finding_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (contradiction_id, case_id) references public.case_contradictions (id, case_id),
  foreign key (finding_id, case_id) references public.case_findings (id, case_id)
);
comment on table public.case_contradiction_findings is
  'The findings a contradiction sets against each other: two or more, from at least two sources. Read, linked and unlinked by the Rahat team only.';
alter table public.case_contradiction_findings enable row level security;
create index case_contradiction_findings_finding_idx on public.case_contradiction_findings (finding_id);
create index case_contradiction_findings_case_idx on public.case_contradiction_findings (case_id, school_id);

create table public.case_question_findings (
  question_id uuid not null,
  finding_id uuid not null,
  case_id uuid not null,
  school_id uuid not null,
  primary key (question_id, finding_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (question_id, case_id) references public.case_questions (id, case_id),
  foreign key (finding_id, case_id) references public.case_findings (id, case_id)
);
comment on table public.case_question_findings is
  'The findings a question is about. Read, linked and unlinked by the Rahat team only.';
alter table public.case_question_findings enable row level security;
create index case_question_findings_finding_idx on public.case_question_findings (finding_id);
create index case_question_findings_case_idx on public.case_question_findings (case_id, school_id);

-- ─── §7 the week-two plan and the go-ahead ──────────────────────────────────

create table public.case_plans (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  version_no integer not null,
  -- The plan as code made it from the findings, in sections; it never says
  -- who said what (section 5.5).
  body jsonb not null,
  -- The owner's check before the heads see it (decision 4).
  checked_at timestamptz,
  checked_by uuid references auth.users(id) on delete set null,
  -- The heads' go-ahead, recorded by the owner: when they gave it, who on
  -- the Rahat team recorded it, and who gave it, in his words.
  go_ahead_at timestamptz,
  go_ahead_by uuid references auth.users(id) on delete set null,
  go_ahead_from text,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  unique (case_id, version_no),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  constraint case_plans_version_check check (version_no >= 1),
  constraint case_plans_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 2097152),
  constraint case_plans_go_ahead_check check (
    (go_ahead_at is null) = (go_ahead_from is null)
    and (go_ahead_at is null or checked_at is not null)
    and (go_ahead_from is null or (go_ahead_from = btrim(go_ahead_from) and char_length(go_ahead_from) between 1 and 300))
  )
);
comment on table public.case_plans is
  'The plan for the school''s heads at the start of week two, each version as code made it from the case''s findings, with the owner''s check before the heads see it and the heads'' go-ahead as the owner recorded it (docs/adapting-plan.md, section 5.5; the owner''s decisions 3 and 4). A plan never changes: a change is a new version. At most one version of a case carries the go-ahead, and only one the owner checked. Read and written by the Rahat team only; what the school''s admin and heads read is made from it, with no names, by later pull requests.';
alter table public.case_plans enable row level security;
create unique index case_plans_go_ahead_uq on public.case_plans (case_id) where go_ahead_at is not null;
create index case_plans_case_idx on public.case_plans (case_id, school_id);
create trigger case_plans_guard before insert or update on public.case_plans
  for each row execute function public.case_row_guard(
    'fixed:version_no', 'fixed:body', 'mark:checked_at:checked_by', 'mark:go_ahead_at:go_ahead_by'
  );

-- ─── §8 who reads what ──────────────────────────────────────────────────────

revoke all on public.rahat_team_members from anon, authenticated, service_role;
revoke all on public.onboarding_cases from anon, authenticated, service_role;
revoke all on public.case_people from anon, authenticated, service_role;
revoke all on public.case_nights from anon, authenticated, service_role;
revoke all on public.case_questions from anon, authenticated, service_role;
revoke all on public.case_sources from anon, authenticated, service_role;
revoke all on public.case_source_replies from anon, authenticated, service_role;
revoke all on public.case_proposals from anon, authenticated, service_role;
revoke all on public.case_files from anon, authenticated, service_role;
revoke all on public.case_readings from anon, authenticated, service_role;
revoke all on public.case_findings from anon, authenticated, service_role;
revoke all on public.case_contradictions from anon, authenticated, service_role;
revoke all on public.case_contradiction_findings from anon, authenticated, service_role;
revoke all on public.case_question_findings from anon, authenticated, service_role;
revoke all on public.case_plans from anon, authenticated, service_role;

-- The grants say what can ever be done to a table; the rules below say by
-- whom: the Rahat team, and nobody else. No table here takes a delete but
-- the two that only link a finding to a question or a contradiction.
grant select on public.rahat_team_members to authenticated;
grant select, insert on public.onboarding_cases to authenticated;
grant select, insert, update on public.case_people to authenticated;
grant select, insert, update on public.case_nights to authenticated;
grant select, insert, update on public.case_questions to authenticated;
grant select, insert, update on public.case_sources to authenticated;
grant select, insert on public.case_source_replies to authenticated;
grant select, insert, update on public.case_proposals to authenticated;
grant select, insert on public.case_files to authenticated;
grant select, insert on public.case_readings to authenticated;
grant select, insert, update on public.case_findings to authenticated;
grant select, insert, update on public.case_contradictions to authenticated;
grant select, insert, delete on public.case_contradiction_findings to authenticated;
grant select, insert, delete on public.case_question_findings to authenticated;
grant select, insert, update on public.case_plans to authenticated;

create policy rahat_team_members_team_read on public.rahat_team_members
  for select to authenticated using ((select public.is_rahat_team()));

create policy onboarding_cases_team_read on public.onboarding_cases
  for select to authenticated using ((select public.is_rahat_team()));
create policy onboarding_cases_team_add on public.onboarding_cases
  for insert to authenticated with check ((select public.is_rahat_team()));

create policy case_people_team_read on public.case_people
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_people_team_add on public.case_people
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_people_team_change on public.case_people
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_nights_team_read on public.case_nights
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_nights_team_add on public.case_nights
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_nights_team_change on public.case_nights
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_questions_team_read on public.case_questions
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_questions_team_add on public.case_questions
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_questions_team_change on public.case_questions
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_sources_team_read on public.case_sources
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_sources_team_add on public.case_sources
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_sources_team_change on public.case_sources
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_source_replies_team_read on public.case_source_replies
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_source_replies_team_add on public.case_source_replies
  for insert to authenticated with check ((select public.is_rahat_team()));

create policy case_proposals_team_read on public.case_proposals
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_proposals_team_add on public.case_proposals
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_proposals_team_change on public.case_proposals
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_files_team_read on public.case_files
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_files_team_add on public.case_files
  for insert to authenticated with check ((select public.is_rahat_team()));

create policy case_readings_team_read on public.case_readings
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_readings_team_add on public.case_readings
  for insert to authenticated with check ((select public.is_rahat_team()));

create policy case_findings_team_read on public.case_findings
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_findings_team_add on public.case_findings
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_findings_team_change on public.case_findings
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_contradictions_team_read on public.case_contradictions
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_contradictions_team_add on public.case_contradictions
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_contradictions_team_change on public.case_contradictions
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

create policy case_contradiction_findings_team_read on public.case_contradiction_findings
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_contradiction_findings_team_add on public.case_contradiction_findings
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_contradiction_findings_team_unlink on public.case_contradiction_findings
  for delete to authenticated using ((select public.is_rahat_team()));

create policy case_question_findings_team_read on public.case_question_findings
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_question_findings_team_add on public.case_question_findings
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_question_findings_team_unlink on public.case_question_findings
  for delete to authenticated using ((select public.is_rahat_team()));

create policy case_plans_team_read on public.case_plans
  for select to authenticated using ((select public.is_rahat_team()));
create policy case_plans_team_add on public.case_plans
  for insert to authenticated with check ((select public.is_rahat_team()));
create policy case_plans_team_change on public.case_plans
  for update to authenticated using ((select public.is_rahat_team())) with check ((select public.is_rahat_team()));

-- The Rahat team's list of schools: each school's name and address, and its
-- case when one is open. The schools table itself stays its own staff's.
create or replace function public.team_schools()
returns table (school_id uuid, slug text, name text, case_id uuid, case_opened_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select sc.id, sc.slug, sc.name, c.id, c.added_at
    from public.schools sc
    left join public.onboarding_cases c on c.school_id = sc.id
   where public.is_rahat_team()
   order by sc.name, sc.id;
$$;
revoke execute on function public.team_schools() from public, anon;
grant execute on function public.team_schools() to authenticated;
comment on function public.team_schools() is
  'For the Rahat team: every school''s id, web address and name, with its case and when it was opened, or empty where none is open. Nothing for anyone else. It gives the team nothing else of a school''s: the schools table stays its own staff''s.';

-- A case's file is read by the Rahat team, beside the rule the school's own
-- staff read their files by (files_read, which never matches a case's file:
-- nobody at the school uploaded it, and nothing of the school's refers to it).
create policy files_case_read on public.files
  for select to authenticated
  using (
    (select public.is_rahat_team())
    and exists (select 1 from public.case_files cf where cf.file_id = files.id)
  );

-- As 20261112200000 made it, and a case's files: the photo stays in the
-- case file (the owner's decision 16), so the clock never erases one.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file)
      or exists (select 1 from public.case_files cf where cf.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice, a presentation''s picture or a school''s case file refers to the file. Called only by the documents functions.';

reset lock_timeout;
