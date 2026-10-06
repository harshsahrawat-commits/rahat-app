-- Checking the claims on entry-level applications: each claim accepted or
-- refused, by Rahat's own records where a rule can decide and by the office
-- where a person must read the proof, so every child's points are settled
-- before the lists.
--
-- WHY THIS EXISTS. Step 15 of the paperless admissions plan
-- (docs/admissions.md). Step 14 records each family's claims (the locality,
-- a brother or sister at the school, a parent who studied or works here, ...)
-- with their proofs. Delhi has the school publish every applicant's points
-- criterion by criterion (circular of 22 November 2025, paragraph 12), so each
-- claim needs a decision. The owner decided (6 October 2026): no AI in this
-- step (version 1 first; the idea of reading proofs is on issue #268); Rahat
-- settles what its records can (a brother or sister at the school, a parent
-- on its staff, a girl child, a missing proof) and the office checks the
-- uploaded proofs on screen and places a typed locality in a distance band;
-- the originals are seen only for children offered a seat, at admission.
--
-- WHAT IT DOES.
--   admission_application_claims  gains its decision: unchecked, accepted or
--     refused; the reason for a refusal (no proof, unreadable, the name or the
--     address doesn't match, not an accepted document, not found in the
--     school's records, outside every distance band, or another reason) with
--     an optional note; the band the office placed a typed locality in;
--     whether Rahat's records decided it or who in the office did, and when;
--     and what Rahat's records showed (finding, found).
--   check_entry_claims(scheme)  for whoever holds pupils.admit: runs Rahat's
--     own checks on every unchecked claim of the scheme's applications:
--       girl child: accepted (it comes from the child's gender);
--       a brother or sister: accepted when a child of the school today, with
--         that first name, has a parent with the same email or mobile as a
--         parent on the application; otherwise left for the office with what
--         was found (a child of that name in that Section in another family,
--         or nobody);
--       a parent on the staff: accepted when the parent named has the email
--         or mobile of a member of staff who has not left; otherwise left;
--       a claim that needs a paper with none uploaded a day after the form
--         was sent (the time a phone has to finish its uploads): refused, no
--         proof; the office can still accept a paper the family brings.
--     Returns how many it accepted, refused and left. The ledger records the
--     run and its counts.
--   decide_entry_claim(claim, seen, status, reason, note, band)  for whoever
--     holds pupils.admit: accepts or refuses one claim, or puts it back to
--     unchecked, only from the status the page showed; a typed locality is
--     accepted only with the band it is placed in. The ledger records the
--     decision and its reason, never the note.
--
-- The claims stay readable by the admin and whoever holds pupils.admit and
-- writable only through these functions and submit_admission_application.
--
-- HINTS raised here: entry_claims_not_allowed, entry_claim_unknown,
-- entry_claim_moved, entry_claim_invalid.
--
-- Safe for the app deployed before it: new columns with defaults (every
-- existing claim starts unchecked), new constraints that existing rows meet,
-- and two new functions.

set lock_timeout = '5s';

alter table public.admission_application_claims
  add column status text not null default 'unchecked' check (status in ('unchecked', 'accepted', 'refused')),
  add column reason text check (reason in (
    'no_proof', 'unreadable', 'name_mismatch', 'address_mismatch', 'not_accepted_document', 'not_found', 'outside_bands', 'other')),
  add column note text check (note is null or (char_length(note) between 1 and 300 and note = btrim(note))),
  -- The distance band the office placed a typed locality in.
  add column placed_option_id uuid,
  -- Decided by Rahat's own records, or by this member of staff.
  add column by_rahat boolean not null default false,
  add column decided_by uuid references public.staff(id) on delete set null,
  add column decided_at timestamptz,
  -- What Rahat's records showed when it last checked, for the office to read.
  add column finding text check (finding in (
    'girl', 'sibling_found', 'sibling_other_family', 'sibling_not_found', 'staff_found', 'staff_not_found', 'no_proof')),
  add column found text check (found is null or char_length(found) between 1 and 200),
  add constraint admission_application_claims_placed_fkey
    foreign key (placed_option_id, scheme_id) references public.entry_criterion_options(id, scheme_id),
  add constraint admission_application_claims_decision_check check (
    (status = 'unchecked') = (decided_at is null)
    and (status = 'refused') = (reason is not null)
    and (status <> 'unchecked' or (not by_rahat and decided_by is null and note is null))
    and not (by_rahat and decided_by is not null)
    and (placed_option_id is null or (locality_typed is not null and status = 'accepted'))
  );
comment on column public.admission_application_claims.status is
  'Whether the claim stands: unchecked, accepted (its points count) or refused (with a reason). docs/admissions.md, step 15.';
create index admission_application_claims_application_idx on public.admission_application_claims (application_id, school_id);

-- ─── Rahat's own checks ─────────────────────────────────────────────────────

create or replace function public.check_entry_claims(p_scheme_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_scheme public.entry_schemes;
  v_staff uuid;
  v_claim record;
  v_found text;
  v_accepted integer := 0;
  v_refused integer := 0;
  v_left integer := 0;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into v_scheme from public.entry_schemes where id = p_scheme_id;
  if not found or not public.has_ability(v_scheme.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children check claims' using errcode = 'insufficient_privilege', hint = 'entry_claims_not_allowed';
  end if;
  v_staff := public.my_staff_id(v_scheme.school_id);

  for v_claim in
    select c.id, c.kind, c.details, c.application_id, a.gender, a.submitted_at
    from public.admission_application_claims c
    join public.admission_applications a on a.id = c.application_id and a.school_id = c.school_id
    where c.scheme_id = p_scheme_id and c.status = 'unchecked'
    for update of c
  loop
    v_found := null;

    if v_claim.kind = 'girl_child' then
      update public.admission_application_claims
      set status = 'accepted', by_rahat = true, decided_at = now(), finding = 'girl', found = null
      where id = v_claim.id;
      v_accepted := v_accepted + 1;

    elsif v_claim.kind = 'sibling' then
      -- A child of the school today, with the first name given, whose parent
      -- has an email or mobile of a parent on the application.
      select s.full_name || ', ' || cl.short_name || '-' || sec.name into v_found
      from public.students s
      join public.enrollments e on e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
      join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id and sg.denied_at is null
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
      join public.admission_application_people p on p.application_id = v_claim.application_id
        and ((p.email is not null and lower(g.email) = p.email) or (p.phone is not null and g.phone = p.phone))
      where s.school_id = v_scheme.school_id and s.archived_at is null
        and lower(split_part(btrim(s.full_name), ' ', 1)) = lower(split_part(btrim(coalesce(v_claim.details->>'name', '')), ' ', 1))
      order by s.full_name
      limit 1;
      if v_found is not null then
        update public.admission_application_claims
        set status = 'accepted', by_rahat = true, decided_at = now(), finding = 'sibling_found', found = left(v_found, 200)
        where id = v_claim.id;
        v_accepted := v_accepted + 1;
      else
        -- Someone of that first name in the Section given, in another family?
        select s.full_name || ', ' || cl.short_name || '-' || sec.name into v_found
        from public.students s
        join public.enrollments e on e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
        join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
        join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
        where s.school_id = v_scheme.school_id and s.archived_at is null
          and lower(split_part(btrim(s.full_name), ' ', 1)) = lower(split_part(btrim(coalesce(v_claim.details->>'name', '')), ' ', 1))
          and upper(regexp_replace(cl.short_name || sec.name, '[^A-Za-z0-9]', '', 'g'))
            = upper(regexp_replace(coalesce(v_claim.details->>'section', ''), '[^A-Za-z0-9]', '', 'g'))
        order by s.full_name
        limit 1;
        update public.admission_application_claims
        set finding = case when v_found is null then 'sibling_not_found' else 'sibling_other_family' end, found = left(v_found, 200)
        where id = v_claim.id;
        v_left := v_left + 1;
      end if;

    elsif v_claim.kind = 'staff_child' then
      -- The parent named has the email or mobile of a member of staff who has not left.
      select st.full_name into v_found
      from public.admission_application_people p
      join public.staff st on st.school_id = v_scheme.school_id
        and (st.left_on is null or st.left_on > v_today)
        and ((p.email is not null and lower(st.email) = p.email) or (p.phone is not null and st.phone = p.phone))
      where p.application_id = v_claim.application_id and p.relation = v_claim.details->>'parent'
      order by st.full_name
      limit 1;
      update public.admission_application_claims
      set status = case when v_found is null then 'unchecked' else 'accepted' end,
          by_rahat = v_found is not null,
          decided_at = case when v_found is null then null else now() end,
          finding = case when v_found is null then 'staff_not_found' else 'staff_found' end,
          found = left(v_found, 200)
      where id = v_claim.id;
      if v_found is null then v_left := v_left + 1; else v_accepted := v_accepted + 1; end if;

    elsif v_claim.kind in ('distance', 'alumni', 'birth_order', 'single_parent', 'own_community') then
      -- A claim that needs a paper, with none uploaded a day after the form
      -- was sent (the time a phone has to finish its uploads).
      if v_claim.submitted_at < now() - interval '1 day' and not exists (
        select 1 from public.admission_application_documents d
        where d.application_id = v_claim.application_id
          and d.kind = case v_claim.kind
                         when 'distance' then 'address_proof'
                         when 'alumni' then 'alumni_proof'
                         when 'birth_order' then 'birth_order_proof'
                         when 'single_parent' then 'single_parent_proof'
                         else 'community_proof' end
      ) then
        update public.admission_application_claims
        set status = 'refused', reason = 'no_proof', by_rahat = true, decided_at = now(), finding = 'no_proof', found = null
        where id = v_claim.id;
        v_refused := v_refused + 1;
      else
        v_left := v_left + 1;
      end if;

    else
      v_left := v_left + 1;
    end if;
  end loop;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_scheme.school_id, v_staff, 'entry_scheme', p_scheme_id, 'entry_claims.checked',
          jsonb_build_object('accepted', v_accepted, 'refused', v_refused, 'left', v_left));
  return jsonb_build_object('accepted', v_accepted, 'refused', v_refused, 'left', v_left);
end;
$$;
revoke execute on function public.check_entry_claims(uuid) from public, anon;
grant execute on function public.check_entry_claims(uuid) to authenticated;
comment on function public.check_entry_claims(uuid) is
  'For whoever holds pupils.admit: settles the unchecked claims of a scheme that Rahat''s own records can (girl child, a brother or sister at the school, a parent on the staff, a missing proof) and notes what it found for the rest. docs/admissions.md, step 15.';

-- ─── the office's decision on one claim ─────────────────────────────────────

create or replace function public.decide_entry_claim(
  p_claim_id uuid,
  p_seen text,
  p_status text,
  p_reason text default null,
  p_note text default null,
  p_band uuid default null
) returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_claim public.admission_application_claims;
  v_staff uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_reason text := nullif(p_reason, '');
begin
  select * into v_claim from public.admission_application_claims where id = p_claim_id for update;
  if not found then
    raise exception 'no such claim' using errcode = 'no_data_found', hint = 'entry_claim_unknown';
  end if;
  if not public.has_ability(v_claim.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children check claims' using errcode = 'insufficient_privilege', hint = 'entry_claims_not_allowed';
  end if;
  if v_claim.status is distinct from p_seen then
    raise exception 'the claim has changed since it was read' using errcode = 'check_violation', hint = 'entry_claim_moved';
  end if;
  if p_status is null or p_status not in ('unchecked', 'accepted', 'refused')
     or (p_status = 'refused') <> (v_reason is not null)
     or (p_status = 'unchecked' and v_note is not null)
     or (v_note is not null and char_length(v_note) > 300)
     -- A typed locality is accepted with the band it is placed in, and only it takes a band.
     or (p_status = 'accepted' and v_claim.locality_typed is not null and p_band is null)
     or (p_band is not null and (p_status <> 'accepted' or v_claim.locality_typed is null or not exists (
           select 1 from public.entry_criterion_options o
           join public.entry_criteria c on c.id = o.criterion_id
           where o.id = p_band and o.scheme_id = v_claim.scheme_id and c.kind = 'distance'))) then
    raise exception 'that decision does not fit this claim' using errcode = 'check_violation', hint = 'entry_claim_invalid';
  end if;

  v_staff := public.my_staff_id(v_claim.school_id);
  begin
    update public.admission_application_claims
    set status = p_status,
        reason = case when p_status = 'refused' then v_reason end,
        note = case when p_status = 'unchecked' then null else v_note end,
        placed_option_id = case when p_status = 'accepted' then p_band end,
        by_rahat = false,
        decided_by = case when p_status = 'unchecked' then null else v_staff end,
        decided_at = case when p_status = 'unchecked' then null else now() end
    where id = p_claim_id;
  exception when check_violation then
    raise exception 'that decision does not fit this claim' using errcode = 'check_violation', hint = 'entry_claim_invalid';
  end;
  -- The decision and its reason; the note stays on the claim.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_claim.school_id, v_staff, 'admission_application_claim', p_claim_id, 'entry_claim.decided',
          jsonb_build_object('application_id', v_claim.application_id, 'from', p_seen, 'to', p_status, 'reason', v_reason));
  return p_status;
end;
$$;
revoke execute on function public.decide_entry_claim(uuid, text, text, text, text, uuid) from public, anon;
grant execute on function public.decide_entry_claim(uuid, text, text, text, text, uuid) to authenticated;
comment on function public.decide_entry_claim(uuid, text, text, text, text, uuid) is
  'For whoever holds pupils.admit: accepts or refuses one entry-level claim (a typed locality with its band), or puts it back to unchecked, only from the status the page showed. docs/admissions.md, step 15.';

reset lock_timeout;
