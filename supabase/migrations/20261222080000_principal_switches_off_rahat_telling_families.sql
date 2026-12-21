-- The principal's switch: she stops Rahat telling families anything on its
-- own, for the whole school, and can turn it back on (audit F-044, Harsh's
-- answer (a) of 5 December 2026).
--
-- WHY. Rahat tells a family some things without asking anyone: a plain step
-- the school takes for the child ("Aarav sits in the front row from Monday",
-- decision 22, 20261111040000) and a plain fact about attendance ("Absent on
-- 4 of the last 6 Mondays", the memory page, 20261214070000). Until now only
-- a "Shouldn't have gone" press stopped that, and for good. Harsh decided that
-- the principal can switch direct sending off for the school: Mrs Kapoor
-- turns it off, and from then on every note waits for its writer's tap and
-- every line for the Class teacher's. The admin, who can do anything inside
-- the school (21 November 2026), has the same switch. What a family already
-- read stays theirs.
--
-- WHAT CHANGES.
--   §1 direct_sending_switches: one row per press (off or back on), who
--      pressed it and when, kept for good; the newest row is the switch. No
--      row means on, as every school has been until now. Read by the
--      principal and the admin; written only through §3.
--   §2 tell_parent_direct_open(s) is also false while the switch is off, so
--      every place that sends directly (tell_parent_record(),
--      pattern_telling_record(), pattern_tellings_due()) follows it at once.
--      A "Shouldn't have gone" stop still closes it whatever the switch says.
--   §3 switch_direct_sending(school, on): the principal (the Principal kind,
--      schools_i_principal()) or the admin turns it off or back on, with a
--      line in the ledger. Pressing it to where it already is changes
--      nothing. Turning it back on is refused while a "Shouldn't have gone"
--      stop holds (hint direct_sending_stopped): that one stays the Rahat
--      team's call, so the switch never says "on" while nothing can go.
--   §4 direct_sending_now(school): what the principal's and the admin's tile
--      shows, one row, for them alone (anyone else gets none), so the screen
--      never works the rule out again.
-- The reverse is supabase/reverse/20261222080000_principal_switches_off_rahat_telling_families.sql.

set lock_timeout = '10s';

-- ─── §1 the switch ───────────────────────────────────────────────────────────

create table public.direct_sending_switches (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- false: Rahat tells no family anything on its own; true: back on.
  turned_on boolean not null,
  -- The member of staff who pressed it (the principal or the admin).
  turned_by uuid references public.staff(id) on delete set null,
  turned_at timestamptz not null default now()
);
alter table public.direct_sending_switches enable row level security;

comment on table public.direct_sending_switches is
  'The principal''s switch for Rahat telling families things on its own (audit F-044, Harsh''s answer (a) of 5 December 2026): one row per press, off or back on, by the principal or the admin, kept for good. The newest row (highest id) is the switch; no row means on. Read by the school''s principal and admin; written only through switch_direct_sending() (migration 20261222080000).';

create index direct_sending_switches_school_idx on public.direct_sending_switches (school_id, id desc);
create index direct_sending_switches_turned_by_idx on public.direct_sending_switches (turned_by) where turned_by is not null;

revoke all on public.direct_sending_switches from anon, authenticated, service_role;
grant select on public.direct_sending_switches to authenticated;

create policy direct_sending_switches_principal_or_admin_read on public.direct_sending_switches
  for select to authenticated
  using (
    school_id in (select public.schools_i_principal())
    or public.is_admin(school_id)
  );

-- Whether the school's switch is on: the newest press, or on when nobody has
-- pressed it. Internal: the two functions below ask it.
create or replace function public.direct_sending_switched_on(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select d.turned_on from public.direct_sending_switches d where d.school_id = s order by d.id desc limit 1),
    true
  );
$$;
revoke execute on function public.direct_sending_switched_on(uuid) from public, anon, authenticated, service_role;
comment on function public.direct_sending_switched_on(uuid) is
  'Whether the school''s principal or admin left Rahat''s direct sending to families on (the newest press of direct_sending_switches; on when nobody pressed it). Internal to tell_parent_direct_open() and direct_sending_now().';

