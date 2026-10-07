-- The entry-level lists: each entry Class's first list (who is offered a
-- seat, in each set-aside group and in the general seats) and its waiting
-- list, built from the points that stand after checking claims and from the
-- group each child applied in.
--
-- WHY THIS EXISTS. Step 16 of the paperless admissions plan
-- (docs/admissions.md). Steps 13 to 15 let a school publish its scheme,
-- parents apply under it, and the office settle every claim, so each
-- application has its points. Delhi's circular of 22 November 2025 has the
-- school display "the first list of selected children (including Waiting
-- List) (along with marks allotted under points system)" (schedule item 6),
-- with every applicant's points criterion by criterion (paragraph 12), and
-- holds a draw of lots before the parents, filmed, with two days' notice
-- (paragraph 16). The owner decided (7 October 2026):
--   1. Draw first. A list can be built at any time; seats filled by lottery
--      show "decided by the draw" with their applicants, and the first list
--      is published only once every draw it needs has been held (as Modern
--      School runs its lotteries, then puts up its list). The draws are steps
--      19 and 20; until then only a list that needs no draw can be published.
--   2. Every tie. Children with equal points whose order matters (at the
--      last seat, and anywhere on the waiting list) are ordered by the draw;
--      a tie wholly inside the seats needs none.
--   3. Twins together. Twins (or triplets) are one slip in a lottery and move
--      together on a points list, at the higher-placed twin's place; if one is
--      offered the last seat, the other is offered too, one seat over the
--      declared ones, so twins are never split and no other child loses a
--      seat. Rahat suggests likely twins and the office confirms them.
-- And by default: seats a group leaves empty pass to the general seats; a
-- child whose group claim was refused is placed in the general seats (as
-- Modern School places an applicant who does not qualify as alumni); the
-- management quota and the Directorate's quarter are left out; declined and
-- withdrawn applications are not on a list.
--
-- WHAT IT DOES.
--   entry_twins  the twins (or triplets) the office confirmed: a set of two to
--     four applications of one scheme and Class, with the same date of birth
--     and a parent's email or mobile in common.
--   entry_lists  one first list per scheme and entry Class: a draft, rebuilt
--     as often as the office likes, then published and fixed for good.
--   entry_list_entries  one row per child on a list: the seats they are
--     placed in (and the group they applied in), their points and the points
--     of each claim as the list was built, their twins, and the outcome:
--     offered (with their order among the offered), the waiting list (with
--     its place), or the draw (with the first waiting place the draw shares
--     out, when the tie is on the waiting list).
--   entry_list_compute(scheme, class)  the list as the data stands now. For
--     Rahat's own functions only.
--   build_entry_list(scheme, class)  for whoever holds pupils.admit: refuses
--     while any claim of the Class is unchecked or its list is published,
--     then (re)builds the draft from entry_list_compute.
--   publish_entry_list(list, seen)  the same people: only from the draft the
--     page showed, after the last day for forms, with no draw left to hold,
--     and only when the list built is still what the data gives (otherwise
--     the office builds it again); then fixes it.
--   confirm_entry_twins(applications)  and  separate_entry_twins(set)  the
--     same people, while the Class's list is not published.
--
-- Readable by the school's admin and whoever holds pupils.admit, like the
-- applications; written only through these functions. The ledger records
-- each build (its counts), each publishing and each twins decision, ids only.
--
-- HINTS raised here: entry_lists_not_allowed, entry_list_class_unknown,
-- entry_list_unchecked, entry_list_published, entry_list_changed,
-- entry_list_forms_open, entry_list_draw_pending, entry_list_stale,
-- entry_list_twins_apart, entry_twins_invalid.
--
-- Safe for the app deployed before it: new tables and new functions only.

set lock_timeout = '5s';

-- ─── twins ──────────────────────────────────────────────────────────────────

