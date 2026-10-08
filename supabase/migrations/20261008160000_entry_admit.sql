-- Admitting from the first list: a child for Nursery, KG or Class I is
-- admitted only when offered a seat on a list that is up, once the originals
-- of the claims are seen; an offer ends when the family turns it down, when
-- the time to complete the admission passes, or when an original doesn't
-- match its upload.
--
-- WHY THIS EXISTS. Step 21a of the paperless admissions plan
-- (docs/admissions.md). Until now the office could accept an entry-level
-- application at any time, whatever the lists said. The owner decided:
--   6 October 2026: the originals are seen only for children offered a seat,
--     when they are admitted; an original that doesn't match its upload
--     withdraws the offer, the seat passing down the waiting list.
--   8 October 2026: such a child goes back on the waiting list by the
--     corrected points (the claim counts no points, as any claim not proved;
--     the application is never refused), from the next list; and a family
--     has until the day before the next list to complete the admission, after
--     which the office marks the seat lapsed and it passes down.
-- And by default: the office ticks the original of each claim that earned
-- points and is proved by a paper (not a brother or sister at the school or a
-- parent on its staff, which its own records prove) before admitting; twins, who go through the lists together, keep or
-- lose their offer together; the family is emailed when an offer is withdrawn
-- or lapses (by Rahat's server).
--
-- WHAT IT DOES.
--   admission_application_claims  gains original_seen_at and _by, and the
--     reason 'original_mismatch'.
--   entry_offer_ends  how an offer on a list ended: turned down, lapsed, or an
--     original that didn't match (with the claim). Read by the admin and
--     pupils.admit; written only by end_entry_offer.
--   entry_offer_state(application)  internal: the application's place on its
--     first list, whether the list is up, the deadline (the day before the
--     next list, else the closing day), how the offer ended, and whether it
--     is open.
--   record_entry_originals(application, kinds)  pupils.admit: the originals
--     seen for those claims, while the offer is open.
--   end_entry_offer(application, reason, claim, note)  pupils.admit: ends an
--     open offer, for the twins too. Turned down or lapsed (only after the
--     deadline): the application is withdrawn. An original that didn't match:
--     that claim is refused and the child stays for the next list.
--   accept_admission_application  re-poured, same signature: for an entry
--     Class, only an open offer on a list that is up, with every point-earning
--     claim's original seen.
--   admission_status  re-poured, same signature: the family's page shows the
--     offer, its deadline and how it ended.
--
-- Safe for the deployed app: the new checks touch only entry-level
-- applications, and production has none; everything else is new.
--
-- HINTS raised here: entry_offers_not_allowed, entry_offer_closed,
-- entry_offer_not_lapsed, entry_offer_claim, entry_offer_invalid,
-- entry_admit_not_offered, entry_admit_originals.

-- ─── the originals ──────────────────────────────────────────────────────────

alter table public.admission_application_claims
  add column original_seen_at timestamptz,
  add column original_seen_by uuid references public.staff(id) on delete set null,
  drop constraint admission_application_claims_reason_check,
  add constraint admission_application_claims_reason_check check (reason in (
    'no_proof', 'unreadable', 'name_mismatch', 'address_mismatch', 'not_accepted_document', 'not_found', 'outside_bands', 'other',
    'original_mismatch'));
comment on column public.admission_application_claims.original_seen_at is
  'When the office saw the original paper for this claim and found it matched the upload, at admission. docs/admissions.md, step 21a.';

-- ─── how an offer ended ─────────────────────────────────────────────────────

create table public.entry_offer_ends (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  list_id uuid not null,
  application_id uuid not null,
  reason text not null check (reason in ('turned_down', 'lapsed', 'original_mismatch')),
  -- The claim whose original didn't match (the same for a twin, whose offer ends with the other's).
  claim_kind text check ((reason = 'original_mismatch') = (claim_kind is not null)),
  note text check (note is null or (char_length(note) between 1 and 300 and note = btrim(note))),
  ended_by uuid references public.staff(id) on delete set null,
  ended_at timestamptz not null default clock_timestamp(),
  unique (list_id, application_id),
  foreign key (list_id, school_id) references public.entry_lists(id, school_id) on delete cascade,
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade
);
comment on table public.entry_offer_ends is
  'How an offered seat on an entry-level list ended without an admission: turned down, lapsed after its deadline, or an original that did not match its upload. docs/admissions.md, step 21a.';
