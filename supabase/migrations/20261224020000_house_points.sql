-- House points: the admin writes what each house earned, and only the admin
-- and the principal see every house's total (docs/school-architecture.md,
-- "Houses, clubs and teams").
--
-- WHY THIS EXISTS. A school's houses earn points all year, for a quiz, Sports
-- Day or a tidy line, and somebody keeps the count on paper. The owner asked
-- on 22 December 2026 for "something that keeps a track" of "how many points
-- each house has" and for "one person who can view everything about each
-- house. So we'll leave that capability to the admin. Because of course we
-- don't want a particular house teacher or a student in a particular house to
-- be able to see the number of points other house has." Asked about the
-- principal the same day, the owner answered: "Yes, the principal should see
-- every house's total." So the database refuses everybody else, not only the
-- screen.
--
-- WHAT IT ADDS.
--   §1 house_points: one row for each time points are given to a house, or
--      taken off it (a number below 0), with the day, what it was for and who
--      wrote it. A row never changes. One written for the wrong house is
--      taken back: it stays on record, with who took it back and when, and no
--      longer counts.
--   §2 give_house_points(), which saves what every house earned in one event
--      together or not at all, and take_back_house_points(), for the admin
--      alone. A save carries a key of its own, so one sent again because its
--      answer was lost on the way counts once.
--   §3 The totals of this academic year: the session the admin has made the
--      school's current one, as everywhere in Rahat, so the count begins again
--      with that change and not by itself on 1 April. What earlier years left
--      stays on record and counts for nothing here.
--      house_points_totals(): every running house for the admin and for the
--      principal (schools_i_principal(): who leads the whole school today, not
--      somebody in charge of some Classes), and for a House master or mistress
--      the house they are in charge of today.
--      parent_child_house_points(): for a parent, the house their own child is
--      in today.
--
-- WHO READS AND WRITES. The admin alone reads the rows, gives points and takes
-- them back. The principal reads totals and changes nothing. Everybody else
-- reads one house's total through §3 or nothing: not another teacher, not the
-- office.
--
-- HINTS. house_points_amount, house_points_day, house_points_reason,
-- house_points_gone; student_group_not_yours, student_group_gone and
-- student_group_closed as in 20261223080000.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Everything is new.
--
-- REVERSE: supabase/reverse/20261224020000_house_points.sql.

set lock_timeout = '10s';

-- ─── §1 the record ──────────────────────────────────────────────────────────

create table public.house_points (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid not null,
  points integer not null,
  -- What it was for, such as "Inter-house quiz".
  reason text,
  -- The day the house earned it.
  given_on date not null,
  given_by uuid,
  -- The save that wrote it, the same for every house of one event.
  request_key uuid not null,
  taken_back_at timestamptz,
  taken_back_by uuid,
  created_at timestamptz not null default now(),
  foreign key (group_id, school_id) references public.student_groups (id, school_id) on delete restrict,
  foreign key (given_by, school_id) references public.staff (id, school_id) on delete set null (given_by),
  foreign key (taken_back_by, school_id) references public.staff (id, school_id) on delete set null (taken_back_by),
  constraint house_points_one_save unique (school_id, request_key, group_id),
  constraint house_points_points_check check (points <> 0 and points between -1000 and 1000),
  constraint house_points_reason_check check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 120)),
  constraint house_points_taken_back_check check (taken_back_by is null or taken_back_at is not null)
);
comment on table public.house_points is
  'Points a house was given, or lost (a number below 0), one row each time. Read by the admin alone; written only by give_house_points() and take_back_house_points(). docs/school-architecture.md, "Houses, clubs and teams".';
comment on column public.house_points.taken_back_at is
  'When the admin took the row back, for one written by mistake: it stays on record and no longer counts.';

create index house_points_group_idx on public.house_points (group_id, given_on);
create index house_points_school_idx on public.house_points (school_id, given_on);

