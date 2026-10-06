-- The school's entry-level scheme for a session: Nursery, KG and Class I
-- admissions by published points, as the Delhi Directorate of Education
-- requires of private unaided schools for their open seats.
--
-- WHY THIS EXISTS. Step 13 of the paperless admissions plan
-- (docs/admissions.md). Delhi's circular of 22 November 2025 has each school
-- publish its criteria and their points before forms open, score every
-- applicant, and publish lists with everyone's points; a quarter of the seats
-- go to the Directorate's own lottery and never pass through the school.
-- Before applications can be scored (steps 14 to 21) the school sets the
-- scheme up here. The owner decided (6 October 2026): points only, one ranked
-- list per Class, no set-aside seats; criteria only from Rahat's checked list;
-- any points total, shown as it is set (most schools use 100).
--
-- WHAT IT DOES.
--   entry_criterion_kinds  Rahat's checked list, the same for every school:
--     each criterion a school may choose, and how a parent answers it (yes,
--     a distance band by locality, or one of fixed choices). Read by anyone
--     signed in; written only by migrations, after the Rahat team has
--     checked a criterion is allowed.
--   entry_schemes  one per school and session: draft, then published
--     (locked, as Delhi allows no change once criteria are uploaded).
--   entry_scheme_classes  the entry Classes (Nursery to Class I) and the
--     seats each declares; a quarter go to the Directorate's lottery.
--   entry_criteria, entry_criterion_options  the criteria the school chose,
--     each with its points: one option for a yes, one per choice, or one per
--     distance band.
--   entry_localities  the neighbourhoods a parent chooses from, each in a
--     distance band.
--   entry_scheme_steps  the dated schedule, in Delhi's eleven steps.
--   save_entry_scheme(school, session, part, value)  for the admin and
--     whoever holds pupils.admit: saves the seats, the criteria (with their
--     bands and localities) or the schedule of a draft, whole, in one step.
--   publish_entry_scheme(scheme, seen)  the same people: checks the scheme
--     is complete and its dates in order, then publishes and locks it.
--
-- The scheme's tables are read by the school's admin and whoever holds
-- pupils.admit, and written only through the two functions, so a published
-- scheme cannot change.
--
-- HINTS raised here: entry_scheme_not_allowed, entry_scheme_published,
-- entry_scheme_changed, entry_scheme_session_unknown, entry_part_unknown,
-- entry_class_not_entry_level, entry_criterion_unknown, entry_criterion_twice,
-- entry_points, entry_bands, entry_community, entry_locality_twice,
-- entry_step_unknown, entry_steps_order, entry_scheme_incomplete.
--
-- Safe for the app deployed before it: new tables and functions only.

set lock_timeout = '5s';

-- ─── Rahat's checked list ───────────────────────────────────────────────────

create table public.entry_criterion_kinds (
  code text primary key check (code ~ '^[a-z_]{2,40}$'),
  label text not null check (char_length(label) between 1 and 80),
  hint text not null check (char_length(hint) between 1 and 300),
  -- How a parent answers: a yes; a distance band, by the locality they live
  -- in; or one of the fixed choices.
  answer text not null check (answer in ('yes', 'bands', 'choice')),
  choices jsonb check ((answer = 'choice') = (choices is not null)),
  -- Only a religious or linguistic minority school may use it (circular, paragraph 10).
  minority_only boolean not null default false,
  sort_order smallint not null unique
);
comment on table public.entry_criterion_kinds is
  'Rahat''s checked list of entry-level criteria (docs/admissions.md, step 13): the same for every school, written only by migrations after the Rahat team has checked a criterion is allowed in Delhi.';

insert into public.entry_criterion_kinds (code, label, hint, answer, choices, minority_only, sort_order) values
  ('distance', 'Distance from home', 'Points by how far the family lives, in bands, from the locality the parent chooses. The office checks the address proof.', 'bands', null, false, 1),
  ('sibling', 'A brother or sister studies here', 'The child''s brother or sister is a student of the school.', 'yes', null, false, 2),
  ('alumni', 'A parent studied here', 'The child''s mother or father is a former student of the school.', 'yes', null, false, 3),
  ('staff_child', 'A parent works here', 'The child''s mother or father is on the school''s staff.', 'yes', null, false, 4),
  ('girl_child', 'Girl child', 'The child is a girl.', 'yes', null, false, 5),
  ('birth_order', 'First or second child', 'Points for the family''s first child, and for its second.', 'choice',
    '[{"code": "first", "label": "First child"}, {"code": "second", "label": "Second child"}]', false, 6),
  ('single_parent', 'Single parent', 'The child is brought up by one parent.', 'yes', null, false, 7),
  ('own_community', 'The school''s own community', 'For a religious or linguistic minority school only: the child belongs to its community.', 'yes', null, true, 8);

