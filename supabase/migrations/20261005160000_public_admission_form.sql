-- The public admission form: a parent applies, or joins the waiting list,
-- from the school's QR code without signing in.
--
-- WHY THIS EXISTS. Step 3 of the paperless admissions plan
-- (docs/admissions.md). The school's QR code opens app.userahat.com/apply/
-- <school>. The parent picks the Class; the admissions settings (step 2,
-- migration 20261005140000) decide whether that opens the admission form or
-- the waiting list, and both take the same details, so the office can offer
-- a seat later without asking again (the owner, 4-5 October 2026). Nobody
-- who is not signed in may touch a table: the page and the form go through
-- two functions that only Rahat's server (the service role) may run.
--
-- WHAT IT DOES.
--   school_slug_is_allowed()  re-poured with 'apply' among Rahat's own page
--     names, so no school can take that address (#32).
--   admission_applications       one per application or waiting-list entry:
--     the session and Class, what the parent was given (the form or the
--     waiting list), the child, home, schooling so far, optional identifiers
--     (each may be declined), Class XI and transfer details, the declaration,
--     the child's age on the Class's reference date and whether it is outside
--     the Class's rule (the form warns and the office decides).
--   admission_application_people the father, mother or guardian: name,
--     phone, email, the main contact, and whose email the school uses for
--     the family's Rahat sign-in (one sign-in per child, the parents choose).
--   admission_offered_sessions(school)  the sessions the form offers: those
--     taking applications, or, when none is, this session and later ones for
--     the waiting list (the owner, 5 October 2026). Rahat's own functions only.
--   admission_public_page(slug)  what the form shows: the school's name and
--     its words for Class and Section, the sessions, and each offered Class
--     with the form it opens and its age rule, never a seat count. Service
--     role only.
--   submit_admission_application(slug, application)  checks and saves one
--     application with its people, works out the form (and why the waiting
--     list) from the Class's state at that moment, gives it a reference
--     (ADM-XXXX-XXXX), and records
--     admission_application.submitted in the ledger (ids only). The same
--     child, Class and session sent again within an hour returns the first
--     reference. Service role only.
--
-- Applications are read by the school's admin and by whoever holds
-- pupils.admit; no one writes them directly (steps 7 and 8 add the office's
-- decisions). A session or Class with applications cannot be removed: they
-- hold it (on delete restrict), so a parent's application is never lost.
-- HINTS raised here: application_school_unknown, application_class_unavailable,
-- application_invalid.
--
-- Safe for the app deployed before it: new tables and functions, and one
-- more reserved address, which no school holds.

set lock_timeout = '5s';

-- ─── 'apply' is Rahat's own page name ───────────────────────────────────────

create or replace function public.school_slug_is_allowed(slug text) returns boolean
  language sql immutable set search_path = '' as $$
  select slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and char_length(slug) <= 63
    and slug <> all (array[
      'api', 'app', 'apply', 'auth', 'login', 'log-in', 'marketing', 'meet-rahat',
      'our-journey', 'parent', 'privacy', 'register', 'sign-in', 'sign-up',
      'signin', 'signup', 'terms', 'trust'
    ]);
$$;
comment on function public.school_slug_is_allowed(text) is
  'A school''s web address: lowercase letters, digits and single hyphens, at most 63 characters, and not one of Rahat''s own page names (the same list as lib/school/reserved-slugs.ts) (#32).';
revoke execute on function public.school_slug_is_allowed(text) from public, anon;
grant execute on function public.school_slug_is_allowed(text) to authenticated;

-- ─── the tables ─────────────────────────────────────────────────────────────

create table public.admission_applications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  class_level_id uuid not null,
  reference text not null unique check (reference ~ '^ADM-[0-9A-F]{4}-[0-9A-F]{4}$'),
  -- What the parent was given when they sent it.
  kind text not null check (kind in ('application', 'waiting_list')),
  -- Every status the office will use (steps 7 and 8); a new one starts as
  -- submitted, or waiting_list for a waiting-list entry.
  status text not null check (status in ('submitted', 'under_review', 'waiting_list', 'offered', 'declined', 'withdrawn', 'accepted')),
  -- How the child came in; the Directorate's allotments and the direct path
  -- are admitted on the "Admit a child" page and never become applications.
  source text not null default 'qr_form' check (source in ('qr_form')),
  first_name text not null check (char_length(first_name) between 1 and 80 and first_name = btrim(first_name)),
  last_name text check (last_name is null or (char_length(last_name) between 1 and 80 and last_name = btrim(last_name))),
  date_of_birth date not null,
  -- The Directorate of Education's words: girl, boy, transgender.
  gender text not null check (gender in ('girl', 'boy', 'transgender')),
  -- On the Class's reference date, in whole months; null when it has no age rule.
  age_months integer check (age_months is null or age_months between 0 and 400),
  age_outside_rule boolean not null default false,
  address text not null check (char_length(address) between 1 and 300 and address = btrim(address)),
  locality text check (locality is null or (char_length(locality) between 1 and 100 and locality = btrim(locality))),
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  first_time_in_school boolean not null,
  previous_school text check (previous_school is null or (char_length(previous_school) between 1 and 150 and previous_school = btrim(previous_school))),
  previous_board text check (previous_board is null or (char_length(previous_board) between 1 and 60 and previous_board = btrim(previous_board))),
  previous_class text check (previous_class is null or (char_length(previous_class) between 1 and 40 and previous_class = btrim(previous_class))),
  previous_result text check (previous_result is null or (char_length(previous_result) between 1 and 200 and previous_result = btrim(previous_result))),
  tc_status text check (tc_status in ('issued', 'later')),
  latest_record text check (latest_record is null or (char_length(latest_record) between 1 and 500 and latest_record = btrim(latest_record))),
  -- Optional, and each may be declined: none can be made compulsory
  -- (Supreme Court 2018 and 25 July 2026; Delhi High Court 22 September 2023).
  apaar_id text check (apaar_id ~ '^[0-9]{12}$'),
  apaar_declined boolean not null default false,
  pen text check (pen ~ '^[0-9]{11}$'),
  pen_declined boolean not null default false,
  aadhaar text check (aadhaar ~ '^[0-9]{12}$'),
  aadhaar_declined boolean not null default false,
  -- Class XI only.
  class_x_board text check (class_x_board is null or (char_length(class_x_board) between 1 and 60 and class_x_board = btrim(class_x_board))),
  class_x_roll_no text check (class_x_roll_no is null or (char_length(class_x_roll_no) between 1 and 30 and class_x_roll_no = btrim(class_x_roll_no))),
  class_x_marks text check (class_x_marks is null or (char_length(class_x_marks) between 1 and 100 and class_x_marks = btrim(class_x_marks))),
  stream text check (stream is null or (char_length(stream) between 1 and 60 and stream = btrim(stream))),
  -- A Class that takes only children whose parent has been transferred.
  transfer_reason text check (transfer_reason is null or (char_length(transfer_reason) between 1 and 300 and transfer_reason = btrim(transfer_reason))),
  declared boolean not null check (declared),
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id) on delete restrict,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete restrict,
  unique (id, school_id),
  check (not (apaar_id is not null and apaar_declined)),
  check (not (pen is not null and pen_declined)),
  check (not (aadhaar is not null and aadhaar_declined)),
  check (first_time_in_school = (previous_school is null)),
  check (not first_time_in_school or (previous_board is null and previous_class is null and previous_result is null and tc_status is null))
);
comment on table public.admission_applications is
  'An application or waiting-list entry from the public admission form, read by the admin and pupils.admit holders. docs/admissions.md, step 3.';
