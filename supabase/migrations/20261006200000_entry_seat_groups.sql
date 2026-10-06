-- Set-aside seats in an entry-level scheme: a fixed number of a Class's open
-- seats kept for a group of children, as Delhi's best-known schools do.
--
-- WHY THIS EXISTS. Step 13b of the paperless admissions plan
-- (docs/admissions.md). Step 13 built points only, one list per Class. The
-- owner then saw (6 October 2026) that DPS R K Puram keeps 5% of its seats for
-- staff and 20% for a management quota, and Modern School, Vasant Vihar 30 of
-- 150 Nursery seats at its discretion, 22 for siblings, 22 for alumni and 5
-- for staff, filling the sibling and alumni seats by lottery; and decided
-- that Rahat supports set-aside seats too. One group per child: a parent
-- chooses one group the child qualifies for, the general seats always open,
-- and seats a group leaves empty pass to the general seats. The management
-- quota is seats only: the public form does not offer it, and the office
-- admits the children the management chooses with "Admit a child".
--
-- WHAT IT DOES.
--   entry_scheme_classes.general_fill  how a Class's general seats are
--     filled: by points (as before) or by lottery.
--   entry_seat_groups  per scheme and entry Class: a group (siblings, alumni,
--     staff children, the management quota), its seats, and how they are
--     filled (points or lottery; the management quota at the school's
--     discretion). The general seats are what the groups leave of the open
--     seats. Read like the rest of the scheme; written only through
--     save_entry_scheme, with the seats.
--   save_entry_scheme  re-poured with the same signature: the seats part also
--     carries each Class's general fill and groups, and refuses groups that
--     take more than the open seats (a quarter of a Class's seats go to the
--     Directorate's lottery).
--   publish_entry_scheme  re-poured with the same signature: criteria with
--     points are needed only when some seats are filled by points.
--
-- HINTS raised here: entry_group, entry_groups_exceed (and step 13's).
--
-- Safe for the app deployed before it: a new column with a default, a new
-- table, and the two functions re-poured with their signatures; a seats part
-- sent without groups saves as before.

set lock_timeout = '5s';

alter table public.entry_scheme_classes
  add column general_fill text not null default 'points' check (general_fill in ('points', 'lottery'));
comment on column public.entry_scheme_classes.general_fill is
  'How the Class''s general seats are filled: by points, or by lottery. docs/admissions.md, step 13b.';

create table public.entry_seat_groups (
  scheme_id uuid not null,
  school_id uuid not null,
  class_level_id uuid not null,
  kind text not null check (kind in ('sibling', 'alumni', 'staff_child', 'management')),
  seats integer not null check (seats between 1 and 999),
  -- By points or lottery; the management quota at the school's discretion.
  fill text not null check (fill in ('points', 'lottery', 'discretion')),
  check ((kind = 'management') = (fill = 'discretion')),
  primary key (scheme_id, class_level_id, kind),
  foreign key (scheme_id, class_level_id) references public.entry_scheme_classes(scheme_id, class_level_id) on delete cascade,
  foreign key (scheme_id, school_id) references public.entry_schemes(id, school_id) on delete cascade
);
comment on table public.entry_seat_groups is
  'Set-aside seats of an entry Class in a scheme: siblings, alumni, staff children or the management quota, with their seats and how they are filled. docs/admissions.md, step 13b.';

alter table public.entry_seat_groups enable row level security;
revoke all on public.entry_seat_groups from anon, authenticated, service_role;
grant select on public.entry_seat_groups to authenticated;
create policy entry_seat_groups_read on public.entry_seat_groups for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── the two functions, re-poured ───────────────────────────────────────────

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
  v_group jsonb;
  v_seats integer;
  v_taken integer;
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
      v_seats := (v_item->>'seats')::integer;
      begin
        insert into public.entry_scheme_classes (scheme_id, school_id, class_level_id, seats, general_fill)
        values (v_scheme.id, p_school_id, (v_item->>'class_level_id')::uuid, v_seats,
                coalesce(nullif(v_item->>'general_fill', ''), 'points'));
      exception when check_violation then
        raise exception 'the general seats are filled by points or by lottery' using errcode = 'check_violation', hint = 'entry_group';
      end;
      -- Its set-aside seats, each group once, together no more than the open seats.
      v_taken := 0;
      if jsonb_typeof(v_item->'groups') = 'array' then
        for v_group in select * from jsonb_array_elements(v_item->'groups') loop
          begin
            insert into public.entry_seat_groups (scheme_id, school_id, class_level_id, kind, seats, fill)
            values (v_scheme.id, p_school_id, (v_item->>'class_level_id')::uuid,
                    v_group->>'kind', (v_group->>'seats')::integer, v_group->>'fill');
          exception when check_violation or unique_violation or not_null_violation then
            raise exception 'a group is siblings, alumni, staff children or the management quota, once each, with its seats and how they are filled'
              using errcode = 'check_violation', hint = 'entry_group';
          end;
          v_taken := v_taken + (v_group->>'seats')::integer;
        end loop;
      end if;
      if v_taken > v_seats - ceil(v_seats / 4.0)::integer then
        raise exception 'set-aside seats cannot be more than the open seats' using errcode = 'check_violation', hint = 'entry_groups_exceed';
      end if;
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
  'For the school''s admin and whoever holds pupils.admit: saves the seats (with their set-aside groups), the criteria (with bands and localities) or the schedule of a draft entry-level scheme, whole. docs/admissions.md, steps 13 and 13b.';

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
     -- Criteria with points, when some seats are filled by points.
     or (
       not exists (select 1 from public.entry_criteria where scheme_id = p_scheme_id)
       and (
         exists (select 1 from public.entry_scheme_classes where scheme_id = p_scheme_id and general_fill = 'points')
         or exists (select 1 from public.entry_seat_groups where scheme_id = p_scheme_id and fill = 'points')
       )
     )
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
