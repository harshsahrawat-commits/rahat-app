-- The draw of lots, held with paper slips: the office schedules each draw an
-- entry Class's list needs, Rahat emails the families in it, and after the
-- draw the office records the order the slips came out in, which the list
-- then follows.
--
-- WHY THIS EXISTS. Step 19 of the paperless admissions plan
-- (docs/admissions.md), taken before steps 17 and 18 (the owner, 7 October
-- 2026), because a list that needs a draw cannot be published until one is
-- recorded (step 16's "draw first"). Delhi's circular of 22 November 2025,
-- paragraph 16: the draw, "either computerized or through slips", is held in
-- the presence of parents, who are told at least two days before by website,
-- notice board and email; it is filmed and the school keeps the footage. The
-- owner decided (7 October 2026):
--   1. Rahat emails the notice: the office sets the draw's date, time and
--      place, and Rahat emails every family in it (the notice board stays the
--      school's; the website comes with the public lists, step 17).
--   2. The record of a draw is when and where it was held, where the school
--      keeps the video, and the parents and staff present; the video stays
--      with the school.
--   3. A recorded draw is fixed. A mistake is put right by recording it again
--      with a reason; both stay on record and the newer counts. A child who
--      leaves a drawn tie leaves the others' order as it was; a child who
--      joins a tie means a new draw.
-- And by default: one draw for each lottery group and each tie; every slip is
-- drawn, so the whole order is recorded; twins (or triplets) are one slip.
--
-- WHAT IT DOES.
--   entry_draws  a draw of lots for one block of a Class's list (a lottery
--     group, or children tied on equal points in a group): when and where it
--     is held, who scheduled it, and how many families the notice reached.
--     Moved to another time or place only until a result is recorded.
--   entry_draw_results  each recorded result of a draw (write-once): when it
--     was held, where the video is kept, who was present, and for a result
--     recorded again, why. The newest counts.
--   entry_draw_slips  a result's order: each application's place in it, the
--     twins of a set at one place (write-once).
--   entry_draw_members(draw)  the applications a draw is for now, each with
--     its slip (the child, or the set of twins). For the admin and whoever
--     holds pupils.admit, who see the draws.
--   schedule_entry_draws(scheme, class, at, place)  for whoever holds
--     pupils.admit: schedules every draw the Class's list needs now, or moves
--     those not yet held; returns them. The server then emails the families.
--   note_entry_draw_notice(draw, sent, failed)  the same people: records how
--     many families the notice email reached.
--   record_entry_draw(draw, order, held_at, video, present, reason)  the same
--     people: records the order, one application per slip, from the day of
--     the draw; a draw recorded before needs a reason. Then builds the
--     Class's draft list again, so it follows the order.
--   entry_list_compute  re-poured with the same signature: a lottery or a tie
--     follows the newest result recorded for it while that result has a slip
--     for every child (or set of twins) in it now; otherwise it still goes to
--     the draw.
--   confirm_entry_twins, separate_entry_twins  re-poured with the same
--     signatures: twins already drawn cannot be confirmed or separated.
--
-- Readable by the school's admin and whoever holds pupils.admit; written only
-- through these functions. The ledger records each scheduling, each notice
-- and each result, ids and counts only.
--
-- HINTS raised here: entry_draws_not_allowed, entry_draw_none,
-- entry_draw_when, entry_draw_place, entry_draw_unknown, entry_draw_early,
-- entry_draw_order, entry_draw_video, entry_draw_reason, entry_twins_drawn
-- (and step 16's entry_list_unchecked, entry_list_published,
-- entry_list_class_unknown).
--
-- Safe for the app deployed before it: new tables and functions, and three
-- functions re-poured with their signatures; with no draw recorded, the lists
-- come out exactly as before.

set lock_timeout = '5s';

-- ─── draws ──────────────────────────────────────────────────────────────────

create table public.entry_draws (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  scheme_id uuid not null,
  class_level_id uuid not null,
  seat_group text not null check (seat_group in ('general', 'sibling', 'alumni', 'staff_child')),
  -- A lottery for a group's seats, or a tie on equal points within a group.
  kind text not null check (kind in ('lottery', 'tie')),
  points integer check (points is null or points >= 0),
  -- Held with paper slips; the on-screen draw is step 20.
  method text not null default 'physical' check (method in ('physical')),
  held_at timestamptz not null,
  place text not null check (place = btrim(place) and char_length(place) between 1 and 120),
  scheduled_by uuid references public.staff(id) on delete set null,
  scheduled_at timestamptz not null default now(),
  notice_sent integer check (notice_sent is null or notice_sent >= 0),
  notice_failed integer check (notice_failed is null or notice_failed >= 0),
  noticed_at timestamptz,
  check ((kind = 'tie') = (points is not null)),
  foreign key (scheme_id, class_level_id) references public.entry_scheme_classes(scheme_id, class_level_id) on delete cascade,
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade,
  unique (id, school_id)
);
comment on table public.entry_draws is
  'A draw of lots for one lottery group or one tie of an entry Class''s list: when and where, and the notice to its families. docs/admissions.md, step 19.';
create index entry_draws_class_idx on public.entry_draws (scheme_id, class_level_id);

create table public.entry_draw_results (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null,
  school_id uuid not null,
  held_at timestamptz not null,
  -- Where the school keeps the video, such as "Office cupboard, DVD 2027-01" or a link.
  video text not null check (video = btrim(video) and char_length(video) between 1 and 300),
  -- The parents and staff present, by name.
  present text check (present is null or (present = btrim(present) and char_length(present) between 1 and 500)),
  -- Why the draw was recorded again; the first result has none.
  reason text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 300)),
  recorded_by uuid references public.staff(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp(),
  foreign key (draw_id, school_id) references public.entry_draws(id, school_id) on delete cascade,
  unique (id, school_id)
);
comment on table public.entry_draw_results is
  'A recorded result of a draw of lots, write-once; the newest counts. docs/admissions.md, step 19.';