alter table public.entry_criterion_kinds enable row level security;
revoke all on public.entry_criterion_kinds from anon, authenticated, service_role;
grant select on public.entry_criterion_kinds to authenticated;
create policy entry_criterion_kinds_read on public.entry_criterion_kinds
  for select to authenticated using (true);

-- ─── a school's scheme ──────────────────────────────────────────────────────

create table public.entry_schemes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  published_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.staff(id) on delete set null,
  check ((status = 'published') = (published_at is not null)),
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id) on delete cascade,
  unique (school_id, session_id),
  unique (id, school_id)
);
comment on table public.entry_schemes is
  'A school''s entry-level scheme for a session: draft, then published and locked. docs/admissions.md, step 13.';

create table public.entry_scheme_classes (
  scheme_id uuid not null,
  school_id uuid not null,
  class_level_id uuid not null,
  -- All the entry seats the school declares; a quarter go to the Directorate's lottery.
  seats integer not null check (seats between 1 and 999),
  primary key (scheme_id, class_level_id),
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete cascade
);
comment on table public.entry_scheme_classes is
  'An entry Class of a scheme and the seats it declares. docs/admissions.md, step 13.';

create table public.entry_criteria (
  id uuid primary key default gen_random_uuid(),
  scheme_id uuid not null,
  school_id uuid not null,
  kind text not null references public.entry_criterion_kinds(code),
  -- The community a minority school prefers, named by the school.
  community text check (community is null or (community = btrim(community) and char_length(community) between 1 and 60)),
  sort_order smallint not null,
  check ((kind = 'own_community') = (community is not null)),
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade,
  unique (scheme_id, kind),
  unique (id, scheme_id)
);
comment on table public.entry_criteria is
  'A criterion a school chose from Rahat''s checked list for its scheme. docs/admissions.md, step 13.';

create table public.entry_criterion_options (
  id uuid primary key default gen_random_uuid(),
  criterion_id uuid not null,
  scheme_id uuid not null,
  school_id uuid not null,
  -- "Yes", a choice's label, or a distance band's, such as "Up to 2 km".
  label text not null check (label = btrim(label) and char_length(label) between 1 and 60),
  -- The choice's code, for a criterion answered by a choice.
  choice text,
  points integer not null check (points between 0 and 1000),
  sort_order smallint not null,
  foreign key (criterion_id, scheme_id) references public.entry_criteria(id, scheme_id) on delete cascade,
  unique (criterion_id, sort_order),
  unique (id, scheme_id)
);
comment on table public.entry_criterion_options is
  'The points of a criterion: one option for a yes, one per choice, one per distance band. docs/admissions.md, step 13.';

create table public.entry_localities (
  id uuid primary key default gen_random_uuid(),
  scheme_id uuid not null,
  school_id uuid not null,
  option_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  foreign key (option_id, scheme_id) references public.entry_criterion_options(id, scheme_id) on delete cascade
);
create unique index entry_localities_name on public.entry_localities (scheme_id, lower(name));
comment on table public.entry_localities is
  'A neighbourhood a parent may choose, in one distance band of the scheme. docs/admissions.md, step 13.';

