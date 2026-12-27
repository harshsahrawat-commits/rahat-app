-- The admission form and "Admit a child" keep a child's category, the gender
-- and category given there go on the child's record, and the parent's yes on
-- the form is kept with its time and wording.
--
-- WHY THIS EXISTS. CBSE's registration and the yearly UDISE+ form ask for a
-- child's category, and the admission form never asked it; the gender a
-- parent gave on the form stayed on the application (20261225070000 gives the
-- child's record both). A parent's yes to the school using the details was
-- required by the app and kept nowhere, and a school has to be able to show
-- it (DPDP Act 2023, section 6(10)). Harsh, 22 December 2026.
--
-- WHAT IT DOES.
--   §1 admission_applications.social_category (empty when not given),
--      consented_at and consent_version; and the gender of a child already
--      admitted from an application is copied to his record.
--   §2 submit_admission_application() saves the three.
--   §3 accept_admission_application() puts the gender and category on the
--      child it admits.
--   §4 record_admitted_gender_category() and admit_child_with_family() take
--      both from the office, for a child being admitted in the same step only:
--      from then on the family changes them.
-- Readers are unchanged: an application is read by the admin and whoever
-- admits children.
--
-- Backward compatible: three columns that may be empty; the app deployed
-- before this sends no category and no wording name, and its calls to
-- admit_child_with_family() name none of the two new arguments, which default
-- to empty. Its reverse,
-- supabase/reverse/20261227220000_admission_keeps_category_and_the_yes.sql,
-- puts the functions back and takes the columns away with what they hold.

set lock_timeout = '10s';

-- ─── §1 what the application keeps ───────────────────────────────────────────
alter table public.admission_applications
  add column social_category text check (social_category in ('general', 'sc', 'st', 'obc', 'ews')),
  add column consented_at timestamptz,
  add column consent_version text check (consent_version ~ '^(first|[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
  add constraint admission_applications_consent_whole check ((consented_at is null) = (consent_version is null));
comment on column public.admission_applications.social_category is
  'The child''s category as the parent gave it on the form: general, sc, st, obc or ews; empty when not given (20261227220000).';
comment on column public.admission_applications.consented_at is
  'When the parent or guardian ticked their yes to the school using the details, by the database''s clock; empty on an application sent before 20261227220000.';
comment on column public.admission_applications.consent_version is
  'Which wording the parent was shown: the date of it (CONSENT_VERSION in lib/admissions/application.ts), or first for the form before wording was named.';

-- A child admitted from an application before this has the gender on the
-- application and none on the record (20261225070000 added the column empty).
update public.students s
set gender = a.gender
from public.admission_applications a
where a.student_id = s.id and a.school_id = s.school_id and a.status = 'accepted' and s.gender is null;

-- Writing the two onto a record made in this same transaction, where both were
-- empty, is part of making it and no correction: without this, every admission
-- would keep the child's birth date and parents' names a second time in events,
-- which is never emptied. Any other change is kept as before.
drop trigger students_history on public.students;
create trigger students_history
  after update on public.students
  for each row
  when (
    (to_jsonb(old) - 'updated_at') is distinct from (to_jsonb(new) - 'updated_at')
    and not (
      old.created_at = now() and old.gender is null and old.social_category is null
      and (to_jsonb(old) - '{updated_at,gender,social_category}'::text[])
        = (to_jsonb(new) - '{updated_at,gender,social_category}'::text[])
    )
  )
  execute function public.log_entity_history('student');

-- ─── §2 the public form ─────────────────────────────────────────────────────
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
  v_entry record;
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
  -- Entry level.
  v_scheme_id uuid;
  v_group text;
  v_claims jsonb;
  v_claim jsonb;
  v_claim_kind public.entry_criterion_kinds%rowtype;
  v_criterion_id uuid;
  v_option uuid;
  v_locality uuid;
  v_typed text;
  v_details jsonb;
  v_locality_name text;
begin
  select * into v_school from public.schools where slug = p_slug;
  if not found then
    raise exception 'no school has that address' using errcode = 'no_data_found', hint = 'application_school_unknown';
  end if;

  begin
    v_session_id := (a->>'session_id')::uuid;
    v_class_id := (a->>'class_level_id')::uuid;
    v_dob := (a->>'date_of_birth')::date;
  exception when others then
    raise exception 'the session, Class and date of birth must be given' using errcode = 'check_violation', hint = 'application_invalid';
  end;
  select * into v_state
  from public.admission_class_states(v_school.id, v_session_id) st where st.class_level_id = v_class_id;
  if not found then
    raise exception 'that Class is not offered' using errcode = 'check_violation', hint = 'application_class_unavailable';
  end if;

  -- An entry Class in a published scheme takes forms only while they are
  -- open, whatever the admissions settings say (owner, 6 October 2026).
  select eo.* into v_entry
  from public.entry_level_offers(v_school.id) eo
  join public.entry_scheme_classes ec on ec.scheme_id = eo.scheme_id and ec.class_level_id = v_class_id
  where eo.session_id = v_session_id;
  if found then
    if v_entry.stage <> 'open' then
      raise exception 'forms for this Class are not open now' using errcode = 'check_violation', hint = 'application_entry_closed';
    end if;
    v_scheme_id := v_entry.scheme_id;
    v_session_name := v_entry.name;
    v_kind := 'application';
    v_reason := null;
  else
    -- Otherwise the session and Class must be ones the form offers right now.
    select os.name into v_session_name
    from public.admission_offered_sessions(v_school.id) os where os.session_id = v_session_id;
    if v_session_name is null or v_state.state = 'not_offered' then
      raise exception 'that session or Class is not taking applications or waiting-list names' using errcode = 'check_violation', hint = 'application_class_unavailable';
    end if;
    -- A form for a Class that no longer takes entry-level forms: choose again.
    if jsonb_typeof(a->'entry') = 'object' then
      raise exception 'that Class no longer takes entry-level forms' using errcode = 'check_violation', hint = 'application_class_unavailable';
    end if;
    v_kind := case when v_state.state = 'open' then 'application' else 'waiting_list' end;
    v_reason := case v_state.state when 'open' then null when 'needs_seats' then 'not_yet' when 'closed' then 'closed' else 'full' end;
  end if;

  if v_dob is null or v_dob > v_today or v_dob < v_today - interval '30 years' then
    raise exception 'the date of birth is not a child''s' using errcode = 'check_violation', hint = 'application_invalid';
  end if;
  if v_scheme_id is null and v_state.transfer_only and nullif(btrim(coalesce(a->>'transfer_reason', '')), '') is null then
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

  -- Entry level: the group and the claims, as a list.
  if v_scheme_id is not null then
    v_group := coalesce(a->'entry'->>'group', '');
    v_claims := coalesce(a->'entry'->'claims', '[]'::jsonb);
    if jsonb_typeof(a->'entry') is distinct from 'object' or jsonb_typeof(v_claims) <> 'array' or jsonb_array_length(v_claims) > 12 then
      raise exception 'an entry-level form carries its group and claims' using errcode = 'check_violation', hint = 'application_invalid';
    end if;
    if v_group <> 'general' and not exists (
      select 1 from public.entry_seat_groups g
      where g.scheme_id = v_scheme_id and g.class_level_id = v_class_id and g.kind = v_group and g.kind <> 'management'
    ) then
      raise exception 'the general seats, or a group this Class keeps seats for' using errcode = 'check_violation', hint = 'application_invalid';
    end if;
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
      'age_outside_rule', v_outside, 'first_list', v_entry.first_list);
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
        class_x_board, class_x_roll_no, class_x_marks, stream, transfer_reason, declared,
        entry_scheme_id, entry_group, social_category, consented_at, consent_version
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
        case when v_scheme_id is null and v_state.transfer_only then nullif(btrim(coalesce(a->>'transfer_reason', '')), '') end,
        coalesce((a->>'declared')::boolean, false),
        v_scheme_id, v_group,
        nullif(a->>'social_category', ''),
        -- The parent's yes: when it was given, by the database's clock, and
        -- which wording they were shown. A form sent by the app before this
        -- named no wording; it showed the first one.
        case when a->'consent' = 'true'::jsonb then now() end,
        case when a->'consent' = 'true'::jsonb then coalesce(nullif(a->>'consent_version', ''), 'first') end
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

  -- The claims, each checked against the scheme: a criterion it has, or a
  -- group this Class keeps seats for; the option is the scheme's, never the
  -- form's word for it.
  if v_scheme_id is not null then
    for v_claim in select value from jsonb_array_elements(v_claims) loop
      select * into v_claim_kind from public.entry_criterion_kinds where code = v_claim->>'kind';
      -- A girl child is claimed from the child's gender, below.
      if not found or v_claim_kind.code = 'girl_child' then
        raise exception 'that is not a claim this form takes' using errcode = 'check_violation', hint = 'application_invalid';
      end if;
      select c.id into v_criterion_id from public.entry_criteria c where c.scheme_id = v_scheme_id and c.kind = v_claim_kind.code;
      if v_criterion_id is null and not exists (
        select 1 from public.entry_seat_groups g
        where g.scheme_id = v_scheme_id and g.class_level_id = v_class_id and g.kind = v_claim_kind.code
      ) then
        raise exception 'the scheme has no such criterion or group' using errcode = 'check_violation', hint = 'application_invalid';
      end if;
      v_details := coalesce(v_claim->'details', '{}'::jsonb);
      if jsonb_typeof(v_details) <> 'object' then
        raise exception 'a claim''s details are a few short answers' using errcode = 'check_violation', hint = 'application_invalid';
      end if;
      if (select count(*) from jsonb_object_keys(v_details)) > 6
         or exists (
           select 1 from jsonb_each(v_details) d
           where d.key !~ '^[a-z_]{1,30}$' or jsonb_typeof(d.value) <> 'string'
             or char_length(d.value #>> '{}') not between 1 and 120 or d.value #>> '{}' <> btrim(d.value #>> '{}')
         ) then
        raise exception 'a claim''s details are a few short answers' using errcode = 'check_violation', hint = 'application_invalid';
      end if;
      v_option := null;
      v_locality := null;
      v_typed := null;
      if v_claim_kind.answer = 'bands' then
        if nullif(v_claim->>'locality_id', '') is not null then
          begin
            select l.id, l.option_id into v_locality, v_option
            from public.entry_localities l
            where l.id = (v_claim->>'locality_id')::uuid and l.scheme_id = v_scheme_id;
          exception when invalid_text_representation then
            v_locality := null;
          end;
          if v_locality is null then
            raise exception 'that locality is not on the school''s list' using errcode = 'check_violation', hint = 'application_invalid';
          end if;
        else
          v_typed := nullif(btrim(coalesce(v_claim->>'locality_typed', '')), '');
          if v_typed is null then
            raise exception 'choose a locality, or type it' using errcode = 'check_violation', hint = 'application_invalid';
          end if;
        end if;
      elsif v_claim_kind.answer = 'choice' then
        select o.id into v_option from public.entry_criterion_options o
        where o.criterion_id = v_criterion_id and o.choice = v_claim->>'choice';
        if v_option is null then
          raise exception 'choose one of the criterion''s choices' using errcode = 'check_violation', hint = 'application_invalid';
        end if;
      elsif v_criterion_id is not null then
        select o.id into v_option from public.entry_criterion_options o
        where o.criterion_id = v_criterion_id order by o.sort_order limit 1;
      end if;
      begin
        insert into public.admission_application_claims (school_id, application_id, scheme_id, kind, option_id, locality_id, locality_typed, details)
        values (v_school.id, v_id, v_scheme_id, v_claim_kind.code, v_option, v_locality, v_typed, v_details);
      exception when unique_violation or check_violation then
        raise exception 'each claim once, as the scheme asks it' using errcode = 'check_violation', hint = 'application_invalid';
      end;
      v_criterion_id := null;
    end loop;

    -- A girl child, from the child's gender, when the scheme gives it points.
    if a->>'gender' = 'girl' then
      insert into public.admission_application_claims (school_id, application_id, scheme_id, kind, option_id)
      select v_school.id, v_id, v_scheme_id, 'girl_child', o.id
      from public.entry_criteria c
      join public.entry_criterion_options o on o.criterion_id = c.id
      where c.scheme_id = v_scheme_id and c.kind = 'girl_child'
      order by o.sort_order
      limit 1;
    end if;

    -- A set-aside group needs its claim: one group per child, the one the child qualifies for.
    if v_group <> 'general' and not exists (
      select 1 from public.admission_application_claims cl where cl.application_id = v_id and cl.kind = v_group
    ) then
      raise exception 'a group needs its claim' using errcode = 'check_violation', hint = 'application_invalid';
    end if;

    -- The locality chosen or typed for distance is the application's locality.
    select coalesce(l.name, cl.locality_typed) into v_locality_name
    from public.admission_application_claims cl
    left join public.entry_localities l on l.id = cl.locality_id
    where cl.application_id = v_id and cl.kind = 'distance';
    if v_locality_name is not null then
      update public.admission_applications set locality = left(v_locality_name, 100) where id = v_id;
    end if;
  end if;

  -- Ids only: a child's or a parent's details never enter the ledger.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school.id, null, 'admission_application', v_id, 'admission_application.submitted',
          jsonb_build_object('kind', v_kind, 'session_id', v_session_id, 'class_level_id', v_class_id)
          || case when v_scheme_id is null then '{}'::jsonb
                  else jsonb_build_object('entry_scheme_id', v_scheme_id, 'entry_group', v_group) end);

  return jsonb_build_object('reference', v_ref, 'duplicate', false, 'kind', v_kind, 'reason', v_reason,
    'school_name', v_school.name, 'class_name', v_state.class_name, 'session_name', v_session_name,
    'age_outside_rule', v_outside, 'first_list', v_entry.first_list);
end;
$$;
revoke execute on function public.submit_admission_application(text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_admission_application(text, jsonb) to service_role;
comment on function public.submit_admission_application(text, jsonb) is
  'Saves one application or waiting-list entry from the public admission form with its people, and for an entry Class in a published scheme its group and claims; returns its reference. Service role only. docs/admissions.md, steps 3 and 14.';

-- ─── §3 accepting an application ───────────────────────────────────────────
create or replace function public.accept_admission_application(
  p_application_id uuid,
  p_from text,
  p_full_name text,
  p_date_of_birth date,
  p_admission_no text,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null,
  p_links jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_staff uuid;
  v_result jsonb;
  v_student uuid;
  v_person record;
  v_link jsonb;
  v_guardian uuid;
  v_new uuid[] := '{}';
  v_linked uuid[] := '{}';
  v_father text;
  v_mother text;
  v_offer jsonb;
begin
  select a.id, a.school_id, a.status, a.session_id, a.entry_scheme_id into v_app
  from public.admission_applications a
  where a.id = p_application_id
  for update;
  if not found then
    raise exception 'no such application' using errcode = 'no_data_found', hint = 'application_unknown';
  end if;
  if not public.has_ability(v_app.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children accept applications'
      using errcode = 'insufficient_privilege', hint = 'application_decide_not_allowed';
  end if;
  if v_app.status is distinct from p_from then
    raise exception 'the application has changed since it was read'
      using errcode = 'check_violation', hint = 'application_moved';
  end if;
  if p_from not in ('submitted', 'under_review', 'waiting_list', 'offered') then
    raise exception 'an application is accepted only while it is new, under review, on the waiting list or offered a seat'
      using errcode = 'check_violation', hint = 'application_step_invalid';
  end if;
  -- An entry Class admits from its lists only: a child offered a seat on a
  -- list that is up, whose offer is still open, once the original of every
  -- claim that earned points has been seen (step 21a; the owner, 6 and 8
  -- October 2026).
  if v_app.entry_scheme_id is not null then
    v_offer := public.entry_offer_state(v_app.id);
    if v_offer is null or not coalesce((v_offer->>'open')::boolean, false) then
      raise exception 'a child for an entry Class is admitted only when offered a seat on a list that is up'
        using errcode = 'check_violation', hint = 'entry_admit_not_offered';
    end if;
    if exists (
      select 1 from public.admission_application_claims c
      left join public.entry_criterion_options o on o.id = c.option_id
      left join public.entry_criterion_options po on po.id = c.placed_option_id
      where c.application_id = v_app.id and c.status = 'accepted' and coalesce(o.points, po.points, 0) > 0
        -- A brother or sister at the school and a parent on its staff are proved by its own records: no paper.
        and c.kind not in ('sibling', 'staff_child')
        and c.original_seen_at is null
    ) then
      raise exception 'the original of every claim that earned points is seen first'
        using errcode = 'check_violation', hint = 'entry_admit_originals';
    end if;
  end if;
  if p_section_id is not null and not exists (
    select 1 from public.sections sec
    where sec.id = p_section_id and sec.school_id = v_app.school_id and sec.session_id = v_app.session_id
  ) then
    raise exception 'the Section is not in the session the application is for'
      using errcode = 'check_violation', hint = 'application_session';
  end if;

  -- The links to guardians already at the school, checked before anything is
  -- written: each joins one of this application's people to one guardian of
  -- this school, and each person and each guardian appears once. Ids are
  -- compared as text, so a malformed one is refused in words, not by a cast.
  if p_links is null then
    p_links := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 3 then
    raise exception 'the links are a list of at most three'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  for v_link in select * from jsonb_array_elements(p_links) loop
    if jsonb_typeof(v_link) <> 'object'
       or not exists (
         select 1 from public.admission_application_people p
         where p.id::text = v_link->>'person_id' and p.application_id = v_app.id and p.school_id = v_app.school_id
       )
       or not exists (
         select 1 from public.guardians g
         where g.id::text = v_link->>'guardian_id' and g.school_id = v_app.school_id
       ) then
      raise exception 'each link joins one of this application''s people to a guardian of this school'
        using errcode = 'check_violation', hint = 'family_invalid';
    end if;
  end loop;
  if (select count(distinct x->>'person_id') from jsonb_array_elements(p_links) x) <> jsonb_array_length(p_links)
     or (select count(distinct x->>'guardian_id') from jsonb_array_elements(p_links) x) <> jsonb_array_length(p_links) then
    raise exception 'each person and each guardian is linked once at most'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;

  -- The father's and mother's names go on the child's record, as on the form.
  select max(p.full_name) filter (where p.relation = 'father'), max(p.full_name) filter (where p.relation = 'mother')
  into v_father, v_mother
  from public.admission_application_people p
  where p.application_id = v_app.id and p.school_id = v_app.school_id;

  v_result := public.admit_and_place_student(
    v_app.school_id, p_full_name, p_date_of_birth, v_father, v_mother,
    p_admission_no, p_class_level_id, p_admitted_on, p_section_id, p_roll_no);
  v_student := (v_result->>'student_id')::uuid;

  -- The gender and category given on the form go on the child's record, where
  -- the family changes them from then on (20261225070000).
  update public.students s
  set gender = app.gender, social_category = app.social_category
  from public.admission_applications app
  where app.id = v_app.id and s.id = v_student and s.school_id = v_app.school_id;

  for v_person in
    select p.id, p.relation, p.full_name, p.phone, p.email, p.is_primary
    from public.admission_application_people p
    where p.application_id = v_app.id and p.school_id = v_app.school_id
    order by case p.relation when 'father' then 1 when 'mother' then 2 else 3 end
  loop
    v_guardian := null;
    select g.id into v_guardian
    from jsonb_array_elements(p_links) x
    join public.guardians g on g.id::text = x->>'guardian_id' and g.school_id = v_app.school_id
    where x->>'person_id' = v_person.id::text;
    if v_guardian is null then
      insert into public.guardians (school_id, full_name, phone, email, source, entered_via)
      values (v_app.school_id, v_person.full_name, v_person.phone, v_person.email, 'application', 'accept_admission_application')
      returning id into v_guardian;
      v_new := v_new || v_guardian;
    else
      v_linked := v_linked || v_guardian;
    end if;
    insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
    values (v_app.school_id, v_student, v_guardian, v_person.relation, v_person.is_primary);
    -- Which family record this person became, for the parent's sign-in (step 9).
    update public.admission_application_people set guardian_id = v_guardian
    where id = v_person.id and school_id = v_app.school_id;
  end loop;

  v_staff := public.my_staff_id(v_app.school_id);
  -- Ids only: a guardian's name, phone and email never enter the ledger.
  if cardinality(v_new) > 0 or cardinality(v_linked) > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_app.school_id, v_staff, 'student', v_student, 'student.family_recorded',
            jsonb_build_object('guardian_ids', to_jsonb(v_new), 'linked_guardian_ids', to_jsonb(v_linked)));
  end if;

  update public.admission_applications
  set status = 'accepted', student_id = v_student, updated_at = now()
  where id = v_app.id;
  insert into public.admission_application_steps (school_id, application_id, action, from_status, to_status, by_staff_id)
  values (v_app.school_id, v_app.id, 'status', p_from, 'accepted', v_staff);
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_app.school_id, v_staff, 'admission_application', v_app.id, 'admission_application.status_changed',
          jsonb_build_object('from', p_from, 'to', 'accepted', 'student_id', v_student));

  return v_result || jsonb_build_object('guardian_ids', to_jsonb(v_new), 'linked_guardian_ids', to_jsonb(v_linked));
end;
$$;
revoke execute on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) from public, anon;
grant execute on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) to authenticated;
comment on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) is
  'For whoever holds pupils.admit: admits the child of an application that is new, under review, on the waiting list or offered a seat, with the family, in one step; for an entry Class only an open offer on a list that is up, with the originals seen. docs/admissions.md, steps 8, 9 and 21a.';

