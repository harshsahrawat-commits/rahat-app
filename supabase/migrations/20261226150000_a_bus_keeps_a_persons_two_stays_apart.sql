-- A bus keeps a person's two stays at the school apart (#1855; docs/transport.md).
--
-- Lata (marshal) works until day 20, her return from day 21 is saved already,
-- and Bus 4 is hers in both stays. When her return moved to day 40 and Kavita
-- (marshal) then had the bus for two days, the bus showed nobody on the rest
-- of the days Lata still works: bus_days_set_many() of
-- 20261223090000_buses_and_which_child_boards_where.sql made one turn of her
-- two again, because it kept two turns apart only when the second begins on
-- the joining day itself, and a turn that reaches past the joining day is read
-- as beginning on it (bus_crew_dated()). Now two turns stay apart whenever the
-- first ends before the joining day: it belongs to the stay before. The rest
-- of the function is word for word as it was.

-- From p_from until the last day beside it (or for good), each value is the
-- one given, or nothing when it is null. One rule for the four tables that
-- hold days: which bus runs a route, when the bus is at a stop, who has a job
-- on a bus, and where a child boards.
--   For good: what ran until then ends the day before, and what was to begin
--   later gives way.
--   For some days: what ran on those days gives way, and whatever would have
--   run the day after runs again from that day.
-- Days that follow each other with the same value become one row again, except
-- a person's turns when the first ends before their joining day: it is from an
-- earlier stay at the school. It answers what those days held and what they
-- hold now, for the log. The caller has checked access and waited its
-- turn (bus_one_at_a_time()).
-- p_days is a list such as [{"whose": a child, "part": "to_school", "value":
-- a stop, "until": a day or null}], each whose and part once: a plan for the
-- whole school is a handful of statements, not a handful for each child.
-- Table and column names come only from the list below. Callable by no one.
create or replace function public.bus_days_set_many(p_table text, p_school uuid, p_from date, p_days jsonb)
returns table (whose uuid, part text, was jsonb, becomes jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v record;
  v_given constant text := 'jsonb_to_recordset($1) as c(whose uuid, part text, value text, until date)';
  v_mine text;
  v_held jsonb;
  v_runs_on jsonb;
  v_joined jsonb;
begin
  select t.* into strict v from (values
    ('bus_route_buses', 'route_id', null, 'bus_id', 'uuid'),
    ('bus_stop_times', 'stop_id', 'trip', 'at', 'time'),
    ('bus_crew', 'bus_id', 'job', 'staff_id', 'uuid'),
    ('bus_places', 'student_id', 'trip', 'stop_id', 'uuid')
  ) as t(name, of_column, part_column, value_column, value_type) where t.name = p_table;
  v_mine := format('x.%I = c.whose', v.of_column)
         || case when v.part_column is null then '' else format(' and x.%I = c.part', v.part_column) end;

  -- What those days hold, and what they will.
  execute format(
    'select jsonb_agg(to_jsonb(held)) from (
       select c.whose, c.part, c.value, c.until,
              coalesce((select jsonb_agg(jsonb_build_object(%1$L, x.%1$I, ''from'', greatest(x.valid_from, $2), ''to'', least(x.valid_to, c.until)) order by x.valid_from)
                          from public.%2$I x
                         where %3$s and (x.valid_to is null or x.valid_to >= $2) and (c.until is null or x.valid_from <= c.until)), ''[]'') as was,
              case when c.value is null then ''[]''
                   else jsonb_build_array(jsonb_build_object(%1$L, c.value, ''from'', $2, ''to'', c.until)) end as becomes
         from %4$s) held',
    v.value_column, v.name, v_mine, v_given)
    into v_held using p_days, p_from;
  return query select h.whose, h.part, h.was, h.becomes
    from jsonb_to_recordset(v_held) as h(whose uuid, part text, was jsonb, becomes jsonb);
  select jsonb_agg(h.one) into p_days from jsonb_array_elements(v_held) as h(one) where h.one -> 'was' <> h.one -> 'becomes';
  if p_days is null then
    return;
  end if;

  execute format(
    'select jsonb_agg(to_jsonb(x) || jsonb_build_object(''id'', gen_random_uuid(), ''valid_from'', c.until + 1))
       from %s join public.%I x on %s
      where x.valid_from <= c.until and (x.valid_to is null or x.valid_to > c.until)', v_given, v.name, v_mine)
    into v_runs_on using p_days;
  execute format(
    'delete from public.%I x using %s where %s and x.valid_from >= $2 and (c.until is null or x.valid_from <= c.until)', v.name, v_given, v_mine)
    using p_days, p_from;
  execute format(
    'update public.%I x set valid_to = $2 - 1 from %s where %s and x.valid_from < $2 and (x.valid_to is null or x.valid_to >= $2)', v.name, v_given, v_mine)
    using p_days, p_from;
  execute format(
    'insert into public.%I (school_id, %I, %s %I, valid_from, valid_to) select $3, c.whose, %s c.value::%s, $2, c.until from %s where c.value is not null',
    v.name, v.of_column, case when v.part_column is null then '' else format('%I,', v.part_column) end, v.value_column,
    case when v.part_column is null then '' else 'c.part,' end, v.value_type, v_given)
    using p_days, p_from, p_school;
  if v_runs_on is not null then
    execute format('insert into public.%1$I select r.* from jsonb_populate_recordset(null::public.%1$I, $1) r', v.name) using v_runs_on;
  end if;

  -- Rows whose days follow each other with the same value: the first takes the
  -- last one's end, and the others go.
  execute format(
    'with mine as (
       select x.id, c.whose, c.part, x.valid_from, x.valid_to,
              (x.%1$I = lag(x.%1$I) over w and x.valid_from = lag(x.valid_to) over w + 1 %2$s) is true as follows
         from %3$s join public.%4$I x on %5$s
       window w as (partition by c.whose, c.part order by x.valid_from)
     ), runs as (
       select m.*, count(*) filter (where not m.follows) over (partition by m.whose, m.part order by m.valid_from) as run from mine m
     ), joined as (
       select (array_agg(r.id order by r.valid_from))[1] as first, array_agg(r.id) as ids,
              case when bool_or(r.valid_to is null) then null else max(r.valid_to) end as ends
         from runs r group by r.whose, r.part, r.run having count(*) > 1
     )
     select jsonb_agg(to_jsonb(joined)) from joined',
    v.value_column,
    case when v.name <> 'bus_crew' then ''
         else 'and not exists (select 1 from public.staff st where st.id = x.staff_id and st.joined_on >= x.valid_from)' end,
    v_given, v.name, v_mine)
    into v_joined using p_days;
  if v_joined is not null then
    execute format(
      'delete from public.%I x using jsonb_to_recordset($1) as j(first uuid, ids uuid[]) where x.id = any(j.ids) and x.id <> j.first', v.name)
      using v_joined;
    execute format(
      'update public.%I x set valid_to = j.ends from jsonb_to_recordset($1) as j(first uuid, ends date) where x.id = j.first', v.name)
      using v_joined;
  end if;
end;
$$;
revoke execute on function public.bus_days_set_many(text, uuid, date, jsonb) from public, anon, authenticated, service_role;