-- When the school's direct sending was first stopped by a "Shouldn't have
-- gone" press, of a note or a pattern line; null when none was. Internal.
create or replace function public.direct_sending_stopped_at(s uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select least(
    (select min(t.wrong_at) from public.note_tellings t where t.school_id = s and t.wrong_at is not null),
    (select min(t.wrong_at) from public.pattern_tellings t where t.school_id = s and t.wrong_at is not null)
  );
$$;
revoke execute on function public.direct_sending_stopped_at(uuid) from public, anon, authenticated, service_role;
comment on function public.direct_sending_stopped_at(uuid) is
  'When a "Shouldn''t have gone" press first stopped Rahat''s direct sending at the school, of a note or a pattern line; null when none did. Internal to tell_parent_direct_open(), switch_direct_sending() and direct_sending_now().';

-- ─── §2 whether Rahat may still tell a family directly ──────────────────────

create or replace function public.tell_parent_direct_open(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.direct_sending_stopped_at(s) is null
     and public.direct_sending_switched_on(s);
$$;
revoke execute on function public.tell_parent_direct_open(uuid) from public, anon, authenticated;
grant execute on function public.tell_parent_direct_open(uuid) to service_role;
comment on function public.tell_parent_direct_open(uuid) is
  'Whether Rahat may still send words to a family directly at this school, a note''s or a pattern line''s: false once any direct send there, of either kind, was marked "shouldn''t have gone" (decision 22; the memory page plan, DB4), and false while the principal or the admin has switched direct sending off (audit F-044, migration 20261222080000). The cards stay. For Rahat''s server.';

-- ─── §3 the principal or the admin presses the switch ──────────────────────

create or replace function public.switch_direct_sending(p_school uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_now boolean;
begin
  if p_school is null or p_on is null then
    raise exception 'say which school and whether on or off'
      using errcode = 'check_violation', hint = 'direct_sending_choice';
  end if;
  if not (p_school in (select public.schools_i_principal()) or public.is_admin(p_school)) then
    raise exception 'only the school''s principal or admin switches Rahat''s messages to families'
      using errcode = 'insufficient_privilege', hint = 'direct_sending_not_yours';
  end if;
  v_me := public.my_staff_id(p_school);

  -- Two presses at once at one school are taken one after the other.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('direct_sending:' || p_school::text, 0));

  if p_on and public.direct_sending_stopped_at(p_school) is not null then
    raise exception 'a send marked "shouldn''t have gone" stopped Rahat''s messages to families; the Rahat team turns them back on'
      using errcode = 'check_violation', hint = 'direct_sending_stopped';
  end if;

  v_now := public.direct_sending_switched_on(p_school);
  if v_now = p_on then
    return v_now;
  end if;

  insert into public.direct_sending_switches (school_id, turned_on, turned_by)
  values (p_school, p_on, v_me);
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, v_me, 'school', p_school, case when p_on then 'direct_sending.on' else 'direct_sending.off' end, '{}'::jsonb);
  return p_on;
end;
$$;
revoke execute on function public.switch_direct_sending(uuid, boolean) from public, anon;
grant execute on function public.switch_direct_sending(uuid, boolean) to authenticated;
comment on function public.switch_direct_sending(uuid, boolean) is
  'The school''s principal (the Principal kind) or admin turns Rahat''s direct sending to families off, so every note waits for its writer''s tap and every pattern line for the Class teacher''s, or back on (audit F-044, Harsh''s answer (a) of 5 December 2026). The ledger records direct_sending.off or direct_sending.on. Pressing it to where it is changes nothing. Turning it on is refused while a "Shouldn''t have gone" stop holds (hint direct_sending_stopped); anyone else is refused (hint direct_sending_not_yours). Answers the switch as it now stands.';

-- ─── §4 what the tile shows ─────────────────────────────────────────────────

create or replace function public.direct_sending_now(p_school uuid)
returns table (open boolean, switched_on boolean, switched_at timestamptz, switched_by_name text, stopped_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select public.tell_parent_direct_open(p_school),
         public.direct_sending_switched_on(p_school),
         last.turned_at,
         nullif(btrim(st.full_name), ''),
         public.direct_sending_stopped_at(p_school)
    from (select 1) one
    left join lateral (
      select d.turned_at, d.turned_by from public.direct_sending_switches d
       where d.school_id = p_school order by d.id desc limit 1
    ) last on true
    left join public.staff st on st.id = last.turned_by
   where p_school in (select public.schools_i_principal())
      or public.is_admin(p_school);
$$;
revoke execute on function public.direct_sending_now(uuid) from public, anon;
grant execute on function public.direct_sending_now(uuid) to authenticated;
comment on function public.direct_sending_now(uuid) is
  'For the school''s principal (the Principal kind) and admin alone, one row: whether Rahat may tell families things on its own right now (open), whether the switch is on, when it was last pressed and by whom, and when a "Shouldn''t have gone" press stopped it, if one did (migration 20261222080000). Anyone else gets no row.';
