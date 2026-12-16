-- A parent with no counted link left at a school gets a last day there (#1182).
--
-- Why: a family's diary and Rahat's records of them at a school (chats, cards,
-- scheduled tasks, own skills) go seven days after the 90 days that follow
-- their last child's last day (20261202210000, family_last_day() and
-- family_leaver_due()). That count uses only the links the parent said yes to
-- and did not later deny. A parent with no such link left (he pressed "no" on
-- the invitation, which denies every one of his links, or the office removed
-- his link or gave his parent record to another login) never got a last day,
-- so his diary and records there stayed for ever, though his Rahat bar there
-- was already off and he could not remove them himself.
--
-- The choice (the coordinator's, option (a), 16 December 2026): the day a
-- parent's last counted link at a school ended counts like a last day, so his
-- diary and records there go 97 days later; linked again and saying yes before
-- then, nothing goes.
--
-- How: family_links_ended keeps, for each school and person, the day their
-- last counted link there ended. Triggers fill it when a link is denied,
-- removed or moved to another login, or when a parent record is given to
-- another login or removed, never later than the family's last day just
-- before, and clear it when the person has a counted link
-- again, a parent record given back to their login included.
-- family_last_day() answers that day when the person has no counted link at
-- the school; every caller (family_leaver_due(), the upkeep's
-- cancelling of waiting cards and tasks) follows it. Nobody reads the table
-- but these functions.

create table public.family_links_ended (
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null,
  ended_on date not null,
  primary key (school_id, user_id)
);
alter table public.family_links_ended enable row level security;
revoke all on table public.family_links_ended from public, anon, authenticated, service_role;
comment on table public.family_links_ended is
  'For each school and person, the day (India) their last counted parent link there ended: denied by them, removed, or moved to another login. family_last_day() treats it as their last day while they have no counted link there (#1182). Read and written only by definer functions and triggers.';

-- How many links a person said yes to, and did not later deny, at a school:
-- the links family_last_day() counts.
create function public.family_counted_links(s uuid, p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
   where g.user_id = p_user and sg.school_id = s
     and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
     and not (sg.denied_at is not null and sg.denied_by = g.user_id);
$$;
revoke execute on function public.family_counted_links(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_counted_links(uuid, uuid) is
  'How many links a person said yes to and did not later deny at a school: the links family_last_day() counts (#1182).';

-- After a person's links at a school change: a counted link clears their
-- ended day.
create function public.family_links_ended_clear(s uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if s is not null and p_user is not null and public.family_counted_links(s, p_user) > 0 then
    delete from public.family_links_ended e where e.school_id = s and e.user_id = p_user;
  end if;
end;
$$;
revoke execute on function public.family_links_ended_clear(uuid, uuid) from public, anon, authenticated, service_role;

-- Losing the last counted link stamps the day it ended, but never later than
-- the family's last day just before (their children's newest recorded last
-- day, when every one of them had one): a family whose child had already left
-- keeps that child's last day, so losing the link does not give them more time.
create function public.family_links_ended_stamp(s uuid, p_user uuid, p_last date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if s is null or p_user is null or public.family_counted_links(s, p_user) > 0 then
    return;
  end if;
  insert into public.family_links_ended (school_id, user_id, ended_on)
  values (s, p_user, least((now() at time zone 'Asia/Kolkata')::date, p_last))
  on conflict (school_id, user_id) do update set ended_on = excluded.ended_on;
end;
$$;
revoke execute on function public.family_links_ended_stamp(uuid, uuid, date) from public, anon, authenticated, service_role;

-- A link said yes to or given back: clear the new owner's ended day.
create function public.student_guardians_family_links_back() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.family_links_ended_clear(
    new.school_id, (select g.user_id from public.guardians g where g.id = new.guardian_id and g.school_id = new.school_id)
  );
  return null;
end;
$$;
revoke execute on function public.student_guardians_family_links_back() from public, anon, authenticated, service_role;
create trigger student_guardians_family_links_back
  after insert or update on public.student_guardians
  for each row execute function public.student_guardians_family_links_back();

-- Links denied, removed or moved, once per statement: for each person who lost
-- a counted link and has none left, the family's last day just before the
-- statement is read from the counted links it changed (parent_deny_links()
-- denies every link of theirs in one statement), the newest of their
-- children's recorded last days while every one had one. A link already
-- denied, or one he never said yes to, was not counted, so removing it later
-- changes nothing: the day of his no stands.
create function public.student_guardians_family_links_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select o.school_id, g.user_id,
           case when count(*) = count(public.child_recorded_last_day(o.school_id, o.student_id))
                then max(public.child_recorded_last_day(o.school_id, o.student_id)) end as last_day
      from old_links o
      join public.guardians g on g.id = o.guardian_id and g.school_id = o.school_id
     where o.confirmed_at is not null and o.confirmed_by = g.user_id
       and not (o.denied_at is not null and o.denied_by = g.user_id)
     group by o.school_id, g.user_id
  loop
    perform public.family_links_ended_stamp(r.school_id, r.user_id, r.last_day);
  end loop;
  return null;
end;
$$;
revoke execute on function public.student_guardians_family_links_ended() from public, anon, authenticated, service_role;
create trigger student_guardians_family_links_ended_on_update
  after update on public.student_guardians
  referencing old table as old_links
  for each statement execute function public.student_guardians_family_links_ended();
create trigger student_guardians_family_links_ended_on_delete
  after delete on public.student_guardians
  referencing old table as old_links
  for each statement execute function public.student_guardians_family_links_ended();

-- A parent record given to another login, or removed: runs before the change,
-- while its links still show, so a removal whose links go with it (on delete
-- cascade) is noted too. The old login loses the record's links when no other
-- record of theirs at the school holds a counted one.
create function public.guardians_family_links_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.user_id is not null
     and (tg_op = 'DELETE' or new.user_id is distinct from old.user_id)
     and exists (
       select 1 from public.student_guardians sg
        where sg.guardian_id = old.id and sg.school_id = old.school_id
          and sg.confirmed_at is not null and sg.confirmed_by = old.user_id
          and not (sg.denied_at is not null and sg.denied_by = old.user_id)
     )
     and not exists (
       select 1 from public.student_guardians sg
         join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where g.user_id = old.user_id and sg.school_id = old.school_id and g.id <> old.id
          and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
          and not (sg.denied_at is not null and sg.denied_by = g.user_id)
     ) then
    -- Before the change, so family_last_day() still reads this record's links.
    insert into public.family_links_ended (school_id, user_id, ended_on)
    values (old.school_id, old.user_id,
            least((now() at time zone 'Asia/Kolkata')::date, public.family_last_day(old.school_id, old.user_id)))
    on conflict (school_id, user_id) do update set ended_on = excluded.ended_on;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke execute on function public.guardians_family_links_ended() from public, anon, authenticated, service_role;
create trigger guardians_family_links_ended
  before update of user_id or delete on public.guardians
  for each row execute function public.guardians_family_links_ended();

-- A parent record given back to a login whose links still carry its yes: the
-- login has counted links again, so its ended day is cleared.
create function public.guardians_family_links_back() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.family_links_ended_clear(new.school_id, new.user_id);
  return null;
end;
$$;
revoke execute on function public.guardians_family_links_back() from public, anon, authenticated, service_role;
create trigger guardians_family_links_back
  after update of user_id on public.guardians
  for each row when (new.user_id is distinct from old.user_id)
  execute function public.guardians_family_links_back();

-- The newest recorded last day among a person's counted children at a school,
-- while every one has one; with no counted child left, the day their last
-- counted link ended.
create or replace function public.family_last_day(s uuid, p_user uuid) returns date
language sql stable security definer set search_path = '' as $$
  select case
           when count(*) > 0 and count(k.last_day) = count(*) then max(k.last_day)
           when count(*) = 0 then (select e.ended_on from public.family_links_ended e where e.school_id = s and e.user_id = p_user)
         end
  from (
    select public.child_recorded_last_day(sg.school_id, sg.student_id) as last_day
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
     where g.user_id = p_user and sg.school_id = s
       and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ) k;
$$;
revoke execute on function public.family_last_day(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_last_day(uuid, uuid) is
  'The newest recorded last day (child_recorded_last_day) among a person''s confirmed children at a school, while every one of them has one; with none left, the day their last counted link there ended (family_links_ended, #1182); empty otherwise. The leaving plan, L10a.';
