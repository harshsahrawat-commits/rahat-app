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
--      which gives them that register), and clears what would let the
--      person before back in: an address change they started, a code they
--      asked for, and a phone (auth.users). It clears a last day the person
--      before was given and settles their open notice of leaving, since the
--      account stays. Pressed again after the sign-in failed to move, it
--      still names the person before. Rahat's server then moves the
--      sign-in to the new address, ends every session and tells both
--      addresses (app/actions/admin-hand-on.ts), and removes the diary's
--      copies, writing a line for each step (admin_hand_on_finished());
--      pressed again once the sign-in has moved, an unfinished hand-over is
--      answered again for the server to finish, and Rahat's clock finishes
--      one nobody does (admin_hand_ons_to_finish()). An account whose sign-in
--      opens another account too (staff elsewhere, or a family's) is not
--      handed on, so nothing else passes with it. admin_hand_on_offered()
--      asks its first three refusals as a question, for the person's page.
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
-- admin_hand_on_same, admin_hand_on_taken, admin_account_stays,
-- staff_held_since, signing_image.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new nullable column nothing deployed
-- writes, null on every row, so every rule that reads it answers as before;
-- new functions nothing deployed calls; one more value Rahat's own lines in
-- a conversation may take, which the deployed screens show as any Rahat
-- line, by its words; requests_i_see() and
-- request_side_of_me() (20261222060000) and staff_patterns_to_check()
-- (20261214040000) keep their latest bodies with only the hand-over's lines
-- added. One rule is new for the deployed app: the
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
-- event. Only for those who read the school's payslips (schools_i_pay(),
-- the payslips' own read rule), and only accounts handed on since.
create or replace function public.pay_names_in_month(p_school uuid, p_month date)
returns table (staff_id uuid, name text, email text)
language sql stable security definer set search_path = '' as $$
  select distinct on (e.entity_id) e.entity_id, e.payload->>'previous_name', e.payload->>'previous_email'
    from public.events e
   where e.school_id = p_school and e.entity_type = 'staff'
     and e.action = 'staff.admin_account_handed_on'
     and (date_trunc('month', ((e.created_at at time zone 'Asia/Kolkata')::date - 1)::timestamp) + interval '1 month')::date > p_month
     and p_school in (select public.schools_i_pay())
   order by e.entity_id, e.created_at;
$$;
revoke execute on function public.pay_names_in_month(uuid, date) from public, anon, service_role;
grant execute on function public.pay_names_in_month(uuid, date) to authenticated;
comment on function public.pay_names_in_month(uuid, date) is
  'For the school''s payslips of a month, the name and sign-in address each admin account handed on since carried then (audit F-039): the person before the first hand-over whose next holder''s own months began after it. Only for those who read the school''s payslips. Salaries, its pay sheet and a payslip''s PDF use it in place of the staff row''s.';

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
-- decides whether a press again or the clock finishes it. events_member_insert
-- lets any member of staff add a row to the ledger, and pay_names_in_month()
-- and a second press of Hand on read this line, so a line typed by anyone
-- else would rename a colleague's payslips: refused, as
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
  v_last jsonb;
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
  if exists (select 1 from public.staff st where st.user_id = v_target.user_id and st.id <> v_target.id)
     or exists (select 1 from public.guardians g where g.user_id = v_target.user_id) then
    raise exception 'this sign-in opens another account too, so it is not handed on'
      using errcode = 'check_violation', hint = 'admin_hand_on_shared';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'the next holder''s name is 1 to 80 characters'
      using errcode = 'check_violation', hint = 'admin_hand_on_name';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'that is not an email address'
      using errcode = 'check_violation', hint = 'admin_hand_on_email';
  end if;
  select u.email into v_old_email from auth.users u where u.id = v_target.user_id;
  if lower(coalesce(v_old_email, '')) = v_email then
    -- The sign-in already moved to this address, but Rahat's server lost its
    -- answer before it finished (ending sessions, telling both addresses,
    -- removing the diary's copies). Pressed again with the same address, the
    -- account's latest hand-over, still unfinished, is answered again and
    -- nothing changes here: the server finishes it. Rahat's clock finishes
    -- one nobody presses again (admin_hand_ons_to_finish()).
    select e.id, e.payload into v_event, v_last from public.events e
     where e.school_id = p_school and e.entity_type = 'staff' and e.entity_id = v_target.id
       and e.action = 'staff.admin_account_handed_on'
     order by e.id desc
     limit 1;
    if v_event is not null and lower(coalesce(v_last->>'next_email', '')) = v_email
       and not exists (
         select 1 from public.events f
          where f.school_id = p_school and f.entity_type = 'staff' and f.entity_id = v_target.id
            and f.action = 'staff.admin_hand_on_finished'
            and f.payload->>'hand_over' = v_event::text and f.payload->>'step' = 'signed_in') then
      return jsonb_build_object(
        'hand_over', v_event,
        'user_id', v_target.user_id,
        'previous_name', v_last->>'previous_name',
        'previous_email', v_last->>'previous_email',
        'next_name', v_last->>'next_name',
        'copies', case when exists (
                         select 1 from public.events f
                          where f.school_id = p_school and f.entity_type = 'staff' and f.entity_id = v_target.id
                            and f.action = 'staff.admin_hand_on_finished'
                            and f.payload->>'hand_over' = v_event::text and f.payload->>'step' = 'copies')
                       then '[]'::jsonb else coalesce(v_last->'copies', '[]'::jsonb) end
      );
    end if;
    raise exception 'this address already signs in to the account'
      using errcode = 'check_violation', hint = 'admin_hand_on_same';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email and u.id <> v_target.user_id) then
    raise exception 'this address signs in to another account in Rahat'
      using errcode = 'check_violation', hint = 'admin_hand_on_taken';
  end if;

  -- A hand-over whose sign-in has not moved yet (Rahat's server stopped
  -- after this function) is finished by pressing Hand on again. The sign-in
  -- still carries the address the last hand-over moved it from, so the
  -- person before is still the one that hand-over named, not the name it
  -- wrote on the row.
  v_before_name := v_target.full_name;
  select e.payload into v_last from public.events e
   where e.school_id = p_school and e.entity_type = 'staff' and e.entity_id = v_target.id
     and e.action = 'staff.admin_account_handed_on'
   order by e.id desc
   limit 1;
  if v_last is not null and lower(coalesce(v_last->>'previous_email', '')) = lower(coalesce(v_old_email, '')) then
    v_before_name := coalesce(v_last->>'previous_name', v_before_name);
  end if;

  -- The sign-in keeps no way back for the person before. GoTrue's admin
  -- update, which moves the address, leaves an address change they started
  -- and have not confirmed, a code they asked for, and a phone they could
  -- sign in with in place, and its code check needs no session. They go
  -- here, before Rahat's server moves the address and ends the sessions.
  update auth.users u
     set email_change = '', email_change_token_new = '', email_change_token_current = '',
         email_change_confirm_status = 0, email_change_sent_at = null,
         confirmation_token = '', recovery_token = '', reauthentication_token = '',
         phone = null, phone_confirmed_at = null, phone_change = '', phone_change_token = '',
         phone_change_sent_at = null
   where u.id = v_target.user_id;
  if to_regclass('auth.one_time_tokens') is not null then
    execute 'delete from auth.one_time_tokens where user_id = $1' using v_target.user_id;
  end if;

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

  -- What is erased when someone leaves goes now (docs/leaving.md, the
  -- records marked "erased"; memory_remove_leaver(), rahat_records_upkeep(),
  -- habits_nightly()): the person before can no longer sign in to the
  -- account, and nobody else may read these.
  with gone as (
    delete from public.personal_memory m
     where m.school_id = p_school and m.owner_user_id = v_target.user_id and m.side = 'staff'
    returning m.copy_document_id
  )
  select coalesce(array_agg(g.copy_document_id) filter (where g.copy_document_id is not null), '{}'), count(*)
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

  -- The line also keeps what Rahat's server still has to do, so a press
  -- again or Rahat's clock can finish it if the server stops before it
  -- writes the finishing lines (admin_hand_on_finished()): the addresses to
  -- tell, who handed it on, and the diary's Supermemory copies to remove.
  -- The ledger is read by nobody at the school.
  select st.full_name into v_by_name from public.staff st where st.id = public.my_staff_id(p_school);
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'staff', v_target.id, 'staff.admin_account_handed_on',
          jsonb_build_object(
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
  'The principal in force or another admin (never its holder) hands a school''s admin account to the next person (audit F-039; Harsh, 16 December 2026): the account keeps its work and takes the next holder''s name and address, with no phone of the person before; what is erased when someone leaves (the diary, chats with Rahat and their steps, cards, scheduled tasks, own skills, reminders, habit records) goes at once, Rahat stops working for the account while away and forgets its remembered devices. Refused for an account whose sign-in opens another account too, or an address that signs in elsewhere. Answers the sign-in to move, the name and address before, and the Supermemory copies to remove; Rahat''s server moves the sign-in and ends its sessions.';

-- Rahat's server finishes a hand-over after the function above: it moves
-- the sign-in, ends its sessions and tells both addresses (step
-- 'signed_in'), and removes the person before's diary copies from
-- Supermemory (step 'copies'). Each step done is a line in the ledger,
-- written here, for Rahat's server and its clock only.
create or replace function public.admin_hand_on_finished(p_hand_over bigint, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line public.events%rowtype;
begin
  if p_step is null or p_step not in ('signed_in', 'copies') then
    raise exception 'a hand-over finishes its sign-in or its copies'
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
  'For Rahat''s server and clock only: records that a step of a hand-over of an admin account is done, its sign-in (moved, sessions ended, both addresses told) or its diary''s Supermemory copies (removed), once each (audit F-039).';

-- The hand-overs Rahat's clock finishes because nobody did: settled for a
-- while (so it never races a press of Hand on), with the sign-in step of
-- each account's latest hand-over still to do (an earlier one was replaced
-- by a press again with another address), or copies still to remove. A
-- few each hour.
create or replace function public.admin_hand_ons_to_finish(p_settled interval default interval '15 minutes', p_limit integer default 20)
returns table (
  hand_over bigint, school_id uuid, school_name text, staff_id uuid, user_id uuid,
  previous_name text, previous_email text, next_name text, next_email text, by_name text,
  sign_in boolean, copies text[]
)
language sql stable security definer set search_path = '' as $$
  with lines as (
    select e.id, e.school_id, e.entity_id, e.payload,
           e.id = max(e.id) over (partition by e.school_id, e.entity_id) as latest,
           exists (select 1 from public.events f
                    where f.school_id = e.school_id and f.entity_type = 'staff' and f.entity_id = e.entity_id
                      and f.action = 'staff.admin_hand_on_finished'
                      and f.payload->>'hand_over' = e.id::text and f.payload->>'step' = 'signed_in') as signed_in,
           exists (select 1 from public.events f
                    where f.school_id = e.school_id and f.entity_type = 'staff' and f.entity_id = e.entity_id
                      and f.action = 'staff.admin_hand_on_finished'
                      and f.payload->>'hand_over' = e.id::text and f.payload->>'step' = 'copies') as copies_gone,
           e.created_at
      from public.events e
     where e.entity_type = 'staff' and e.action = 'staff.admin_account_handed_on'
  ),
  due as (
    select l.*,
           (l.latest and not l.signed_in and st.user_id is not null and st.role = 'admin') as sign_in,
           case when l.copies_gone then '{}'::text[]
                else coalesce(array(select jsonb_array_elements_text(coalesce(l.payload->'copies', '[]'::jsonb))), '{}') end as copies,
           st.user_id
      from lines l
      join public.staff st on st.id = l.entity_id and st.school_id = l.school_id
     where l.created_at < now() - p_settled
  )
  select d.id, d.school_id, sc.name, d.entity_id, d.user_id,
         d.payload->>'previous_name', d.payload->>'previous_email', d.payload->>'next_name', d.payload->>'next_email',
         d.payload->>'by_name', d.sign_in, d.copies
    from due d
    join public.schools sc on sc.id = d.school_id
   where d.sign_in or cardinality(d.copies) > 0
   order by d.id
   limit greatest(coalesce(p_limit, 20), 0);
$$;
revoke execute on function public.admin_hand_ons_to_finish(interval, integer) from public, anon, authenticated;
grant execute on function public.admin_hand_ons_to_finish(interval, integer) to service_role;
comment on function public.admin_hand_ons_to_finish(interval, integer) is
  'For Rahat''s clock only: hand-overs of an admin account that Rahat''s server did not finish, settled for p_settled: the latest one of an account whose sign-in step is not done, and any whose diary copies are still to remove, with what finishing needs (audit F-039).';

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