create index entry_draw_results_draw_idx on public.entry_draw_results (draw_id, recorded_at desc);

create table public.entry_draw_slips (
  result_id uuid not null,
  school_id uuid not null,
  application_id uuid not null,
  -- The slip's place in the order drawn; a set of twins shares one.
  position integer not null check (position >= 1),
  primary key (result_id, application_id),
  foreign key (result_id, school_id) references public.entry_draw_results(id, school_id) on delete cascade,
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade
);
comment on table public.entry_draw_slips is
  'A draw result''s order: each application''s place in it, twins at one place; write-once. docs/admissions.md, step 19.';
create index entry_draw_slips_application_idx on public.entry_draw_slips (application_id);

alter table public.entry_draws enable row level security;
alter table public.entry_draw_results enable row level security;
alter table public.entry_draw_slips enable row level security;

revoke all on public.entry_draws, public.entry_draw_results, public.entry_draw_slips from anon, authenticated, service_role;
grant select on public.entry_draws, public.entry_draw_results, public.entry_draw_slips to authenticated;

create policy entry_draws_read on public.entry_draws for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_draw_results_read on public.entry_draw_results for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy entry_draw_slips_read on public.entry_draw_slips for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── the list, following the draws ──────────────────────────────────────────

-- As in step 16 (migration 20261007120000), with one change: a lottery group
-- with more children than seats, and a block of equal points whose order
-- matters, follow the newest result recorded for them, while that result has
-- a slip for every unit in them now. The units go in the order drawn: the
-- first take the seats left (twins one over at the last), the rest wait in
-- that order.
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
  v_result uuid;
  v_drawn boolean;
  v_room integer;
  v_got integer;
  v_wait integer;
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
      -- The newest result recorded for this group's lottery, if it has a slip for every unit now.
      v_result := null;
      v_drawn := false;
      if v_children > v_seats then
        select r.id into v_result
        from public.entry_draw_results r
        join public.entry_draws d on d.id = r.draw_id
        where d.scheme_id = p_scheme_id and d.class_level_id = p_class_level_id
          and d.seat_group = v_group.kind and d.kind = 'lottery'
        order by r.recorded_at desc, r.id desc
        limit 1;
        v_drawn := v_result is not null and not exists (
          select 1 from (
            select c.unit, min(s.position) as pos
            from jsonb_to_recordset(v_kids) as c(seat_group text, unit uuid, application_id uuid)
            left join public.entry_draw_slips s on s.result_id = v_result and s.application_id = c.application_id
            where c.seat_group = v_group.kind
            group by c.unit
          ) x where x.pos is null
        );
      end if;

      v_n := 0;
      v_room := v_seats;
      v_got := 0;
      v_wait := 0;
      for v_unit in
        select c.unit, count(*) as size
        from jsonb_to_recordset(v_kids) as c(seat_group text, points integer, unit uuid, sort_name text, application_id uuid)
        left join public.entry_draw_slips s on v_drawn and s.result_id = v_result and s.application_id = c.application_id
        where c.seat_group = v_group.kind
        group by c.unit
        order by case when v_drawn then min(s.position) end, max(c.points) desc, min(c.sort_name), c.unit
      loop
        v_n := v_n + 1;
        if v_children <= v_seats then
          v_outcome := 'offered'; v_place := v_n;
        elsif v_drawn then
          -- In the order drawn: the seats first (twins one over at the last), then the waiting list.
          if v_room > 0 then
            v_got := v_got + 1;
            v_outcome := 'offered'; v_place := v_got;
            v_room := v_room - v_unit.size;
          else
            v_wait := v_wait + 1;
            v_outcome := 'waiting'; v_place := v_wait;
          end if;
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

      -- A tie whose order matters follows the newest result recorded for it,
      -- if that result has a slip for every unit in it now.
      v_result := null;
      v_drawn := false;
      if v_outcome = 'draw' then
        select r.id into v_result
        from public.entry_draw_results r
        join public.entry_draws d on d.id = r.draw_id
        where d.scheme_id = p_scheme_id and d.class_level_id = p_class_level_id
          and d.seat_group = v_group.kind and d.kind = 'tie' and d.points = v_block.points
        order by r.recorded_at desc, r.id desc
        limit 1;
        v_drawn := v_result is not null and not exists (
          select 1 from (
            select c.unit, max(c.points) as pts, min(s.position) as pos
            from jsonb_to_recordset(v_kids) as c(seat_group text, points integer, unit uuid, application_id uuid)
            left join public.entry_draw_slips s on s.result_id = v_result and s.application_id = c.application_id
            where c.seat_group = v_group.kind
            group by c.unit
          ) x where x.pts = v_block.points and x.pos is null
        );
      end if;

      v_n := 0;
      v_room := greatest(v_left, 0);
      v_got := 0;
      v_wait := 0;
      for v_unit in
        select c.unit, count(*) as size
        from jsonb_to_recordset(v_kids) as c(seat_group text, points integer, unit uuid, sort_name text, application_id uuid)
        left join public.entry_draw_slips s on v_drawn and s.result_id = v_result and s.application_id = c.application_id
        where c.seat_group = v_group.kind
        group by c.unit
        having max(c.points) = v_block.points
        order by case when v_drawn then min(s.position) end, min(c.sort_name), c.unit
      loop
        v_n := v_n + 1;
        if v_drawn then
          -- In the order drawn: the seats left first (twins one over at the last), then the waiting list.
          if v_room > 0 then
            v_got := v_got + 1;
            v_outcome := 'offered'; v_place := v_offered + v_got;
            v_room := v_room - v_unit.size;
          else
            v_wait := v_wait + 1;
            v_outcome := 'waiting'; v_place := v_waiting + v_wait;
          end if;
        else
          v_place := case
            when v_outcome = 'offered' then v_offered + v_n
            when v_outcome = 'waiting' then v_waiting + 1
            when v_left <= 0 then v_waiting + 1   -- a tie on the waiting list: its first place
            else null end;                        -- the draw decides who is offered
        end if;
        return query
          select c.application_id, c.seat_group, c.applied_group, c.points, c.breakdown, c.twin_set, v_outcome, v_place
          from jsonb_to_recordset(v_kids) as c(application_id uuid, seat_group text, applied_group text, points integer,
                                               breakdown jsonb, twin_set uuid, unit uuid)
          where c.unit = v_unit.unit;
      end loop;

      if v_drawn then
        v_offered := v_offered + v_got;
        v_waiting := v_waiting + v_wait;
      elsif v_outcome = 'offered' then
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
  'An entry Class''s list as the data stands, following the draws recorded for it: each child''s seats, points by claim, twins and outcome (offered, waiting list or the draw). For Rahat''s own functions only. docs/admissions.md, steps 16 and 19.';

