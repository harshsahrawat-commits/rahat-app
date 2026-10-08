-- The draw of lots held on screen: for an entry Class's lottery or tie, the
-- parents present make a number in the hall, the office types it, and Rahat
-- puts the children in order from it, in a way anyone can repeat.
--
-- WHY THIS EXISTS. Step 20 of the paperless admissions plan
-- (docs/admissions.md). Delhi's circular of 22 November 2025 has the draw
-- held "either computerized or through slips", "in presence of parents" and
-- filmed (paragraph 16); step 19 built the slips. The owner decided (8
-- October 2026):
--   1. The luck comes from the parents: in the hall they make a number, for
--      example by picking numbered tokens from a box as the judges of DDA's
--      housing draws do, and Rahat orders the children from it. Nobody, the
--      school included, can know the order before the number is made, and
--      anyone can repeat the order from that number on the school's public
--      page.
--   2. Parents watch in the hall, on a projector or a screen, and the draw
--      is filmed; the order and its number go up on the public page right
--      after (not live online).
-- And by default: the office chooses slips or the screen when it schedules
-- the draws, so the families' notice says how the draw is held; the number
-- has six to twelve digits; the order is saved the moment it is drawn, so a
-- draw is never quietly run again (drawing again needs a reason, as with
-- slips, and every result stays on the public page).
--
-- HOW THE ORDER IS MADE (the public page says the same, and repeats it in the
-- visitor's browser). Each slip is a child, or a set of twins, known by its
-- reference number (for twins, the smaller one, compared character by
-- character). For each slip Rahat takes the SHA-256 of the text
-- "<number>:<reference>", such as "470291:ADM-7F3A-91C2", written in
-- hexadecimal, and puts the slips in order of those, smallest first.
--
-- WHAT IT DOES.
--   entry_draws.method  gains 'on_screen'.
--   entry_draw_results.seed  the number a draw on screen was drawn with;
--     null for slips.
--   schedule_entry_draws(scheme, class, at, place, method)  new, for
--     whoever holds pupils.admit: as the four-argument one, choosing slips
--     ('physical') or the screen ('on_screen') for the draws it schedules or
--     moves. The four-argument one stays, for slips.
--   draw_entry_on_screen(draw, number, video, present, reason)  new, the
--     same people: from the draw's day, draws a draw held on screen now with
--     the parents' number, records the result and its order, and builds the
--     Class's draft list again.
--   record_entry_draw  re-poured, same signature: a draw held on screen is
--     not recorded from slips.
--   entry_public_lists  re-poured, same signature: each draw not held yet
--     says how it is held, and each draw held on screen is shown with its
--     number and order, every result, for the public check.
--
-- Safe for the deployed app: the column and the values are new, the
-- four-argument scheduling still schedules slips, and the public function
-- only gains keys.
--
-- HINTS raised here: entry_draw_method, entry_draw_number; and those of the
-- functions re-poured.

-- ─── slips or the screen ────────────────────────────────────────────────────

alter table public.entry_draws
  drop constraint entry_draws_method_check,
  add constraint entry_draws_method_check check (method in ('physical', 'on_screen'));
comment on column public.entry_draws.method is
  'How the draw is held: with paper slips (''physical'', step 19) or on screen from a number the parents make (''on_screen'', step 20). docs/admissions.md.';

alter table public.entry_draw_results
  add column seed text check (seed is null or seed ~ '^[0-9]{6,12}$');
comment on column public.entry_draw_results.seed is
  'The number a draw held on screen was drawn with, which anyone can repeat the order from; null for paper slips. docs/admissions.md, step 20.';

-- ─── scheduling, with slips or the screen ───────────────────────────────────

create or replace function public.schedule_entry_draws(p_scheme_id uuid, p_class_level_id uuid, p_at timestamptz, p_place text, p_method text)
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
  -- With paper slips, or on screen from a number the parents make (step 20).
  if p_method is null or p_method not in ('physical', 'on_screen') then
    raise exception 'a draw is held with slips or on screen' using errcode = 'check_violation', hint = 'entry_draw_method';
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
      set held_at = p_at, place = v_place, method = p_method, scheduled_by = v_staff, scheduled_at = now(),
          notice_sent = null, notice_failed = null, noticed_at = null
      where id = v_draw;
    else
      insert into public.entry_draws (school_id, scheme_id, class_level_id, seat_group, kind, points, held_at, place, method, scheduled_by)
      values (v_scheme.school_id, p_scheme_id, p_class_level_id, v_block.seat_group, v_block.kind, v_block.points, p_at, v_place, p_method, v_staff)
      returning id into v_draw;
    end if;
    v_ids := v_ids || v_draw;
  end loop;

  if cardinality(v_ids) = 0 then
    raise exception 'the list needs no draw' using errcode = 'check_violation', hint = 'entry_draw_none';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_scheme.school_id, v_staff, 'entry_scheme', p_scheme_id, 'entry_draws.scheduled',
          jsonb_build_object('class_level_id', p_class_level_id, 'draws', to_jsonb(v_ids), 'held_at', p_at, 'method', p_method));
  return v_ids;
