-- Second and later lists: after an entry Class's first list, the second list
-- and one later list, each on the day the school set in its scheme, fill the
-- seats that admissions did not take (an offer turned down, lapsed or
-- withdrawn) from the waiting list, by the points as they now stand.
--
-- WHY THIS EXISTS. Step 21b of the paperless admissions plan
-- (docs/admissions.md). Delhi's circular of 22 November 2025 has a "second
-- list of selected children (if any) (including Waiting list)" with the
-- points, and a "Subsequent list of admission, if any" (schedule, rows 8 and
-- 10). Until now Rahat built and published the first list only. The owner
-- decided (8 October 2026):
--   1. Only the dated lists: the second list and one later list, each on the
--      day the scheme set. A family offered a seat has until the day before
--      the next list; on the last list, until the closing day.
--   2. A child whose points a question corrected now has more points than
--      children already offered a seat: first in line. Nobody offered loses
--      a seat; the child moves up the waiting list by the corrected points
--      and takes the next seat that frees.
-- Decided before and followed here: a mistake a question finds counts from
-- the second list, and an original that doesn't match puts the child back on
-- the waiting list by the corrected points (8 October); a child who joins a
-- drawn tie means a new draw, one who leaves it leaves the others' order as
-- it was (7 October).
-- And by default: a later list holds only the children still waiting (not
-- admitted, not holding an offer): the newly offered and the waiting list
-- renumbered, as the second lists of DPS R K Puram, Tagore International and
-- GD Goenka do; it is published only once every offer on the earlier lists
-- is settled (admitted, turned down, lapsed or withdrawn); and no list is
-- built or published after the scheme's closing day (the circular's
-- "Closure of admission process").
--
-- WHAT IT DOES.
--   entry_lists.round  gains 'second' and 'later'.
--   entry_list_round_day(scheme, round)  internal: a round's day in the
--     scheme (first_list, second_list, later_list).
--   entry_list_next_round(scheme, class)  internal: the list to build next,
--     the first round the scheme has a day for that is not yet published;
--     null once all are.
--   entry_list_compute  re-poured, same signature: the NEXT list as the data
--     stands. A child admitted from, or still holding an offer on, a
--     published list keeps the seat: it comes off the group's seats and the
--     child is left out. The rest are placed as before (points, draws,
--     twins). For the first list nothing changes.
--   build_entry_list, publish_entry_list  re-poured, same signatures: build
--     and publish the next list; refused after the closing day; a later list
--     is published only once no offer on an earlier list is open.
--   schedule_entry_draws, record_entry_draw  re-poured, same signatures: a
--     draw may be scheduled and recorded while a list is left to build
--     (until now, only before the first list was published).
--   start_entry_list_notice  re-poured, same signature: from the list's own
--     day.
--   entry_offer_state  re-poured: the application's latest list that is up
--     (before any is, its first), with the round; the deadline counts from
--     that list's day.
--   admission_status, entry_public_lists  re-poured, same signatures: the
--     family's page shows the latest list that is up, with its round; the
--     public page shows the second and later lists from their days.
--
-- Safe for the deployed app: the first list is built, published and read as
-- before, and production has no entry-level applications or lists.
--
-- HINTS raised here: entry_list_none_left, entry_lists_closed,
-- entry_list_offers_open; and those of the functions re-poured.

-- ─── rounds ─────────────────────────────────────────────────────────────────

alter table public.entry_lists
  drop constraint entry_lists_round_check,
  add constraint entry_lists_round_check check (round in ('first', 'second', 'later'));
comment on column public.entry_lists.round is
  'Which list: the first, the second, or the later one, each on its day in the scheme. docs/admissions.md, steps 16 and 21b.';
comment on table public.entry_lists is
  'An entry Class''s list in a scheme, one per round (first, second, later): a draft the office rebuilds, then published and fixed. docs/admissions.md, steps 16 and 21b.';

create or replace function public.entry_list_round_day(p_scheme_id uuid, p_round text)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select s.starts_on from public.entry_scheme_steps s
  where s.scheme_id = p_scheme_id
    and s.step = case p_round when 'first' then 'first_list' when 'second' then 'second_list' when 'later' then 'later_list' end;
