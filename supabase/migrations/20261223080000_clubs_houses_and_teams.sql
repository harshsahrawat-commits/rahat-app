-- Houses, clubs and teams: a school's own groups of children that run across
-- Classes and Sections, who is in each and since when, the teacher in charge,
-- and the children who lead them (docs/school-architecture.md, "Houses, clubs
-- and teams").
--
-- WHY THIS EXISTS. Every school has houses, and children who sit in different
-- Sections meet in a club or play in a team. Rahat knew a child only by his
-- Section and by the groups he is taught in, so nobody could look up which
-- house Aarav is in, who is in the Chess Club, or which children Mrs Sharma
-- is in charge of there: "House master or mistress" and "Club or activity
-- in-charge" were on the school's list of responsibilities since
-- 20261003120000, with nothing they could name. The owner chose on
-- 22 December 2026 to build clubs, houses and teams now. The design is the
-- recorded one: one table of groups with dated memberships, and staff duties
-- through responsibility_assignments.
--
-- WHAT IT ADDS.
--   §1 student_groups: a house (with its colour), a club or a team. The admin
--      makes, renames and closes them; nobody deletes one. Closing one ends
--      its children's places and its teachers' posts that day; opened again
--      it starts empty.
--   §2 student_group_members: who is in it, with dates. A child is in one
--      house at a time and in as many clubs and teams as the school likes,
--      and only while at the school. student_group_posts: its captains and
--      vice-captains, with dates; a house may have two of each.
--   §3 responsibility_assignments.student_group_id: the house, club or team
--      a House master or mistress, or a Club or activity in-charge, is in
--      charge of. Empty stays allowed, as every one given so far is, and as
--      the deployed app still gives them.
--   §4 Changing who is in one: change_student_group_children() takes the
--      whole list of changes of one save, so a Section's houses are given at
--      once or not at all; set_student_group_post() names a captain. The
--      admin changes any group; the teacher in charge of a club or a team
--      changes its children, and of any group names its captains. Only the
--      admin says which house a child is in.
--   §5 A child's last day ends his places, and an admission entered in error
--      takes them away. The list the office sees before it saves a last day
--      (child_leaving_stands()) names them.
--   §6 The reads the screens need: how many children are in each group, a
--      group's children, the houses of each Section with how many children
--      have none yet, and, for a parent, their own child's groups with who
--      is in charge.
--
-- WHO READS AND WRITES. Every member of staff reads their school's groups,
-- places and posts, as they read who is in which Section. The admin writes
-- the groups; nobody writes places and posts but through §4. A parent reads
-- their own child's groups through parent_child_groups() and no table.
--
-- HINTS. student_group_not_yours, student_group_gone, student_group_closed,
-- student_group_changes_bad, student_group_child_gone, student_one_house,
-- student_group_overlap, responsibility_group_wrong; record_moves and
-- responsibility_moves as before.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Everything is new but one function
-- replaced under the same name: child_leaving_stands() gains a line of a new
-- kind ('student_group'), which the deployed page leaves out, as it does any
-- kind it does not know. The new column on responsibility_assignments is
-- empty for everything the deployed app gives, and its rules are a trigger of
-- its own, so responsibility_assignments_guard() stays as it is.
--
-- REVERSE: supabase/reverse/20261223080000_clubs_houses_and_teams.sql.

set lock_timeout = '10s';

-- ─── §1 the groups ──────────────────────────────────────────────────────────

create table public.student_groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  kind text not null,
  name text not null,
  -- A house's colour, by name; the screens draw it.
  colour text,
  -- A line for whoever opens it, such as when and where a club meets.
  note text,
  -- The first day it no longer runs; empty while it runs.
  closed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint student_groups_kind_check check (kind in ('house', 'club', 'team')),
  constraint student_groups_name_check check (name = btrim(name) and char_length(name) between 1 and 40),
  constraint student_groups_colour_check check (
    colour is null
    or (kind = 'house' and colour in ('red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'white'))
  ),
  constraint student_groups_note_check check (note is null or (note = btrim(note) and char_length(note) between 1 and 200))
);
comment on table public.student_groups is
  'A school''s houses, clubs and teams: groups of children that run across Classes and Sections. The admin makes, renames and closes them; none is deleted. docs/school-architecture.md, "Houses, clubs and teams".';
comment on column public.student_groups.closed_on is
  'The first day the house, club or team no longer runs. Set to the day it is closed, whatever day is given (student_groups_close_today()); emptied when it is opened again.';

create unique index student_groups_name_uq on public.student_groups (school_id, kind, lower(name)) where closed_on is null;

alter table public.student_groups enable row level security;
create trigger student_groups_updated_at before update on public.student_groups
  for each row execute function public.set_updated_at();

grant select on public.student_groups to authenticated;
-- What it is (a house, a club, a team) and whose it is never change.
grant insert (school_id, kind, name, colour, note) on public.student_groups to authenticated;
grant update (name, colour, note, closed_on) on public.student_groups to authenticated;

create policy student_groups_staff_read on public.student_groups for select to authenticated
  using (public.is_school_staff(school_id));
create policy student_groups_admin_insert on public.student_groups for insert to authenticated
  with check (public.is_admin(school_id));
create policy student_groups_admin_update on public.student_groups for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

-- ─── §2 who is in one, and who leads it ─────────────────────────────────────

create table public.student_group_members (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid not null,
  student_id uuid not null,
  valid_from date not null,
  -- The last day in it; empty while it goes on.
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (group_id, school_id) references public.student_groups (id, school_id) on delete restrict,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  constraint student_group_members_dates_check check (valid_to is null or valid_to >= valid_from)
);
comment on table public.student_group_members is
  'Which child is in which house, club or team, with dates. One house at a time (student_group_members_guard()). Written only by change_student_group_children() and by a child''s last day.';

create index student_group_members_group_idx on public.student_group_members (group_id, school_id);
create index student_group_members_student_idx on public.student_group_members (student_id, school_id);
create index student_group_members_school_idx on public.student_group_members (school_id);

alter table public.student_group_members enable row level security;
create trigger student_group_members_updated_at before update on public.student_group_members
  for each row execute function public.set_updated_at();

grant select on public.student_group_members to authenticated;
create policy student_group_members_staff_read on public.student_group_members for select to authenticated
  using (public.is_school_staff(school_id));

create table public.student_group_posts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  member_id uuid not null,
  post text not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (member_id, school_id) references public.student_group_members (id, school_id) on delete cascade,
  constraint student_group_posts_post_check check (post in ('captain', 'vice_captain')),
  constraint student_group_posts_dates_check check (valid_to is null or valid_to >= valid_from)
);
comment on table public.student_group_posts is
  'The captains and vice-captains of a house, club or team, with dates. A post ends with the child''s place in the group: when the place has ended, so has the post, whatever its own last day says. Written only by set_student_group_post().';

create index student_group_posts_member_idx on public.student_group_posts (member_id, school_id);
create index student_group_posts_school_idx on public.student_group_posts (school_id);
-- A child holds one post in a group at a time.
create unique index student_group_posts_open_uq on public.student_group_posts (member_id) where valid_to is null;

alter table public.student_group_posts enable row level security;
create trigger student_group_posts_updated_at before update on public.student_group_posts
  for each row execute function public.set_updated_at();

grant select on public.student_group_posts to authenticated;
create policy student_group_posts_staff_read on public.student_group_posts for select to authenticated
  using (public.is_school_staff(school_id));

-- What a place in a group must keep, whoever writes it, a school's own files
-- loaded as the database's owner included.
create or replace function public.student_group_members_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_left_on date;
begin
  if tg_op = 'UPDATE' then
    -- Dated, never overwritten: a place keeps its child, its group and its
    -- first day, and its last day only ever comes earlier.
    if new.school_id is distinct from old.school_id or new.group_id is distinct from old.group_id
       or new.student_id is distinct from old.student_id or new.valid_from is distinct from old.valid_from
       or coalesce(new.valid_to, 'infinity'::date) > coalesce(old.valid_to, 'infinity'::date) then
      raise exception 'a place in a house, club or team keeps its child, its group and its first day (place %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    return new;
  end if;

  -- Serialise the changes to one child's places, so two houses given at the
  -- same moment cannot each miss the other.
  perform 1 from public.students stu where stu.id = new.student_id for no key update;

  -- Only while at the school: from a day inside one admission, and no longer
  -- than its last day, which may already be recorded and still to come.
  select a.left_on into v_left_on
    from public.student_admissions a
   where a.student_id = new.student_id and a.school_id = new.school_id and a.entered_in_error_at is null
     and new.valid_from between a.admitted_on and coalesce(a.left_on, 'infinity'::date);
  if not found then
    raise exception 'this child is not at the school on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'student_group_child_gone';
  end if;
  if v_left_on < coalesce(new.valid_to, 'infinity'::date) then
    new.valid_to := v_left_on;
  end if;

  select sg.kind into v_kind from public.student_groups sg where sg.id = new.group_id;
  if exists (
    select 1
      from public.student_group_members m
      join public.student_groups sg on sg.id = m.group_id
     where m.student_id = new.student_id and sg.kind = 'house' and v_kind = 'house' and m.group_id <> new.group_id
       and daterange(m.valid_from, m.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
  ) then
    raise exception 'a child is in one house at a time (child %)', new.student_id
      using errcode = 'check_violation', hint = 'student_one_house';
  end if;
  if exists (
    select 1 from public.student_group_members m
     where m.student_id = new.student_id and m.group_id = new.group_id
       and daterange(m.valid_from, m.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
  ) then
    raise exception 'this child is already in that house, club or team on those days (child %)', new.student_id
      using errcode = 'check_violation', hint = 'student_group_overlap';
  end if;
  return new;
end;
$$;
revoke execute on function public.student_group_members_guard() from public, anon, authenticated, service_role;
create trigger student_group_members_guard before insert or update on public.student_group_members
  for each row execute function public.student_group_members_guard();

-- ─── §3 the teacher in charge ───────────────────────────────────────────────

alter table public.responsibility_assignments
  add column student_group_id uuid,
  add constraint responsibility_assignments_student_group_fkey
    foreign key (student_group_id, school_id) references public.student_groups (id, school_id) on delete restrict;
comment on column public.responsibility_assignments.student_group_id is
  'The house a House master or mistress, or the club or team a Club or activity in-charge, is in charge of. Empty for one given with no group, as before 20261223080000.';
create index responsibility_assignments_student_group_idx
  on public.responsibility_assignments (student_group_id, school_id) where student_group_id is not null;
-- One open post per person per group; a house may have two teachers.
create unique index responsibility_assignments_group_open_uq
  on public.responsibility_assignments (staff_id, code, student_group_id) where valid_to is null and student_group_id is not null;

-- What naming a house, club or team must keep, beside every rule of
-- responsibility_assignments_guard(), which stays as it is.
create or replace function public.responsibility_assignments_student_group_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_closed_on date;
begin
  if tg_op = 'UPDATE' and new.student_group_id is distinct from old.student_group_id then
    raise exception 'a responsibility keeps its house, club or team (assignment %)', old.id
      using errcode = 'check_violation', hint = 'responsibility_moves';
  end if;
  if new.student_group_id is null then
    return new;
  end if;
  -- The group is locked, so closing it and naming its teacher at the same
  -- moment cannot miss each other. One of another school finds nothing here
  -- and is refused by the foreign key.
  select sg.kind, sg.closed_on into v_kind, v_closed_on
    from public.student_groups sg
   where sg.id = new.student_group_id and sg.school_id = new.school_id
     for no key update;
  if found and new.code <> (case v_kind when 'house' then 'house_master' else 'club_in_charge' end) then
    raise exception 'a house has a House master or mistress, a club or a team its in-charge (assignment %)', new.id
      using errcode = 'check_violation', hint = 'responsibility_group_wrong';
  end if;
  -- Only while it runs: ending one is always allowed. One a person's last day
  -- ended stays ended when that day is taken back after the group has closed
  -- (staff_left_back() and leaving_put_back() take this refusal as "taken").
  if v_closed_on is not null
     and (tg_op = 'INSERT' or coalesce(new.valid_to, 'infinity'::date) > coalesce(old.valid_to, 'infinity'::date)) then
    raise exception 'that house, club or team is closed (group %)', new.student_group_id
      using errcode = 'check_violation', hint = 'student_group_closed';
  end if;
  return new;
end;
$$;
revoke execute on function public.responsibility_assignments_student_group_guard() from public, anon, authenticated, service_role;
create trigger responsibility_assignments_student_group_guard before insert or update on public.responsibility_assignments
  for each row execute function public.responsibility_assignments_student_group_guard();

-- The houses, clubs and teams the caller is in charge of today.
create or replace function public.student_groups_i_lead() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct sg.id
    from public.responsibility_assignments ra
    join public.my_staffing() me on me.staff_id = ra.staff_id and me.school_id = ra.school_id
    join public.student_groups sg on sg.id = ra.student_group_id and sg.school_id = ra.school_id
   where sg.closed_on is null
     and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.student_groups_i_lead() from public, anon, service_role;
grant execute on function public.student_groups_i_lead() to authenticated;
comment on function public.student_groups_i_lead() is
  'The houses, clubs and teams, still running, that the caller is in charge of today through a House master or mistress or Club or activity in-charge responsibility that names one.';

-- ─── §4 changing who is in one ──────────────────────────────────────────────

-- Takes a child out of one group from today: a place ends yesterday, or never
-- was, when it began today or is still to begin (as set_group_children() does).
create or replace function public.end_student_group_places(p_group uuid, p_student uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  delete from public.student_group_members
   where group_id = p_group and student_id = p_student and valid_from >= v_today;
  update public.student_group_members set valid_to = v_today - 1
   where group_id = p_group and student_id = p_student and coalesce(valid_to, 'infinity'::date) >= v_today;
end;
$$;
revoke execute on function public.end_student_group_places(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.change_student_group_children(p_school uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_admin boolean := coalesce(public.is_admin(p_school), false);
  v_by uuid := public.my_staff_id(p_school);
  v_groups uuid[];
  v_c record;
  v_h record;
  v_a record;
  v_member uuid;
  v_here boolean;
  v_new boolean;
  v_joined jsonb := '[]';
  v_left jsonb := '[]';
begin
  if v_by is null then
    raise exception 'only the admin or the teacher in charge changes who is in a house, club or team'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) not between 1 and 500 then
    raise exception 'one save takes from 1 to 500 changes'
      using errcode = 'check_violation', hint = 'student_group_changes_bad';
  end if;
  -- Each child once in each group, and joining one house at most.
  if exists (
       select 1 from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
        where x."group" is null or x.student is null or x.joins is null
     )
     or exists (
       select 1 from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
        group by x."group", x.student having count(*) > 1
     ) then
    raise exception 'each change names a group, a child and whether the child joins or leaves, once'
      using errcode = 'check_violation', hint = 'student_group_changes_bad';
  end if;

  -- The groups are locked in one order, so a group closing at this moment
  -- waits, or is seen closed.
  select array_agg(g.id) into v_groups
    from (
      select sg.id from public.student_groups sg
       where sg.school_id = p_school
         and sg.id in (select x."group" from jsonb_to_recordset(p_changes) as x("group" uuid))
       order by sg.id
       for no key update
    ) g;
  if exists (
    select 1 from jsonb_to_recordset(p_changes) as x("group" uuid)
     where not (x."group" = any(coalesce(v_groups, '{}')))
  ) then
    raise exception 'that house, club or team is not there'
      using errcode = 'check_violation', hint = 'student_group_gone';
  end if;
  -- Which house a child is in is the admin's alone.
  if not v_admin and exists (
    select 1 from public.student_groups sg
     where sg.id = any(v_groups)
       and (sg.kind = 'house' or sg.id not in (select public.student_groups_i_lead()))
  ) then
    raise exception 'only the admin or the teacher in charge changes who is in a house, club or team'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if exists (select 1 from public.student_groups sg where sg.id = any(v_groups) and sg.closed_on is not null) then
    raise exception 'that house, club or team is closed'
      using errcode = 'check_violation', hint = 'student_group_closed';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
      join public.student_groups sg on sg.id = x."group" and sg.kind = 'house'
     where x.joins
     group by x.student having count(*) > 1
  ) then
    raise exception 'a child is in one house at a time'
      using errcode = 'check_violation', hint = 'student_one_house';
  end if;
  perform 1 from public.students stu
   where stu.school_id = p_school
     and stu.id in (select x.student from jsonb_to_recordset(p_changes) as x(student uuid))
   order by stu.id
     for no key update;

  -- Those who leave, first.
  for v_c in
    select distinct m.group_id, m.student_id
      from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
      join public.student_group_members m on m.group_id = x."group" and m.student_id = x.student
     where not x.joins and coalesce(m.valid_to, 'infinity'::date) >= v_today
     order by m.student_id, m.group_id
  loop
    perform public.end_student_group_places(v_c.group_id, v_c.student_id);
    v_left := v_left || jsonb_build_object('group', v_c.group_id, 'student', v_c.student_id);
  end loop;

  for v_c in
    select x."group" as group_id, x.student as student_id, sg.kind
      from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
      join public.student_groups sg on sg.id = x."group"
     where x.joins
     order by x.student, x."group"
  loop
    -- Joining a house is leaving the one the child was in.
    if v_c.kind = 'house' then
      for v_h in
        select distinct m.group_id
          from public.student_group_members m
          join public.student_groups sg on sg.id = m.group_id and sg.kind = 'house'
         where m.student_id = v_c.student_id and m.group_id <> v_c.group_id
           and coalesce(m.valid_to, 'infinity'::date) >= v_today
         order by m.group_id
      loop
        perform public.end_student_group_places(v_h.group_id, v_c.student_id);
        v_left := v_left || jsonb_build_object('group', v_h.group_id, 'student', v_c.student_id);
      end loop;
    end if;
    -- A place for each stay at the school not over yet, from today or from
    -- its first day: a child whose last day is recorded and who is already
    -- admitted again from a later day has two. The guard ends a place with
    -- its stay.
    v_here := false;
    v_new := false;
    for v_a in
      select greatest(v_today, a.admitted_on) as first_day, coalesce(a.left_on, 'infinity'::date) as last_day
        from public.student_admissions a
        join public.students stu on stu.id = a.student_id and stu.school_id = a.school_id and stu.archived_at is null
       where a.student_id = v_c.student_id and a.school_id = p_school and a.entered_in_error_at is null
         and coalesce(a.left_on, 'infinity'::date) >= v_today
       order by a.admitted_on
    loop
      v_here := true;
      continue when exists (
        select 1 from public.student_group_members m
         where m.group_id = v_c.group_id and m.student_id = v_c.student_id
           and m.valid_from <= v_a.last_day and coalesce(m.valid_to, 'infinity'::date) >= v_a.first_day
      );
      insert into public.student_group_members (school_id, group_id, student_id, valid_from)
      values (p_school, v_c.group_id, v_c.student_id, v_a.first_day)
      returning id into v_member;
      v_new := true;
      -- Taken out and put back the same day, a captain is still the captain.
      insert into public.student_group_posts (school_id, member_id, post, valid_from)
      select p_school, v_member, p.post, v_a.first_day
        from public.student_group_members m
        join public.student_group_posts p on p.member_id = m.id and coalesce(p.valid_to, 'infinity'::date) >= v_today
       where m.group_id = v_c.group_id and m.student_id = v_c.student_id
         and v_a.first_day = v_today and m.valid_to = v_today - 1;
    end loop;
    if not v_here then
      raise exception 'this child is not at the school (child %)', v_c.student_id
        using errcode = 'check_violation', hint = 'student_group_child_gone';
    end if;
    if v_new then
      v_joined := v_joined || jsonb_build_object('group', v_c.group_id, 'student', v_c.student_id);
    end if;
  end loop;

  -- One line in the ledger for each group that changed.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select p_school, v_by, 'student_group', x.group_id, 'student_group.children_changed',
         jsonb_build_object(
           'joined', coalesce(jsonb_agg(x.student_id) filter (where x.joined), '[]'),
           'left', coalesce(jsonb_agg(x.student_id) filter (where not x.joined), '[]'))
    from (
      select (j ->> 'group')::uuid as group_id, j ->> 'student' as student_id, true as joined from jsonb_array_elements(v_joined) j
      union all
      select (l ->> 'group')::uuid, l ->> 'student', false from jsonb_array_elements(v_left) l
    ) x
   group by x.group_id;
  return jsonb_build_object('joined', jsonb_array_length(v_joined), 'left', jsonb_array_length(v_left));
end;
$$;
revoke execute on function public.change_student_group_children(uuid, jsonb) from public, anon, service_role;
grant execute on function public.change_student_group_children(uuid, jsonb) to authenticated;
comment on function public.change_student_group_children(uuid, jsonb) is
  'Saves who joins and who leaves a school''s houses, clubs and teams, from today, all of it or none: a list of {group, student, joins}, up to 500. A child who joins a house leaves the one he was in. The admin changes any; the teacher in charge changes the children of their own club or team, and no house. One ledger line for each group that changed.';

create or replace function public.set_student_group_post(p_member uuid, p_post text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_m record;
  v_places uuid[];
begin
  select m.id, m.school_id, m.group_id, m.student_id, m.valid_from, m.valid_to into v_m
    from public.student_group_members m
   where m.id = p_member
     for no key update;
  -- One answer for a place that is not there and one the caller may not lead.
  if not found or not (public.is_admin(v_m.school_id) or v_m.group_id in (select public.student_groups_i_lead())) then
    raise exception 'only the admin or the teacher in charge names a captain'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if v_m.valid_to < v_today then
    raise exception 'this child is no longer in that house, club or team (place %)', p_member
      using errcode = 'check_violation', hint = 'student_group_child_gone';
  end if;
  if exists (
    select 1 from public.student_group_posts p
     where p.member_id = p_member and p.post = p_post and coalesce(p.valid_to, 'infinity'::date) >= v_today
  ) then
    return;
  end if;
  -- A child taken out and put back today has the place that ended yesterday
  -- too, and it is from there that change_student_group_children() gives the
  -- post back when he goes out and in once more: both say the same.
  select array_agg(m.id) into v_places
    from public.student_group_members m
   where m.id = p_member
      or (v_m.valid_from = v_today and m.valid_to = v_today - 1
          and m.group_id = v_m.group_id and m.student_id = v_m.student_id);
  delete from public.student_group_posts where member_id = any(v_places) and valid_from >= v_today;
  update public.student_group_posts set valid_to = v_today - 1
   where member_id = any(v_places) and coalesce(valid_to, 'infinity'::date) >= v_today;
  if p_post is not null then
    insert into public.student_group_posts (school_id, member_id, post, valid_from)
    select v_m.school_id, x.id, p_post, greatest(v_today, v_m.valid_from) from unnest(v_places) as x(id);
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_m.school_id, public.my_staff_id(v_m.school_id), 'student_group', v_m.group_id, 'student_group.post_changed',
          jsonb_build_object('student_id', v_m.student_id, 'post', p_post));
end;
$$;
revoke execute on function public.set_student_group_post(uuid, text) from public, anon, service_role;
grant execute on function public.set_student_group_post(uuid, text) to authenticated;
comment on function public.set_student_group_post(uuid, text) is
  'Names a child in a house, club or team its captain or vice-captain from today, or, with no post, takes the post away. The admin, or the teacher in charge of that group. A child holds one post in a group at a time; a group may have several captains.';

-- A group closes on the day it is closed, and opens again with no day.
create or replace function public.student_groups_close_today() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.closed_on is not null then
    new.closed_on := coalesce(old.closed_on, (now() at time zone 'Asia/Kolkata')::date);
  end if;
  return new;
end;
$$;
revoke execute on function public.student_groups_close_today() from public, anon, authenticated, service_role;
create trigger student_groups_close_today before update of closed_on on public.student_groups
  for each row execute function public.student_groups_close_today();

create or replace function public.student_groups_closed_ends() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.student_group_members where group_id = new.id and valid_from >= new.closed_on;
  update public.student_group_members set valid_to = new.closed_on - 1
   where group_id = new.id and coalesce(valid_to, 'infinity'::date) >= new.closed_on;
  delete from public.responsibility_assignments where student_group_id = new.id and valid_from >= new.closed_on;
  update public.responsibility_assignments set valid_to = new.closed_on - 1
   where student_group_id = new.id and coalesce(valid_to, 'infinity'::date) >= new.closed_on;
  return null;
end;
$$;
revoke execute on function public.student_groups_closed_ends() from public, anon, authenticated, service_role;
create trigger student_groups_closed_ends after update of closed_on on public.student_groups
  for each row when (old.closed_on is null and new.closed_on is not null)
  execute function public.student_groups_closed_ends();

-- ─── §5 a child's last day ──────────────────────────────────────────────────

-- A last day is recorded once and never moved (student_admissions_guard()),
-- so nothing is ever to be given back. A place given after it is recorded
-- ends with it too (student_group_members_guard()).
create or replace function public.student_admissions_left_ends_student_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- An admission entered in error never was, nor were its places.
  delete from public.student_group_members
   where student_id = new.student_id and school_id = new.school_id
     and (new.entered_in_error_at is not null or valid_from > new.left_on);
  update public.student_group_members set valid_to = new.left_on
   where student_id = new.student_id and school_id = new.school_id
     and coalesce(valid_to, 'infinity'::date) > new.left_on;
  return null;
end;
$$;
revoke execute on function public.student_admissions_left_ends_student_groups() from public, anon, authenticated, service_role;
comment on function public.student_admissions_left_ends_student_groups() is
  'A child''s last day at the school ends their places in houses, clubs and teams, and takes away one that would begin after it; an admission entered in error takes them all away.';
create trigger student_admissions_left_ends_student_groups
  after update of left_on on public.student_admissions
  for each row
  when (old.left_on is null and new.left_on is not null)
  execute function public.student_admissions_left_ends_student_groups();

-- As 20261201150000 left it, with his house, clubs and teams.
create or replace function public.child_leaving_stands(p_school uuid, p_student uuid, p_day date)
returns table (item text, ref uuid, on_day date, title text, group_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or not public.has_ability(p_school, 'pupils.admit') then
    raise exception 'only whoever records a child leaving reads what depends on them'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if p_day is null or not exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = p_school) then
    return;
  end if;

  -- His groups: each membership still open in the year of the day ends on
  -- his last day (the save ends his place, and the groups with it).
  return query
  select distinct on (se.teaching_group_id) 'group'::text, se.teaching_group_id, null::date, null::text, se.teaching_group_id
    from public.subject_enrollments se
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and se.valid_to is null
     and p_day between ses.starts_on and ses.ends_on
   order by se.teaching_group_id;

  -- His house, clubs and teams: his place in each ends with his last day too.
  return query
  select distinct on (sg.id) 'student_group'::text, sg.id, null::date, sg.name, null::uuid
    from public.student_group_members m
    join public.student_groups sg on sg.id = m.group_id and sg.school_id = m.school_id
   where m.school_id = p_school and m.student_id = p_student
     and (m.valid_to is null or m.valid_to > p_day)
   order by sg.id;

  -- The tests that would refuse the save: a mark of his in a test of one of
  -- those groups that the ending membership no longer covers (the rule of
  -- subject_enrollments_guard() and left_child_leaves_groups()): held after
  -- the day, or, for a membership that begins after the day and so is
  -- removed, held from its first day or not yet given a date.
  return query
  -- Its name and day only when the person may read the test (assessments_read):
  -- otherwise the group alone, so the list tells nobody more.
  select distinct on (a.id) 'test'::text, a.id,
         case when rd.ok then a.conducted_on end, case when rd.ok then a.name end, a.teaching_group_id
    from public.subject_enrollments se
    join public.assessments a on a.teaching_group_id = se.teaching_group_id and a.school_id = se.school_id
    join public.marks mk on mk.assessment_id = a.id and mk.student_id = p_student
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
    cross join lateral (
      select a.teaching_group_id in (select public.groups_i_may_mark())
             or (a.published_at is not null and a.teaching_group_id in (select public.groups_i_see_published())) as ok
    ) rd
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and se.valid_to is null
     and p_day between ses.starts_on and ses.ends_on
     and case
           when se.valid_from > p_day and se.source = 'chosen' then
             a.conducted_on >= se.valid_from
             or (a.conducted_on is null and not exists (
                   select 1 from public.subject_enrollments o
                    where o.student_id = p_student and o.teaching_group_id = se.teaching_group_id
                      and o.id <> se.id and o.status = 'active'))
           else
             a.conducted_on > p_day
             and not exists (
               select 1 from public.subject_enrollments o
                where o.student_id = p_student and o.teaching_group_id = se.teaching_group_id
                  and o.id <> se.id and o.status = 'active'
                  and a.conducted_on between o.valid_from and coalesce(o.valid_to, a.conducted_on))
         end
   order by a.id;

  -- Notices still collecting his family's answer after the day: they stay
  -- open. Only those the person may read, so the list tells nobody more.
  return query
  select distinct on (nt.id) 'notice'::text, nt.id, nt.due_on, nt.title, null::uuid
    from public.notice_recipients nr
    join public.notices nt on nt.id = nr.notice_id and nt.school_id = nr.school_id
   where nr.school_id = p_school and nr.student_id = p_student and nr.done_at is null
     and nt.withdrawn_at is null and nt.due_on is not null and nt.due_on >= greatest(p_day + 1, v_today)
     -- Only what the person may already read (the notices read rule).
     and (nt.id in (select public.notices_i_sent()) or nt.school_id in (select public.schools_i_admin())
          or nt.school_id in (select public.schools_i_principal()) or public.notice_held_by_me(nt.id))
   order by nt.id;

  -- Documents being signed for him: the signing carries on. Only those the
  -- person may read.
  return query
  select 'signing'::text, g.id, null::date, i.title, null::uuid
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
   where g.school_id = p_school and i.student_id = p_student
     and g.withdrawn_at is null and g.completed_at is null
     -- Only signings the person may read (the signings read rule).
     and public.signing_reaches_me(g.id)
   order by g.sent_at, g.id;

  -- Meetings that invite him by name, next held after the day: his family
  -- stays invited.
  return query
  select 'meeting'::text, m.id, nd.day, m.title, null::uuid
    from public.meetings m
    cross join lateral (
      select min(gd.day)::date as day
        from generate_series(greatest(p_day + 1, v_today, m.starts_on), coalesce(m.until_on, m.starts_on), interval '1 day') as gd(day)
       where public.meeting_falls_on(m.starts_on, m.weekdays, m.until_on, gd.day::date)
         and not exists (select 1 from public.meeting_days_off o where o.meeting_id = m.id and o.on_date = gd.day::date)
    ) nd
   where m.school_id = p_school and m.cancelled_at is null and nd.day is not null
     -- Only meetings the person set up: nobody else is shown whom a meeting invites (staff_meetings()).
     and m.organiser_staff_id = public.my_staff_id(p_school)
     and exists (
       select 1 from public.meeting_invites mi
        where mi.meeting_id = m.id and mi.school_id = p_school and mi.audience = 'child' and p_student = any(mi.targets))
   order by nd.day, m.id;

  -- Open requests about him, from his family or to them: they stay open.
  return query
  select 'request'::text, r.id, r.needed_by, r.title, null::uuid
    from public.requests r
   where r.school_id = p_school and r.state = 'open'
     -- Only the requests the person is part of (requests_i_see()).
     and r.id in (select public.requests_i_see())
     and (r.about_student_id = p_student or r.asker_student_id = p_student
          or exists (select 1 from public.request_recipients rr
                      where rr.request_id = r.id and rr.school_id = p_school and rr.current and rr.student_id = p_student))
   order by r.sent_at, r.id;
end;
$$;

revoke execute on function public.child_leaving_stands(uuid, uuid, date) from public, anon;
grant execute on function public.child_leaving_stands(uuid, uuid, date) to authenticated;
comment on function public.child_leaving_stands(uuid, uuid, date) is
  'For whoever records a child leaving (pupils.admit): what already depends on the child after the day being typed, before Save: his groups, his house, clubs and teams (they end), the tests that would refuse the save, notices still waiting on his family, documents being signed for him, meetings that invite him by name, and open requests about him or his family (they go on). It moves nothing (L7b).';

-- ─── §6 what the screens read ───────────────────────────────────────────────

create or replace function public.student_group_children(p_group uuid)
returns table (
  member_id uuid, student_id uuid, full_name text, admission_no text, section_id uuid, roll_no text,
  valid_from date, valid_to date, post text
)
language sql stable security definer set search_path = '' as $$
  select m.id, stu.id, stu.full_name, stu.admission_no, e.section_id, e.roll_no, m.valid_from, m.valid_to, p.post
    from public.student_group_members m
    join public.students stu on stu.id = m.student_id and stu.school_id = m.school_id
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
    left join lateral (
      select en.section_id, en.roll_no
        from public.enrollments en
        join public.schools sch on sch.id = en.school_id and sch.current_session_id = en.session_id
       where en.student_id = m.student_id and en.school_id = m.school_id
         and t.day between en.valid_from and coalesce(en.valid_to, t.day)
       order by en.valid_from desc limit 1
    ) e on true
    left join public.sections sec on sec.id = e.section_id
    left join public.class_levels cl on cl.id = sec.class_level_id
    left join public.student_group_posts p
      on p.member_id = m.id
     and greatest(t.day, m.valid_from) between p.valid_from and coalesce(p.valid_to, 'infinity'::date)
   where m.group_id = p_group and public.is_school_staff(m.school_id)
     and coalesce(m.valid_to, t.day) >= t.day
     -- Once, by the place running today, for a child who has another from a later day.
     and not exists (
       select 1 from public.student_group_members o
        where o.group_id = m.group_id and o.student_id = m.student_id
          and o.valid_from < m.valid_from and coalesce(o.valid_to, t.day) >= t.day
     )
   order by cl.sort_order, sec.name, stu.full_name, stu.id;
$$;
revoke execute on function public.student_group_children(uuid) from public, anon, service_role;
grant execute on function public.student_group_children(uuid) to authenticated;
comment on function public.student_group_children(uuid) is
  'For the school''s staff: the children in a house, club or team today, or from a day still to come, each with the Section they are in today and their post, in the order of the Classes.';

create or replace function public.student_group_sizes(p_school uuid)
returns table (group_id uuid, children integer)
language sql stable security definer set search_path = '' as $$
  select sg.id, count(m.id)::integer
    from public.student_groups sg
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
    left join public.student_group_members m
      on m.group_id = sg.id and m.school_id = sg.school_id
     and t.day between m.valid_from and coalesce(m.valid_to, t.day)
   where sg.school_id = p_school and sg.closed_on is null and public.is_school_staff(p_school)
   group by sg.id;
$$;
revoke execute on function public.student_group_sizes(uuid) from public, anon, service_role;
grant execute on function public.student_group_sizes(uuid) to authenticated;
comment on function public.student_group_sizes(uuid) is
  'For the school''s staff: how many children are in each running house, club and team today, none included.';

create or replace function public.houses_by_section(p_school uuid)
returns table (section_id uuid, group_id uuid, children integer)
language sql stable security definer set search_path = '' as $$
  select e.section_id, h.group_id, count(*)::integer
    from public.enrollments e
    -- A place left open runs to its year's last day, never past it.
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
    left join lateral (
      select m.group_id
        from public.student_group_members m
        join public.student_groups sg on sg.id = m.group_id and sg.kind = 'house'
       where m.student_id = e.student_id and m.school_id = e.school_id
         and t.day between m.valid_from and coalesce(m.valid_to, t.day)
    ) h on true
   where e.school_id = p_school and public.is_school_staff(p_school)
     and t.day between e.valid_from and coalesce(e.valid_to, t.day)
   group by e.section_id, h.group_id;
$$;
revoke execute on function public.houses_by_section(uuid) from public, anon, service_role;
grant execute on function public.houses_by_section(uuid) to authenticated;
comment on function public.houses_by_section(uuid) is
  'For the school''s staff: how many children of each Section are in each house today; the row with no house counts those who have none yet.';

create or replace function public.parent_child_groups(stu uuid)
returns table (group_id uuid, kind text, name text, colour text, note text, post text, in_charge text[])
language sql stable security definer set search_path = '' as $$
  select sg.id, sg.kind, sg.name, sg.colour, sg.note, p.post,
         array(
           select st.full_name
             from public.responsibility_assignments ra
             join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
            where ra.student_group_id = sg.id and ra.school_id = sg.school_id and st.full_name is not null
              and t.day between ra.valid_from and coalesce(ra.valid_to, t.day)
            order by st.full_name
         )
    from public.student_group_members m
    join public.student_groups sg on sg.id = m.group_id and sg.school_id = m.school_id
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
    left join public.student_group_posts p
      on p.member_id = m.id and t.day between p.valid_from and coalesce(p.valid_to, t.day)
   where m.student_id = stu and public.is_guardian_of(m.school_id, stu)
     and t.day between m.valid_from and coalesce(m.valid_to, t.day)
   order by array_position(array['house', 'club', 'team'], sg.kind), sg.name, sg.id;
$$;
revoke execute on function public.parent_child_groups(uuid) from public, anon, service_role;
grant execute on function public.parent_child_groups(uuid) to authenticated;
comment on function public.parent_child_groups(uuid) is
  'A parent''s read of their own child''s house, clubs and teams today: its name, a house''s colour, its note, the child''s post and who is in charge; nothing for anyone else.';