create index admission_applications_school_submitted_idx on public.admission_applications (school_id, submitted_at desc);
create index admission_applications_class_idx on public.admission_applications (school_id, session_id, class_level_id);

create table public.admission_application_people (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  application_id uuid not null,
  relation text not null check (relation in ('father', 'mother', 'guardian')),
  -- A guardian's relation to the child: "Grandmother", "Uncle".
  guardian_relation text check (guardian_relation is null or (char_length(guardian_relation) between 1 and 40 and guardian_relation = btrim(guardian_relation))),
  full_name text not null check (char_length(full_name) between 1 and 120 and full_name = btrim(full_name)),
  phone text check (phone ~ '^[0-9]{10,15}$'),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  is_primary boolean not null default false,
  for_sign_in boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade,
  unique (application_id, relation),
  check ((relation = 'guardian') = (guardian_relation is not null)),
  -- The school calls the main contact, and signs the family in by email
  -- (text-message codes are #60).
  check (not is_primary or phone is not null),
  check (not for_sign_in or email is not null)
);
comment on table public.admission_application_people is
  'The father, mother or guardian on an application: contacts, the main contact, and whose email the family signs in with. docs/admissions.md, step 3.';
create unique index admission_application_people_one_primary on public.admission_application_people (application_id) where is_primary;
create unique index admission_application_people_one_sign_in on public.admission_application_people (application_id) where for_sign_in;

alter table public.admission_applications enable row level security;
alter table public.admission_application_people enable row level security;

revoke all on public.admission_applications, public.admission_application_people from anon, authenticated, service_role;
grant select on public.admission_applications, public.admission_application_people to authenticated;

create policy admission_applications_read on public.admission_applications
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_application_people_read on public.admission_application_people
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── the sessions the form offers ───────────────────────────────────────────

create or replace function public.admission_offered_sessions(p_school_id uuid)
returns table (session_id uuid, name text, starts_on date, taking boolean, note text)
language sql
stable
security definer
set search_path = ''
as $$
  with running as (
    select c.starts_on
    from public.schools sch
    join public.academic_sessions c on c.id = sch.current_session_id and c.school_id = sch.id
    where sch.id = p_school_id
  ),
  candidates as (
    select s.id, s.name, s.starts_on,
           coalesce(ss.taking_applications, false) as taking,
           ss.note_for_parents as note
    from public.academic_sessions s
    left join public.admission_session_settings ss on ss.session_id = s.id and ss.school_id = s.school_id
    where s.school_id = p_school_id
      and s.archived_at is null
      and case when exists (select 1 from running)
               then s.starts_on >= (select starts_on from running)
               else s.ends_on >= (now() at time zone 'Asia/Kolkata')::date end
  )
  select c.id, c.name, c.starts_on, c.taking, c.note
  from candidates c
  where c.taking or not exists (select 1 from candidates t where t.taking)
  order by c.starts_on;
$$;
revoke execute on function public.admission_offered_sessions(uuid) from public, anon, authenticated, service_role;
comment on function public.admission_offered_sessions(uuid) is
  'The sessions the public admission form offers: those taking applications, or this session and later ones for the waiting list when none is. For Rahat''s own functions only. docs/admissions.md, step 3.';

-- ─── what the form shows ────────────────────────────────────────────────────

create or replace function public.admission_public_page(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'school', jsonb_build_object('name', sch.name, 'slug', sch.slug),
    -- The school's own words for Class and Section (lib/terms.ts).
    'settings', coalesce((
      select jsonb_agg(jsonb_build_object('key', ss.key, 'value', ss.value))
      from public.school_settings ss
      where ss.school_id = sch.id and ss.key in ('term_for_class', 'term_for_section')
    ), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', os.session_id,
               'name', os.name,
               'taking', os.taking,
               'note', os.note,
               'classes', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', st.class_level_id,
                          'name', st.class_name,
                          'level', st.standard_level,
                          'form', case when st.state = 'open' then 'application' else 'waiting_list' end,
                          'reason', case st.state when 'open' then null when 'needs_seats' then 'not_yet' when 'closed' then 'closed' else 'full' end,
                          'transfer_only', st.transfer_only,
                          'streams', st.streams,
                          'age', case when ar.id is null then null else jsonb_build_object(
                                   'reference_date', ar.reference_date,
                                   'min_months', ar.min_months,
                                   'max_months', ar.max_months,
                                   'relaxation_days', ar.relaxation_days) end
                        ) order by st.sort_order, st.class_name)
                 from public.admission_class_states(sch.id, os.session_id) st
                 left join public.admission_age_rules ar
                   on ar.school_id = sch.id and ar.session_id = os.session_id and ar.class_level_id = st.class_level_id
                 where st.state <> 'not_offered'
               ), '[]'::jsonb)
             ) order by os.starts_on)
      from public.admission_offered_sessions(sch.id) os
    ), '[]'::jsonb)
  )
  from public.schools sch
  where sch.slug = p_slug;