create table public.entry_scheme_steps (
  scheme_id uuid not null,
  school_id uuid not null,
  -- Delhi's eleven steps, in order (circular of 22 November 2025, paragraph 2).
  step text not null check (step in (
    'criteria_uploaded', 'forms_open', 'forms_close', 'applicants_uploaded', 'points_uploaded',
    'first_list', 'first_queries', 'second_list', 'second_queries', 'later_list', 'closing')),
  starts_on date not null,
  -- The last day of a window (the parents' queries); null for a single day.
  ends_on date check (ends_on is null or ends_on >= starts_on),
  primary key (scheme_id, step),
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade
);
comment on table public.entry_scheme_steps is
  'A dated step of a scheme''s schedule, in Delhi''s eleven steps. docs/admissions.md, step 13.';

-- ─── who reads them ─────────────────────────────────────────────────────────

alter table public.entry_schemes enable row level security;
alter table public.entry_scheme_classes enable row level security;
alter table public.entry_criteria enable row level security;
alter table public.entry_criterion_options enable row level security;
alter table public.entry_localities enable row level security;
alter table public.entry_scheme_steps enable row level security;

revoke all on public.entry_schemes, public.entry_scheme_classes, public.entry_criteria,
  public.entry_criterion_options, public.entry_localities, public.entry_scheme_steps
  from anon, authenticated, service_role;
grant select on public.entry_schemes, public.entry_scheme_classes, public.entry_criteria,
  public.entry_criterion_options, public.entry_localities, public.entry_scheme_steps
  to authenticated;

create policy entry_schemes_read on public.entry_schemes for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_scheme_classes_read on public.entry_scheme_classes for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_criteria_read on public.entry_criteria for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_criterion_options_read on public.entry_criterion_options for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_localities_read on public.entry_localities for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_scheme_steps_read on public.entry_scheme_steps for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── saving a draft ─────────────────────────────────────────────────────────

-- p_part and p_value:
--   'classes'   [{"class_level_id": uuid, "seats": int}]
--   'criteria'  [{"kind": "sibling", "points": 10},
--                {"kind": "birth_order", "choices": {"first": 30, "second": 20}},
--                {"kind": "own_community", "community": "Christian", "points": 40},
--                {"kind": "distance", "bands": [{"label": "Up to 2 km", "points": 80, "localities": ["Pitampura"]}]}]
--   'steps'     [{"step": "forms_open", "starts_on": "2026-12-04", "ends_on": null}]
-- Each part is replaced whole. Returns the scheme's id.
create or replace function public.save_entry_scheme(p_school_id uuid, p_session_id uuid, p_part text, p_value jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_scheme public.entry_schemes;
  v_staff uuid;
  v_item jsonb;
  v_kind public.entry_criterion_kinds;
  v_criterion uuid;
  v_option uuid;
  v_band jsonb;
  v_locality jsonb;
  v_n integer := 0;
  v_b integer;
begin
  if p_school_id is null or not (
    p_school_id in (select public.schools_i_admin()) or p_school_id in (select public.schools_i_hold('pupils.admit'))
  ) then
    raise exception 'only the school''s admin, or whoever admits children, sets up entry-level admissions'
      using errcode = 'insufficient_privilege', hint = 'entry_scheme_not_allowed';
  end if;
  if p_session_id is null or not exists (
    select 1 from public.academic_sessions s where s.id = p_session_id and s.school_id = p_school_id
  ) then
    raise exception 'no such session at this school' using errcode = 'check_violation', hint = 'entry_scheme_session_unknown';
  end if;
  if p_part is null or p_part not in ('classes', 'criteria', 'steps') or jsonb_typeof(p_value) is distinct from 'array' then
    raise exception 'a part is the seats, the criteria or the schedule, as a list' using errcode = 'check_violation', hint = 'entry_part_unknown';
  end if;

  v_staff := public.my_staff_id(p_school_id);
  insert into public.entry_schemes (school_id, session_id, updated_by)
  values (p_school_id, p_session_id, v_staff)
  on conflict (school_id, session_id) do nothing;
  select * into v_scheme from public.entry_schemes
  where school_id = p_school_id and session_id = p_session_id
  for update;
  if v_scheme.status = 'published' then
    raise exception 'a published scheme cannot change' using errcode = 'check_violation', hint = 'entry_scheme_published';
  end if;

  if p_part = 'classes' then
    delete from public.entry_scheme_classes where scheme_id = v_scheme.id;
    for v_item in select * from jsonb_array_elements(p_value) loop
      -- Entry level is below six: Nursery, KG and Class I.
      if not exists (
        select 1 from public.class_levels c
        where c.id = (v_item->>'class_level_id')::uuid and c.school_id = p_school_id
          and c.standard_level is not null and c.standard_level <= 1
      ) then
        raise exception 'entry level is Nursery, KG and Class I' using errcode = 'check_violation', hint = 'entry_class_not_entry_level';
      end if;
      insert into public.entry_scheme_classes (scheme_id, school_id, class_level_id, seats)
      values (v_scheme.id, p_school_id, (v_item->>'class_level_id')::uuid, (v_item->>'seats')::integer);
    end loop;

  elsif p_part = 'criteria' then
    delete from public.entry_criteria where scheme_id = v_scheme.id;
    for v_item in select * from jsonb_array_elements(p_value) loop
      select * into v_kind from public.entry_criterion_kinds where code = v_item->>'kind';
      if not found then
        raise exception 'that criterion is not on Rahat''s list' using errcode = 'check_violation', hint = 'entry_criterion_unknown';
      end if;
      if exists (select 1 from public.entry_criteria where scheme_id = v_scheme.id and kind = v_kind.code) then
        raise exception 'a criterion is chosen once' using errcode = 'check_violation', hint = 'entry_criterion_twice';
      end if;
      if v_kind.minority_only and coalesce(btrim(v_item->>'community'), '') = '' then
        raise exception 'a minority school names its community' using errcode = 'check_violation', hint = 'entry_community';
      end if;
      v_n := v_n + 1;
      insert into public.entry_criteria (scheme_id, school_id, kind, community, sort_order)
      values (v_scheme.id, p_school_id, v_kind.code,
              case when v_kind.minority_only then btrim(v_item->>'community') end, v_n)
      returning id into v_criterion;

      if v_kind.answer = 'yes' then
        if jsonb_typeof(v_item->'points') is distinct from 'number' then
          raise exception 'each criterion has its points' using errcode = 'check_violation', hint = 'entry_points';
        end if;
        insert into public.entry_criterion_options (criterion_id, scheme_id, school_id, label, points, sort_order)
        values (v_criterion, v_scheme.id, p_school_id, 'Yes', (v_item->>'points')::integer, 1);
      elsif v_kind.answer = 'choice' then
        v_b := 0;
        for v_band in select * from jsonb_array_elements(v_kind.choices) loop
          v_b := v_b + 1;
          if jsonb_typeof(v_item->'choices'->(v_band->>'code')) is distinct from 'number' then
            raise exception 'each choice has its points' using errcode = 'check_violation', hint = 'entry_points';
          end if;
          insert into public.entry_criterion_options (criterion_id, scheme_id, school_id, label, choice, points, sort_order)
          values (v_criterion, v_scheme.id, p_school_id, v_band->>'label', v_band->>'code',
                  (v_item->'choices'->>(v_band->>'code'))::integer, v_b);
        end loop;
      else
        -- Distance: one to eight bands, each with its points and its localities.
        if jsonb_typeof(v_item->'bands') is distinct from 'array'
           or jsonb_array_length(v_item->'bands') not between 1 and 8 then
          raise exception 'distance has one to eight bands' using errcode = 'check_violation', hint = 'entry_bands';
        end if;
        v_b := 0;
        for v_band in select * from jsonb_array_elements(v_item->'bands') loop
          v_b := v_b + 1;
          if jsonb_typeof(v_band->'points') is distinct from 'number' then
            raise exception 'each band has its points' using errcode = 'check_violation', hint = 'entry_points';
          end if;
          insert into public.entry_criterion_options (criterion_id, scheme_id, school_id, label, points, sort_order)
          values (v_criterion, v_scheme.id, p_school_id, btrim(v_band->>'label'), (v_band->>'points')::integer, v_b)
          returning id into v_option;
          if jsonb_typeof(v_band->'localities') = 'array' then
            for v_locality in select * from jsonb_array_elements(v_band->'localities') loop
              begin
                insert into public.entry_localities (scheme_id, school_id, option_id, name)
                values (v_scheme.id, p_school_id, v_option, btrim(v_locality #>> '{}'));
              exception when unique_violation then
                raise exception 'a locality is in one band only' using errcode = 'check_violation', hint = 'entry_locality_twice';
              end;
            end loop;
          end if;
        end loop;
      end if;
    end loop;

  else
    delete from public.entry_scheme_steps where scheme_id = v_scheme.id;
    for v_item in select * from jsonb_array_elements(p_value) loop
      begin
        insert into public.entry_scheme_steps (scheme_id, school_id, step, starts_on, ends_on)
        values (v_scheme.id, p_school_id, v_item->>'step', (v_item->>'starts_on')::date, nullif(v_item->>'ends_on', '')::date);
      exception when check_violation then
        raise exception 'that is not a step of Delhi''s schedule, or its dates are back to front'
          using errcode = 'check_violation', hint = 'entry_step_unknown';
      end;
    end loop;
  end if;

  update public.entry_schemes set updated_at = now(), updated_by = v_staff where id = v_scheme.id;
  -- Which part, never what it holds.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_staff, 'entry_scheme', v_scheme.id, 'entry_scheme.saved', jsonb_build_object('part', p_part));
  return v_scheme.id;
end;
$$;
revoke execute on function public.save_entry_scheme(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.save_entry_scheme(uuid, uuid, text, jsonb) to authenticated;
comment on function public.save_entry_scheme(uuid, uuid, text, jsonb) is
  'For the school''s admin and whoever holds pupils.admit: saves the seats, the criteria (with bands and localities) or the schedule of a draft entry-level scheme, whole. docs/admissions.md, step 13.';

-- ─── publishing ─────────────────────────────────────────────────────────────

-- p_seen is the scheme's updated_at as the page showed it, so nobody
-- publishes a scheme someone else has just changed.
create or replace function public.publish_entry_scheme(p_scheme_id uuid, p_seen timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_scheme public.entry_schemes;
  v_staff uuid;
  v_order text[] := array['criteria_uploaded', 'forms_open', 'forms_close', 'applicants_uploaded', 'points_uploaded',
                          'first_list', 'first_queries', 'second_list', 'second_queries', 'later_list', 'closing'];
begin
  select * into v_scheme from public.entry_schemes where id = p_scheme_id for update;
  if not found or not (
    v_scheme.school_id in (select public.schools_i_admin()) or v_scheme.school_id in (select public.schools_i_hold('pupils.admit'))
  ) then
    raise exception 'only the school''s admin, or whoever admits children, publishes its scheme'
      using errcode = 'insufficient_privilege', hint = 'entry_scheme_not_allowed';
  end if;
  if v_scheme.status = 'published' then
    raise exception 'this scheme is already published' using errcode = 'check_violation', hint = 'entry_scheme_published';
  end if;
  if p_seen is null or v_scheme.updated_at is distinct from p_seen then
    raise exception 'the scheme changed since it was read' using errcode = 'check_violation', hint = 'entry_scheme_changed';
  end if;

  -- Complete: seats for a Class, a criterion with points, a locality to
  -- choose when distance counts, and the steps a parent needs.
  if not exists (select 1 from public.entry_scheme_classes where scheme_id = p_scheme_id)
     or not exists (select 1 from public.entry_criteria where scheme_id = p_scheme_id)
     or exists (
       select 1 from public.entry_criteria c
       where c.scheme_id = p_scheme_id and c.kind = 'distance'
         and not exists (select 1 from public.entry_localities l where l.scheme_id = p_scheme_id)
     )
     or (select count(*) from public.entry_scheme_steps s
         where s.scheme_id = p_scheme_id and s.step in ('forms_open', 'forms_close', 'first_list', 'closing')) < 4 then
    raise exception 'the scheme is not complete' using errcode = 'check_violation', hint = 'entry_scheme_incomplete';
  end if;
  -- The steps it has are in Delhi's order: no step starts before the one before it.
  if exists (
    select 1
    from (
      select s.starts_on, coalesce(s.ends_on, s.starts_on) as last_day,
             lag(coalesce(s.ends_on, s.starts_on)) over (order by array_position(v_order, s.step)) as before_last
      from public.entry_scheme_steps s
      where s.scheme_id = p_scheme_id
    ) o
    where o.before_last is not null and o.starts_on < o.before_last
  ) then
    raise exception 'the schedule''s dates are not in order' using errcode = 'check_violation', hint = 'entry_steps_order';
  end if;

  v_staff := public.my_staff_id(v_scheme.school_id);
  update public.entry_schemes
  set status = 'published', published_at = now(), published_by = v_staff, updated_at = now(), updated_by = v_staff
  where id = p_scheme_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_scheme.school_id, v_staff, 'entry_scheme', p_scheme_id, 'entry_scheme.published',
          jsonb_build_object('session_id', v_scheme.session_id));
end;
$$;
revoke execute on function public.publish_entry_scheme(uuid, timestamptz) from public, anon;
grant execute on function public.publish_entry_scheme(uuid, timestamptz) to authenticated;
comment on function public.publish_entry_scheme(uuid, timestamptz) is
  'For the school''s admin and whoever holds pupils.admit: checks an entry-level scheme is complete and its dates in order, then publishes and locks it. docs/admissions.md, step 13.';

reset lock_timeout;