alter table public.house_points enable row level security;
grant select on public.house_points to authenticated;
create policy house_points_admin_read on public.house_points for select to authenticated
  using (public.is_admin(school_id));

-- ─── §2 giving points, and taking a mistake back ────────────────────────────

create or replace function public.give_house_points(p_school uuid, p_points jsonb, p_key uuid, p_reason text default null, p_on date default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_on date := coalesce(p_on, v_today);
  v_reason text := nullif(btrim(p_reason), '');
  v_by uuid := public.my_staff_id(p_school);
  v_given integer;
begin
  if v_by is null or not coalesce(public.is_admin(p_school), false) then
    raise exception 'only the admin gives a house points'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  -- Each house once, with a number.
  if p_points is null or jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) not between 1 and 100
     or exists (
       select 1 from jsonb_to_recordset(p_points) as x(house uuid, points integer)
        where x.house is null or x.points is null or x.points = 0 or x.points not between -1000 and 1000
     )
     or exists (select 1 from jsonb_to_recordset(p_points) as x(house uuid) group by x.house having count(*) > 1) then
    raise exception 'points are a number up to 1000 for each house, or below 0 to take some off'
      using errcode = 'check_violation', hint = 'house_points_amount';
  end if;
  if char_length(v_reason) > 120 then
    raise exception 'what the points are for is a line of up to 120 letters'
      using errcode = 'check_violation', hint = 'house_points_reason';
  end if;
  if v_on > v_today or not exists (
    select 1 from public.schools sch
      join public.academic_sessions ses on ses.id = sch.current_session_id
     where sch.id = p_school and v_on between ses.starts_on and ses.ends_on
  ) then
    raise exception 'the day is one of this academic year, up to today (%)', v_on
      using errcode = 'check_violation', hint = 'house_points_day';
  end if;
  -- Two sendings of one save go one after the other, also when the house was
  -- changed in between, so the second finds what the first kept.
  perform pg_advisory_xact_lock(hashtextextended('house_points:' || p_key::text, 0));
  -- The houses are locked in one order, so one closing at this moment waits,
  -- or is seen closed.
  perform 1 from public.student_groups sg
    where sg.school_id = p_school and sg.id in (select x.house from jsonb_to_recordset(p_points) as x(house uuid))
    order by sg.id
      for no key update;
  -- The same save sent again: the first answer, and nothing written twice. One
  -- that has changed since, or whose points were taken back since, is refused,
  -- so the admin looks at what was kept before adding more.
  select count(*)::integer into v_given from public.house_points hp where hp.school_id = p_school and hp.request_key = p_key;
  if v_given > 0 then
    if v_given <> jsonb_array_length(p_points) or exists (
      select 1 from jsonb_to_recordset(p_points) as x(house uuid, points integer)
       where not exists (
         select 1 from public.house_points hp
          where hp.school_id = p_school and hp.request_key = p_key and hp.group_id = x.house
            and hp.points = x.points and hp.given_on = v_on and hp.reason is not distinct from v_reason
            and hp.taken_back_at is null
       )
    ) then
      raise exception 'this save was kept already, with other points'
        using errcode = 'check_violation', hint = 'house_points_saved';
    end if;
    return v_given;
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_points) as x(house uuid)
     where not exists (
       select 1 from public.student_groups sg where sg.id = x.house and sg.school_id = p_school and sg.kind = 'house'
     )
  ) then
    raise exception 'that house is not there'
      using errcode = 'check_violation', hint = 'student_group_gone';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_points) as x(house uuid)
      join public.student_groups sg on sg.id = x.house and sg.closed_on is not null
  ) then
    raise exception 'one of these houses is closed'
      using errcode = 'check_violation', hint = 'student_group_closed';
  end if;
  insert into public.house_points (school_id, group_id, points, reason, given_on, given_by, request_key)
  select p_school, x.house, x.points, v_reason, v_on, v_by, p_key
    from jsonb_to_recordset(p_points) as x(house uuid, points integer);
  get diagnostics v_given = row_count;
  return v_given;
