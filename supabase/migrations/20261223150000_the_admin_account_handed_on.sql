-- The admin account handed on to the next person (audit F-029 and F-039;
-- Harsh, 16 December 2026).
--
-- WHY. The admin is a separate account with its own sign-in, never a
-- responsibility switched on for a teacher (F-029: "admin is its own separate
-- account ... with its own login details"). When the person who holds it
-- leaves, "the account stays as it is. It is just handed over to the next
-- person who is assigned to be the admin" (F-039), and "I'm gonna leave it up
-- to the principal to assign the next person who takes the responsibility of
-- an admin" (Harsh, 16 December 2026, 11:55 AM). Until now nothing handed it
-- on: the principal had no step for it, and giving the account a last day
-- would have shut the school out of its own admin account.
--
-- WHAT IT DOES. Mrs Kapoor (principal) hands the admin account Anita held to
-- Kavita: she types Kavita's name and an address of Kavita's that signs in to
-- nothing else in Rahat. The account stays the same account, with the same
-- work: its working files and drafts, the notices it sent, the school's
-- settings and every record it made. What was Anita's own does not pass to
-- Kavita, because nobody but its owner reads a diary or a chat with Rahat,
-- the admin included (audit F-026 and E8b, 8 December 2026), and a leaver's
-- diary and chats never pass on (docs/leaving.md). So:
--   §1 staff.held_since: when the account's present holder took it over;
--      null while its first holder has it. Only a hand-over sets it.
--   §2 in_my_time(school, at): whether something kept from the time "at"
--      belongs to the signed-in person's own time on their account there;
--      my_own_pay_from(school): the first month whose payslip is theirs, so
--      My pay never shows the person before's pay as the next holder's;
--      pay_names_in_month(school, month): the name and address an account
--      handed on since carried in a month, so Salaries, its pay sheet and a
--      payslip's PDF name the person before on their own months;
--      admin_hand_over_months(school): where each holder's months begin, so
--      the pay sheet counts an employee code only within one holder's
--      months; only the hand-over itself writes the line these read
--      (admin_handed_on_line_guard).
--   §3 hand_on_admin_account(): the principal in force, or another admin
--      (never the account's own holder), hands an admin account on. It puts
--      the next person's name and address on the account, clears the phone
--      number of the person before, records the time, and at once erases
--      what is erased when someone leaves (docs/leaving.md, "erased"): the
--      diary (answering its Supermemory copies to remove), chats with Rahat
--      and their steps, cards, scheduled tasks, own skills, reminders and
--      the habit records with the skill offers found in them, and what Rahat
--      learned about how the person before works; it switches "Let Rahat
--      work while I'm gone" off and forgets the remembered devices. It
--      closes each one-to-one conversation with a colleague still open, with
--      Rahat's line naming who looks after the account now (line
--      'handed_on'), and each salary question the person before asked, with
--      Rahat's line telling Finance to reach them directly (but not a
--      colleague's accepted request to take today's attendance register,
--      which gives them that register). A conversation that stays open
--      with the account (with a family, the Office or a department) goes on
--      in the next holder's name, as its asker or its recipient; the two
--      guards that keep a conversation as it was sent, requests_guard() and
--      request_recipients_guard(), let that one change through and no
--      other, and what anyone wrote keeps its writer's name. It clears a last day the person
--      before was given and settles their open notice of leaving, since the
--      account stays. In the same transaction it moves the sign-in, as
--      GoTrue's admin update moves it (the address, confirmed, in auth.users
--      and the email identity, with every pending address change, code and
--      phone cleared), and ends every session (auth.sessions,
--      auth.refresh_tokens): nothing else is left half done that the person
--      before could still use, or write to the account through. Rahat's
--      server then tells both addresses and removes the diary's copies,
--      writing a line for each step (admin_hand_on_finished()); Rahat's
--      clock finishes a step nobody did (admin_hand_ons_to_finish()). An
--      account whose sign-in opens another account too (staff elsewhere, a
--      driver's or marshal's bus sign-in in staff.bus_user_id anywhere, or a
--      family's) is not handed on, so nothing else passes with it. The
--      check waits for any step that is giving that sign-in a place at the
--      same moment (the per-account lock of staff_b_bus_sign_in() and
--      add_rahat_team_member()), and handed_on_sign_in_guard() refuses one
--      that comes after the hand-over still naming the old address (hint
--      admin_hand_on_moved): School Two, which looked Anita's address up
--      before her account became Kavita's, cannot then give Kavita's
--      sign-in a place there under Anita's name.
--      admin_hand_on_offered() asks its first three refusals as a question,
--      for the person's page.
--   §4 staff_role_write_guard(): the hand-over may change only the name,
--      the address and the phone, and clear a last day the person before
--      was given; held_since changes only by a hand-over;
--      and an admin account is given a last day only while another admin
--      account with a sign-in has none, so the school is never locked out
--      (hint admin_account_stays).
--   §5 What stays kept from before is closed to the next holder: the
--      signature picture (rows and files are never changed or deleted, so
--      signature_images_own_read, my_signature_image(), file_readable() and
--      a check on every signature recorded leave out a picture saved before
--      the hand-over), and the one-to-one messages between the account and
--      a colleague from before it, with the salary questions the account
--      asked (requests_i_see(), request_side_of_me()), a notice of leaving
--      the person before gave (staff_leaving_notices_read), and the feedback
--      they sent the Rahat team (feedback_to_rahat_own). Other messages with
--      families, the Office and departments are the school's business, not a
--      person's, and stay. request_messages takes Rahat's new line
--      'handed_on'.
--   §6 staff_patterns_to_check(): what Rahat learns about how the account
--      works (Part B of its page on People) comes only from what it did
--      after the hand-over; the hand-over erases what was learned before.
--
-- HINTS: admin_hand_on_who, admin_hand_on_account, admin_hand_on_own,
-- admin_hand_on_shared, admin_hand_on_name, admin_hand_on_email,
-- admin_hand_on_same, admin_hand_on_taken, admin_hand_on_moved,
-- admin_account_stays, staff_held_since, signing_image.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new nullable column nothing deployed
-- writes, null on every row, so every rule that reads it answers as before;
-- new functions nothing deployed calls; one more value Rahat's own lines in
-- a conversation may take, which the deployed screens show as any Rahat
-- line, by its words; requests_i_see() and
-- request_side_of_me() (20261222060000) and staff_patterns_to_check()
-- (20261214040000) keep their latest bodies with only the hand-over's lines
-- added, as do requests_guard() (20261110150000) and
-- request_recipients_guard() (20261122050000), which only let one more
-- change through, and only for an account handed on. The new triggers on
-- staff and guardians (handed_on_sign_in_guard()) refuse only a sign-in
-- that was handed on, which needs held_since, so they refuse nothing the
-- deployed app does; they wait on the same per-account lock that the
-- deployed bus sign-in and Rahat team steps already take, held for a few
-- milliseconds. One rule is new for the deployed app: the
-- Staff page offers a last day on the admin account, and the guard now
-- refuses it on a school's last admin account. Until this pull request's code
-- is live, that refusal reads as "the last day is before the joining day";
-- production holds no accounts (checked 10 November 2026, CLAUDE.md), so
-- nobody meets it in the minutes between the push and the merge.
--
-- REVERSE: supabase/reverse/20261223150000_the_admin_account_handed_on.sql.

set lock_timeout = '10s';

-- ─── §1 when the present holder took the account over ──────────────────────

alter table public.staff add column held_since timestamptz;
comment on column public.staff.held_since is
  'For an admin account: when its present holder took it over (hand_on_admin_account(), audit F-039); null while its first holder has it. What the account kept from before (its signature picture, its one-to-one messages) is not the present holder''s (in_my_time()). Set only by a hand-over.';

-- ─── §2 the signed-in person's own time on their account ───────────────────

create or replace function public.in_my_time(s uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.staff st
     where st.school_id = s and st.user_id = (select auth.uid())
       and st.held_since is not null and p_at < st.held_since
  );
$$;
revoke execute on function public.in_my_time(uuid, timestamptz) from public, anon, service_role;
grant execute on function public.in_my_time(uuid, timestamptz) to authenticated;
comment on function public.in_my_time(uuid, timestamptz) is
  'Whether something the signed-in person''s account at a school kept from a time belongs to their own time on it: true unless the account was handed on to them after that time (staff.held_since, audit F-039).';

-- My pay (lib/pay/reads.ts) starts at the next holder's own months: Kavita
-- never sees Anita's payslips as her own, and they stay the school's record
-- of Anita on Salaries (the coordinator, 22 December 2026). A payslip names a
-- month, so her own pay starts at the first month beginning on or after the
-- day she took the account over: on 1 December, December; on 22 December,
-- January, since December's payslip names Anita's days too.
create or replace function public.my_own_pay_from(s uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (date_trunc('month', ((st.held_since at time zone 'Asia/Kolkata')::date - 1)::timestamp) + interval '1 month')::date
    from public.staff st
   where st.school_id = s and st.user_id = (select auth.uid()) and st.held_since is not null;
$$;
revoke execute on function public.my_own_pay_from(uuid) from public, anon, service_role;
grant execute on function public.my_own_pay_from(uuid) to authenticated;
comment on function public.my_own_pay_from(uuid) is
  'The first month whose payslip is the signed-in person''s own on their account at a school: the first beginning on or after the day the admin account was handed on to them (staff.held_since, audit F-039), or null for an account nobody handed on. My pay reads from it (lib/pay/reads.ts).';

-- Salaries and a payslip's PDF name the person by the staff row, which the
-- hand-over renames, so Anita's own months would read as Kavita's. For a
-- month before an admin account's holder's own months began (as
-- my_own_pay_from() counts them), this names the holder of that month: the
-- person before the first hand-over that came after it, from the hand-over's
-- event. Only for those who read the school's payslips (schools_i_see_pay(),
-- the payslips' own read rule since 20261223070000: "See salaries" or "Look
-- after salaries"), and only accounts handed on since.
create or replace function public.pay_names_in_month(p_school uuid, p_month date)
returns table (staff_id uuid, name text, email text)
language sql stable security definer set search_path = '' as $$
  select distinct on (e.entity_id) e.entity_id, e.payload->>'previous_name', e.payload->>'previous_email'
    from public.events e
   where e.school_id = p_school and e.entity_type = 'staff'
     and e.action = 'staff.admin_account_handed_on'
     and (date_trunc('month', ((e.created_at at time zone 'Asia/Kolkata')::date - 1)::timestamp) + interval '1 month')::date > p_month
     and p_school in (select public.schools_i_see_pay())
   order by e.entity_id, e.created_at;
$$;
revoke execute on function public.pay_names_in_month(uuid, date) from public, anon, service_role;
grant execute on function public.pay_names_in_month(uuid, date) to authenticated;
comment on function public.pay_names_in_month(uuid, date) is
  'For the school''s payslips of a month, the name and sign-in address each admin account handed on since carried then (audit F-039): the person before the first hand-over whose next holder''s own months began after it. Only for those who read the school''s payslips (schools_i_see_pay()). Salaries, its pay sheet and a payslip''s PDF use it in place of the staff row''s.';

-- The pay sheet also knows a person by the employee code an earlier payslip
-- carried, and Anita's code would otherwise still mean the account in
-- Kavita's months: a January row "Anita Rao, EMP-014" would be saved as
-- Kavita's payslip. So it counts a code only from payslips of the same
-- holder's months, and needs where each holder's months begin: for every
-- hand-over of an admin account, the next holder's first own month, as
-- my_own_pay_from() and pay_names_in_month() count it. Only for those who
-- read the school's payslips, as pay_names_in_month().
create or replace function public.admin_hand_over_months(p_school uuid)
returns table (staff_id uuid, first_month date)
language sql stable security definer set search_path = '' as $$
  select e.entity_id,
         (date_trunc('month', ((e.created_at at time zone 'Asia/Kolkata')::date - 1)::timestamp) + interval '1 month')::date
    from public.events e
   where e.school_id = p_school and e.entity_type = 'staff'
     and e.action = 'staff.admin_account_handed_on'
     and p_school in (select public.schools_i_pay())
   order by e.entity_id, e.created_at;
$$;
revoke execute on function public.admin_hand_over_months(uuid) from public, anon, service_role;
grant execute on function public.admin_hand_over_months(uuid) to authenticated;
comment on function public.admin_hand_over_months(uuid) is
  'For each hand-over of an admin account at the school, the next holder''s first own month (audit F-039), so the pay sheet counts an employee code only from payslips of the same holder''s months. Only for those who read the school''s payslips.';

-- Only hand_on_admin_account() writes a hand-over's line, and only
-- admin_hand_on_finished() (§3) the line that a step of it is done, which
-- decides whether Rahat's clock still tells an address or removes a copy.
-- events_member_insert lets any member of staff add a row to the ledger, and
-- pay_names_in_month() and admin_hand_over_months() read this line, so a line
-- typed by anyone else would rename a colleague's payslips: refused, as
-- leave_emergency_corrected_line_guard() refuses a correction's line.
create function public.admin_handed_on_line_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'only the database records that an admin account was handed on'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.admin_handed_on_line_guard() from public, anon, authenticated, service_role;
create trigger admin_handed_on_line_guard
  before insert on public.events
  for each row when (new.action in ('staff.admin_account_handed_on', 'staff.admin_hand_on_finished'))
  execute function public.admin_handed_on_line_guard();

-- ─── §3 handing the account on ──────────────────────────────────────────────

-- The account's sign-in moves to the next holder's address as GoTrue's admin
-- update moves it: the address, confirmed, on the account and on its email
-- identity (whose email column follows its identity_data), with every
-- pending address change, code and token cleared and no phone left to sign
-- in with, since GoTrue's own code check needs no session. Every session
-- ends: GoTrue refuses a token whose session row is gone and the app asks
-- GoTrue on every request (auth_end_sessions()), so the person before is
-- signed out at once. Called only inside hand_on_admin_account() and
-- admin_hand_on_settle(), which have checked the account and the address:
-- nobody may call it.
create function public.admin_hand_on_sign_in(p_user uuid, p_email text) returns void
language plpgsql set search_path = '' as $$
begin
  update auth.users u
     set email = p_email, email_confirmed_at = coalesce(u.email_confirmed_at, now()), updated_at = now(),
         email_change = '', email_change_token_new = '', email_change_token_current = '',
         email_change_confirm_status = 0, email_change_sent_at = null,
         confirmation_token = '', recovery_token = '', reauthentication_token = '',
         phone = null, phone_confirmed_at = null, phone_change = '', phone_change_token = '',
         phone_change_sent_at = null
   where u.id = p_user;
  update auth.identities i
     set identity_data = coalesce(i.identity_data, '{}'::jsonb)
                         || jsonb_build_object('email', p_email, 'email_verified', true),
         updated_at = now()
   where i.user_id = p_user and i.provider = 'email';
  if to_regclass('auth.one_time_tokens') is not null then
    execute 'delete from auth.one_time_tokens where user_id = $1' using p_user;
  end if;
  delete from auth.refresh_tokens t where t.user_id = p_user::text;
  delete from auth.sessions s where s.user_id = p_user;
end;
$$;
revoke execute on function public.admin_hand_on_sign_in(uuid, text) from public, anon, authenticated, service_role;

-- A conversation that stays open with the account (with a family, the
-- Office or a department) goes on in the next holder's name, or the other
-- side reads Kavita's replies announced as Anita's ("Anita Rao replied",
-- lib/requests/news.ts; part 64's first review of #1571): the hand-over puts
-- the account's present name on the asker, or on the recipient the account
-- is, of each one. A conversation is otherwise kept as it was sent, so the
-- two guards let exactly that through, and nothing else: the account's
-- present name, on an account handed on since the conversation reached it,
-- while it is open. What anyone wrote in it keeps its writer's name
-- (request_messages.author_name). 20261110150000's requests_guard() and
-- 20261122050000's request_recipients_guard(), each with that.
create or replace function public.requests_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_empty text[] := array['asker_staff_id', 'sent_by', 'about_section_id', 'closed_by'];
  v_open text[] := array['state', 'closed_at', 'closed_side', 'decline_reason', 'decline_words',
                         'last_message_at', 'last_message_side', 'expires_on'];
  v_named text[] := '{}';
begin
  -- One already closed stays as it was by the last rule below.
  if new.asker_name is distinct from old.asker_name and new.state = 'open'
     and old.asker_kind = 'staff'
     and exists (select 1 from public.staff st
                  where st.id = old.asker_staff_id and st.school_id = old.school_id
                    and st.held_since is not null and st.held_since >= old.sent_at
                    and st.full_name = new.asker_name) then
    v_named := array['asker_name'];
  end if;
  if exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_empty) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
         and not (e.key = 'closed_by' and old.state = 'open' and new.state <> 'open')
     )
     or (to_jsonb(new) - v_empty - v_open - v_named) is distinct from (to_jsonb(old) - v_empty - v_open - v_named)
     or (old.state <> 'open' and (to_jsonb(new) - v_empty) is distinct from (to_jsonb(old) - v_empty)) then
    raise exception 'a request is kept as it was sent (request %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;

create or replace function public.request_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_named boolean;
begin
  v_named := new.name is distinct from old.name and old.current and new.current and old.kind = 'staff'
    and exists (select 1 from public.requests r
                 where r.id = old.request_id and r.school_id = old.school_id and r.state = 'open')
    and exists (select 1 from public.staff st
                 where st.id = old.staff_id and st.school_id = old.school_id
                   and st.held_since is not null and st.held_since >= old.reached_at
                   and st.full_name = new.name);
  if (new.request_id, new.school_id, new.kind, new.student_id, new.via,
      case when v_named then old.name else new.name end, new.label, new.reached_at,
      new.department_id, new.job_id)
       is distinct from (old.request_id, old.school_id, old.kind, old.student_id, old.via, old.name, old.label, old.reached_at,
      old.department_id, old.job_id)
     or (new.staff_id is not null and new.staff_id is distinct from old.staff_id)
     or (new.via_section_id is not null and new.via_section_id is distinct from old.via_section_id)
     or (new.via_teaching_group_id is not null and new.via_teaching_group_id is distinct from old.via_teaching_group_id)
     or (new.current and not old.current)
     or (old.moved_at is not null and (new.moved_at, new.moved_reason) is distinct from (old.moved_at, old.moved_reason))
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at
         and not (new.accepted_at is null and new.accepted_by is null
                  and new.kind in ('office', 'department')
                  and not exists (
                    select 1 from public.staff st
                    where st.id = new.claimed_by and st.school_id = new.school_id and st.user_id = old.accepted_by
                  )))
     or (old.accepted_by is not null and new.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.first_reply_at is not null and new.first_reply_at is distinct from old.first_reply_at) then
    raise exception 'who a request reached stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;