$$;
revoke execute on function public.admission_public_page(text) from public, anon, authenticated;
grant execute on function public.admission_public_page(text) to service_role;
comment on function public.admission_public_page(text) is
  'What the public admission form shows for a school: its name, the sessions offered, and each offered Class with the form it opens and its age rule; no seat counts. Null for an unknown address. Service role only. docs/admissions.md, step 3.';

-- ─── sending an application ─────────────────────────────────────────────────

create or replace function public.submit_admission_application(p_slug text, p_application jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  a jsonb := p_application;
  v_school public.schools%rowtype;
  v_session_id uuid;
  v_session_name text;
  v_class_id uuid;
  v_state record;
  v_rule public.admission_age_rules%rowtype;
  v_dob date;
  v_age integer;
  v_outside boolean := false;
  v_kind text;
  v_reason text;
  v_first text;
  v_last text;
  v_existing text;
  v_id uuid;
  v_ref text;
  v_hex text;
  v_people jsonb;
  v_person jsonb;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_tries integer := 0;
begin
  select * into v_school from public.schools where slug = p_slug;
  if not found then
    raise exception 'no school has that address' using errcode = 'no_data_found', hint = 'application_school_unknown';
  end if;

  -- The session and Class must be ones the form offers right now.
  begin
    v_session_id := (a->>'session_id')::uuid;
    v_class_id := (a->>'class_level_id')::uuid;
    v_dob := (a->>'date_of_birth')::date;
  exception when others then
    raise exception 'the session, Class and date of birth must be given' using errcode = 'check_violation', hint = 'application_invalid';
  end;
  select os.name into v_session_name
  from public.admission_offered_sessions(v_school.id) os where os.session_id = v_session_id;
  if v_session_name is null then
    raise exception 'that session is not taking applications or waiting-list names' using errcode = 'check_violation', hint = 'application_class_unavailable';
  end if;
  select * into v_state
  from public.admission_class_states(v_school.id, v_session_id) st where st.class_level_id = v_class_id;
  if not found or v_state.state = 'not_offered' then
    raise exception 'that Class is not offered' using errcode = 'check_violation', hint = 'application_class_unavailable';
  end if;
  v_kind := case when v_state.state = 'open' then 'application' else 'waiting_list' end;
  v_reason := case v_state.state when 'open' then null when 'needs_seats' then 'not_yet' when 'closed' then 'closed' else 'full' end;

  if v_dob is null or v_dob > v_today or v_dob < v_today - interval '30 years' then
    raise exception 'the date of birth is not a child''s' using errcode = 'check_violation', hint = 'application_invalid';
  end if;
  if v_state.transfer_only and nullif(btrim(coalesce(a->>'transfer_reason', '')), '') is null then
    raise exception 'this Class takes only children whose parent has been transferred' using errcode = 'check_violation', hint = 'application_invalid';
  end if;
  if v_state.standard_level = 11 and v_state.streams is not null
     and not (coalesce(a->>'stream', '') = any (v_state.streams)) then
    raise exception 'choose one of the school''s streams' using errcode = 'check_violation', hint = 'application_invalid';
  end if;

  -- One to three people: at most one of each, one main contact with a phone,
  -- and one whose email signs the family in.
  v_people := coalesce(a->'people', '[]'::jsonb);
  if jsonb_typeof(v_people) <> 'array' or jsonb_array_length(v_people) not between 1 and 3
     or (select count(*) from jsonb_array_elements(v_people) p where (p->>'is_primary')::boolean) <> 1
     or (select count(*) from jsonb_array_elements(v_people) p where (p->>'for_sign_in')::boolean) <> 1 then
    raise exception 'one to three people, one main contact and one sign-in email' using errcode = 'check_violation', hint = 'application_invalid';
  end if;

  -- The child's age on the Class's reference date, against its rule.
  select * into v_rule from public.admission_age_rules
  where school_id = v_school.id and session_id = v_session_id and class_level_id = v_class_id;
  if found then
    v_age := (extract(year from age(v_rule.reference_date, v_dob)) * 12 + extract(month from age(v_rule.reference_date, v_dob)))::integer;
    v_outside := v_age < v_rule.min_months or (v_rule.max_months is not null and v_age >= v_rule.max_months);
  end if;

  v_first := btrim(coalesce(a->>'first_name', ''));
  v_last := nullif(btrim(coalesce(a->>'last_name', '')), '');

  -- A second tap, or the same form sent again: the first reference.
  select reference into v_existing
  from public.admission_applications
  where school_id = v_school.id and session_id = v_session_id and class_level_id = v_class_id
    and lower(first_name) = lower(v_first) and lower(coalesce(last_name, '')) = lower(coalesce(v_last, ''))
    and date_of_birth = v_dob and submitted_at > now() - interval '1 hour'
  order by submitted_at
  limit 1;
  if v_existing is not null then
    return jsonb_build_object('reference', v_existing, 'duplicate', true, 'kind', v_kind, 'reason', v_reason,
      'school_name', v_school.name, 'class_name', v_state.class_name, 'session_name', v_session_name,
      'age_outside_rule', v_outside);
  end if;

  loop
    v_hex := upper(replace(gen_random_uuid()::text, '-', ''));
    v_ref := 'ADM-' || substr(v_hex, 1, 4) || '-' || substr(v_hex, 5, 4);
    begin
      insert into public.admission_applications (
        school_id, session_id, class_level_id, reference, kind, status,
        first_name, last_name, date_of_birth, gender, age_months, age_outside_rule,
        address, locality, pincode,
        first_time_in_school, previous_school, previous_board, previous_class, previous_result, tc_status, latest_record,
        apaar_id, apaar_declined, pen, pen_declined, aadhaar, aadhaar_declined,
        class_x_board, class_x_roll_no, class_x_marks, stream, transfer_reason, declared
      ) values (
        v_school.id, v_session_id, v_class_id, v_ref, v_kind,
        case when v_kind = 'application' then 'submitted' else 'waiting_list' end,
        v_first, v_last, v_dob, a->>'gender', v_age, v_outside,
        btrim(coalesce(a->>'address', '')),
        nullif(btrim(coalesce(a->>'locality', '')), ''),
        btrim(coalesce(a->>'pincode', '')),
        coalesce((a->>'first_time_in_school')::boolean, false),
        nullif(btrim(coalesce(a->>'previous_school', '')), ''),
        nullif(btrim(coalesce(a->>'previous_board', '')), ''),
        nullif(btrim(coalesce(a->>'previous_class', '')), ''),
        nullif(btrim(coalesce(a->>'previous_result', '')), ''),
        nullif(a->>'tc_status', ''),
        nullif(btrim(coalesce(a->>'latest_record', '')), ''),
        nullif(btrim(coalesce(a->>'apaar_id', '')), ''),
        coalesce((a->>'apaar_declined')::boolean, false),
        nullif(btrim(coalesce(a->>'pen', '')), ''),
        coalesce((a->>'pen_declined')::boolean, false),
        nullif(btrim(coalesce(a->>'aadhaar', '')), ''),
        coalesce((a->>'aadhaar_declined')::boolean, false),
        -- Kept only where the Class asks for them.
        case when v_state.standard_level = 11 then nullif(btrim(coalesce(a->>'class_x_board', '')), '') end,
        case when v_state.standard_level = 11 then nullif(btrim(coalesce(a->>'class_x_roll_no', '')), '') end,
        case when v_state.standard_level = 11 then nullif(btrim(coalesce(a->>'class_x_marks', '')), '') end,
        case when v_state.standard_level = 11 then nullif(btrim(coalesce(a->>'stream', '')), '') end,
        case when v_state.transfer_only then nullif(btrim(coalesce(a->>'transfer_reason', '')), '') end,
        coalesce((a->>'declared')::boolean, false)
      )
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- Two applications drew the same reference: draw again.
      v_tries := v_tries + 1;
      if v_tries >= 5 then raise; end if;
    end;
  end loop;

  for v_person in select value from jsonb_array_elements(v_people) loop
    insert into public.admission_application_people (
      school_id, application_id, relation, guardian_relation, full_name, phone, email, is_primary, for_sign_in
    ) values (
      v_school.id, v_id, v_person->>'relation',
      nullif(btrim(coalesce(v_person->>'guardian_relation', '')), ''),
      btrim(coalesce(v_person->>'full_name', '')),
      nullif(btrim(coalesce(v_person->>'phone', '')), ''),
      nullif(lower(btrim(coalesce(v_person->>'email', ''))), ''),
      coalesce((v_person->>'is_primary')::boolean, false),
      coalesce((v_person->>'for_sign_in')::boolean, false)
    );
  end loop;

  -- Ids only: a child's or a parent's details never enter the ledger.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school.id, null, 'admission_application', v_id, 'admission_application.submitted',
          jsonb_build_object('kind', v_kind, 'session_id', v_session_id, 'class_level_id', v_class_id));

  return jsonb_build_object('reference', v_ref, 'duplicate', false, 'kind', v_kind, 'reason', v_reason,
    'school_name', v_school.name, 'class_name', v_state.class_name, 'session_name', v_session_name,
    'age_outside_rule', v_outside);
end;
$$;
revoke execute on function public.submit_admission_application(text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_admission_application(text, jsonb) to service_role;
comment on function public.submit_admission_application(text, jsonb) is
  'Saves one application or waiting-list entry from the public admission form with its people, and returns its reference. Service role only. docs/admissions.md, step 3.';

reset lock_timeout;