create table public.entry_twins (
  application_id uuid primary key,
  school_id uuid not null,
  scheme_id uuid not null,
  class_level_id uuid not null,
  -- The applications of one set of twins (or triplets) share it.
  twin_set uuid not null,
  confirmed_by uuid references public.staff(id) on delete set null,
  confirmed_at timestamptz not null default now(),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade,
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade
);
comment on table public.entry_twins is
  'Twins (or triplets) applying for the same entry Class, as the office confirmed them: they go through the lists together. docs/admissions.md, step 16.';
create index entry_twins_set_idx on public.entry_twins (twin_set);
create index entry_twins_scheme_idx on public.entry_twins (scheme_id, class_level_id);

-- ─── lists ──────────────────────────────────────────────────────────────────

create table public.entry_lists (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  scheme_id uuid not null,
  class_level_id uuid not null,
  -- The first list; later lists come with accepting from the lists.
  round text not null default 'first' check (round in ('first')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  built_at timestamptz not null default now(),
  built_by uuid references public.staff(id) on delete set null,
  published_at timestamptz,
  published_by uuid references public.staff(id) on delete set null,
  check ((status = 'published') = (published_at is not null)),
  foreign key (scheme_id, class_level_id) references public.entry_scheme_classes(scheme_id, class_level_id) on delete cascade,
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade,
  unique (scheme_id, class_level_id, round),
  unique (id, school_id)
);
comment on table public.entry_lists is
  'An entry Class''s first list in a scheme: a draft the office rebuilds, then published and fixed. docs/admissions.md, step 16.';

create table public.entry_list_entries (
  list_id uuid not null,
  school_id uuid not null,
  application_id uuid not null,
  -- The seats the child is placed in, and the group the family applied in.
  seat_group text not null check (seat_group in ('general', 'sibling', 'alumni', 'staff_child')),
  applied_group text not null check (applied_group in ('general', 'sibling', 'alumni', 'staff_child')),
  points integer not null check (points >= 0),
  -- Each claim as the list was built: [{"kind", "status", "points"}], in the
  -- scheme's order of criteria, so the list shows points criterion by criterion.
  breakdown jsonb not null check (jsonb_typeof(breakdown) = 'array'),
  twin_set uuid,
  outcome text not null check (outcome in ('offered', 'waiting', 'draw')),
  -- Offered: the order among the offered. Waiting: the place on the waiting
  -- list. The draw: the first waiting place it shares out for a tie on the
  -- waiting list, or none when the draw decides who is offered.
  place integer check (place is null or place >= 1),
  check (outcome = 'draw' or place is not null),
  primary key (list_id, application_id),
  foreign key (list_id, school_id) references public.entry_lists(id, school_id) on delete cascade,
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade
);
comment on table public.entry_list_entries is
  'A child on an entry-level list: their seats, points (criterion by criterion), twins and outcome (offered, waiting list or the draw). docs/admissions.md, step 16.';
create index entry_list_entries_application_idx on public.entry_list_entries (application_id);

-- ─── who reads them ─────────────────────────────────────────────────────────

alter table public.entry_twins enable row level security;
alter table public.entry_lists enable row level security;
alter table public.entry_list_entries enable row level security;

revoke all on public.entry_twins, public.entry_lists, public.entry_list_entries from anon, authenticated, service_role;
grant select on public.entry_twins, public.entry_lists, public.entry_list_entries to authenticated;

create policy entry_twins_read on public.entry_twins for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_lists_read on public.entry_lists for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_list_entries_read on public.entry_list_entries for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── the list as the data stands ────────────────────────────────────────────

-- One row per child. Seats: of a Class's declared seats a quarter go to the
-- Directorate's lottery; of the open seats the groups keep theirs (the
-- management quota too, which no list fills) and the general seats are the
-- rest, with the seats a group leaves empty. Each group is then filled in
-- turn, its children counted in "units" (one child, or a set of twins):
--   by lottery: every unit offered when the children fit, else the draw;
--   by points: from the most points down, a block of equal points at a time:
--     the seats left hold the block: offered;
--     no seats left: the waiting list (a block of several units, the draw,
--       sharing out its waiting places);
--     some seats left but not enough: one unit (twins) is offered and goes
--       over; several units, the draw decides who is offered.
create or replace function public.entry_list_compute(p_scheme_id uuid, p_class_level_id uuid)
returns table (
  application_id uuid,
  seat_group text,
  applied_group text,
  points integer,
  breakdown jsonb,
  twin_set uuid,
  outcome text,
  place integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_class public.entry_scheme_classes;
  v_open integer;
  -- Each child: the seats they are placed in, their points, each claim, their
  -- twins and their "unit" (themselves, or their set of twins). Read below
  -- with jsonb_to_recordset; a Class has hundreds of applications, not more.
  v_kids jsonb;
  v_group record;
  v_block record;
  v_unit record;
  v_seats integer;
  v_left integer;
  v_children integer;
  v_offered integer;
  v_waiting integer;
  v_outcome text;
  v_place integer;
  v_n integer;
begin
  select * into v_class from public.entry_scheme_classes c
  where c.scheme_id = p_scheme_id and c.class_level_id = p_class_level_id;
  if not found then
    return;
  end if;
  v_open := v_class.seats - ceil(v_class.seats / 4.0)::integer;

  select coalesce(jsonb_agg(jsonb_build_object(
           'application_id', k.id, 'seat_group', k.seat_group, 'applied_group', k.entry_group,
           'points', k.points, 'breakdown', k.breakdown, 'twin_set', k.twin_set,
           'unit', coalesce(k.twin_set, k.id), 'sort_name', k.sort_name)), '[]'::jsonb)
  into v_kids
  from (
    select a.id, a.entry_group, t.twin_set,
           -- A set-aside group while its claim stands; otherwise the general seats.
           case when a.entry_group <> 'general' and exists (
                  select 1 from public.admission_application_claims c
                  where c.application_id = a.id and c.kind = a.entry_group and c.status = 'accepted')
                then a.entry_group else 'general' end as seat_group,
           coalesce((
             select sum(case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end)
             from public.admission_application_claims c
             left join public.entry_criterion_options o on o.id = c.option_id
             left join public.entry_criterion_options po on po.id = c.placed_option_id
             where c.application_id = a.id
           ), 0)::integer as points,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'kind', c.kind,
                      'status', c.status,
                      'points', case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end)
                    order by coalesce(cr.sort_order, 999), c.kind)
             from public.admission_application_claims c
             left join public.entry_criteria cr on cr.scheme_id = c.scheme_id and cr.kind = c.kind
             left join public.entry_criterion_options o on o.id = c.option_id
             left join public.entry_criterion_options po on po.id = c.placed_option_id
             where c.application_id = a.id
           ), '[]'::jsonb) as breakdown,
           lower(a.first_name || ' ' || coalesce(a.last_name, '')) as sort_name
    from public.admission_applications a
    left join public.entry_twins t on t.application_id = a.id and t.scheme_id = p_scheme_id
    where a.entry_scheme_id = p_scheme_id
      and a.class_level_id = p_class_level_id
      and a.status not in ('declined', 'withdrawn')
  ) k;

  -- Twins go through the lists together, so they must be in the same seats.
  if exists (
    select 1
    from jsonb_to_recordset(v_kids) as c(seat_group text, twin_set uuid)
    where c.twin_set is not null
    group by c.twin_set having count(distinct c.seat_group) > 1
  ) then
    raise exception 'twins are placed in different seats; check their claims'
      using errcode = 'check_violation', hint = 'entry_list_twins_apart';
  end if;

  -- The groups, the general seats last, each with its seats now.
  for v_group in
    select g.kind, g.fill, g.seats, 1 as turn
    from public.entry_seat_groups g
    where g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id and g.kind <> 'management'
    union all
    select 'general', v_class.general_fill,
           v_open
             - coalesce((select sum(g.seats) from public.entry_seat_groups g
                         where g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id), 0)::integer
             -- The seats a group leaves empty pass to the general seats.
             + coalesce((select sum(greatest(g.seats - (
                           select count(*) from jsonb_to_recordset(v_kids) as c(seat_group text)
                           where c.seat_group = g.kind), 0))
                         from public.entry_seat_groups g
                         where g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id
                           and g.kind <> 'management'), 0)::integer,
           2
    order by turn, kind
  loop
    v_seats := greatest(v_group.seats, 0);
    select count(*) into v_children
    from jsonb_to_recordset(v_kids) as c(seat_group text) where c.seat_group = v_group.kind;
    if v_children = 0 then
      continue;
    end if;

    if v_group.fill = 'lottery' then
      -- Every child fits: all offered, the most points first; else the draw.
      v_n := 0;
      for v_unit in
        select c.unit
        from jsonb_to_recordset(v_kids) as c(seat_group text, points integer, unit uuid, sort_name text)
        where c.seat_group = v_group.kind
        group by c.unit
        order by max(c.points) desc, min(c.sort_name), c.unit
      loop
        v_n := v_n + 1;
        if v_children <= v_seats then
          v_outcome := 'offered'; v_place := v_n;
        else
          v_outcome := 'draw'; v_place := null;
        end if;
        return query
          select c.application_id, c.seat_group, c.applied_group, c.points, c.breakdown, c.twin_set, v_outcome, v_place
          from jsonb_to_recordset(v_kids) as c(application_id uuid, seat_group text, applied_group text, points integer,
                                               breakdown jsonb, twin_set uuid, unit uuid)
          where c.unit = v_unit.unit;
      end loop;
      continue;
    end if;

    -- By points, a block of equal points at a time (twins at the higher twin's points).
    v_offered := 0;
    v_waiting := 0;
    for v_block in
      select u.points,
             count(*)::integer as units,
             sum(u.size)::integer as children,
             (sum(sum(u.size)) over (order by u.points desc) - sum(u.size))::integer as before
      from (
        select c.unit, max(c.points) as points, count(*) as size
        from jsonb_to_recordset(v_kids) as c(seat_group text, points integer, unit uuid)
        where c.seat_group = v_group.kind
        group by c.unit
      ) u
      group by u.points
      order by u.points desc
    loop
      v_left := v_seats - v_block.before;
      if v_left <= 0 then
        v_outcome := case when v_block.units = 1 then 'waiting' else 'draw' end;
      elsif v_block.children <= v_left then
        v_outcome := 'offered';
      elsif v_block.units = 1 then
        -- Twins at the last seat: both offered, one over.
        v_outcome := 'offered';
      else
        v_outcome := 'draw';
      end if;

      v_n := 0;
      for v_unit in
        select c.unit
        from jsonb_to_recordset(v_kids) as c(seat_group text, points integer, unit uuid, sort_name text)
        where c.seat_group = v_group.kind
        group by c.unit
        having max(c.points) = v_block.points
        order by min(c.sort_name), c.unit
      loop
        v_n := v_n + 1;
        v_place := case
          when v_outcome = 'offered' then v_offered + v_n
          when v_outcome = 'waiting' then v_waiting + 1
          when v_left <= 0 then v_waiting + 1   -- a tie on the waiting list: its first place
          else null end;                        -- the draw decides who is offered
        return query
          select c.application_id, c.seat_group, c.applied_group, c.points, c.breakdown, c.twin_set, v_outcome, v_place
          from jsonb_to_recordset(v_kids) as c(application_id uuid, seat_group text, applied_group text, points integer,
                                               breakdown jsonb, twin_set uuid, unit uuid)
          where c.unit = v_unit.unit;
      end loop;

      if v_outcome = 'offered' then
        v_offered := v_offered + v_block.units;
      elsif v_left <= 0 then
        v_waiting := v_waiting + v_block.units;
      else
        -- A tie across the last seat: the ones the draw leaves wait first
        -- (counted as one child each until the draw is held).
        v_waiting := v_waiting + greatest(v_block.units - v_left, 0);
      end if;
    end loop;
  end loop;
end;
$$;
revoke execute on function public.entry_list_compute(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.entry_list_compute(uuid, uuid) is
  'An entry Class''s list as the data stands: each child''s seats, points by claim, twins and outcome (offered, waiting list or the draw). For Rahat''s own functions only. docs/admissions.md, step 16.';

-- ─── building ───────────────────────────────────────────────────────────────

create or replace function public.build_entry_list(p_scheme_id uuid, p_class_level_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_scheme public.entry_schemes;
  v_list public.entry_lists;
  v_staff uuid;
  v_unchecked integer;
  v_counts jsonb;
begin
  select * into v_scheme from public.entry_schemes where id = p_scheme_id;
  if not found or not public.has_ability(v_scheme.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children build the lists' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if v_scheme.status <> 'published' or not exists (
    select 1 from public.entry_scheme_classes c where c.scheme_id = p_scheme_id and c.class_level_id = p_class_level_id
  ) then
    raise exception 'that Class has no published scheme' using errcode = 'check_violation', hint = 'entry_list_class_unknown';
  end if;

  select * into v_list from public.entry_lists
  where scheme_id = p_scheme_id and class_level_id = p_class_level_id and round = 'first'
  for update;
  if found and v_list.status = 'published' then
    raise exception 'this list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;

  -- Every claim of the Class's applications is settled first.
  select count(*) into v_unchecked
  from public.admission_application_claims c
  join public.admission_applications a on a.id = c.application_id and a.school_id = c.school_id
  where a.entry_scheme_id = p_scheme_id and a.class_level_id = p_class_level_id
    and a.status not in ('declined', 'withdrawn') and c.status = 'unchecked';
  if v_unchecked > 0 then
    raise exception '% claims are still to check', v_unchecked using errcode = 'check_violation', hint = 'entry_list_unchecked';
  end if;

  v_staff := public.my_staff_id(v_scheme.school_id);
  if v_list.id is null then
    insert into public.entry_lists (school_id, scheme_id, class_level_id, built_by)
    values (v_scheme.school_id, p_scheme_id, p_class_level_id, v_staff)
    returning * into v_list;
  else
    update public.entry_lists set built_at = clock_timestamp(), built_by = v_staff
    where id = v_list.id
    returning * into v_list;
    delete from public.entry_list_entries where list_id = v_list.id;
  end if;

  insert into public.entry_list_entries (list_id, school_id, application_id, seat_group, applied_group, points, breakdown, twin_set, outcome, place)
  select v_list.id, v_scheme.school_id, r.application_id, r.seat_group, r.applied_group, r.points, r.breakdown, r.twin_set, r.outcome, r.place
  from public.entry_list_compute(p_scheme_id, p_class_level_id) r;

  select jsonb_build_object(
           'offered', count(*) filter (where e.outcome = 'offered'),
           'waiting', count(*) filter (where e.outcome = 'waiting'),
           'draw', count(*) filter (where e.outcome = 'draw'))
  into v_counts
  from public.entry_list_entries e where e.list_id = v_list.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_scheme.school_id, v_staff, 'entry_list', v_list.id, 'entry_list.built',
          v_counts || jsonb_build_object('class_level_id', p_class_level_id));
  return v_list.id;
end;
$$;
revoke execute on function public.build_entry_list(uuid, uuid) from public, anon;
grant execute on function public.build_entry_list(uuid, uuid) to authenticated;
comment on function public.build_entry_list(uuid, uuid) is
  'For whoever holds pupils.admit: (re)builds an entry Class''s draft first list from the checked points and groups, refusing while a claim is unchecked or once the list is published. docs/admissions.md, step 16.';

-- ─── publishing ─────────────────────────────────────────────────────────────

-- p_seen is the list's built_at as the page showed it.
create or replace function public.publish_entry_list(p_list_id uuid, p_seen timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.entry_lists;
  v_staff uuid;
  v_forms_close date;
  v_now jsonb;
  v_built jsonb;
begin
  select * into v_list from public.entry_lists where id = p_list_id for update;
  if not found or not public.has_ability(v_list.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children publish the lists' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if v_list.status = 'published' then
    raise exception 'this list is already published' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;
  if p_seen is null or v_list.built_at is distinct from p_seen then
    raise exception 'the list was built again since it was read' using errcode = 'check_violation', hint = 'entry_list_changed';
  end if;

  -- Not while families can still apply.
  select s.starts_on into v_forms_close from public.entry_scheme_steps s
  where s.scheme_id = v_list.scheme_id and s.step = 'forms_close';
  if v_forms_close is null or (now() at time zone 'Asia/Kolkata')::date <= v_forms_close then
    raise exception 'forms are still open' using errcode = 'check_violation', hint = 'entry_list_forms_open';
  end if;

  -- Every draw the list needs is held first (the owner, 7 October 2026).
  if exists (select 1 from public.entry_list_entries e where e.list_id = p_list_id and e.outcome = 'draw') then
    raise exception 'the list needs a draw first' using errcode = 'check_violation', hint = 'entry_list_draw_pending';
  end if;

  -- Still what the applications and their claims give: otherwise build it again.
  if exists (
    select 1 from public.admission_application_claims c
    join public.admission_applications a on a.id = c.application_id and a.school_id = c.school_id
    where a.entry_scheme_id = v_list.scheme_id and a.class_level_id = v_list.class_level_id
      and a.status not in ('declined', 'withdrawn') and c.status = 'unchecked'
  ) then
    raise exception 'the applications or their claims changed since the list was built' using errcode = 'check_violation', hint = 'entry_list_stale';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.application_id), '[]'::jsonb) into v_now
  from public.entry_list_compute(v_list.scheme_id, v_list.class_level_id) r;
  select coalesce(jsonb_agg(jsonb_build_object(
           'application_id', e.application_id, 'seat_group', e.seat_group, 'applied_group', e.applied_group,
           'points', e.points, 'breakdown', e.breakdown, 'twin_set', e.twin_set, 'outcome', e.outcome, 'place', e.place)
         order by e.application_id), '[]'::jsonb) into v_built
  from public.entry_list_entries e where e.list_id = p_list_id;
  if v_now is distinct from v_built then
    raise exception 'the applications or their claims changed since the list was built' using errcode = 'check_violation', hint = 'entry_list_stale';
  end if;

  v_staff := public.my_staff_id(v_list.school_id);
  update public.entry_lists
  set status = 'published', published_at = now(), published_by = v_staff
  where id = p_list_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_list.school_id, v_staff, 'entry_list', p_list_id, 'entry_list.published',
          jsonb_build_object('class_level_id', v_list.class_level_id));
end;
$$;
revoke execute on function public.publish_entry_list(uuid, timestamptz) from public, anon;
grant execute on function public.publish_entry_list(uuid, timestamptz) to authenticated;
comment on function public.publish_entry_list(uuid, timestamptz) is
  'For whoever holds pupils.admit: publishes and fixes an entry Class''s first list, only from the draft the page showed, after forms close, with no draw left to hold and still matching the data. docs/admissions.md, step 16.';

-- ─── twins ──────────────────────────────────────────────────────────────────

-- Two to four applications of one scheme and Class, not declined or
-- withdrawn, with the same date of birth, different first names, the same
-- group applied in, and a parent's email or mobile in common with the first.
create or replace function public.confirm_entry_twins(p_application_ids uuid[])
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_first public.admission_applications;
  v_set uuid := gen_random_uuid();
  v_staff uuid;
  v_n integer := coalesce(cardinality(p_application_ids), 0);
begin
  if v_n not between 2 and 4 then
    raise exception 'twins are two to four applications' using errcode = 'check_violation', hint = 'entry_twins_invalid';
  end if;
  select * into v_first from public.admission_applications where id = p_application_ids[1];
  if not found or not public.has_ability(v_first.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children confirm twins' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;

  perform 1 from public.admission_applications a where a.id = any(p_application_ids) for update;
  if (select count(distinct a.id) from public.admission_applications a where a.id = any(p_application_ids)) <> v_n
     or v_first.entry_scheme_id is null
     or exists (
       select 1 from public.admission_applications a
       where a.id = any(p_application_ids)
         and (a.school_id <> v_first.school_id
              or a.entry_scheme_id is distinct from v_first.entry_scheme_id
              or a.class_level_id <> v_first.class_level_id
              or a.date_of_birth <> v_first.date_of_birth
              or a.entry_group is distinct from v_first.entry_group
              or a.status in ('declined', 'withdrawn')
              or (a.id <> v_first.id and not exists (
                    select 1 from public.admission_application_people p
                    join public.admission_application_people q on q.application_id = v_first.id
                      and ((p.email is not null and lower(p.email) = lower(q.email)) or (p.phone is not null and p.phone = q.phone))
                    where p.application_id = a.id)))
     )
     or (select count(distinct lower(a.first_name)) from public.admission_applications a where a.id = any(p_application_ids)) <> v_n
     or exists (select 1 from public.entry_twins t where t.application_id = any(p_application_ids)) then
    raise exception 'these applications cannot be twins' using errcode = 'check_violation', hint = 'entry_twins_invalid';
  end if;
  if exists (
    select 1 from public.entry_lists l
    where l.scheme_id = v_first.entry_scheme_id and l.class_level_id = v_first.class_level_id and l.status = 'published'
  ) then
    raise exception 'the list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;

  v_staff := public.my_staff_id(v_first.school_id);
  insert into public.entry_twins (application_id, school_id, scheme_id, class_level_id, twin_set, confirmed_by)
  select a, v_first.school_id, v_first.entry_scheme_id, v_first.class_level_id, v_set, v_staff
  from unnest(p_application_ids) a;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_first.school_id, v_staff, 'entry_twins', v_set, 'entry_twins.confirmed',
          jsonb_build_object('application_ids', to_jsonb(p_application_ids)));
  return v_set;
end;
$$;
revoke execute on function public.confirm_entry_twins(uuid[]) from public, anon;
grant execute on function public.confirm_entry_twins(uuid[]) to authenticated;
comment on function public.confirm_entry_twins(uuid[]) is
  'For whoever holds pupils.admit: confirms two to four entry-level applications as twins (or triplets), who then go through the lists together. docs/admissions.md, step 16.';

create or replace function public.separate_entry_twins(p_twin_set uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_twin public.entry_twins;
  v_staff uuid;
begin
  select * into v_twin from public.entry_twins where twin_set = p_twin_set limit 1 for update;
  if not found or not public.has_ability(v_twin.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children separate twins' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if exists (
    select 1 from public.entry_lists l
    where l.scheme_id = v_twin.scheme_id and l.class_level_id = v_twin.class_level_id and l.status = 'published'
  ) then
    raise exception 'the list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;

  v_staff := public.my_staff_id(v_twin.school_id);
  delete from public.entry_twins where twin_set = p_twin_set;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_twin.school_id, v_staff, 'entry_twins', p_twin_set, 'entry_twins.separated', '{}'::jsonb);
end;
$$;
revoke execute on function public.separate_entry_twins(uuid) from public, anon;
grant execute on function public.separate_entry_twins(uuid) to authenticated;
comment on function public.separate_entry_twins(uuid) is
  'For whoever holds pupils.admit: undoes a set of twins the office confirmed, while their Class''s list is not published. docs/admissions.md, step 16.';

reset lock_timeout;