create or replace function public.hand_on_admin_account(p_school uuid, p_staff uuid, p_name text, p_email text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_target public.staff%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_old_email text;
  v_before_name text;
  v_copies text[];
  v_diary integer;
  v_chats integer;
  v_steps integer;
  v_cards integer;
  v_tasks integer;
  v_skills integer;
  v_reminders integer;
  v_habits integer;
  v_lines integer;
  v_offers integer;
  v_talks integer;
  v_n integer;
  v_event bigint;
  v_by_name text;
  v_notice uuid;
begin
  if v_me is null then
    raise exception 'sign in first'
      using errcode = 'insufficient_privilege', hint = 'admin_hand_on_who';
  end if;
  -- One hand-over at a time in a school, and none beside a last day.
  perform 1 from public.schools where id = p_school for no key update;

  if not public.is_admin(p_school) and not exists (
    select 1 from public.staff st
     where st.school_id = p_school and st.user_id = v_me and st.role = 'principal'
       and (st.left_on is null or st.left_on >= v_today)
  ) then
    raise exception 'only the principal or an admin hands on the admin account'
      using errcode = 'insufficient_privilege', hint = 'admin_hand_on_who';
  end if;

  select * into v_target from public.staff st
   where st.id = p_staff and st.school_id = p_school and st.role = 'admin' and st.user_id is not null
     and (st.left_on is null or st.left_on >= v_today)
   for update;
  if v_target.id is null then
    raise exception 'that is not an admin account in use at this school'
      using errcode = 'check_violation', hint = 'admin_hand_on_account';
  end if;
  if v_target.user_id = v_me then
    raise exception 'the principal or another admin hands on an admin account, never its holder'
      using errcode = 'insufficient_privilege', hint = 'admin_hand_on_own';
  end if;
  -- One at a time for this sign-in, with every step that gives it a place at
  -- a school or a family (staff_b_bus_sign_in(), rahat_team_account_guard(),
  -- handed_on_sign_in_guard() below, add_rahat_team_member()): School Two
  -- saving Anita as its bus marshal at this very moment is waited for, and
  -- seen by the check below; one that comes after this hand-over waits for
  -- it, and is refused by handed_on_sign_in_guard(), since the sign-in it
  -- carries is Kavita's by then (part 68's second reading of #1571).
  perform pg_advisory_xact_lock(hashtextextended('rahat_team_account:' || v_target.user_id::text, 0));
  -- A driver's or marshal's sign-in is kept in staff.bus_user_id
  -- (20261223130000), so the other account may be either column: Anita,
  -- School One's admin and School Two's bus marshal, would hand Kavita that
  -- school's bus and its children (part 68's reading of #1571 with #1875).
  if exists (select 1 from public.staff st where v_target.user_id in (st.user_id, st.bus_user_id) and st.id <> v_target.id)
     or exists (select 1 from public.guardians g where g.user_id = v_target.user_id) then
    raise exception 'this sign-in opens another account too, so it is not handed on'
      using errcode = 'check_violation', hint = 'admin_hand_on_shared';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'the next holder''s name is 1 to 80 characters'
      using errcode = 'check_violation', hint = 'admin_hand_on_name';
  end if;
  -- Only an address Supabase's sign-in takes: the form the HTML standard
  -- calls a valid email address, which GoTrue checks before it sends a code
  -- (and Rahat's own dot after the @). Anything looser, such as an address
  -- with a comma pasted from a list, would move the sign-in to an address
  -- nobody can sign in with (part 45's third review of #1571). The same
  -- check is checkHandOn()'s, in lib/staff-page/hand-on.ts.
  if char_length(v_email) > 254
     or v_email !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$' then
    raise exception 'that is not an email address'
      using errcode = 'check_violation', hint = 'admin_hand_on_email';
  end if;
  select u.email into v_old_email from auth.users u where u.id = v_target.user_id;
  if lower(coalesce(v_old_email, '')) = v_email then
    raise exception 'this address already signs in to the account'
      using errcode = 'check_violation', hint = 'admin_hand_on_same';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email and u.id <> v_target.user_id) then
    raise exception 'this address signs in to another account in Rahat'
      using errcode = 'check_violation', hint = 'admin_hand_on_taken';
  end if;

  -- The sign-in moves in this same transaction (below), so the name on the
  -- row and the address that signs in always change together: the person
  -- before is the one the row names.
  v_before_name := v_target.full_name;

  -- The sign-in moves here, in the same transaction as everything else, so
  -- nothing is left half done that the person before could still use
  -- (admin_hand_on_sign_in(), above): every session ends, and Rahat's server
  -- settles the account straight after (admin_hand_on_settle(), §3a). Another
  -- account taking the address in the same instant fails this transaction on
  -- auth.users' own unique address, and nothing is changed.
  perform public.admin_hand_on_sign_in(v_target.user_id, v_email);

  -- The account's own row: the next holder's name and address, no phone of
  -- the person before, no last day the person before was given (the
  -- account stays, with the next holder: kept, Kavita would be shut out of
  -- it the day after), and when it was handed on. staff_role_write_guard()
  -- lets exactly this through, for this row, inside this function.
  perform set_config('rahat.handing_on_admin', v_target.id::text, true);
  update public.staff st
     set full_name = v_name, email = v_email, phone = null, left_on = null, held_since = now()
   where st.id = v_target.id;
  perform set_config('rahat.handing_on_admin', '', true);

  -- A notice of leaving the person before gave and nobody settled yet is
  -- settled by the hand-over: their last day with the account is today, and
  -- it leaves the admin's Waiting for you. Notices from before the hand-over
  -- stay closed to the next holder (staff_leaving_notices_read, §5).
  update public.staff_leaving_notices n
     set settled_at = now(), settled_by_staff_id = public.my_staff_id(p_school), settled_last_day = v_today
   where n.staff_id = v_target.id and n.school_id = p_school
     and n.taken_back_at is null and n.settled_at is null
  returning n.id into v_notice;
  if v_notice is not null then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school, public.my_staff_id(p_school), 'staff_leaving_notice', v_notice, 'staff_leaving_notice.settled',
            jsonb_build_object('staff_id', v_target.id, 'last_day', v_today, 'handed_on', true));
  end if;

  -- One-to-one messages between the account and a colleague (audit F-026):
  -- Rahat cannot tell a question about the school from a personal one, so
  -- none passes to the next holder (the coordinator, 22 December 2026). Each
  -- still open is closed now, and Rahat's line in it tells the colleague who
  -- looks after the account from today; requests_i_see() keeps every one
  -- from before closed to the next holder. One stays open: a colleague's
  -- "I'll do it" to the account's request to take a Section's attendance
  -- register on a day not yet over, which is what gives them that register
  -- (registers_open_on()); it ends with its day, as before, still closed to
  -- the next holder. The salary questions the person
  -- before asked about their own pay go the same way (the next holder's own
  -- pay starts at the hand-over, the coordinator, 22 December 2026), and
  -- Rahat's line tells Finance to reach that person directly. Other
  -- messages with families, the Office and departments stay with the
  -- account.
  with talks as (
    select r.id, r.about_pay from public.requests r
     where r.school_id = p_school and r.state = 'open' and r.asker_kind = 'staff'
       and not (r.closes_by = 'register' and r.about_on >= v_today
                and exists (select 1 from public.request_recipients x
                             where x.request_id = r.id and x.school_id = r.school_id and x.current
                               and x.kind = 'staff' and x.accepted_at is not null))
       and ((r.about_pay and r.asker_staff_id = v_target.id)
            or (not exists (select 1 from public.request_recipients x
                             where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff')
                and (r.asker_staff_id = v_target.id
                     or exists (select 1 from public.request_recipients x
                                 where x.request_id = r.id and x.school_id = r.school_id and x.current
                                   and x.kind = 'staff' and x.staff_id = v_target.id))))
  ),
  closed as (
    update public.requests r
       set state = 'expired', closed_at = now(), closed_side = 'rahat'
      from talks t
     where r.id = t.id
    returning r.id, r.school_id, t.about_pay
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select c.id, c.school_id, 'rahat',
           case when c.about_pay
                then format('%s no longer looks after the admin account, so Rahat closed this salary question. Reach %s directly if it is still open.', v_before_name, v_before_name)
                else format('%s no longer looks after the admin account, so Rahat closed this. %s looks after it from today: write to them if this still needs the admin.', v_before_name, v_name)
           end,
           'handed_on'
      from closed c
    returning request_id
  )
  select count(*) into v_talks from said;

  -- What stays open goes on in the next holder's name (the guards above):
  -- the account as the recipient of a family's question, or of one that came
  -- through Finance, the Office or a department, and as the asker of one to
  -- a family, the Office or a department, the same conversations
  -- requests_i_see() keeps open to the next holder (§5). An open one
  -- between staff alone that is left (a colleague's "I'll do it" on the
  -- account's attendance register request) stays closed to them, and as it
  -- was. Only what reached the account, or what it sent, by the moment of
  -- the hand-over (now(), its held_since) is renamed, which is all the
  -- guards above allow: a family's question that arrives while Hand on is
  -- still running keeps the name it was sent to, and the hand-over goes
  -- through (part 64's second review of #1571).
  update public.request_recipients x set name = v_name
    from public.requests r
   where r.id = x.request_id and r.school_id = x.school_id and r.school_id = p_school and r.state = 'open'
     and x.current and x.kind = 'staff' and x.staff_id = v_target.id and x.reached_at <= now()
     and (r.asker_kind <> 'staff'
          or exists (select 1 from public.request_recipients y
                      where y.request_id = r.id and y.school_id = r.school_id and y.kind <> 'staff'));
  update public.requests r set asker_name = v_name
   where r.school_id = p_school and r.state = 'open' and r.asker_kind = 'staff' and r.asker_staff_id = v_target.id
     and r.sent_at <= now() and not r.about_pay
     and exists (select 1 from public.request_recipients y
                  where y.request_id = r.id and y.school_id = r.school_id and y.kind <> 'staff');

  -- What is erased when someone leaves goes now (docs/leaving.md, the
  -- records marked "erased"; memory_remove_leaver(), rahat_records_upkeep(),
  -- habits_nightly()): the person before can no longer sign in to the
  -- account, and nobody else may read these.
  with gone as (
    delete from public.personal_memory m
     where m.school_id = p_school and m.owner_user_id = v_target.user_id and m.side = 'staff'
    returning m.id, m.copy_document_id
  )
  select coalesce((select array_agg(distinct d.doc order by d.doc)
                     from gone g2
                     cross join lateral (values (g2.id::text), (g2.copy_document_id)) d(doc)
                    where d.doc is not null and d.doc <> ''), '{}'),
         count(*)
    into v_copies, v_diary
    from gone g;
  delete from public.rahat_chats
   where school_id = p_school and user_id = v_target.user_id and side = 'staff';
  get diagnostics v_chats = row_count;
  delete from public.rahat_steps s using public.rahat_runs r
   where r.id = s.run_id and r.school_id = p_school and r.user_id = v_target.user_id and r.side = 'staff';
  get diagnostics v_steps = row_count;
  delete from public.rahat_scheduled_tasks
   where school_id = p_school and user_id = v_target.user_id and side = 'staff';
  get diagnostics v_tasks = row_count;
  delete from public.rahat_cards
   where school_id = p_school and user_id = v_target.user_id and side = 'staff';
  get diagnostics v_cards = row_count;
  delete from public.rahat_skills
   where school_id = p_school and owner_user_id = v_target.user_id and side = 'staff' and scope = 'personal';
  get diagnostics v_skills = row_count;
  delete from public.rahat_reminders
   where school_id = p_school and user_id = v_target.user_id;
  get diagnostics v_reminders = row_count;
  -- The skills Rahat might offer, found in the person before's routines,
  -- first: removing the last habit summary removes them too
  -- (rahat_skill_offers_follow_record()), and the ledger counts them here.
  delete from public.rahat_skill_offers where school_id = p_school and user_id = v_target.user_id;
  get diagnostics v_offers = row_count;
  delete from public.habit_visits where school_id = p_school and user_id = v_target.user_id;
  get diagnostics v_habits = row_count;
  delete from public.habit_summaries where school_id = p_school and user_id = v_target.user_id;
  get diagnostics v_n = row_count;
  v_habits := v_habits + v_n;
  delete from public.habit_arrangement where school_id = p_school and user_id = v_target.user_id;
  get diagnostics v_n = row_count;
  v_habits := v_habits + v_n;
  -- What Rahat learned about how the person before works (Part B of the
  -- account's page on People) is about them, not the next holder: it goes,
  -- and tonight's checks start again from the hand-over (§6).
  delete from public.staff_patterns where school_id = p_school and staff_id = v_target.id;
  get diagnostics v_lines = row_count;
  delete from public.staff_pattern_checks where staff_id = v_target.id;
  update public.rahat_away_switches w set on_since = null, changed_at = now()
   where w.school_id = p_school and w.user_id = v_target.user_id and w.on_since is not null;
  delete from public.rahat_remembered_sign_ins where user_id = v_target.user_id;

  -- The line also keeps what Rahat's server still has to do after this
  -- transaction, so Rahat's clock can finish it if the server stops first
  -- (admin_hand_on_finished(), admin_hand_ons_to_finish()): the two
  -- addresses to tell, who handed it on, and the diary's Supermemory copies
  -- to remove. A copy is named by the document id Supermemory answered and
  -- by the diary row's own id, which Rahat sends as the document's id
  -- (documentFor() in lib/memory/copy.mjs), so a copy sent whose answer
  -- never came back is removed too; one that was never there counts as
  -- removed. The ledger is read by nobody at the school.
  select st.full_name into v_by_name from public.staff st where st.id = public.my_staff_id(p_school);
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'staff', v_target.id, 'staff.admin_account_handed_on',
          jsonb_build_object(
            'user_id', v_target.user_id,
            'previous_name', v_before_name,
            'previous_email', v_old_email,
            'next_name', v_name,
            'next_email', v_email,
            'by_name', v_by_name,
            'last_day_cleared', v_target.left_on,
            'copies', to_jsonb(v_copies),
            'erased', jsonb_build_object(
              'diary', v_diary, 'chats', v_chats, 'steps', v_steps, 'cards', v_cards,
              'tasks', v_tasks, 'skills', v_skills, 'reminders', v_reminders, 'habits', v_habits,
              'offers', v_offers, 'learned', v_lines),
            'messages_closed', v_talks))
  returning id into v_event;

  return jsonb_build_object(
    'hand_over', v_event,
    'user_id', v_target.user_id,
    'previous_name', v_before_name,
    'previous_email', v_old_email,
    'next_name', v_name,
    'copies', to_jsonb(v_copies)
  );
end;
$$;
revoke execute on function public.hand_on_admin_account(uuid, uuid, text, text) from public, anon, service_role;
grant execute on function public.hand_on_admin_account(uuid, uuid, text, text) to authenticated;
comment on function public.hand_on_admin_account(uuid, uuid, text, text) is
  'The principal in force or another admin (never its holder) hands a school''s admin account to the next person (audit F-039; Harsh, 16 December 2026): the account keeps its work and takes the next holder''s name and address, with no phone of the person before; what is erased when someone leaves (the diary, chats with Rahat and their steps, cards, scheduled tasks, own skills, reminders, habit records) goes at once, Rahat stops working for the account while away and forgets its remembered devices. The sign-in moves to the next address and every session ends in the same transaction. Refused for an account whose sign-in opens another account too, an address that signs in elsewhere, or the address it already has. Answers the name and address before and the Supermemory copies to remove; Rahat''s server tells both addresses and removes the copies.';

-- A sign-in handed on is given a new place only with the address it signs in
-- with now. A school that saves someone looks their address up first and then
-- saves the account it found with that address (setup-staff.ts, the bus
-- sign-in, a parent's sign-in). Should Anita's admin account be handed to
-- Kavita between the two, School Two's save would give Kavita's sign-in a place
-- at School Two under Anita's name and address. The address the row names
-- tells the two apart: a sign-in that was handed on (staff.held_since) is
-- placed only under the address it signs in with now. It takes the same lock
-- as the hand-over, so a save that waited for one reads it here.
create function public.handed_on_sign_in_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_account uuid;
  v_row uuid;
  v_signs_in text;
begin
  if tg_table_name = 'staff' then
    v_account := coalesce(new.bus_user_id, new.user_id);
    v_row := new.id;
    if v_account is null or (
      tg_op = 'UPDATE' and new.school_id = old.school_id
      and v_account is not distinct from coalesce(old.bus_user_id, old.user_id)
    ) then
      return new;
    end if;
  else
    v_account := new.user_id;
    if v_account is null or (tg_op = 'UPDATE' and v_account is not distinct from old.user_id) then
      return new;
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rahat_team_account:' || v_account::text, 0));
  if exists (
    select 1 from public.staff a
     where a.user_id = v_account and a.held_since is not null and a.id is distinct from v_row
  ) then
    select lower(u.email) into v_signs_in from auth.users u where u.id = v_account;
    if new.email is null or lower(btrim(new.email)) is distinct from v_signs_in then
      raise exception 'this sign-in was handed on to someone else, so it is given a place here only with the address it signs in with now'
        using errcode = 'check_violation', hint = 'admin_hand_on_moved';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.handed_on_sign_in_guard() from public, anon, authenticated, service_role;
comment on function public.handed_on_sign_in_guard() is
  'Refuses giving a member of staff (user_id or bus_user_id) or a guardian a sign-in that was handed on with an admin account (staff.held_since), unless the row names the address it signs in with now (hint admin_hand_on_moved): a school that looked Anita''s address up before her account was handed to Kavita would otherwise give Kavita''s sign-in a place under Anita''s name. Takes the per-account lock of hand_on_admin_account(), so a save that waited for a hand-over sees it. Fired only by the triggers on staff and guardians.';
-- Named to run after staff_b_bus_sign_in, which settles which column holds the sign-in.
create trigger staff_handed_on_sign_in
  before insert or update of user_id, bus_user_id, school_id on public.staff
  for each row execute function public.handed_on_sign_in_guard();
create trigger guardians_handed_on_sign_in
  before insert or update of user_id on public.guardians
  for each row execute function public.handed_on_sign_in_guard();

-- What is left after the hand-over's transaction is Rahat's server's: it
-- tells the next holder's address (step 'told_next') and the address
-- before (step 'told_before'), each only once its email has gone, and
-- removes the person before's diary copies from Supermemory (step
-- 'copies'). Each step done is a line in the ledger, written here, for
-- Rahat's server and its clock only.
create or replace function public.admin_hand_on_finished(p_hand_over bigint, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.events%rowtype;
begin
  if p_step is null or p_step not in ('told_next', 'told_before', 'copies') then
    raise exception 'a hand-over finishes by telling its two addresses and removing its copies'
      using errcode = 'check_violation', hint = 'admin_hand_on_step';
  end if;
  select * into v_line from public.events e
   where e.id = p_hand_over and e.action = 'staff.admin_account_handed_on';
  if v_line.id is null then
    raise exception 'that is not a hand-over of an admin account'
      using errcode = 'check_violation', hint = 'admin_hand_on_step';
  end if;
  insert into public.events (school_id, entity_type, entity_id, action, payload)
  select v_line.school_id, 'staff', v_line.entity_id, 'staff.admin_hand_on_finished',
         jsonb_build_object('hand_over', v_line.id, 'step', p_step)
   where not exists (
     select 1 from public.events f
      where f.school_id = v_line.school_id and f.entity_type = 'staff' and f.entity_id = v_line.entity_id
        and f.action = 'staff.admin_hand_on_finished'
        and f.payload->>'hand_over' = v_line.id::text and f.payload->>'step' = p_step);
end;
$$;
revoke execute on function public.admin_hand_on_finished(bigint, text) from public, anon, authenticated;
grant execute on function public.admin_hand_on_finished(bigint, text) to service_role;
comment on function public.admin_hand_on_finished(bigint, text) is
  'For Rahat''s server and clock only: records that a step of a hand-over of an admin account is done, the next holder''s address told, the address before told, or the diary''s Supermemory copies removed, once each (audit F-039).';

-- §3a. A sign-in finished in the same instant as the hand-over. GoTrue reads
-- the account without a lock when it checks a code, so a code the person
-- before typed in the same second, read just before the hand-over, is
-- written just after it: GoTrue waits for the hand-over's lock on the
-- account, then writes a session (and an address change confirmed that
-- second writes the address before over the next holder's), and the person
-- before is still in (part 45's third review of #1571). Rahat's server asks
-- for this straight after the hand-over answers: it waits, in GoTrue's
-- order, for any sign-in still writing to the account, and if anything is
-- left (a session, a token, a code, another address) moves the sign-in
-- again, as the hand-over did. Only on the account's latest hand-over and
-- within a minute of it, so the next holder's own sign-in, which takes
-- longer than that to arrive by email, is never ended. A GoTrue write that
-- read the account before the hand-over and has not reached its lock by the
-- time this runs, a far smaller window than a code typed, is not caught.
create or replace function public.admin_hand_on_settle(p_hand_over bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.events%rowtype;
  v_user uuid;
  v_email text;
  v_left boolean;
  v_try integer := 0;
begin
  select * into v_line from public.events e
   where e.id = p_hand_over and e.action = 'staff.admin_account_handed_on';
  if v_line.id is null then
    raise exception 'that is not a hand-over of an admin account'
      using errcode = 'check_violation', hint = 'admin_hand_on_step';
  end if;
  v_user := (v_line.payload->>'user_id')::uuid;
  v_email := lower(coalesce(v_line.payload->>'next_email', ''));
  if v_user is null or v_email = '' or v_line.created_at < now() - interval '1 minute'
     or exists (select 1 from public.events e
                 where e.school_id = v_line.school_id and e.entity_type = 'staff' and e.entity_id = v_line.entity_id
                   and e.action = 'staff.admin_account_handed_on' and e.id > v_line.id) then
    return false;
  end if;
  -- A sign-in that was waiting behind the hand-over's lock takes the account
  -- the moment the hand-over commits, but the account's new row goes to
  -- whoever asks for it first: a quarter of a second lets that sign-in take
  -- it before this looks. Then this waits for it to finish. GoTrue takes the
  -- account and its identity in either order (a code checked: the account
  -- first; an address change confirmed: the identity first), so waiting on
  -- both can meet one of its sign-ins halfway: the database then stops one
  -- of the two, and if it is this one, it waits again.
  perform pg_sleep(0.25);
  loop
    begin
      perform 1 from auth.users u where u.id = v_user for update;
      perform 1 from auth.identities i where i.user_id = v_user for update;
      exit;
    exception when deadlock_detected then
      v_try := v_try + 1;
      if v_try >= 3 then raise; end if;
    end;
  end loop;
  select exists (select 1 from auth.sessions s where s.user_id = v_user)
      or exists (select 1 from auth.refresh_tokens t where t.user_id = v_user::text)
      or exists (select 1 from auth.users u
                  where u.id = v_user
                    and (lower(coalesce(u.email, '')) <> v_email or u.email_confirmed_at is null
                         or coalesce(u.email_change, '') <> '' or coalesce(u.email_change_token_new, '') <> ''
                         or coalesce(u.email_change_token_current, '') <> '' or coalesce(u.confirmation_token, '') <> ''
                         or coalesce(u.recovery_token, '') <> '' or coalesce(u.reauthentication_token, '') <> ''
                         or u.phone is not null or coalesce(u.phone_change, '') <> ''))
      or exists (select 1 from auth.identities i
                  where i.user_id = v_user and i.provider = 'email'
                    and lower(coalesce(i.identity_data->>'email', '')) <> v_email)
    into v_left;
  if not v_left and to_regclass('auth.one_time_tokens') is not null then
    execute 'select exists (select 1 from auth.one_time_tokens where user_id = $1)' into v_left using v_user;
  end if;
  if not v_left then
    return false;
  end if;
  perform public.admin_hand_on_sign_in(v_user, v_email);
  return true;
end;
$$;
revoke execute on function public.admin_hand_on_settle(bigint) from public, anon, authenticated;
grant execute on function public.admin_hand_on_settle(bigint) to service_role;
comment on function public.admin_hand_on_settle(bigint) is
  'For Rahat''s server only, straight after a hand-over of an admin account answers: ends a sign-in the person before finished in the same instant (a session, a code or an address GoTrue wrote just after the hand-over) by moving the sign-in to the next holder''s address again; only on the account''s latest hand-over and within a minute of it. Answers whether anything was ended (audit F-039; part 45''s third review of #1571).';

-- The hand-overs Rahat's clock finishes because nobody did, settled for a
-- while (so it never races Rahat's server finishing a press of Hand on):
-- the next holder still to tell, only for the account's latest hand-over
-- while its sign-in is still that address (a later hand-over, or the
-- holder changing their address, makes the note untrue); the address
-- before still to tell, only while it no longer opens the account and the
-- latest hand-over did not give the account back to it (handed from Kavita
-- to Ravi and back, Kavita is never told it left her); and copies still to
-- remove. Each hand-over counts only its own steps. A note that did not go
-- stays listed, so the next run tries it again, for 12 hours: a note that
-- can never go (an address that bounces at once) would otherwise leave
-- every hour's run unfinished and the school's clock "Behind" for good
-- (part 45's third review of #1571). Copies are removed until they are
-- gone. A few each hour.
create or replace function public.admin_hand_ons_to_finish(p_settled interval default interval '15 minutes', p_limit integer default 20)
returns table (
  hand_over bigint, school_id uuid, school_name text, staff_id uuid, user_id uuid,
  previous_name text, previous_email text, next_name text, next_email text, by_name text,
  tell_next boolean, tell_before boolean, copies text[]
)
language sql stable security definer set search_path = '' as $$
  with lines as (
    select e.id, e.school_id, e.entity_id, e.payload, e.created_at,
           e.id = max(e.id) over (partition by e.school_id, e.entity_id) as latest,
           first_value(e.payload->>'next_email') over (partition by e.school_id, e.entity_id order by e.id desc) as latest_next,
           array(select f.payload->>'step' from public.events f
                  where f.school_id = e.school_id and f.entity_type = 'staff' and f.entity_id = e.entity_id
                    and f.action = 'staff.admin_hand_on_finished'
                    and f.payload->>'hand_over' = e.id::text) as done
      from public.events e
     where e.entity_type = 'staff' and e.action = 'staff.admin_account_handed_on'
  ),
  due as (
    select l.*,
           coalesce((l.payload->>'user_id')::uuid, st.user_id) as account_user,
           (l.latest and not ('told_next' = any (l.done))
             and l.created_at > now() - interval '12 hours'
             and st.role = 'admin' and st.user_id is not null
             and lower(coalesce(au.email, '')) = lower(coalesce(l.payload->>'next_email', ''))
             and coalesce(l.payload->>'next_email', '') <> '') as tell_next,
           (not ('told_before' = any (l.done))
             and l.created_at > now() - interval '12 hours'
             and coalesce(l.payload->>'previous_email', '') <> ''
             and lower(coalesce(au.email, '')) <> lower(l.payload->>'previous_email')
             and lower(coalesce(l.latest_next, '')) <> lower(l.payload->>'previous_email')) as tell_before,
           case when 'copies' = any (l.done) then '{}'::text[]
                else coalesce(array(select jsonb_array_elements_text(coalesce(l.payload->'copies', '[]'::jsonb))), '{}') end as copies
      from lines l
      left join public.staff st on st.id = l.entity_id and st.school_id = l.school_id
      left join auth.users au on au.id = st.user_id
     where l.created_at < now() - p_settled
  )
  select d.id, d.school_id, sc.name, d.entity_id, d.account_user,
         d.payload->>'previous_name', d.payload->>'previous_email', d.payload->>'next_name', d.payload->>'next_email',
         d.payload->>'by_name', d.tell_next, d.tell_before, d.copies
    from due d
    join public.schools sc on sc.id = d.school_id
   where d.tell_next or d.tell_before or (cardinality(d.copies) > 0 and d.account_user is not null)
   order by d.id
   limit greatest(coalesce(p_limit, 20), 0);
$$;
revoke execute on function public.admin_hand_ons_to_finish(interval, integer) from public, anon, authenticated;
grant execute on function public.admin_hand_ons_to_finish(interval, integer) to service_role;
comment on function public.admin_hand_ons_to_finish(interval, integer) is
  'For Rahat''s clock only: hand-overs of an admin account settled for p_settled with a step left: the next holder to tell (the account''s latest hand-over, while its sign-in is still that address), the address before to tell (while it no longer opens the account and was not given it back), each for 12 hours after the hand-over, or diary copies to remove, with what finishing needs (audit F-039).';

-- Whether the person's page offers "Hand on" to the signed-in person: the
-- first three refusals of hand_on_admin_account() above, asked as a question,
-- so the page never works the rule out again (CLAUDE.md; the RLS suite
-- compares the two).
create or replace function public.admin_hand_on_offered(p_school uuid, p_staff uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and (public.is_admin(p_school) or exists (
           select 1 from public.staff st
            where st.school_id = p_school and st.user_id = (select auth.uid()) and st.role = 'principal'
              and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)))
     and exists (
           select 1 from public.staff st
            where st.id = p_staff and st.school_id = p_school and st.role = 'admin' and st.user_id is not null
              and st.user_id <> (select auth.uid())
              and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date));
$$;
revoke execute on function public.admin_hand_on_offered(uuid, uuid) from public, anon, service_role;
grant execute on function public.admin_hand_on_offered(uuid, uuid) to authenticated;
comment on function public.admin_hand_on_offered(uuid, uuid) is
  'Whether hand_on_admin_account() would let the signed-in person hand this staff row on: they are the principal in force or an admin, and it is an admin account in use that is not their own. The person''s page offers Hand on only then.';

-- ─── §4 the staff row's guard ──────────────────────────────────────────────

-- 20261003120000's, with three additions: a hand-over changes only the name,
-- the address and the phone of the row it hands on, and clears its last
-- day; held_since changes only
-- by a hand-over; and a school's last admin account is never given a last
-- day (F-039: the account stays and is handed on).
create or replace function public.staff_role_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removes_admin boolean := false;
begin
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_admin(new.school_id) then
      raise exception 'only an admin may add staff (school %)', new.school_id
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not public.is_admin(old.school_id) then
      raise exception 'only an admin may remove staff (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null;
  else
    -- Inside hand_on_admin_account(), for the row it hands on: the name, the
    -- address and the phone, the hand-over's own time, and a last day the
    -- person before was given, cleared (the account stays, with the next
    -- holder; staff_left_on_saved_on_keep() clears the day it was saved
    -- with it), nothing else. Any
    -- caller can set the setting, so the path is only for what that function
    -- may do itself: an admin account in use, by the principal in force or
    -- another admin, never its holder.
    if coalesce(current_setting('rahat.handing_on_admin', true), '') = old.id::text then
      if old.role <> 'admin' or old.user_id is null
         or old.user_id = (select auth.uid())
         or not (public.is_admin(old.school_id) or exists (
               select 1 from public.staff st
                where st.school_id = old.school_id and st.user_id = (select auth.uid()) and st.role = 'principal'
                  and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)))
         or new.held_since is distinct from now()
         or (new.left_on is distinct from old.left_on and new.left_on is not null)
         or (to_jsonb(new) - array['full_name', 'email', 'phone', 'held_since', 'left_on', 'left_on_saved_on', 'updated_at'])
            is distinct from (to_jsonb(old) - array['full_name', 'email', 'phone', 'held_since', 'left_on', 'left_on_saved_on', 'updated_at']) then
        raise exception 'handing on an admin account changes only its name, address and phone, and clears its last day (staff %)', old.id
          using errcode = 'insufficient_privilege', hint = 'staff_held_since';
      end if;
      return new;
    end if;
    if new.held_since is distinct from old.held_since then
      raise exception 'when an admin account was handed on changes only by handing it on (staff %)', old.id
        using errcode = 'insufficient_privilege', hint = 'staff_held_since';
    end if;
    if (new.role is distinct from old.role
        or new.kind_id is distinct from old.kind_id
        or new.designation_id is distinct from old.designation_id
        or new.joined_on is distinct from old.joined_on
        or new.left_on is distinct from old.left_on
        or new.user_id is distinct from old.user_id
        or new.school_id is distinct from old.school_id
        or (old.role = 'admin' and old.user_id is distinct from (select auth.uid())))
       and not (public.is_admin(old.school_id) and public.is_admin(new.school_id))
    then
      raise exception 'only an admin may change an account kind or an admin''s account (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    -- On their own row a person may set their email only to the address they
    -- sign in with, which changes after a code sent to the new address.
    if old.user_id = (select auth.uid())
       and new.email is distinct from old.email
       and not public.is_admin(old.school_id)
       and new.email is distinct from (select u.email from auth.users u where u.id = (select auth.uid()))
    then
      raise exception 'your email here follows the address you sign in with (staff %)', old.id
        using errcode = 'check_violation', hint = 'staff_email_not_sign_in';
    end if;
    -- The admin account stays (F-039): a last day on it, while no other admin
    -- account with a sign-in has none, could lock the school out (two
    -- accounts given last days one after the other would). Its holder
    -- leaves by handing it on instead.
    if old.role = 'admin' and old.user_id is not null and new.role = 'admin' and new.user_id is not null
       and new.left_on is not null and new.left_on is distinct from old.left_on
    then
      perform 1 from public.schools where id = old.school_id for no key update;
      if not exists (
        select 1 from public.staff st
         where st.school_id = old.school_id and st.role = 'admin' and st.user_id is not null
           and st.id <> old.id and st.left_on is null
      ) then
        raise exception 'the admin account stays: hand it on to the next person instead of giving it a last day (staff %)', old.id
          using errcode = 'check_violation', hint = 'admin_account_stays';
      end if;
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null
      and (new.role is distinct from 'admin'
           or new.user_id is null
           or new.school_id is distinct from old.school_id);
  end if;

  if v_removes_admin then
    perform 1 from public.schools where id = old.school_id for no key update;
    if not exists (
      select 1 from public.staff st
      where st.school_id = old.school_id and st.role = 'admin'
        and st.user_id is not null and st.id <> old.id
    ) then
      raise exception 'a school''s last admin cannot be removed (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
comment on function public.staff_role_write_guard() is
  'Only an admin gives, changes or removes an account kind, a designation or the joined/left dates, touches another admin''s row, or adds or removes staff; a person may change their own name and phone, and their email only to the address they sign in with; a school''s last admin cannot be removed, and its last admin account is never given a last day (F-039); a hand-over (hand_on_admin_account()) changes only the name, address and phone of the account it hands on, and only it sets held_since. No-JWT connections (the Rahat team, the seed, cascades) are exempt. Steps 2 and 4a, own details (#225) and 20261223150000.';

-- ─── §5 what stays kept from before is closed to the next holder ──────────

-- The signature picture: the person's own, from their own time on the account.
drop policy signature_images_own_read on public.signature_images;
create policy signature_images_own_read on public.signature_images for select to authenticated
  using (user_id = (select auth.uid()) and public.in_my_time(school_id, saved_at));

-- 20261111060000's, from the signed-in person's own time on the account.
create or replace function public.my_signature_image(p_school_id uuid)
returns table (file_id uuid, storage_path text, saved_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select si.file_id, f.storage_path, si.saved_at
    from public.signature_images si
    join public.files f on f.id = si.file_id and f.erasing_since is null
   where si.user_id = (select auth.uid()) and si.school_id = p_school_id
     and public.in_my_time(si.school_id, si.saved_at)
   order by si.saved_at desc
   limit 1;
$$;
comment on function public.my_signature_image(uuid) is
  'The signed-in person''s newest signature image at the school, with its path in workspace-files, from their own time on their account (a picture saved before an admin account was handed on to them is not theirs, in_my_time()); nothing when they have none.';

-- Every signature recorded: the picture placed is one the signer saved in
-- their own time on the account (record_signature() checks the rest).
create or replace function public.signature_image_in_holders_time() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.image_file_id is not null and not exists (
    select 1 from public.signature_images si
     where si.file_id = new.image_file_id and si.user_id = new.user_id and si.school_id = new.school_id
       and not exists (
         select 1 from public.staff st
          where st.school_id = si.school_id and st.user_id = si.user_id
            and st.held_since is not null and si.saved_at < st.held_since
       )
  ) then
    raise exception 'that signature image is not theirs'
      using errcode = 'check_violation', hint = 'signing_image';
  end if;
  return new;
end;
$$;
revoke execute on function public.signature_image_in_holders_time() from public, anon, authenticated, service_role;
comment on function public.signature_image_in_holders_time() is
  'Trigger: a signature places only a picture its signer saved in their own time on the account, never one kept from before an admin account was handed on to them (20261223150000).';
create trigger document_signatures_image_in_holders_time
  before insert on public.document_signatures
  for each row execute function public.signature_image_in_holders_time();

-- 20261203090000's, and a member of staff's own upload is theirs unless it
-- is a signature picture kept from before their account was handed on.
create or replace function public.file_readable(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.files f
     where f.id = p_file and f.erasing_since is null
       and (
         (public.is_school_staff(f.school_id) and (
           (f.uploaded_by = (select auth.uid())
            and not exists (select 1 from public.signature_images si
                             where si.file_id = f.id and not public.in_my_time(si.school_id, si.saved_at)))
           or exists (select 1 from public.workspace_documents d
                       where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.document_layouts l
                       where l.example_file_id = f.id and public.is_admin(l.school_id))
           or exists (select 1 from public.document_settings ds where ds.logo_file_id = f.id)
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and public.issued_document_readable(i.id))
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null)
           or exists (select 1 from public.deck_pictures p
                        join public.document_settings ds on ds.slides_template_id = p.document_id
                       where p.file_id = f.id)
         ))
         or (exists (select 1 from public.my_leaving_days() l where l.school_id = f.school_id) and (
           exists (select 1 from public.workspace_documents d
                    where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null
                         and p.added_at < (select min(l.last_day + 1)::timestamp at time zone 'Asia/Kolkata'
                                             from public.my_leaving_days() l where l.school_id = f.school_id))
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and i.staff_id is not null and public.issued_document_readable(i.id))
         ))
       )
  );
$$;
comment on function public.file_readable(uuid) is
  'Whether the signed-in person may read a file. A member of staff: their own upload (not a signature picture kept from before their admin account was handed on to them, in_my_time()), an upload or original in a document they may open, an example card (the admin), the school''s logo, the PDF of an issued document they may read, a picture of a presentation they may open, or a picture of the school''s slide template. In their last days after leaving: the upload of a document of theirs they may view, a picture added to it by the end of their last day, and the PDF of a printed letter about them (their relieving letter), nothing else. Parents read their child''s PDFs through parent_child_documents().';

-- Rahat's line in a one-to-one conversation the hand-over closed
-- (hand_on_admin_account()): the list of Rahat's lines takes one more.
alter table public.request_messages drop constraint request_messages_line_check;
alter table public.request_messages add constraint request_messages_line_check
  check (line is null or line in ('moved', 'expired', 'closed_by_record', 'handed_on'));

-- One-to-one messages: 20261222060000's requests_i_see(), and a message
-- between the account and one colleague (a member of staff asked, and only
-- members of staff were reached), or a salary question the account asked,
-- from before it was handed on to the signed-in person is not theirs (their
-- staff row's held_since). As the admin they still read the school's salary
-- questions where Finance reads them, never as their own. Other messages
-- with families, the Office and departments are the school's business and
-- stay with the account; hand_on_admin_account() closed the conversations
-- still open, with Rahat's line telling the colleague or Finance.
create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id, st.held_since from public.staff st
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
      and public.family_window_open(sg.school_id, sg.student_id)
  ),
  depts as (
    select d.department_id, d.school_id from public.my_departments_today() d
  ),
  -- The schools where they read salary questions: they look after salaries
  -- today, or they are the admin (audit F-129).
  pay as (
    select me.school_id from me where public.reads_salary_questions_today(me.school_id, me.id)
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and exists (
           select 1 from me where me.id = r.asker_staff_id and me.school_id = r.school_id
             and (me.held_since is null or r.sent_at >= me.held_since
                  or (not r.about_pay
                      and exists (select 1 from public.request_recipients x
                                   where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff')))))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and exists (
            select 1 from me where me.id = rr.staff_id and me.school_id = rr.school_id
              and (me.held_since is null or rr.reached_at >= me.held_since
                   or exists (select 1 from public.requests q
                               where q.id = rr.request_id and q.school_id = rr.school_id and q.asker_kind <> 'staff')
                   or exists (select 1 from public.request_recipients x
                               where x.request_id = rr.request_id and x.school_id = rr.school_id and x.kind <> 'staff'))))
          or (rr.kind in ('office', 'department')
              and (rr.department_id, rr.school_id) in (select depts.department_id, depts.school_id from depts)
              and (rr.school_id in (select pay.school_id from pay)
                   or not exists (select 1 from public.requests rp where rp.id = rr.request_id and rp.about_pay)))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)))
  union
  select l.id from public.leaver_office_requests() l(id);
$$;

-- 20261222060000's request_side_of_me(), the same, for the reply, "I'll do
-- it", Decline, Done and Withdraw that ask it first.
create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id)
          and (public.in_my_time(r.school_id, r.sent_at)
               or (not r.about_pay
                   and exists (select 1 from public.request_recipients x
                                where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff'))))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id))
      or r.id in (select public.leaver_office_requests()) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id)
               and (public.in_my_time(r.school_id, rr.reached_at) or r.asker_kind <> 'staff'
                    or exists (select 1 from public.request_recipients x
                                where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff')))
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d)
                  and (not r.about_pay or public.reads_salary_questions_today(r.school_id, public.my_staff_id(r.school_id))))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;

-- A notice of leaving given on the account before it was handed on was the
-- person before's: their last day and their note ("My mother is unwell")
-- stay with the admin and the principal, who read every notice, and are
-- closed to the next holder. 20261130120000's rule, with that.
drop policy staff_leaving_notices_read on public.staff_leaving_notices;
create policy staff_leaving_notices_read on public.staff_leaving_notices for select to authenticated
  using (
    (staff_id in (select public.my_staff_ids()) and public.in_my_time(school_id, given_at))
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );

-- Feedback to the Rahat team is read "by the person who sent it and by the
-- Rahat team, never by anyone else at the school, the admin and the
-- principal included" (20261201180000), and the sign-in that wrote it now
-- opens the next holder's account: a piece the person before sent from the
-- account is closed to them. A parent's side is as it was.
drop policy feedback_to_rahat_own on public.feedback_to_rahat;
create policy feedback_to_rahat_own on public.feedback_to_rahat
  for select to authenticated
  using (written_by = (select auth.uid()) and (side <> 'staff' or public.in_my_time(school_id, sent_at)));

-- ─── §6 what Rahat learns about the account is the present holder's ───────

-- 20261214040000's staff_patterns_to_check(), with one addition: on an
-- account that was handed on, the nightly checks read only what it did after
-- the hand-over (a substitution on a later day, an attendance mark saved
-- after it, a reply sent after it), so Part B of the account's page never
-- describes the person before (the hand-over erases what was already learned).
create or replace function public.staff_patterns_to_check(p_limit integer)
returns table (school_id uuid, staff_id uuid, substitutions jsonb, registers jsonb, replies jsonb)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.id,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', su.id, 'on', su.on_date, 'groupId', l.teaching_group_id) order by su.on_date)
      from public.substitutions su
      join public.lessons l on l.id = su.lesson_id and l.school_id = su.school_id
      where su.staff_id = st.id and su.school_id = st.school_id and su.cancelled_at is null
        and su.on_date > (now() at time zone 'Asia/Kolkata')::date - 120
        and su.on_date < (now() at time zone 'Asia/Kolkata')::date
        and (st.held_since is null or su.on_date > (st.held_since at time zone 'Asia/Kolkata')::date)
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('attendanceId', f.id, 'sectionId', f.section_id, 'day', f.day, 'at', f.marked_at) order by f.day)
      from (
        select distinct on (a.section_id, a.day) a.id, a.section_id, a.day, a.marked_at
        from public.attendance a
        where a.marked_by = st.id and a.school_id = st.school_id
          and a.day > (now() at time zone 'Asia/Kolkata')::date - 120
          and a.day < (now() at time zone 'Asia/Kolkata')::date
          and (a.marked_at at time zone 'Asia/Kolkata')::date = a.day
          and (st.held_since is null or a.marked_at >= st.held_since)
        order by a.section_id, a.day, a.marked_at
      ) f
      where not exists (
        select 1 from public.attendance o
        where o.section_id = f.section_id and o.day = f.day and o.school_id = st.school_id
          and o.marked_at < f.marked_at and o.marked_by is distinct from st.id
      )
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('requestId', q.id, 'sentAt', q.sent_at, 'answeredAt', q.answered_at) order by q.sent_at)
      from (
        select r.id, r.sent_at, min(m.sent_at) as answered_at
        from public.requests r
        join public.request_messages m on m.request_id = r.id and m.school_id = r.school_id
        where r.school_id = st.school_id and r.asker_kind = 'family'
          and m.side = 'recipient' and m.author_staff_id = st.id
          and (st.held_since is null or m.sent_at >= st.held_since)
          and r.sent_at > now() - interval '120 days'
        group by r.id, r.sent_at
      ) q
    ), '[]'::jsonb)
  from public.staff st
  left join public.staff_pattern_checks c on c.staff_id = st.id
  where (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (c.checked_on is null or c.checked_on < (now() at time zone 'Asia/Kolkata')::date)
  order by c.checked_on nulls first, st.id
  limit greatest(least(p_limit, 500), 0);
$$;
revoke execute on function public.staff_patterns_to_check(integer) from public, anon, authenticated;
grant execute on function public.staff_patterns_to_check(integer) to service_role;

comment on table public.staff_patterns is
  'Part B of a staff member''s page, what Rahat learned about how she works (the memory page, Harsh 14 December 2026): read by every member of the school''s staff, deleted only by her through staff_pattern_delete() (or erased when the admin account it is about is handed on, 20261223150000), never a line that counts lateness; written only by staff_patterns_record() from her work records.';

reset lock_timeout;