-- ─── what each draw is for, now ─────────────────────────────────────────────

-- The units a block holds now: every unit of the group for a lottery; the
-- units at the tied points for a tie. Rahat's own functions only.
create or replace function public.entry_block_members(p_scheme_id uuid, p_class_level_id uuid, p_seat_group text, p_kind text, p_points integer)
returns table (application_id uuid, unit uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with kids as (
    select r.application_id, coalesce(r.twin_set, r.application_id) as unit, r.points, r.seat_group
    from public.entry_list_compute(p_scheme_id, p_class_level_id) r
  ),
  units as (
    select k.unit, max(k.points) as points from kids k where k.seat_group = p_seat_group group by k.unit
  )
  select k.application_id, k.unit
  from kids k join units u on u.unit = k.unit
  where k.seat_group = p_seat_group and (p_kind = 'lottery' or u.points = p_points);
$$;
revoke execute on function public.entry_block_members(uuid, uuid, text, text, integer) from public, anon, authenticated, service_role;
comment on function public.entry_block_members(uuid, uuid, text, text, integer) is
  'The applications a lottery group or a tie of an entry Class''s list holds now, each with its unit (the child, or its set of twins). For Rahat''s own functions only. docs/admissions.md, step 19.';

create or replace function public.entry_draw_members(p_draw_id uuid)
returns table (application_id uuid, unit uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_draw public.entry_draws;
begin
  select * into v_draw from public.entry_draws where id = p_draw_id;
  if not found or not (
    v_draw.school_id in (select public.schools_i_admin()) or v_draw.school_id in (select public.schools_i_hold('pupils.admit'))
  ) then
    raise exception 'no such draw' using errcode = 'no_data_found', hint = 'entry_draw_unknown';
  end if;
  return query
    select m.application_id, m.unit
    from public.entry_block_members(v_draw.scheme_id, v_draw.class_level_id, v_draw.seat_group, v_draw.kind, v_draw.points) m;
end;
$$;
revoke execute on function public.entry_draw_members(uuid) from public, anon;
grant execute on function public.entry_draw_members(uuid) to authenticated;
comment on function public.entry_draw_members(uuid) is
  'For the school''s admin and whoever holds pupils.admit: the applications a draw is for now, each with its slip (the child, or its set of twins). docs/admissions.md, step 19.';

-- ─── scheduling ─────────────────────────────────────────────────────────────

-- Every draw the Class's list needs now: a new one for each lottery or tie
-- with none waiting to be held, and the ones not yet held moved to the new
-- time and place. Returns the draws, for the server to email their families.
create or replace function public.schedule_entry_draws(p_scheme_id uuid, p_class_level_id uuid, p_at timestamptz, p_place text)
returns uuid[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_scheme public.entry_schemes;
  v_staff uuid;
  v_place text := btrim(coalesce(p_place, ''));
  v_block record;
  v_draw uuid;
  v_ids uuid[] := '{}';
begin
  select * into v_scheme from public.entry_schemes where id = p_scheme_id;
  if not found or not public.has_ability(v_scheme.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children schedule draws' using errcode = 'insufficient_privilege', hint = 'entry_draws_not_allowed';
  end if;
  if v_scheme.status <> 'published' or not exists (
    select 1 from public.entry_scheme_classes c where c.scheme_id = p_scheme_id and c.class_level_id = p_class_level_id
  ) then
    raise exception 'that Class has no published scheme' using errcode = 'check_violation', hint = 'entry_list_class_unknown';
  end if;
  if exists (
    select 1 from public.entry_lists l
    where l.scheme_id = p_scheme_id and l.class_level_id = p_class_level_id and l.status = 'published'
  ) then
    raise exception 'the list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;
  if exists (
    select 1 from public.admission_application_claims c
    join public.admission_applications a on a.id = c.application_id and a.school_id = c.school_id
    where a.entry_scheme_id = p_scheme_id and a.class_level_id = p_class_level_id
      and a.status not in ('declined', 'withdrawn') and c.status = 'unchecked'
  ) then
    raise exception 'claims are still to check' using errcode = 'check_violation', hint = 'entry_list_unchecked';
  end if;
  if p_at is null or p_at <= now() then
    raise exception 'a draw is scheduled for a time to come' using errcode = 'check_violation', hint = 'entry_draw_when';
  end if;
  if char_length(v_place) not between 1 and 120 then
    raise exception 'say where the draw is held' using errcode = 'check_violation', hint = 'entry_draw_place';
  end if;

  v_staff := public.my_staff_id(v_scheme.school_id);
  -- The blocks that go to the draw now: a lottery group, or a tie, by its points.
  for v_block in
    with r as (
      select * from public.entry_list_compute(p_scheme_id, p_class_level_id)
    ), u as (
      select coalesce(r.twin_set, r.application_id) as unit, max(r.points) as points from r group by 1
    )
    select distinct r.seat_group,
           case when coalesce(g.fill, c.general_fill) = 'lottery' then 'lottery' else 'tie' end as kind,
           case when coalesce(g.fill, c.general_fill) = 'lottery' then null else u.points end as points
    from r
    join u on u.unit = coalesce(r.twin_set, r.application_id)
    join public.entry_scheme_classes c on c.scheme_id = p_scheme_id and c.class_level_id = p_class_level_id
    left join public.entry_seat_groups g
      on g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id and g.kind = r.seat_group
    where r.outcome = 'draw'
  loop
    select d.id into v_draw
    from public.entry_draws d
    where d.scheme_id = p_scheme_id and d.class_level_id = p_class_level_id
      and d.seat_group = v_block.seat_group and d.kind = v_block.kind
      and d.points is not distinct from v_block.points
      and not exists (select 1 from public.entry_draw_results r where r.draw_id = d.id)
    order by d.scheduled_at desc
    limit 1
    for update;
    if found then
      update public.entry_draws
      set held_at = p_at, place = v_place, scheduled_by = v_staff, scheduled_at = now(),
          notice_sent = null, notice_failed = null, noticed_at = null
      where id = v_draw;
    else
      insert into public.entry_draws (school_id, scheme_id, class_level_id, seat_group, kind, points, held_at, place, scheduled_by)
      values (v_scheme.school_id, p_scheme_id, p_class_level_id, v_block.seat_group, v_block.kind, v_block.points, p_at, v_place, v_staff)
      returning id into v_draw;
    end if;
    v_ids := v_ids || v_draw;
  end loop;

  if cardinality(v_ids) = 0 then
    raise exception 'the list needs no draw' using errcode = 'check_violation', hint = 'entry_draw_none';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_scheme.school_id, v_staff, 'entry_scheme', p_scheme_id, 'entry_draws.scheduled',
          jsonb_build_object('class_level_id', p_class_level_id, 'draws', to_jsonb(v_ids), 'held_at', p_at));
  return v_ids;
end;
$$;
revoke execute on function public.schedule_entry_draws(uuid, uuid, timestamptz, text) from public, anon;
grant execute on function public.schedule_entry_draws(uuid, uuid, timestamptz, text) to authenticated;
comment on function public.schedule_entry_draws(uuid, uuid, timestamptz, text) is
  'For whoever holds pupils.admit: schedules every draw of lots an entry Class''s list needs now, or moves those not yet held, to one time and place; returns the draws. docs/admissions.md, step 19.';

create or replace function public.note_entry_draw_notice(p_draw_id uuid, p_sent integer, p_failed integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_draw public.entry_draws;
begin
  select * into v_draw from public.entry_draws where id = p_draw_id for update;
  if not found or not public.has_ability(v_draw.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children schedule draws' using errcode = 'insufficient_privilege', hint = 'entry_draws_not_allowed';
  end if;
  if p_sent is null or p_sent < 0 or p_failed is null or p_failed < 0 then
    raise exception 'counts are whole numbers' using errcode = 'check_violation', hint = 'entry_draw_unknown';
  end if;
  update public.entry_draws set notice_sent = p_sent, notice_failed = p_failed, noticed_at = now() where id = p_draw_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_draw.school_id, public.my_staff_id(v_draw.school_id), 'entry_draw', p_draw_id, 'entry_draw.noticed',
          jsonb_build_object('sent', p_sent, 'failed', p_failed));
end;
$$;
revoke execute on function public.note_entry_draw_notice(uuid, integer, integer) from public, anon;
grant execute on function public.note_entry_draw_notice(uuid, integer, integer) to authenticated;
comment on function public.note_entry_draw_notice(uuid, integer, integer) is
  'For whoever holds pupils.admit: records how many families a draw''s notice email reached. docs/admissions.md, step 19.';

-- ─── recording a result ─────────────────────────────────────────────────────

-- p_order: one application per slip, in the order the slips came out; a set
-- of twins is named once, by any of its applications.
create or replace function public.record_entry_draw(
  p_draw_id uuid,
  p_order uuid[],
  p_held_at timestamptz,
  p_video text,
  p_present text default null,
  p_reason text default null
) returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_draw public.entry_draws;
  v_staff uuid;
  v_video text := btrim(coalesce(p_video, ''));
  v_present text := nullif(btrim(coalesce(p_present, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_before boolean;
  v_result uuid;
  v_units integer;
  v_members jsonb;
  v_order jsonb;
begin
  select * into v_draw from public.entry_draws where id = p_draw_id for update;
  if not found or not public.has_ability(v_draw.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children record draws' using errcode = 'insufficient_privilege', hint = 'entry_draws_not_allowed';
  end if;
  if exists (
    select 1 from public.entry_lists l
    where l.scheme_id = v_draw.scheme_id and l.class_level_id = v_draw.class_level_id and l.status = 'published'
  ) then
    raise exception 'the list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;
  -- From the day of the draw, in India's time; and not held in the future.
  if (now() at time zone 'Asia/Kolkata')::date < (v_draw.held_at at time zone 'Asia/Kolkata')::date
     or p_held_at is null or p_held_at > now() + interval '10 minutes' then
    raise exception 'a draw is recorded once it has been held' using errcode = 'check_violation', hint = 'entry_draw_early';
  end if;
  if char_length(v_video) not between 1 and 300 or (v_present is not null and char_length(v_present) > 500) then
    raise exception 'say where the video is kept' using errcode = 'check_violation', hint = 'entry_draw_video';
  end if;
  v_before := exists (select 1 from public.entry_draw_results r where r.draw_id = p_draw_id);
  if v_before <> (v_reason is not null) or (v_reason is not null and char_length(v_reason) > 300) then
    raise exception 'a draw recorded again says why' using errcode = 'check_violation', hint = 'entry_draw_reason';
  end if;

  -- One slip for each unit the draw holds now, each once, nothing else.
  select coalesce(jsonb_agg(jsonb_build_object('application_id', m.application_id, 'unit', m.unit)), '[]'::jsonb)
  into v_members
  from public.entry_block_members(v_draw.scheme_id, v_draw.class_level_id, v_draw.seat_group, v_draw.kind, v_draw.points) m;
  select coalesce(jsonb_agg(jsonb_build_object('slot', o.slot, 'unit', m.unit) order by o.slot), '[]'::jsonb)
  into v_order
  from unnest(p_order) with ordinality as o(application_id, slot)
  left join jsonb_to_recordset(v_members) as m(application_id uuid, unit uuid) on m.application_id = o.application_id;
  select count(distinct m.unit) into v_units from jsonb_to_recordset(v_members) as m(application_id uuid, unit uuid);
  if v_units = 0
     or exists (select 1 from jsonb_to_recordset(v_order) as o(slot integer, unit uuid) where o.unit is null)
     or jsonb_array_length(v_order) <> v_units
     or (select count(distinct o.unit) from jsonb_to_recordset(v_order) as o(slot integer, unit uuid)) <> v_units then
    raise exception 'the order names each slip of the draw once' using errcode = 'check_violation', hint = 'entry_draw_order';
  end if;

  v_staff := public.my_staff_id(v_draw.school_id);
  insert into public.entry_draw_results (draw_id, school_id, held_at, video, present, reason, recorded_by)
  values (p_draw_id, v_draw.school_id, p_held_at, v_video, v_present, v_reason, v_staff)
  returning id into v_result;
  insert into public.entry_draw_slips (result_id, school_id, application_id, position)
  select v_result, v_draw.school_id, m.application_id, o.slot
  from jsonb_to_recordset(v_order) as o(slot integer, unit uuid)
  join jsonb_to_recordset(v_members) as m(application_id uuid, unit uuid) on m.unit = o.unit;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_draw.school_id, v_staff, 'entry_draw', p_draw_id, 'entry_draw.recorded',
          jsonb_build_object('result_id', v_result, 'again', v_before, 'slips', v_units));

  -- The Class's draft list follows the order now. If it can't be built (a
  -- claim reopened meanwhile), the result stands and the page says so.
  if exists (
    select 1 from public.entry_lists l
    where l.scheme_id = v_draw.scheme_id and l.class_level_id = v_draw.class_level_id and l.status = 'draft'
  ) then
    begin
      perform public.build_entry_list(v_draw.scheme_id, v_draw.class_level_id);
    exception when others then
      null;
    end;
  end if;
  return v_result;
end;
$$;
revoke execute on function public.record_entry_draw(uuid, uuid[], timestamptz, text, text, text) from public, anon;
grant execute on function public.record_entry_draw(uuid, uuid[], timestamptz, text, text, text) to authenticated;
comment on function public.record_entry_draw(uuid, uuid[], timestamptz, text, text, text) is
  'For whoever holds pupils.admit: records the order a draw''s slips came out in, with where the video is kept and who was present (again only with a reason), then builds the Class''s draft list again. docs/admissions.md, step 19.';

-- ─── twins, once drawn ──────────────────────────────────────────────────────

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
  -- Twins share one slip, so they are confirmed before they are drawn.
  if exists (select 1 from public.entry_draw_slips s where s.application_id = any(p_application_ids)) then
    raise exception 'these children have been drawn already' using errcode = 'check_violation', hint = 'entry_twins_drawn';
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
  'For whoever holds pupils.admit: confirms two to four entry-level applications as twins (or triplets), who then go through the lists together. docs/admissions.md, steps 16 and 19.';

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
  -- Drawn on one slip, they stay together.
  if exists (
    select 1 from public.entry_draw_slips s join public.entry_twins t on t.application_id = s.application_id
    where t.twin_set = p_twin_set
  ) then
    raise exception 'these twins have been drawn already' using errcode = 'check_violation', hint = 'entry_twins_drawn';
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
  'For whoever holds pupils.admit: undoes a set of twins the office confirmed, while their Class''s list is not published. docs/admissions.md, steps 16 and 19.';


reset lock_timeout;
