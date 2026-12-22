-- The office types a child's APAAR ID and PEN after admission, and corrects a
-- wrong one (the families-own-details plan, P6, check 8; Harsh, 2 December
-- 2026: the school-issued numbers, admission number, APAAR ID and PEN, stay
-- with the office; audit F-006 a: APAAR ID and PEN on the child's record, the
-- office types them).
--
-- WHY THIS EXISTS. A child's APAAR ID and PEN live in identity_claims
-- (claim_type 'apaar' and 'pen', #86), and the transfer cover page prints them
-- from there (transfer_cover_data(), 20261202120000). But identity_claims is
-- one of the paperwork tables parked on 2 October 2026 (#210): no one signed in
-- holds any right on it (20261002120000) and it has no policy
-- (20261003230000). The admission form keeps the family's answers on the
-- application only. So nothing can put an APAAR ID or PEN on a child, and every
-- cover page prints both lines blank.
--
-- WHAT IT DOES.
--   §1 A number belongs to one child among the claims still standing
--      (valid_to is null), not among every claim ever made: the unique rule
--      (school_id, claim_type, value) becomes a unique index on standing
--      claims. A claim is never deleted (provenance is append-only), so under
--      the old rule an APAAR ID typed on the wrong child could never go on the
--      right one. And a child has at most one standing APAAR ID and one
--      standing PEN.
--   §2 child_ids(school, child): the child's standing APAAR ID and PEN, for
--      the admin, whoever holds pupils.admit (the office) and the child's
--      confirmed family; no row for anyone else, teachers included.
--   §3 set_child_id(school, child, kind, value): the admin or whoever holds
--      pupils.admit types the child's APAAR ID (12 digits) or PEN (11 digits),
--      as the admission form checks them. A correction closes the standing
--      claim (valid_to, the day in India) and adds a new one, with who typed it
--      (verified_by). A number another child holds standing is refused. One
--      ledger line, without the number.
--   §4 The cover page prints the standing claim, and the office's package
--      card asks for a number only while there is none standing
--      (transfer_cover_data(), transfer_ids_missing()).
--
-- The table stays parked: no grant comes back to anon, authenticated or
-- service_role, and the two new functions are security definer with
-- set search_path = ''.
--
-- THE PARKED COMMIT. commit_document_identity (nobody may run it since
-- 20261002120000) names (school_id, claim_type, value) in its
-- "on conflict ... do nothing". That target matched the old unique rule; it
-- matches no index now, so when the paperwork pipeline returns, its commit
-- must name the standing-claims index (on conflict (school_id, claim_type,
-- value) where valid_to is null). Issue #1507.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Nothing the deployed app runs writes
-- identity_claims; it reads it only through transfer_cover_data() and
-- transfer_ids_missing(), which keep their names, arguments and answers for a
-- child with no correction. The two new functions are unused until the app
-- that calls them is deployed.

set lock_timeout = '5s';

-- ─── §1 one number, one child, among the standing claims ────────────────────

alter table public.identity_claims
  drop constraint identity_claims_school_id_claim_type_value_key;

create unique index identity_claims_standing_value_key
  on public.identity_claims (school_id, claim_type, value)
  where valid_to is null;

create unique index identity_claims_one_standing_id_key
  on public.identity_claims (school_id, student_id, claim_type)
  where valid_to is null and claim_type in ('apaar', 'pen');

comment on index public.identity_claims_standing_value_key is
  'One number of a kind belongs to one child of a school among the claims still standing (valid_to is null). A corrected claim keeps its number in the record without holding it (20261222170000).';
comment on index public.identity_claims_one_standing_id_key is
  'A child has at most one standing APAAR ID and one standing PEN; a correction closes the old claim first (set_child_id(), 20261222170000).';

-- ─── §2 who reads a child's APAAR ID and PEN ────────────────────────────────

create or replace function public.child_ids(p_school uuid, p_student uuid)
returns table (apaar_id text, pen text)
language sql stable security definer set search_path = '' as $$
  select
    (select c.value from public.identity_claims c
      where c.school_id = st.school_id and c.student_id = st.id
        and c.claim_type = 'apaar' and c.valid_to is null),
    (select c.value from public.identity_claims c
      where c.school_id = st.school_id and c.student_id = st.id
        and c.claim_type = 'pen' and c.valid_to is null)
  from public.students st
  where st.id = p_student
    and st.school_id = p_school
    and (public.is_admin(p_school)
         or public.has_ability(p_school, 'pupils.admit')
         or public.is_guardian_of(p_school, p_student));
$$;
revoke execute on function public.child_ids(uuid, uuid) from public, anon;
grant execute on function public.child_ids(uuid, uuid) to authenticated;
comment on function public.child_ids(uuid, uuid) is
  'A child''s standing APAAR ID and PEN (identity_claims, valid_to is null), each null when none stands. One row for the admin, whoever holds pupils.admit and the child''s confirmed family; no row for anyone else (the families-own-details plan, P6; 20261222170000).';

-- ─── §3 the office types or corrects one ────────────────────────────────────

create or replace function public.set_child_id(p_school uuid, p_student uuid, p_kind text, p_value text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_value text;
  v_standing text;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or p_student is null
     or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin type a child''s APAAR ID or PEN'
      using errcode = 'insufficient_privilege', hint = 'child_id_not_allowed';
  end if;
  if p_kind is null or p_kind not in ('apaar', 'pen') then
    raise exception 'a child''s number here is an APAAR ID or a PEN'
      using errcode = 'check_violation', hint = 'child_id_kind';
  end if;
  -- Spaces and dashes are how people group the digits; the number is the digits.
  v_value := regexp_replace(coalesce(p_value, ''), '[[:space:]-]', '', 'g');
  if (p_kind = 'apaar' and v_value !~ '^[0-9]{12}$') or (p_kind = 'pen' and v_value !~ '^[0-9]{11}$') then
    raise exception 'an APAAR ID is 12 digits and a PEN 11'
      using errcode = 'check_violation', hint = 'child_id_format';
  end if;
  -- The child, locked so two people typing at once write one after the other.
  perform 1 from public.students st where st.id = p_student and st.school_id = p_school for update;
  if not found then
    raise exception 'no such child at this school'
      using errcode = 'no_data_found', hint = 'child_id_no_child';
  end if;

  select c.value into v_standing
    from public.identity_claims c
   where c.school_id = p_school and c.student_id = p_student
     and c.claim_type = p_kind and c.valid_to is null;
  if v_standing = v_value then
    return 'unchanged';
  end if;
  if exists (select 1 from public.identity_claims c
              where c.school_id = p_school and c.claim_type = p_kind
                and c.value = v_value and c.valid_to is null
                and c.student_id <> p_student) then
    raise exception 'another child of the school has this number'
      using errcode = 'unique_violation', hint = 'child_id_taken';
  end if;

  update public.identity_claims c
     set valid_to = v_today
   where c.school_id = p_school and c.student_id = p_student
     and c.claim_type = p_kind and c.valid_to is null;
  begin
    insert into public.identity_claims
      (school_id, student_id, claim_type, value, source, entered_via, verified_by, verified_at, valid_from)
    values
      (p_school, p_student, p_kind, v_value, 'manual', 'set_child_id', public.my_staff_id(p_school), now(), v_today);
  exception when unique_violation then
    -- Another child took the number in the moment between the look and the write.
    raise exception 'another child of the school has this number'
      using errcode = 'unique_violation', hint = 'child_id_taken';
  end;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'student', p_student, 'child_id.set',
          jsonb_build_object('kind', p_kind, 'corrected', v_standing is not null));
  return case when v_standing is null then 'added' else 'changed' end;
end;
$$;
revoke execute on function public.set_child_id(uuid, uuid, text, text) from public, anon;
grant execute on function public.set_child_id(uuid, uuid, text, text) to authenticated;
comment on function public.set_child_id(uuid, uuid, text, text) is
  'The office''s "Save" for a child''s APAAR ID (apaar, 12 digits) or PEN (pen, 11 digits), spaces and dashes left out: adds the claim, or closes the standing one (valid_to, today in India) and adds the new one, with who typed it. Answers added, changed or unchanged. Refuses a number another child of the school holds standing (child_id_taken). The admin and whoever holds pupils.admit (the families-own-details plan, P6; 20261222170000).';

-- ─── §4 the transfer package reads the standing claims ──────────────────────
-- Each is its version of 20261202120000 with "and c.valid_to is null" added.

create or replace function public.transfer_ids_missing(p_school uuid, p_student uuid)
returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin read what a transfer package lacks'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return array(
    select t from unnest(array['apaar', 'pen']) as t
     where not exists (select 1 from public.identity_claims c
                        where c.school_id = p_school and c.student_id = p_student and c.claim_type = t
                          and c.valid_to is null)
     order by array_position(array['apaar', 'pen'], t));
end;
$$;
revoke execute on function public.transfer_ids_missing(uuid, uuid) from public, anon;
grant execute on function public.transfer_ids_missing(uuid, uuid) to authenticated;
comment on function public.transfer_ids_missing(uuid, uuid) is
  'Which of a leaving child''s APAAR ID (apaar) and PEN (pen) the school holds no standing claim for, in that order (L8; standing since 20261222170000): the office''s package card says so, since the cover page prints a blank line for each. For the admin and whoever records a child leaving (pupils.admit).';

create or replace function public.transfer_cover_data(p_school uuid, p_student uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date;
begin
  select d.last_day into v_last from public.transfer_last_day(p_school, p_student) d;
  if v_last is null then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'name', st.full_name,
      'date_of_birth', st.date_of_birth,
      'admission_no', st.admission_no,
      'last_day', v_last,
      'class_label', (
        select public.section_label(cl.name, cl.short_name, sec.name)
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
          join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
         where e.school_id = p_school and e.student_id = p_student and e.valid_from <= v_last
         order by e.valid_from desc limit 1),
      'apaar_id', (select c.value from public.identity_claims c
                    where c.school_id = p_school and c.student_id = p_student and c.claim_type = 'apaar'
                      and c.valid_to is null
                    order by c.created_at desc limit 1),
      'pen', (select c.value from public.identity_claims c
               where c.school_id = p_school and c.student_id = p_student and c.claim_type = 'pen'
                 and c.valid_to is null
               order by c.created_at desc limit 1),
      'school', sch.name,
      'board', sch.board,
      'affiliation_no', sch.affiliation_no,
      'udise_code', sch.udise_code,
      'documents', coalesce((
        select jsonb_agg(jsonb_build_object('title', x.title, 'number', x.number, 'issued_on', x.issued_on)
                         order by x.issued_on, x.number)
          from public.transfer_cover_parts(p_school, p_student) x), '[]'::jsonb)
    )
    from public.students st
    join public.schools sch on sch.id = st.school_id
    where st.id = p_student and st.school_id = p_school
  );
end;
$$;
revoke execute on function public.transfer_cover_data(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_cover_data(uuid, uuid) to service_role;
comment on function public.transfer_cover_data(uuid, uuid) is
  'What a leaving child''s transfer package cover page prints (L8): his name, date of birth, admission number, Class and Section, his standing APAAR ID and PEN (standing since 20261222170000), the school''s name, board, affiliation number and UDISE code, and the package''s documents his family has (transfer_cover_parts(): TC and character certificate from this stay, report cards, this leaving''s progress record) with their numbers. Service role only.';
