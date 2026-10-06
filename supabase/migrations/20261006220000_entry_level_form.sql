-- The entry-level application form: a parent applies for Nursery, KG or
-- Class I under the school's published scheme, with the claims that earn the
-- child points and the group of seats they apply in.
--
-- WHY THIS EXISTS. Step 14 of the paperless admissions plan
-- (docs/admissions.md). Step 13 lets a school publish its scheme (seats,
-- set-aside groups, criteria and points, localities in distance bands,
-- Delhi's dated steps), but parents could not apply against it. The owner
-- decided (6 October 2026):
--   1. Locality: the parent chooses from the school's list or types it; the
--      office places a typed one in a band, or none, when it checks claims.
--   2. Outside the window (forms open to the last day for forms) the QR page
--      shows dates only, no form.
--   3. Proof is uploaded with the form and the originals are checked at
--      verification; a claim with no proof by then earns no points, and the
--      application is never refused for a missing file.
--   4. One group per child: the parent picks one group the child qualifies
--      for by their claims; the general seats are always open. The
--      management quota is not on the form.
--
-- WHAT IT DOES.
--   admission_application_documents  takes five more kinds, the proofs for
--     claims: address_proof (distance), alumni_proof, birth_order_proof,
--     single_parent_proof and community_proof, up to two pages each. A
--     sibling or a parent on the staff is checked in the school's own
--     records, and a girl child by the birth certificate.
--   record_application_documents  re-poured with the same signature: records
--     those kinds too.
--   admission_applications.entry_scheme_id, entry_group  the published scheme
--     an entry-level application was made under, and the group of seats the
--     parent chose: general, sibling, alumni or staff_child.
--   admission_application_claims  one row per claim: the criterion's kind,
--     the option it claims in the scheme (the band of the chosen locality, a
--     choice, or the yes), the locality chosen or typed, and the details the
--     parent gave (such as the sister's name and Section). A claim may carry
--     no option: a kind the scheme gives no points but whose group the child
--     applies in, or a locality the parent typed, which the office places
--     when it checks claims (step 15). Read by the admin and pupils.admit
--     holders; written only by submit_admission_application.
--   entry_level_offers(school)  each published scheme from its publishing
--     until its closing day, with its four key dates and where today falls:
--     before forms open, open, or after forms close. Rahat's own functions
--     only.
--   admission_public_page(slug)  re-poured with the same signature: a session
--     with a published scheme is offered for its entry Classes even when it
--     takes no other applications ("entry_only"); it carries the scheme as
--     parents see it (the stage, the schedule, the criteria with their
--     points, the localities); each of its entry Classes carries its declared
--     seats, the Directorate's quarter, the general seats and the set-aside
--     groups a parent can apply in (never the management quota). Every other
--     Class is as before.
--   submit_admission_application(slug, application)  re-poured with the same
--     signature: a Class in a published scheme takes a form only while forms
--     are open and only with its entry part (the group and the claims), each
--     checked against the scheme; the girl-child claim comes from the
--     child's gender, never from the form; the chosen or typed locality
--     becomes the application's locality. The ledger adds the scheme and the
--     group, still ids only.
--
-- After a scheme's closing day its Classes follow the admissions settings
-- again, like every other Class.
--
-- HINTS raised here: application_entry_closed (and step 3's).
--
-- Safe for the app deployed before it: new columns, a new table and
-- functions, widened checks, and three functions re-poured with their
-- signatures. A Class with no published scheme is offered and saved exactly
-- as before. A Class in a published scheme refuses a form without its entry
-- part, which the deployed app never sends; production has no published
-- scheme (checked read-only before applying).

set lock_timeout = '5s';

-- ─── proofs among the documents ─────────────────────────────────────────────

alter table public.admission_application_documents drop constraint admission_application_documents_kind_check;
alter table public.admission_application_documents add constraint admission_application_documents_kind_check
  check (kind in ('photo', 'birth_certificate', 'report_card', 'transfer_certificate',
                  'address_proof', 'alumni_proof', 'birth_order_proof', 'single_parent_proof', 'community_proof'));
alter table public.admission_application_documents drop constraint admission_application_documents_check;
alter table public.admission_application_documents add constraint admission_application_documents_check
  check ((kind = 'photo' and n = 1)
         or (kind = 'report_card' and n between 1 and 3)
         or (kind not in ('photo', 'report_card') and n between 1 and 2));

create or replace function public.record_application_documents(p_slug text, p_reference text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_application_id uuid;
  v_folder text;
begin
  select a.school_id, a.id into v_school_id, v_application_id
  from public.admission_applications a
  join public.schools s on s.id = a.school_id
  where s.slug = p_slug and a.reference = p_reference and a.submitted_at > now() - interval '1 day';
  if not found then
    raise exception 'no recent application has that reference' using errcode = 'no_data_found', hint = 'application_unknown';
  end if;
  v_folder := v_school_id::text || '/' || v_application_id::text || '/';

  -- Files the storage service has finished taking in (it writes the size and
  -- type), named as Rahat names them, and within the rules; anything else in
  -- the folder is left unrecorded.
  insert into public.admission_application_documents (school_id, application_id, kind, n, storage_path, content_type, size_bytes)
  select v_school_id, v_application_id, f.kind, f.n, f.name, f.content_type, f.size_bytes
  from (
    select o.name,
           m[1] as kind,
           m[2]::smallint as n,
           o.metadata->>'mimetype' as content_type,
           (o.metadata->>'size')::bigint as size_bytes,
           m[3] as ext
    from storage.objects o
    cross join lateral regexp_match(
      substr(o.name, char_length(v_folder) + 1),
      '^(photo|birth_certificate|report_card|transfer_certificate|address_proof|alumni_proof|birth_order_proof|single_parent_proof|community_proof)-([1-3])\.(jpg|png|pdf)$'
    ) m
    where o.bucket_id = 'admission-documents'
      and left(o.name, char_length(v_folder)) = v_folder
      and m is not null
  ) f
  where f.size_bytes between 1 and 10485760
    and (f.content_type, f.ext) in (('image/jpeg', 'jpg'), ('image/png', 'png'), ('application/pdf', 'pdf'))
    and ((f.kind = 'photo' and f.n = 1)
         or (f.kind = 'report_card' and f.n <= 3)
         or (f.kind not in ('photo', 'report_card') and f.n <= 2))
  -- Already recorded, or the same page arrived twice as different types (a
  -- retry): the first one stays.
  on conflict do nothing;

  return coalesce((
    select jsonb_agg(jsonb_build_object('kind', d.kind, 'n', d.n) order by d.kind, d.n)
    from public.admission_application_documents d
    where d.application_id = v_application_id
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.record_application_documents(text, text) from public, anon, authenticated;
grant execute on function public.record_application_documents(text, text) to service_role;
comment on function public.record_application_documents(text, text) is
  'Records the files that have arrived in a recent application''s folder of the admission-documents bucket and fit the rules, proofs for entry-level claims included; returns what the application has. Service role only. docs/admissions.md, steps 4 and 14.';

-- ─── the scheme an application was made under, and its group ───────────────

alter table public.admission_applications
  add column entry_scheme_id uuid,
  add column entry_group text check (entry_group in ('general', 'sibling', 'alumni', 'staff_child')),
  add constraint admission_applications_entry_scheme_fkey
    foreign key (entry_scheme_id, school_id) references public.entry_schemes(id, school_id),
  add constraint admission_applications_entry_check check ((entry_scheme_id is null) = (entry_group is null));
comment on column public.admission_applications.entry_scheme_id is
  'The published entry-level scheme the application was made under, for Nursery, KG or Class I. docs/admissions.md, step 14.';
comment on column public.admission_applications.entry_group is
  'The group of seats the parent applied in: the general seats, or a set-aside group the child qualifies for by a claim. docs/admissions.md, step 14.';
create index admission_applications_entry_scheme_idx on public.admission_applications (entry_scheme_id, school_id) where entry_scheme_id is not null;

-- ─── the claims ─────────────────────────────────────────────────────────────

create table public.admission_application_claims (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  application_id uuid not null,
  scheme_id uuid not null,
  kind text not null references public.entry_criterion_kinds(code),
  -- The scheme's option claimed: the band of the chosen locality, the choice,
  -- or the yes. Null for a kind the scheme gives no points (it places the
  -- child in a group) and for a typed locality, placed by the office later.
  option_id uuid,
  -- Distance: a locality from the school's list, or as the parent typed it.
  locality_id uuid references public.entry_localities(id),
  locality_typed text check (locality_typed is null or (char_length(locality_typed) between 1 and 100 and locality_typed = btrim(locality_typed))),
  -- What the parent said about the claim, such as {"name": "Anika", "section": "4-B"}.
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade,
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id),
  foreign key (option_id, scheme_id) references public.entry_criterion_options(id, scheme_id),
  unique (application_id, kind),
  check ((kind = 'distance') = (locality_id is not null or locality_typed is not null)),
  check (locality_id is null or locality_typed is null)
);
comment on table public.admission_application_claims is
  'A claim on an entry-level application: the criterion, the option it claims in the published scheme, the locality, and the parent''s details; checked by the office at verification. docs/admissions.md, step 14.';
create index admission_application_claims_scheme_idx on public.admission_application_claims (scheme_id, kind);

alter table public.admission_application_claims enable row level security;
revoke all on public.admission_application_claims from anon, authenticated, service_role;
grant select on public.admission_application_claims to authenticated;
create policy admission_application_claims_read on public.admission_application_claims
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── the schemes parents can see ────────────────────────────────────────────

create or replace function public.entry_level_offers(p_school_id uuid)
returns table (session_id uuid, scheme_id uuid, name text, starts_on date,
               forms_open date, forms_close date, first_list date, closing date, stage text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, e.id, s.name, s.starts_on, fo.starts_on, fc.starts_on, fl.starts_on, cl.starts_on,
         case when (now() at time zone 'Asia/Kolkata')::date < fo.starts_on then 'before'
              when (now() at time zone 'Asia/Kolkata')::date <= fc.starts_on then 'open'
              else 'after' end
  from public.entry_schemes e
  join public.academic_sessions s on s.id = e.session_id and s.school_id = e.school_id
  join public.entry_scheme_steps fo on fo.scheme_id = e.id and fo.step = 'forms_open'
  join public.entry_scheme_steps fc on fc.scheme_id = e.id and fc.step = 'forms_close'
  join public.entry_scheme_steps fl on fl.scheme_id = e.id and fl.step = 'first_list'
  join public.entry_scheme_steps cl on cl.scheme_id = e.id and cl.step = 'closing'
  where e.school_id = p_school_id
    and e.status = 'published'
    and s.archived_at is null
    and cl.starts_on >= (now() at time zone 'Asia/Kolkata')::date
  order by s.starts_on;
$$;
revoke execute on function public.entry_level_offers(uuid) from public, anon, authenticated, service_role;
comment on function public.entry_level_offers(uuid) is
  'A school''s published entry-level schemes from publishing until their closing day, with the key dates and whether forms are before, open or after. For Rahat''s own functions only. docs/admissions.md, step 14.';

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
               'id', x.session_id,
               'name', x.name,
               'taking', x.taking,
               'note', x.note,
               -- Offered only for its entry-level scheme: its other Classes are not shown.
               'entry_only', x.entry_only,
               'entry', (
                 select jsonb_build_object(
                          'stage', eo.stage,
                          'forms_open', eo.forms_open,
                          'forms_close', eo.forms_close,
                          'first_list', eo.first_list,
                          'closing', eo.closing,
                          'steps', coalesce((
                            select jsonb_agg(jsonb_build_object('step', st.step, 'starts_on', st.starts_on, 'ends_on', st.ends_on)
                                             order by array_position(array['criteria_uploaded', 'forms_open', 'forms_close', 'applicants_uploaded',
                                               'points_uploaded', 'first_list', 'first_queries', 'second_list', 'second_queries', 'later_list', 'closing'], st.step))
                            from public.entry_scheme_steps st where st.scheme_id = eo.scheme_id
                          ), '[]'::jsonb),
                          'criteria', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'kind', c.kind,
                                     'label', k.label,
                                     'answer', k.answer,
                                     'community', c.community,
                                     'options', coalesce((
                                       select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'choice', o.choice, 'points', o.points) order by o.sort_order)
                                       from public.entry_criterion_options o where o.criterion_id = c.id
                                     ), '[]'::jsonb)
                                   ) order by c.sort_order)
                            from public.entry_criteria c
                            join public.entry_criterion_kinds k on k.code = c.kind
                            where c.scheme_id = eo.scheme_id
                          ), '[]'::jsonb),
                          'localities', coalesce((
                            select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'option_id', l.option_id) order by lower(l.name))
                            from public.entry_localities l where l.scheme_id = eo.scheme_id
                          ), '[]'::jsonb)
                        )
                 from public.entry_level_offers(sch.id) eo
                 where eo.session_id = x.session_id
               ),
               'classes', coalesce((
                 select jsonb_agg(c.obj order by c.sort_order, c.name)
                 from (
                   -- The scheme's entry Classes, with their seats as the school declared them.
                   select cl.sort_order, cl.name, jsonb_build_object(
                            'id', cl.id,
                            'name', cl.name,
                            'level', cl.standard_level,
                            'form', 'application',
                            'reason', null,
                            'transfer_only', false,
                            'streams', null,
                            'age', case when ar.id is null then null else jsonb_build_object(
                                     'reference_date', ar.reference_date,
                                     'min_months', ar.min_months,
                                     'max_months', ar.max_months,
                                     'relaxation_days', ar.relaxation_days) end,
                            'entry', jsonb_build_object(
                              'seats', ec.seats,
                              'lottery', ceil(ec.seats / 4.0)::integer,
                              'general', jsonb_build_object(
                                'seats', ec.seats - ceil(ec.seats / 4.0)::integer - coalesce((
                                  select sum(g.seats) from public.entry_seat_groups g
                                  where g.scheme_id = ec.scheme_id and g.class_level_id = ec.class_level_id), 0)::integer,
                                'fill', ec.general_fill),
                              -- The groups a parent can apply in; the management quota is not on the form.
                              'groups', coalesce((
                                select jsonb_agg(jsonb_build_object('kind', g.kind, 'seats', g.seats, 'fill', g.fill)
                                                 order by array_position(array['sibling', 'alumni', 'staff_child'], g.kind))
                                from public.entry_seat_groups g
                                where g.scheme_id = ec.scheme_id and g.class_level_id = ec.class_level_id and g.kind <> 'management'
                              ), '[]'::jsonb))
                          ) as obj
                   from public.entry_level_offers(sch.id) eo
                   join public.entry_scheme_classes ec on ec.scheme_id = eo.scheme_id
                   join public.class_levels cl on cl.id = ec.class_level_id and cl.school_id = sch.id
                   left join public.admission_age_rules ar
                     on ar.school_id = sch.id and ar.session_id = x.session_id and ar.class_level_id = cl.id
                   where eo.session_id = x.session_id
                   union all
                   -- Every other offered Class, by the admissions settings.
                   select st.sort_order, st.class_name, jsonb_build_object(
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
                                     'relaxation_days', ar.relaxation_days) end,
                            'entry', null
                          )
                   from public.admission_class_states(sch.id, x.session_id) st
                   left join public.admission_age_rules ar
                     on ar.school_id = sch.id and ar.session_id = x.session_id and ar.class_level_id = st.class_level_id
                   where st.state <> 'not_offered'
                     and not x.entry_only
                     and st.class_level_id not in (
                       select ec.class_level_id
                       from public.entry_level_offers(sch.id) eo
                       join public.entry_scheme_classes ec on ec.scheme_id = eo.scheme_id
                       where eo.session_id = x.session_id
                     )
                 ) c
               ), '[]'::jsonb)
             ) order by x.starts_on)
      from (
        select os.session_id, os.name, os.starts_on, os.taking, os.note, false as entry_only
        from public.admission_offered_sessions(sch.id) os
        union all
        -- A session with a published scheme, for its entry Classes, though it takes no other applications.
        select eo.session_id, eo.name, eo.starts_on, false, ss.note_for_parents, true
        from public.entry_level_offers(sch.id) eo
        left join public.admission_session_settings ss on ss.session_id = eo.session_id and ss.school_id = sch.id
        where eo.session_id not in (select os.session_id from public.admission_offered_sessions(sch.id) os)
      ) x
    ), '[]'::jsonb)
  )
  from public.schools sch
  where sch.slug = p_slug;
$$;
revoke execute on function public.admission_public_page(text) from public, anon, authenticated;
grant execute on function public.admission_public_page(text) to service_role;
comment on function public.admission_public_page(text) is
  'What the public admission form shows for a school: its name, the sessions offered, each offered Class with the form it opens and its age rule, and for an entry Class in a published scheme the scheme as parents see it and its declared seats; never a free-seat count. Null for an unknown address. Service role only. docs/admissions.md, steps 3 and 14.';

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
        entry_scheme_id, entry_group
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
        v_scheme_id, v_group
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

reset lock_timeout;