end;
$$;
revoke execute on function public.schedule_entry_draws(uuid, uuid, timestamptz, text, text) from public, anon;
grant execute on function public.schedule_entry_draws(uuid, uuid, timestamptz, text, text) to authenticated;
comment on function public.schedule_entry_draws(uuid, uuid, timestamptz, text, text) is
  'For whoever holds pupils.admit: schedules every draw of lots an entry Class''s next list needs now, or moves those not yet held, to one time and place, held with paper slips (''physical'') or on screen (''on_screen''); returns the draws. docs/admissions.md, steps 19, 20 and 21b.';

-- The four-argument scheduling, as before: with paper slips.
create or replace function public.schedule_entry_draws(p_scheme_id uuid, p_class_level_id uuid, p_at timestamptz, p_place text)
returns uuid[]
language sql
volatile
security definer
set search_path = ''
as $$
  select public.schedule_entry_draws(p_scheme_id, p_class_level_id, p_at, p_place, 'physical');
$$;
revoke execute on function public.schedule_entry_draws(uuid, uuid, timestamptz, text) from public, anon;
grant execute on function public.schedule_entry_draws(uuid, uuid, timestamptz, text) to authenticated;
comment on function public.schedule_entry_draws(uuid, uuid, timestamptz, text) is
  'For whoever holds pupils.admit: as the five-argument one, with paper slips. docs/admissions.md, steps 19 and 20.';

-- ─── slips are recorded only for a draw held with slips ─────────────────────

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
  -- A draw held on screen is drawn there, never typed in from slips (step 20).
  if v_draw.method <> 'physical' then
    raise exception 'this draw is held on screen' using errcode = 'check_violation', hint = 'entry_draw_method';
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
  'For whoever holds pupils.admit: records the order a draw''s paper slips came out in, with where the video is kept and who was present (again only with a reason), then builds the Class''s draft next list again; not for a draw held on screen. docs/admissions.md, steps 19, 20 and 21b.';

-- ─── drawing on screen ──────────────────────────────────────────────────────