-- ─── §4 "Admit a child" ─────────────────────────────────────────────────────
-- students.gender and students.social_category are written by nobody signed
-- in, so the office's admission, which runs as the caller, asks this. It
-- writes only a record made in the same transaction (created_at is that
-- transaction's now()), by someone who admits children at its school: an
-- office never changes a family's answer later.
create or replace function public.record_admitted_gender_category(p_student uuid, p_gender text, p_social_category text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.students s
  set gender = p_gender, social_category = p_social_category
  where s.id = p_student
    and s.created_at = now()
    and public.has_ability(s.school_id, 'pupils.admit');
  if not found then
    raise exception 'gender and category are recorded by the office only while it admits the child'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke execute on function public.record_admitted_gender_category(uuid, text, text) from public, anon;
grant execute on function public.record_admitted_gender_category(uuid, text, text) to authenticated;
comment on function public.record_admitted_gender_category(uuid, text, text) is
  'Puts the gender and category the office gave on the child it is admitting in this same transaction; refuses any other record. 20261227220000.';

drop function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb);
create or replace function public.admit_child_with_family(
  p_school_id uuid,
  p_full_name text,
  p_date_of_birth date,
  p_father_name text,
  p_mother_name text,
  p_admission_no text,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null,
  p_family jsonb default '[]'::jsonb,
  p_gender text default null,
  p_social_category text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
  v_student uuid;
  v_person jsonb;
  v_relation text;
  v_name text;
  v_phone text;
  v_email text;
  v_guardian uuid;
  v_guardians uuid[] := '{}';
  v_linked uuid[] := '{}';
  v_family jsonb := '[]'::jsonb;
  v_actor uuid;
begin
  -- The family, checked before anything is written: at most three people,
  -- each named, a father, a mother or a guardian (at most one father and one
  -- mother), a phone of 10 to 15 digits and an email that looks like one, and
  -- at most one main contact. A person naming a guardian the school already
  -- has names one of this school, and no guardian is named twice. Ids are
  -- compared as text, so a malformed one is refused in words, not by a cast.
  if p_family is null then
    p_family := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_family) <> 'array' or jsonb_array_length(p_family) > 3 then
    raise exception 'the family is a list of at most three people'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  if (select count(*) from jsonb_array_elements(p_family) f where f->>'relation' = 'father') > 1
     or (select count(*) from jsonb_array_elements(p_family) f where f->>'relation' = 'mother') > 1
     or (select count(*) from jsonb_array_elements(p_family) f where (f->>'is_primary_contact')::boolean is true) > 1
     or (select count(f->>'guardian_id') from jsonb_array_elements(p_family) f)
        <> (select count(distinct f->>'guardian_id') from jsonb_array_elements(p_family) f) then
    raise exception 'one father, one mother, one main contact and each guardian once at most'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  for v_person in select * from jsonb_array_elements(p_family) loop
    v_relation := v_person->>'relation';
    v_name := btrim(coalesce(v_person->>'full_name', ''));
    v_phone := nullif(btrim(coalesce(v_person->>'phone', '')), '');
    v_email := nullif(btrim(coalesce(v_person->>'email', '')), '');
    if jsonb_typeof(v_person) <> 'object'
       or v_relation is null or v_relation not in ('father', 'mother', 'guardian')
       or v_name = '' or char_length(v_name) > 80
       or (v_phone is not null and v_phone !~ '^[0-9]{10,15}$')
       or (v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
       or (v_person->>'guardian_id' is not null and not exists (
             select 1 from public.guardians g
             where g.id::text = v_person->>'guardian_id' and g.school_id = p_school_id
           )) then
      raise exception 'each person in the family has a relation, a name, and a well-formed phone and email, and names only a guardian of this school'
        using errcode = 'check_violation', hint = 'family_invalid';
    end if;
  end loop;

  v_result := public.admit_and_place_student(
    p_school_id, p_full_name, p_date_of_birth, p_father_name, p_mother_name,
    p_admission_no, p_class_level_id, p_admitted_on, p_section_id, p_roll_no);
  v_student := (v_result->>'student_id')::uuid;

  if p_gender is not null or p_social_category is not null then
    perform public.record_admitted_gender_category(v_student, p_gender, p_social_category);
  end if;

  for v_person in select * from jsonb_array_elements(p_family) loop
    if v_person->>'guardian_id' is not null then
      -- A parent the school already has: their record, as it stands.
      select g.id into v_guardian
      from public.guardians g
      where g.id::text = v_person->>'guardian_id' and g.school_id = p_school_id;
      v_linked := v_linked || v_guardian;
    else
      insert into public.guardians (school_id, full_name, phone, email, source, entered_via)
      values (p_school_id, btrim(v_person->>'full_name'),
              nullif(btrim(coalesce(v_person->>'phone', '')), ''),
              nullif(btrim(coalesce(v_person->>'email', '')), ''),
              'manual', 'admit_child_with_family')
      returning id into v_guardian;
      v_guardians := v_guardians || v_guardian;
    end if;
    insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
    values (p_school_id, v_student, v_guardian, v_person->>'relation',
            coalesce((v_person->>'is_primary_contact')::boolean, false));
    v_family := v_family || jsonb_build_array(jsonb_build_object('relation', v_person->>'relation', 'guardian_id', v_guardian));
  end loop;

  if cardinality(v_guardians) > 0 or cardinality(v_linked) > 0 then
    select st.id into v_actor from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = p_school_id;
    -- Ids only: a guardian's name, phone and email never enter the ledger.
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school_id, v_actor, 'student', v_student, 'student.family_recorded',
            jsonb_build_object('guardian_ids', to_jsonb(v_guardians), 'linked_guardian_ids', to_jsonb(v_linked)));
  end if;

  return v_result || jsonb_build_object('guardian_ids', to_jsonb(v_guardians), 'linked_guardian_ids', to_jsonb(v_linked), 'family', v_family);
end;
$$;
revoke execute on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb, text, text) from public, anon;
grant execute on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb, text, text) to authenticated;
comment on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb, text, text) is
  'Admits a new child (admit_and_place_student) and records the family''s guardians and their links in one transaction, linking a guardian the school already has when a person names one. Runs as the caller: pupils.admit decides. Steps 1 and 9b of docs/admissions.md.';

reset lock_timeout;