$$;
revoke execute on function public.entry_list_round_day(uuid, text) from public, anon, authenticated, service_role;
comment on function public.entry_list_round_day(uuid, text) is
  'The day a round''s list goes up in a scheme, or null when the scheme has none. For Rahat''s own functions only. docs/admissions.md, step 21b.';

create or replace function public.entry_list_next_round(p_scheme_id uuid, p_class_level_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  -- Rounds are published in order, so the first one not yet published is next.
  select r.round
  from unnest(array['first', 'second', 'later']) with ordinality as r(round, n)
  where public.entry_list_round_day(p_scheme_id, r.round) is not null
    and not exists (
      select 1 from public.entry_lists l
      where l.scheme_id = p_scheme_id and l.class_level_id = p_class_level_id and l.round = r.round and l.status = 'published'
    )
  order by r.n
  limit 1;
$$;
revoke execute on function public.entry_list_next_round(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.entry_list_next_round(uuid, uuid) is
  'The entry Class''s list to build next: the first round its scheme has a day for that is not yet published; null once every one is. For Rahat''s own functions only. docs/admissions.md, step 21b.';

-- ─── an application's offer, re-poured ──────────────────────────────────────

create or replace function public.entry_offer_state(p_application_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with app as (
    select a.id, a.status, a.entry_scheme_id, a.class_level_id
    from public.admission_applications a where a.id = p_application_id
  ), today as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ), lists as (
    select l.id, l.round, l.scheme_id, en.outcome, en.place, en.seat_group,
           public.entry_list_round_day(l.scheme_id, l.round) as day,
           array_position(array['first', 'second', 'later'], l.round) as n,
           l.status = 'published' and public.entry_list_round_day(l.scheme_id, l.round) <= (select d from today) as up
    from app
    join public.entry_lists l on l.scheme_id = app.entry_scheme_id and l.class_level_id = app.class_level_id
    join public.entry_list_entries en on en.list_id = l.id and en.application_id = app.id
  ), chosen as (
    -- The latest list that is up; before any is, the first.
    select x.* from lists x
    order by x.up desc, case when x.up then -x.n else x.n end
    limit 1
  )
  select jsonb_build_object(
    'list_id', c.id,
    'round', c.round,
    'up', c.up,
    'outcome', c.outcome,
    'place', c.place,
    'seat_group', c.seat_group,
    -- The day before the next list; after the last list, the closing day.
    'deadline', coalesce((
      select min(s.starts_on) - 1 from public.entry_scheme_steps s
      where s.scheme_id = c.scheme_id and s.step in ('second_list', 'later_list') and s.starts_on > c.day
    ), (select s.starts_on from public.entry_scheme_steps s where s.scheme_id = c.scheme_id and s.step = 'closing')),
    'ended', e.reason,
    'ended_at', e.ended_at,
    'claim_kind', e.claim_kind,
    'open', c.up and c.outcome = 'offered' and e.id is null and a.status not in ('accepted', 'declined', 'withdrawn')
  )
  from chosen c
  cross join app a
  left join public.entry_offer_ends e on e.list_id = c.id and e.application_id = a.id;
$$;
revoke execute on function public.entry_offer_state(uuid) from public, anon, authenticated, service_role;
comment on function public.entry_offer_state(uuid) is
  'An entry-level application''s place on its latest list that is up (before any is, its first), the round, its deadline and whether its offer is open. For Rahat''s own functions only. docs/admissions.md, steps 21a and 21b.';

-- ─── the next list ──────────────────────────────────────────────────────────

-- As in step 19 (migration 20261007140000), for the next list to build: the
-- first, then the second, then the later one. Children admitted from, or
-- still holding an offer on, a published list keep their seats: those come
-- off their group's seats, and the children are left out. Everyone else is
-- placed as before, by the points as they stand now, so a claim put right
-- after a question counts here, and the draws recorded still order a tie or
-- a lottery while they have a slip for every unit in it.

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
  v_round text;
  -- Children admitted from, or still holding an offer on, a published list,
  -- each with the seats they hold.
  v_held jsonb;
begin
  select * into v_class from public.entry_scheme_classes c
  where c.scheme_id = p_scheme_id and c.class_level_id = p_class_level_id;
  if not found then
    return;
  end if;
  v_open := v_class.seats - ceil(v_class.seats / 4.0)::integer;

  -- The next list (step 21b); none once every dated list is published.
  v_round := public.entry_list_next_round(p_scheme_id, p_class_level_id);
  if v_round is null then
    return;
  end if;
  -- An offer stands until the child is admitted, it ends, or the application
  -- is declined or withdrawn; nobody offered loses the seat (the owner, 8
  -- October 2026). For the first list there are none.
  select coalesce(jsonb_agg(jsonb_build_object('application_id', en.application_id, 'seat_group', en.seat_group)), '[]'::jsonb)
  into v_held
  from public.entry_lists l
  join public.entry_list_entries en on en.list_id = l.id
  join public.admission_applications a on a.id = en.application_id and a.school_id = en.school_id
  where l.scheme_id = p_scheme_id and l.class_level_id = p_class_level_id and l.status = 'published'
    and en.outcome = 'offered' and a.status not in ('declined', 'withdrawn')
    and not exists (select 1 from public.entry_offer_ends e where e.list_id = l.id and e.application_id = en.application_id);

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
      and a.status not in ('declined', 'withdrawn', 'accepted')
      and not exists (select 1 from jsonb_to_recordset(v_held) as h(application_id uuid) where h.application_id = a.id)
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

  -- The groups, the general seats last, each with its seats now: less the
  -- seats children already hold.
  for v_group in
    select g.kind, g.fill,
           (g.seats - (select count(*) from jsonb_to_recordset(v_held) as h(seat_group text) where h.seat_group = g.kind))::integer as seats,
           1 as turn
    from public.entry_seat_groups g
    where g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id and g.kind <> 'management'
    union all
    select 'general', v_class.general_fill,
           v_open
             - coalesce((select sum(g.seats) from public.entry_seat_groups g
                         where g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id), 0)::integer
             -- The seats a group leaves empty pass to the general seats.
             + coalesce((select sum(greatest(g.seats
                           - (select count(*) from jsonb_to_recordset(v_held) as h(seat_group text) where h.seat_group = g.kind)
                           - (select count(*) from jsonb_to_recordset(v_kids) as c(seat_group text) where c.seat_group = g.kind), 0))
                         from public.entry_seat_groups g
                         where g.scheme_id = p_scheme_id and g.class_level_id = p_class_level_id
                           and g.kind <> 'management'), 0)::integer
             - (select count(*) from jsonb_to_recordset(v_held) as h(seat_group text) where h.seat_group = 'general')::integer,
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
  'An entry Class''s next list as the data stands, following the draws recorded for it, with the seats children admitted or still holding an offer keep taken off: each child''s seats, points by claim, twins and outcome (offered, waiting list or the draw). For Rahat''s own functions only. docs/admissions.md, steps 16, 19 and 21b.';

-- ─── building and publishing the next list ──────────────────────────────────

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
  v_round text;
  v_closing date;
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
  -- The next list: the first, then the second, then the later one (step 21b).
  v_round := public.entry_list_next_round(p_scheme_id, p_class_level_id);
  if v_round is null then
    raise exception 'every list of the scheme is published' using errcode = 'check_violation', hint = 'entry_list_none_left';
  end if;
  select s.starts_on into v_closing from public.entry_scheme_steps s where s.scheme_id = p_scheme_id and s.step = 'closing';
  if v_closing is not null and (now() at time zone 'Asia/Kolkata')::date > v_closing then
    raise exception 'admissions closed on the scheme''s closing day' using errcode = 'check_violation', hint = 'entry_lists_closed';
  end if;

  select * into v_list from public.entry_lists
  where scheme_id = p_scheme_id and class_level_id = p_class_level_id and round = v_round
  for update;
  if found and v_list.status = 'published' then
    raise exception 'this list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;

  -- Every claim of the Class's applications is settled first.
  select count(*) into v_unchecked
  from public.admission_application_claims c
  join public.admission_applications a on a.id = c.application_id and a.school_id = c.school_id
  where a.entry_scheme_id = p_scheme_id and a.class_level_id = p_class_level_id
    and a.status not in ('declined', 'withdrawn', 'accepted') and c.status = 'unchecked';
  if v_unchecked > 0 then
    raise exception '% claims are still to check', v_unchecked using errcode = 'check_violation', hint = 'entry_list_unchecked';
  end if;

  v_staff := public.my_staff_id(v_scheme.school_id);
  if v_list.id is null then
    insert into public.entry_lists (school_id, scheme_id, class_level_id, round, built_by)
    values (v_scheme.school_id, p_scheme_id, p_class_level_id, v_round, v_staff)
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
          v_counts || jsonb_build_object('class_level_id', p_class_level_id, 'round', v_round));
  return v_list.id;
end;
$$;
revoke execute on function public.build_entry_list(uuid, uuid) from public, anon;
grant execute on function public.build_entry_list(uuid, uuid) to authenticated;
comment on function public.build_entry_list(uuid, uuid) is
  'For whoever holds pupils.admit: (re)builds an entry Class''s draft next list (first, second, then later) from the checked points and groups, refusing while a claim is unchecked, once every list is published, or after the closing day. docs/admissions.md, steps 16 and 21b.';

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
  v_closing date;
begin
  select * into v_list from public.entry_lists where id = p_list_id for update;
  if not found or not public.has_ability(v_list.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children publish the lists' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if v_list.status = 'published' then
    raise exception 'this list is already published' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;
  -- Only the next list (step 21b).
  if v_list.round is distinct from public.entry_list_next_round(v_list.scheme_id, v_list.class_level_id) then
    raise exception 'the list was built again since it was read' using errcode = 'check_violation', hint = 'entry_list_changed';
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
  select s.starts_on into v_closing from public.entry_scheme_steps s where s.scheme_id = v_list.scheme_id and s.step = 'closing';
  if v_closing is not null and (now() at time zone 'Asia/Kolkata')::date > v_closing then
    raise exception 'admissions closed on the scheme''s closing day' using errcode = 'check_violation', hint = 'entry_lists_closed';
  end if;

  -- A later list takes the seats the earlier ones freed: every offer on them
  -- is settled first (admitted, turned down, lapsed or withdrawn).
  if v_list.round <> 'first' and exists (
    select 1 from public.entry_lists l
    join public.entry_list_entries en on en.list_id = l.id
    join public.admission_applications a on a.id = en.application_id and a.school_id = en.school_id
    where l.scheme_id = v_list.scheme_id and l.class_level_id = v_list.class_level_id and l.status = 'published'
      and en.outcome = 'offered' and a.status not in ('accepted', 'declined', 'withdrawn')
      and not exists (select 1 from public.entry_offer_ends e where e.list_id = l.id and e.application_id = en.application_id)
  ) then
    raise exception 'offers on the earlier lists are still open' using errcode = 'check_violation', hint = 'entry_list_offers_open';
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
      and a.status not in ('declined', 'withdrawn', 'accepted') and c.status = 'unchecked'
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
          jsonb_build_object('class_level_id', v_list.class_level_id, 'round', v_list.round));
end;
$$;
revoke execute on function public.publish_entry_list(uuid, timestamptz) from public, anon;
grant execute on function public.publish_entry_list(uuid, timestamptz) to authenticated;
comment on function public.publish_entry_list(uuid, timestamptz) is
  'For whoever holds pupils.admit: publishes and fixes an entry Class''s next list, only from the draft the page showed, after forms close and before the closing day, with no draw left to hold, still matching the data, and for a later list with every earlier offer settled. docs/admissions.md, steps 16 and 21b.';

-- ─── draws for the next list ────────────────────────────────────────────────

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
  -- While a list is left to build (step 21b).
  if public.entry_list_next_round(p_scheme_id, p_class_level_id) is null then
    raise exception 'the list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;
  if exists (
    select 1 from public.admission_application_claims c
    join public.admission_applications a on a.id = c.application_id and a.school_id = c.school_id
    where a.entry_scheme_id = p_scheme_id and a.class_level_id = p_class_level_id
      and a.status not in ('declined', 'withdrawn', 'accepted') and c.status = 'unchecked'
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
  'For whoever holds pupils.admit: schedules every draw of lots an entry Class''s next list needs now, or moves those not yet held, to one time and place; returns the draws. docs/admissions.md, steps 19 and 21b.';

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
  -- While a list is left to build (step 21b).
  if public.entry_list_next_round(v_draw.scheme_id, v_draw.class_level_id) is null then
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
  'For whoever holds pupils.admit: records the order a draw''s slips came out in, with where the video is kept and who was present (again only with a reason), then builds the Class''s draft next list again. docs/admissions.md, steps 19 and 21b.';

-- ─── the families' email, from the list's own day ───────────────────────────

create or replace function public.start_entry_list_notice(p_list_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.entry_lists;
  v_day date;
begin
  select * into v_list from public.entry_lists where id = p_list_id for update;
  if not found or not public.has_ability(v_list.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children email the families' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if v_list.status <> 'published' then
    raise exception 'the list is not published' using errcode = 'check_violation', hint = 'entry_list_not_published';
  end if;
  -- The list's own day: the first, second or later list's (step 21b).
  v_day := public.entry_list_round_day(v_list.scheme_id, v_list.round);
  if v_day is null or (now() at time zone 'Asia/Kolkata')::date < v_day then
    raise exception 'the list is not up until its day' using errcode = 'check_violation', hint = 'entry_list_not_public';
  end if;
  -- Once only; a start that never finished (the server stopped mid-way) can be taken again.
  if v_list.noticed_at is not null
     or (v_list.notice_started_at is not null and v_list.notice_started_at > now() - interval '15 minutes') then
    return false;
  end if;
  update public.entry_lists set notice_started_at = now() where id = p_list_id;
  return true;
end;
$$;
revoke execute on function public.start_entry_list_notice(uuid) from public, anon;
grant execute on function public.start_entry_list_notice(uuid) to authenticated;
comment on function public.start_entry_list_notice(uuid) is
  'For whoever holds pupils.admit: claims the email to each family of a published list once its day has come; false when it has gone or is going. docs/admissions.md, steps 17 and 21b.';

-- ─── the family's page and the public lists, re-poured ──────────────────────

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
      -- The child's latest list that is up (published, and its day has come):
      -- the first, second or later one (step 21b).
      'list', (
        select jsonb_build_object('round', l.round, 'seat_group', en.seat_group, 'outcome', en.outcome, 'place', en.place, 'points', en.points)
        from public.entry_lists l
        join public.entry_list_entries en on en.list_id = l.id and en.application_id = app.id
        where l.scheme_id = app.entry_scheme_id and l.class_level_id = app.class_level_id
          and l.status = 'published'
          and public.entry_list_round_day(l.scheme_id, l.round) <= (select d from today)
        order by array_position(array['first', 'second', 'later'], l.round) desc
        limit 1
      ),
      -- The offer on that list, its deadline and how it ended (steps 21a and 21b).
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
  'Rahat''s server only: an application as its family may see it, with its reference and private code (as a hash), or null. docs/admissions.md, steps 18, 21a and 21b.';

create or replace function public.entry_public_lists(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sch as (
    select s.id, s.name, s.slug from public.schools s where s.slug = p_slug
  ), today as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ), schemes as (
    select e.id, e.school_id, s.name as session_name, s.starts_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'forms_close') as forms_close,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'applicants_uploaded') as applicants_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'points_uploaded') as points_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'first_list') as first_list_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'second_list') as second_list_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'later_list') as later_list_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'first_queries') as queries_from,
           (select st.ends_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'first_queries') as queries_until,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'closing') as closing
    from public.entry_schemes e
    join sch on sch.id = e.school_id
    join public.academic_sessions s on s.id = e.session_id and s.school_id = e.school_id
    where e.status = 'published' and s.archived_at is null
  )
  select case when not exists (select 1 from sch) then null else jsonb_build_object(
    'school', (select jsonb_build_object('name', sch.name, 'slug', sch.slug) from sch),
    -- The school's own words for Class and Section (lib/terms.ts).
    'settings', coalesce((
      select jsonb_agg(jsonb_build_object('key', ss.key, 'value', ss.value))
      from public.school_settings ss join sch on sch.id = ss.school_id
      where ss.key in ('term_for_class', 'term_for_section')
    ), '[]'::jsonb),
    'today', (select d from today),
    'schemes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'session', x.session_name,
               'forms_close', x.forms_close,
               'applicants_on', x.applicants_on,
               'points_on', x.points_on,
               'first_list_on', x.first_list_on,
               'second_list_on', x.second_list_on,
               'later_list_on', x.later_list_on,
               'queries_from', x.queries_from,
               'queries_until', x.queries_until,
               'closing', x.closing,
               'criteria', coalesce((
                 select jsonb_agg(c.kind order by c.sort_order) from public.entry_criteria c where c.scheme_id = x.id
               ), '[]'::jsonb),
               'classes', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', k.class_level_id,
                          'name', cl.name,
                          'seats', k.seats,
                          'general_fill', k.general_fill,
                          'groups', coalesce((
                            select jsonb_agg(jsonb_build_object('kind', g.kind, 'seats', g.seats, 'fill', g.fill)
                                             order by array_position(array['sibling', 'alumni', 'staff_child', 'management'], g.kind))
                            from public.entry_seat_groups g
                            where g.scheme_id = x.id and g.class_level_id = k.class_level_id
                          ), '[]'::jsonb),
                          -- Up today: the first list once published and its day has come;
                          -- otherwise the points, or the children who applied, from their days.
                          'stage', case
                            when x.first_list_on <= (select d from today) and l.status = 'published' then 'list'
                            when x.points_on <= (select d from today) then 'points'
                            when x.applicants_on <= (select d from today) then 'applicants'
                            else 'none' end,
                          -- The second and later lists, each from its own day once published (step 21b).
                          'later', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'round', l2.round,
                                     'on', public.entry_list_round_day(x.id, l2.round),
                                     'published_at', l2.published_at,
                                     'children', coalesce((
                                     select jsonb_agg(jsonb_build_object(
                                              'reference', a2.reference, 'first_name', a2.first_name, 'last_name', a2.last_name,
                                              'seat_group', en2.seat_group, 'applied_group', en2.applied_group,
                                              'points', en2.points,
                                              -- Each criterion's points as the list was built; a refused claim is 0.
                                              'breakdown', coalesce((
                                                select jsonb_agg(jsonb_build_object('kind', b.v->>'kind', 'points', (b.v->>'points')::integer) order by b.n)
                                                from jsonb_array_elements(en2.breakdown) with ordinality as b(v, n)
                                              ), '[]'::jsonb),
                                              'twin_set', en2.twin_set, 'outcome', en2.outcome, 'place', en2.place)
                                            order by a2.reference)
                                     from public.entry_list_entries en2
                                     join public.admission_applications a2 on a2.id = en2.application_id and a2.school_id = en2.school_id
                                     where en2.list_id = l2.id
                                     ), '[]'::jsonb))
                                   order by array_position(array['first', 'second', 'later'], l2.round))
                            from public.entry_lists l2
                            where l2.scheme_id = x.id and l2.class_level_id = k.class_level_id and l2.round <> 'first'
                              and l2.status = 'published'
                              and public.entry_list_round_day(x.id, l2.round) <= (select d from today)
                          ), '[]'::jsonb),
                          'list_due', x.first_list_on <= (select d from today) and l.status is distinct from 'published',
                          'published_at', case when x.first_list_on <= (select d from today) and l.status = 'published' then l.published_at end,
                          'children', case
                            when x.first_list_on <= (select d from today) and l.status = 'published' then coalesce((
                              select jsonb_agg(jsonb_build_object(
                                       'reference', a.reference, 'first_name', a.first_name, 'last_name', a.last_name,
                                       'seat_group', en.seat_group, 'applied_group', en.applied_group,
                                       'points', en.points,
                                       -- Each criterion's points as the list was built; a refused claim is 0.
                                       'breakdown', coalesce((
                                         select jsonb_agg(jsonb_build_object('kind', b.v->>'kind', 'points', (b.v->>'points')::integer) order by b.n)
                                         from jsonb_array_elements(en.breakdown) with ordinality as b(v, n)
                                       ), '[]'::jsonb),
                                       'twin_set', en.twin_set, 'outcome', en.outcome, 'place', en.place)
                                     order by a.reference)
                              from public.entry_list_entries en
                              join public.admission_applications a on a.id = en.application_id and a.school_id = en.school_id
                              where en.list_id = l.id
                            ), '[]'::jsonb)
                            when x.applicants_on <= (select d from today) or x.points_on <= (select d from today) then coalesce((
                              select jsonb_agg(jsonb_build_object(
                                       'reference', a.reference, 'first_name', a.first_name, 'last_name', a.last_name,
                                       'applied_group', a.entry_group)
                                     || case when x.points_on <= (select d from today) then jsonb_build_object(
                                          'points', coalesce((
                                            select sum(case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end)
                                            from public.admission_application_claims c
                                            left join public.entry_criterion_options o on o.id = c.option_id
                                            left join public.entry_criterion_options po on po.id = c.placed_option_id
                                            where c.application_id = a.id
                                          ), 0),
                                          'breakdown', coalesce((
                                            select jsonb_agg(jsonb_build_object(
                                                     'kind', c.kind,
                                                     'points', case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end,
                                                     'checking', c.status = 'unchecked')
                                                   order by coalesce(cr.sort_order, 999), c.kind)
                                            from public.admission_application_claims c
                                            left join public.entry_criteria cr on cr.scheme_id = c.scheme_id and cr.kind = c.kind
                                            left join public.entry_criterion_options o on o.id = c.option_id
                                            left join public.entry_criterion_options po on po.id = c.placed_option_id
                                            where c.application_id = a.id
                                          ), '[]'::jsonb))
                                        else '{}'::jsonb end
                                     order by lower(a.first_name || ' ' || coalesce(a.last_name, '')), a.reference)
                              from public.admission_applications a
                              where a.entry_scheme_id = x.id and a.class_level_id = k.class_level_id
                                and a.status not in ('declined', 'withdrawn')
                            ), '[]'::jsonb)
                            else '[]'::jsonb end
                        ) order by cl.sort_order, cl.name)
                 from public.entry_scheme_classes k
                 join public.class_levels cl on cl.id = k.class_level_id
                 left join public.entry_lists l on l.scheme_id = x.id and l.class_level_id = k.class_level_id and l.round = 'first'
                 where k.scheme_id = x.id
               ), '[]'::jsonb),
               -- Draws not held yet, from their scheduling until their day ends.
               'draws', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'class', cl.name, 'seat_group', dr.seat_group, 'kind', dr.kind, 'points', dr.points,
                          'held_at', dr.held_at, 'place', dr.place)
                        order by dr.held_at, cl.sort_order, dr.seat_group)
                 from public.entry_draws dr
                 join public.class_levels cl on cl.id = dr.class_level_id
                 where dr.scheme_id = x.id
                   and not exists (select 1 from public.entry_draw_results r where r.draw_id = dr.id)
                   and (dr.held_at at time zone 'Asia/Kolkata')::date >= (select d from today)
               ), '[]'::jsonb)
             ) order by x.starts_on)
      from schemes x
      where x.closing >= (select d from today)
    ), '[]'::jsonb)
  ) end;
$$;
revoke execute on function public.entry_public_lists(text) from public, anon, authenticated;
grant execute on function public.entry_public_lists(text) to service_role;
comment on function public.entry_public_lists(text) is
  'For Rahat''s server only: a school''s entry-level lists as they are up today in India (the children who applied, their points, the first list) and its draws not held yet, each from its own day. docs/admissions.md, steps 17 and 21b.';