alter table public.entry_offer_ends enable row level security;
revoke all on public.entry_offer_ends from anon, authenticated, service_role;
grant select on public.entry_offer_ends to authenticated;
create policy entry_offer_ends_read on public.entry_offer_ends
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── an application's offer ─────────────────────────────────────────────────

create or replace function public.entry_offer_state(p_application_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'list_id', l.id,
    'up', l.status = 'published' and fl.starts_on <= (now() at time zone 'Asia/Kolkata')::date,
    'outcome', en.outcome,
    'place', en.place,
    'seat_group', en.seat_group,
    -- The day before the next list; with no later list, the closing day.
    'deadline', coalesce((
      select min(s.starts_on) - 1 from public.entry_scheme_steps s
      where s.scheme_id = l.scheme_id and s.step in ('second_list', 'later_list') and s.starts_on > fl.starts_on
    ), (select s.starts_on from public.entry_scheme_steps s where s.scheme_id = l.scheme_id and s.step = 'closing')),
    'ended', e.reason,
    'ended_at', e.ended_at,
    'claim_kind', e.claim_kind,
    'open', l.status = 'published' and fl.starts_on <= (now() at time zone 'Asia/Kolkata')::date
            and en.outcome = 'offered' and e.id is null and a.status not in ('accepted', 'declined', 'withdrawn')
  )
  from public.admission_applications a
  join public.entry_lists l on l.scheme_id = a.entry_scheme_id and l.class_level_id = a.class_level_id and l.round = 'first'
  join public.entry_list_entries en on en.list_id = l.id and en.application_id = a.id
  join public.entry_scheme_steps fl on fl.scheme_id = l.scheme_id and fl.step = 'first_list'
  left join public.entry_offer_ends e on e.list_id = l.id and e.application_id = a.id
  where a.id = p_application_id;
$$;
revoke execute on function public.entry_offer_state(uuid) from public, anon, authenticated, service_role;
comment on function public.entry_offer_state(uuid) is
  'An entry-level application''s place on its first list, whether the list is up, its deadline and whether its offer is open. For Rahat''s own functions only. docs/admissions.md, step 21a.';

create or replace function public.record_entry_originals(p_application_id uuid, p_kinds text[])
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_staff uuid;
  v_n integer;
begin
  select a.id, a.school_id into v_app from public.admission_applications a where a.id = p_application_id for update;
  if not found or not public.has_ability(v_app.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children see the originals' using errcode = 'insufficient_privilege', hint = 'entry_offers_not_allowed';
  end if;
  if not coalesce((public.entry_offer_state(v_app.id)->>'open')::boolean, false) then
    raise exception 'the offer is not open' using errcode = 'check_violation', hint = 'entry_offer_closed';
  end if;
  v_staff := public.my_staff_id(v_app.school_id);
  update public.admission_application_claims c
  set original_seen_at = now(), original_seen_by = v_staff
  where c.application_id = v_app.id and c.status = 'accepted' and c.kind = any(coalesce(p_kinds, '{}'));
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_app.school_id, v_staff, 'admission_application', v_app.id, 'entry_originals.seen', jsonb_build_object('kinds', to_jsonb(p_kinds)));
  end if;
  return v_n;
end;
$$;
revoke execute on function public.record_entry_originals(uuid, text[]) from public, anon;
grant execute on function public.record_entry_originals(uuid, text[]) to authenticated;
comment on function public.record_entry_originals(uuid, text[]) is
  'For whoever holds pupils.admit: the originals of these accepted claims seen and matching, while the offer is open. docs/admissions.md, step 21a.';