create or replace function public.draw_entry_on_screen(
  p_draw_id uuid,
  p_number text,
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
  v_number text := btrim(coalesce(p_number, ''));
  v_video text := btrim(coalesce(p_video, ''));
  v_present text := nullif(btrim(coalesce(p_present, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_before boolean;
  v_result uuid;
  v_units integer;
  -- Each application in the draw now, with its slip (the child, or the set of
  -- twins) and the slip's reference: for twins, the smaller one.
  v_slips jsonb;
begin
  select * into v_draw from public.entry_draws where id = p_draw_id for update;
  if not found or not public.has_ability(v_draw.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children hold draws' using errcode = 'insufficient_privilege', hint = 'entry_draws_not_allowed';
  end if;
  if v_draw.method <> 'on_screen' then
    raise exception 'this draw is held with paper slips' using errcode = 'check_violation', hint = 'entry_draw_method';
  end if;
  -- While a list is left to build (step 21b).
  if public.entry_list_next_round(v_draw.scheme_id, v_draw.class_level_id) is null then
    raise exception 'the list is published and fixed' using errcode = 'check_violation', hint = 'entry_list_published';
  end if;
  -- From the day of the draw, in India's time.
  if (now() at time zone 'Asia/Kolkata')::date < (v_draw.held_at at time zone 'Asia/Kolkata')::date then
    raise exception 'a draw is held on its day' using errcode = 'check_violation', hint = 'entry_draw_early';
  end if;
  if v_number !~ '^[0-9]{6,12}$' then
    raise exception 'the number has six to twelve digits' using errcode = 'check_violation', hint = 'entry_draw_number';
  end if;
  if char_length(v_video) not between 1 and 300 or (v_present is not null and char_length(v_present) > 500) then
    raise exception 'say where the video is kept' using errcode = 'check_violation', hint = 'entry_draw_video';
  end if;
  v_before := exists (select 1 from public.entry_draw_results r where r.draw_id = p_draw_id);
  if v_before <> (v_reason is not null) or (v_reason is not null and char_length(v_reason) > 300) then
    raise exception 'a draw drawn again says why' using errcode = 'check_violation', hint = 'entry_draw_reason';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('application_id', x.application_id, 'unit', x.unit, 'key', x.key)), '[]'::jsonb)
  into v_slips
  from (
    select m.application_id, m.unit, min(a.reference collate "C") over (partition by m.unit) as key
    from public.entry_block_members(v_draw.scheme_id, v_draw.class_level_id, v_draw.seat_group, v_draw.kind, v_draw.points) m
    join public.admission_applications a on a.id = m.application_id
  ) x;
  select count(distinct s.unit) into v_units from jsonb_to_recordset(v_slips) as s(unit uuid);
  if v_units = 0 then
    raise exception 'the draw holds no children now' using errcode = 'check_violation', hint = 'entry_draw_order';
  end if;

  v_staff := public.my_staff_id(v_draw.school_id);
  insert into public.entry_draw_results (draw_id, school_id, held_at, video, present, reason, recorded_by, seed)
  values (p_draw_id, v_draw.school_id, now(), v_video, v_present, v_reason, v_staff, v_number)
  returning id into v_result;
  -- In order of SHA-256("<number>:<reference>"), smallest first; twins share a place.
  insert into public.entry_draw_slips (result_id, school_id, application_id, position)
  select v_result, v_draw.school_id, s.application_id, o.position
  from jsonb_to_recordset(v_slips) as s(application_id uuid, unit uuid, key text)
  join (
    select u.unit,
           row_number() over (order by encode(sha256(convert_to(v_number || ':' || u.key, 'UTF8')), 'hex') collate "C", u.key collate "C")::integer as position
    from (select distinct s2.unit, s2.key from jsonb_to_recordset(v_slips) as s2(unit uuid, key text)) u
  ) o on o.unit = s.unit;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_draw.school_id, v_staff, 'entry_draw', p_draw_id, 'entry_draw.recorded',
          jsonb_build_object('result_id', v_result, 'again', v_before, 'slips', v_units, 'on_screen', true));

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
revoke execute on function public.draw_entry_on_screen(uuid, text, text, text, text) from public, anon;
grant execute on function public.draw_entry_on_screen(uuid, text, text, text, text) to authenticated;
comment on function public.draw_entry_on_screen(uuid, text, text, text, text) is
  'For whoever holds pupils.admit: from its day, draws a draw held on screen with the number the parents made (six to twelve digits), ordering its slips by SHA-256 of "<number>:<reference>", records where the video is kept and who was present (again only with a reason), then builds the Class''s draft list again. docs/admissions.md, step 20.';

-- ─── the public lists, re-poured ────────────────────────────────────────────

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
                          'held_at', dr.held_at, 'place', dr.place, 'method', dr.method)
                        order by dr.held_at, cl.sort_order, dr.seat_group)
                 from public.entry_draws dr
                 join public.class_levels cl on cl.id = dr.class_level_id
                 where dr.scheme_id = x.id
                   and not exists (select 1 from public.entry_draw_results r where r.draw_id = dr.id)
                   and (dr.held_at at time zone 'Asia/Kolkata')::date >= (select d from today)
               ), '[]'::jsonb),
               -- Draws held on screen, each result newest first with its number and order,
               -- for anyone to repeat (step 20).
               'held', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'class', cl.name, 'seat_group', dr.seat_group, 'kind', dr.kind, 'points', dr.points,
                          'results', (
                            select jsonb_agg(jsonb_build_object(
                                     'held_at', r.held_at, 'seed', r.seed, 'reason', r.reason,
                                     'order', (
                                       select jsonb_agg(jsonb_build_object('position', p.position, 'children', p.children) order by p.position)
                                       from (
                                         select s.position,
                                                jsonb_agg(jsonb_build_object('reference', a.reference, 'first_name', a.first_name, 'last_name', a.last_name)
                                                          order by a.reference collate "C") as children
                                         from public.entry_draw_slips s
                                         join public.admission_applications a on a.id = s.application_id and a.school_id = s.school_id
                                         where s.result_id = r.id
                                         group by s.position
                                       ) p
                                     ))
                                   order by r.recorded_at desc)
                            from public.entry_draw_results r where r.draw_id = dr.id
                          ))
                        order by (select max(r.recorded_at) from public.entry_draw_results r where r.draw_id = dr.id) desc, cl.sort_order, dr.seat_group)
                 from public.entry_draws dr
                 join public.class_levels cl on cl.id = dr.class_level_id
                 where dr.scheme_id = x.id and dr.method = 'on_screen'
                   and exists (select 1 from public.entry_draw_results r where r.draw_id = dr.id)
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
  'For Rahat''s server only: a school''s entry-level lists as they are up today in India (the children who applied, their points, the first list) and its draws not held yet, each from its own day. docs/admissions.md, steps 17, 20 and 21b.';