end;
$$;
revoke execute on function public.give_house_points(uuid, jsonb, uuid, text, date) from public, anon, service_role;
grant execute on function public.give_house_points(uuid, jsonb, uuid, text, date) to authenticated;
comment on function public.give_house_points(uuid, jsonb, uuid, text, date) is
  'The admin gives a school''s running houses points, all of them or none: a list of {house, points}, each house once, a number below 0 to take some off; for today or an earlier day of this academic year, with a line saying what for. The same save sent again (p_key) answers as the first time and writes nothing; one changed since is refused. Answers how many houses.';

create or replace function public.take_back_house_points(p_entry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.house_points hp
     set taken_back_at = now(), taken_back_by = public.my_staff_id(hp.school_id)
   where hp.id = p_entry and hp.taken_back_at is null and public.is_admin(hp.school_id);
  -- One answer for a row that is not there, one taken back already and one the caller may not touch.
  if not found then
    raise exception 'those points are not there to take back (entry %)', p_entry
      using errcode = 'check_violation', hint = 'house_points_gone';
  end if;
end;
$$;
revoke execute on function public.take_back_house_points(uuid) from public, anon, service_role;
grant execute on function public.take_back_house_points(uuid) to authenticated;
comment on function public.take_back_house_points(uuid) is
  'The admin takes back points written by mistake: the row stays on record with who took it back and when, and no longer counts.';

-- ─── §3 the totals ──────────────────────────────────────────────────────────

-- The one sum behind both reads below, so an admin, a House master and a
-- parent are never told different numbers. Asks nobody who they are: nobody
-- may call it.
create or replace function public.house_points_this_year(p_house uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(hp.points), 0)::integer
    from public.house_points hp
    join public.schools sch on sch.id = hp.school_id
    join public.academic_sessions ses on ses.id = sch.current_session_id
   where hp.group_id = p_house and hp.taken_back_at is null
     and hp.given_on between ses.starts_on and ses.ends_on;
$$;
revoke execute on function public.house_points_this_year(uuid) from public, anon, authenticated, service_role;
comment on function public.house_points_this_year(uuid) is
  'A house''s points in the academic year the school is in, without those taken back. For house_points_totals() and parent_child_house_points() alone.';

create or replace function public.house_points_totals(p_school uuid)
returns table (group_id uuid, points integer)
language sql stable security definer set search_path = '' as $$
  select sg.id, public.house_points_this_year(sg.id)
    from public.student_groups sg
   where sg.school_id = p_school and sg.kind = 'house' and sg.closed_on is null
     and (public.is_admin(p_school)
          or p_school in (select public.schools_i_principal())
          or sg.id in (select public.student_groups_i_lead()))
   order by sg.name, sg.id;
$$;
revoke execute on function public.house_points_totals(uuid) from public, anon, service_role;
grant execute on function public.house_points_totals(uuid) to authenticated;
comment on function public.house_points_totals(uuid) is
  'The points of this academic year: of every running house for the admin and the principal, of the house a House master or mistress is in charge of today for them, and none for anyone else.';

create or replace function public.parent_child_house_points(stu uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select public.house_points_this_year(sg.id)
    from public.student_group_members m
    join public.student_groups sg on sg.id = m.group_id and sg.kind = 'house'
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
   where m.student_id = stu and public.is_guardian_of(m.school_id, stu)
     and t.day between m.valid_from and coalesce(m.valid_to, t.day);
$$;
revoke execute on function public.parent_child_house_points(uuid) from public, anon, service_role;
grant execute on function public.parent_child_house_points(uuid) to authenticated;
comment on function public.parent_child_house_points(uuid) is
  'A parent''s read of the points, this academic year, of the house their own child is in today: null for a child in no house, and for anyone else.';