create or replace function public.end_entry_offer(p_application_id uuid, p_reason text, p_claim_kind text default null, p_note text default null)
returns uuid[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_state jsonb;
  v_staff uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_list uuid;
  v_members uuid[];
  v_member record;
begin
  select a.id, a.school_id into v_app from public.admission_applications a where a.id = p_application_id for update;
  if not found or not public.has_ability(v_app.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children end an offer' using errcode = 'insufficient_privilege', hint = 'entry_offers_not_allowed';
  end if;
  if p_reason is null or p_reason not in ('turned_down', 'lapsed', 'original_mismatch')
     or (p_reason = 'original_mismatch') <> (p_claim_kind is not null)
     or (v_note is not null and char_length(v_note) > 300) then
    raise exception 'an offer ends as turned down, lapsed, or with the claim whose original didn''t match' using errcode = 'check_violation', hint = 'entry_offer_invalid';
  end if;
  v_state := public.entry_offer_state(v_app.id);
  if not coalesce((v_state->>'open')::boolean, false) then
    raise exception 'the offer is not open' using errcode = 'check_violation', hint = 'entry_offer_closed';
  end if;
  if p_reason = 'lapsed' and (now() at time zone 'Asia/Kolkata')::date <= (v_state->>'deadline')::date then
    raise exception 'the family has until its deadline' using errcode = 'check_violation', hint = 'entry_offer_not_lapsed';
  end if;
  if p_reason = 'original_mismatch' and not exists (
    select 1 from public.admission_application_claims c
    left join public.entry_criterion_options o on o.id = c.option_id
    left join public.entry_criterion_options po on po.id = c.placed_option_id
    where c.application_id = v_app.id and c.kind = p_claim_kind and c.status = 'accepted' and coalesce(o.points, po.points, 0) > 0
      and c.kind not in ('sibling', 'staff_child')
  ) then
    raise exception 'that is not a claim proved by a paper that earned points' using errcode = 'check_violation', hint = 'entry_offer_claim';
  end if;

  v_staff := public.my_staff_id(v_app.school_id);
  v_list := (v_state->>'list_id')::uuid;
  -- Twins go through the lists together: their offers end together.
  select coalesce(array_agg(en.application_id order by en.application_id), array[v_app.id]) into v_members
  from public.entry_list_entries en
  where en.list_id = v_list
    and en.twin_set is not null
    and en.twin_set = (select x.twin_set from public.entry_list_entries x where x.list_id = v_list and x.application_id = v_app.id);

  for v_member in
    select a.id, a.status from public.admission_applications a
    where a.id = any(v_members) and a.status not in ('accepted', 'declined', 'withdrawn')
  loop
    insert into public.entry_offer_ends (school_id, list_id, application_id, reason, claim_kind, note, ended_by)
    values (v_app.school_id, v_list, v_member.id, p_reason, p_claim_kind, v_note, v_staff)
    on conflict (list_id, application_id) do nothing;
    if p_reason in ('turned_down', 'lapsed') then
      update public.admission_applications set status = 'withdrawn', updated_at = now() where id = v_member.id;
      insert into public.admission_application_steps (school_id, application_id, action, from_status, to_status, note, by_staff_id)
      values (v_app.school_id, v_member.id, 'status', v_member.status, 'withdrawn', v_note, v_staff);
    end if;
  end loop;
  -- The claim whose original didn't match counts no points, as any claim not proved.
  if p_reason = 'original_mismatch' then
    update public.admission_application_claims
    set status = 'refused', reason = 'original_mismatch', note = v_note, placed_option_id = null,
        by_rahat = false, decided_by = v_staff, decided_at = now()
    where application_id = v_app.id and kind = p_claim_kind;
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_app.school_id, v_staff, 'admission_application', v_app.id, 'entry_offer.ended',
          jsonb_build_object('reason', p_reason, 'claim_kind', p_claim_kind, 'application_ids', to_jsonb(v_members)));
  return v_members;
end;
$$;
revoke execute on function public.end_entry_offer(uuid, text, text, text) from public, anon;
grant execute on function public.end_entry_offer(uuid, text, text, text) to authenticated;
comment on function public.end_entry_offer(uuid, text, text, text) is
  'For whoever holds pupils.admit: ends an open offer on an entry-level list (turned down, lapsed after its deadline, or an original that did not match), for twins together. docs/admissions.md, step 21a.';

-- ─── accepting, re-poured ───────────────────────────────────────────────────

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

-- ─── the family's page, re-poured ───────────────────────────────────────────

create or replace function public.admission_status(p_slug text, p_reference text, p_code_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with app as (
    select a.*, s.name as school_name, s.slug as school_slug, cl.name as class_name, se.name as session_name
    from public.admission_applications a
    join public.schools s on s.id = a.school_id
    join public.class_levels cl on cl.id = a.class_level_id
    join public.academic_sessions se on se.id = a.session_id
    join public.admission_access x on x.application_id = a.id
    where s.slug = p_slug
      and a.reference = upper(btrim(p_reference))
      and p_code_hash ~ '^[0-9a-f]{64}$'
      and x.code_hash = p_code_hash
  ), today as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  )
  select jsonb_build_object(
    'school', jsonb_build_object('name', app.school_name, 'slug', app.school_slug),
    'settings', coalesce((
      select jsonb_agg(jsonb_build_object('key', ss.key, 'value', ss.value))
      from public.school_settings ss
      where ss.school_id = app.school_id and ss.key in ('term_for_class', 'term_for_section')
    ), '[]'::jsonb),
    'today', (select d from today),
    'application', jsonb_build_object(
      'reference', app.reference,
      'first_name', app.first_name,
      'last_name', app.last_name,
      'class_name', app.class_name,
      'session_name', app.session_name,
      'status', app.status,
      'submitted_at', app.submitted_at,
      -- The school's note when it declined, as the decline email gave it.
      'note', case when app.status = 'declined' then (
        select st.note from public.admission_application_steps st
        where st.application_id = app.id and st.action = 'status' and st.to_status = 'declined'
        order by st.created_at desc limit 1
      ) end
    ),
    'entry', case when app.entry_scheme_id is null then null else jsonb_build_object(
      'group', coalesce(app.entry_group, 'general'),
      'criteria', coalesce((
        select jsonb_agg(c.kind order by c.sort_order) from public.entry_criteria c where c.scheme_id = app.entry_scheme_id
      ), '[]'::jsonb),
      -- Each claim's check and its points; never the office's own note.
      'claims', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', c.kind,
                 'status', c.status,
                 'reason', case when c.status = 'refused' then c.reason end,
                 'points', case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end)
               order by coalesce(cr.sort_order, 999), c.kind)
        from public.admission_application_claims c
        left join public.entry_criteria cr on cr.scheme_id = c.scheme_id and cr.kind = c.kind
        left join public.entry_criterion_options o on o.id = c.option_id
        left join public.entry_criterion_options po on po.id = c.placed_option_id
        where c.application_id = app.id
      ), '[]'::jsonb),
      'steps', coalesce((
        select jsonb_agg(jsonb_build_object('step', st.step, 'starts_on', st.starts_on, 'ends_on', st.ends_on))
        from public.entry_scheme_steps st
        where st.scheme_id = app.entry_scheme_id
          and st.step in ('forms_close', 'first_list', 'first_queries', 'second_list', 'second_queries', 'later_list', 'closing')
      ), '[]'::jsonb),
      -- The first list, once it is up (published, and its day has come).
      'list', (
        select jsonb_build_object('seat_group', en.seat_group, 'outcome', en.outcome, 'place', en.place, 'points', en.points)
        from public.entry_lists l
        join public.entry_list_entries en on en.list_id = l.id and en.application_id = app.id
        where l.scheme_id = app.entry_scheme_id and l.class_level_id = app.class_level_id and l.round = 'first'
          and l.status = 'published'
          and (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = l.scheme_id and st.step = 'first_list') <= (select d from today)
      ),
      -- The offer on the first list, its deadline and how it ended (step 21a).
      'offer', (select o - 'list_id' from public.entry_offer_state(app.id) o),
      'query_round', public.admission_query_round(app.entry_scheme_id),
      'questions', coalesce((
        select jsonb_agg(jsonb_build_object('asked_at', q.asked_at, 'question', q.question, 'answered_at', q.answered_at, 'answer', q.answer) order by q.asked_at)
        from public.admission_questions q where q.application_id = app.id
      ), '[]'::jsonb)
    ) end
  )
  from app;
$$;
revoke execute on function public.admission_status(text, text, text) from public, anon, authenticated;
grant execute on function public.admission_status(text, text, text) to service_role;
comment on function public.admission_status(text, text, text) is
  'Rahat''s server only: an application as its family may see it, with its reference and private code (as a hash), or null. docs/admissions.md, step 18.';
