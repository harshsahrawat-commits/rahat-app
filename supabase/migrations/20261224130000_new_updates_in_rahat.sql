-- New updates in Rahat (later lane L-D, a94; Harsh's answer F-285 of
-- 5 December 2026; docs/adapting-plan.md, section 5.8, row F3): once a change
-- the school's feedback asked for is built, tested and released, as a beta or
-- a proper version, the Rahat team tells the users of Rahat at that school
-- "These are the new updates in Rahat". Nobody gets a reply about their own
-- piece of feedback; this message is how a school hears back.
--
-- WHO READS AN UPDATE. Everyone at the school by default: each member of its
-- staff today, and each parent who has said yes to a child still at the
-- school ("all the users of Rahat for that particular school", Harsh). The
-- team may narrow one update to the staff or to the families when the change
-- touches only them (the coordinator's settling of 22 December 2026, which
-- Harsh can change; the choice is one column with Everyone as its default).
-- Someone who has left the school, or whose child has left it, reads none: a
-- family reads its child's own pages for 90 days after his last day, but the
-- updates stop with the last day, as sending feedback does.
-- Nobody at another school reads it.
--
-- WHAT IT ADDS.
--   §1 rahat_updates: one row per update, write-once. Nobody holds any right
--      on it; it is written by team_release_update() and read through
--      team_rahat_updates() and my_rahat_updates().
--   §2 team_release_update(): the Rahat team releases one update for one
--      school. A repeated Release with the same key finds the first row.
--   §3 team_rahat_updates(): the Rahat team reads a school's updates.
--   §4 my_rahat_updates(): a member of the school's staff today (the staff
--      side) or a parent of a child still at the school (the parent side)
--      reads the updates meant for that side, newest first.
--
-- SAFE FOR THE DEPLOYED APP. Everything here is new; the app on production
-- calls nothing new until the code that comes with it is deployed. Its
-- reverse is supabase/reverse/20261224130000_new_updates_in_rahat.sql.

-- §1 ─────────────────────────────────────────────────────────────────────────

create table public.rahat_updates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- One short line: what is new ("You can now ask Rahat for a change in your own words").
  title text not null,
  -- What changed and where to find it, in plain words for the school's users.
  words text not null,
  -- Released as a beta, or as a proper version (Harsh: "as beta or a proper version").
  release text not null,
  -- Who at the school reads it: everyone, only the staff, or only the families.
  for_whom text not null default 'everyone',
  -- The Rahat team member who released it; kept if their sign-in is removed.
  released_by uuid references auth.users(id) on delete set null,
  -- The team page's own id for this Release, so a second press writes nothing new.
  release_key uuid not null,
  released_at timestamptz not null default now(),
  unique (id, school_id),
  unique (school_id, release_key),
  -- Line breaks and tabs are taken off both ends as spaces are: an update made
  -- only of them would be blank, and a released one can never be taken back.
  constraint rahat_updates_title_check check (title = btrim(title, E' \t\r\n\f\u000b\u00a0') and char_length(title) between 1 and 120),
  constraint rahat_updates_words_check check (words = btrim(words, E' \t\r\n\f\u000b\u00a0') and char_length(words) between 1 and 2000),
  constraint rahat_updates_release_check check (release in ('beta', 'full')),
  constraint rahat_updates_for_check check (for_whom in ('everyone', 'staff', 'families'))
);
comment on table public.rahat_updates is
  'The new updates in Rahat the Rahat team released for one school, as a beta or a proper version (Harsh''s answer F-285; docs/adapting-plan.md, section 5.8, row F3), for everyone at the school or only its staff or only its families. Written only by team_release_update(), never changed or deleted (only the name of who released it is emptied when their sign-in is removed); read by the team through team_rahat_updates() and by the school''s users through my_rahat_updates().';

alter table public.rahat_updates enable row level security;
create index rahat_updates_school_idx on public.rahat_updates (school_id, released_at desc);

-- Nobody holds a right on it: every read and write goes through §2 to §4.
revoke all on public.rahat_updates from anon, authenticated, service_role;

-- A released update stays as it was released. Its one change is the name of
-- the team member who released it being emptied, which is what removing their
-- sign-in does (on delete set null). Nobody holds the right to delete an
-- update either; deleting a school removes its updates with it, which is why
-- the trigger refuses changes only.
create or replace function public.rahat_update_stays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.released_by is null and to_jsonb(new) - 'released_by' = to_jsonb(old) - 'released_by' then
    return new;
  end if;
  raise exception 'an update in Rahat is never changed once released'
    using errcode = 'check_violation', hint = 'rahat_update_released';
end;
$$;
revoke execute on function public.rahat_update_stays() from public, anon, authenticated, service_role;
comment on function public.rahat_update_stays() is
  'Refuses any change to a released update in Rahat (hint rahat_update_released), except emptying who released it when that sign-in is removed. Fired only by its trigger on rahat_updates, before an update; nobody holds the right to delete a row, and deleting a school removes its updates with it.';
create trigger rahat_updates_stay before update on public.rahat_updates
  for each row execute function public.rahat_update_stays();

-- §2 ─────────────────────────────────────────────────────────────────────────

create or replace function public.team_release_update(
  p_school uuid, p_title text, p_words text, p_release text, p_for text, p_key uuid
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_title text := btrim(coalesce(p_title, ''), E' \t\r\n\f\u000b\u00a0');
  v_words text := btrim(coalesce(p_words, ''), E' \t\r\n\f\u000b\u00a0');
  v_id uuid;
begin
  if not public.is_rahat_team() then
    raise exception 'only the Rahat team releases an update in Rahat'
      using errcode = 'insufficient_privilege', hint = 'rahat_update_not_team';
  end if;
  if p_school is null or p_key is null or not exists (select 1 from public.schools s where s.id = p_school) then
    raise exception 'an update is released for a school, with a key'
      using errcode = 'check_violation', hint = 'rahat_update_no_school';
  end if;

  -- Releases with one key wait their turn, so a second press finds the first row.
  perform pg_advisory_xact_lock(hashtextextended('rahat-update:' || p_school::text || ':' || p_key::text, 0));
  select u.id into v_id from public.rahat_updates u where u.school_id = p_school and u.release_key = p_key;
  if found then
    return v_id;
  end if;

  if v_title = '' or v_words = '' then
    raise exception 'an update has a title and words'
      using errcode = 'check_violation', hint = 'rahat_update_empty';
  end if;
  if char_length(v_title) > 120 or char_length(v_words) > 2000 then
    raise exception 'an update''s title is at most 120 characters and its words at most 2,000'
      using errcode = 'check_violation', hint = 'rahat_update_too_long';
  end if;
  if p_release is null or p_release not in ('beta', 'full') then
    raise exception 'an update is a beta or a proper version'
      using errcode = 'check_violation', hint = 'rahat_update_release';
  end if;
  if p_for is null or p_for not in ('everyone', 'staff', 'families') then
    raise exception 'an update is for everyone, the staff or the families'
      using errcode = 'check_violation', hint = 'rahat_update_for';
  end if;

  insert into public.rahat_updates (school_id, title, words, release, for_whom, released_by, release_key)
  values (p_school, v_title, v_words, p_release, p_for, (select auth.uid()), p_key)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.team_release_update(uuid, text, text, text, text, uuid) from public, anon, service_role;
grant execute on function public.team_release_update(uuid, text, text, text, text, uuid) to authenticated;
comment on function public.team_release_update(uuid, text, text, text, text, uuid) is
  'For the Rahat team: releases one update in Rahat for one school (a title, its words, beta or full, for everyone, the staff or the families) and answers its id. A repeated call with the same key for the same school answers the first row''s id and writes nothing. Refuses anyone else (42501, hint rahat_update_not_team), no school or no key (rahat_update_no_school), an empty title or words, line breaks and tabs counted as empty (rahat_update_empty), more than 120 or 2,000 characters (rahat_update_too_long), and an unknown release (rahat_update_release) or audience (rahat_update_for).';

-- §3 ─────────────────────────────────────────────────────────────────────────

create or replace function public.team_rahat_updates(p_school uuid)
returns table (id uuid, title text, words text, release text, for_whom text, released_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_rahat_team() then
    raise exception 'only the Rahat team reads a school''s updates this way'
      using errcode = 'insufficient_privilege', hint = 'rahat_update_not_team';
  end if;
  return query
    select u.id, u.title, u.words, u.release, u.for_whom, u.released_at
      from public.rahat_updates u
     where u.school_id = p_school
     order by u.released_at desc, u.id;
end;
$$;
revoke execute on function public.team_rahat_updates(uuid) from public, anon, service_role;
grant execute on function public.team_rahat_updates(uuid) to authenticated;
comment on function public.team_rahat_updates(uuid) is
  'For the Rahat team: every update in Rahat released for one school, newest first, with who it is for. Refuses anyone else (42501, hint rahat_update_not_team).';

-- §4 ─────────────────────────────────────────────────────────────────────────

create or replace function public.my_rahat_updates(p_school uuid, p_side text)
returns table (id uuid, title text, words text, release text, released_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or p_school is null then
    return;
  end if;
  if p_side = 'staff' then
    -- A member of the school's staff today: someone whose last day is past reads none.
    if not public.is_school_staff(p_school) then
      return;
    end if;
    return query
      select u.id, u.title, u.words, u.release, u.released_at
        from public.rahat_updates u
       where u.school_id = p_school and u.for_whom in ('everyone', 'staff')
       order by u.released_at desc, u.id;
  elsif p_side = 'parent' then
    -- A parent who has said yes to a child still at the school, as for sending feedback.
    if not exists (
      select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id
       where g.user_id = v_me
         and sg.school_id = p_school
         and sg.confirmed_at is not null
         and sg.confirmed_by = g.user_id
         and not (sg.denied_at is not null and sg.denied_by = g.user_id)
         and stu.archived_at is null
         and public.child_still_at_school(sg.school_id, sg.student_id)
    ) then
      return;
    end if;
    return query
      select u.id, u.title, u.words, u.release, u.released_at
        from public.rahat_updates u
       where u.school_id = p_school and u.for_whom in ('everyone', 'families')
       order by u.released_at desc, u.id;
  else
    raise exception 'no such side' using errcode = 'check_violation', hint = 'rahat_update_side';
  end if;
end;
$$;
revoke execute on function public.my_rahat_updates(uuid, text) from public, anon, service_role;
grant execute on function public.my_rahat_updates(uuid, text) to authenticated;
comment on function public.my_rahat_updates(uuid, text) is
  'The updates in Rahat the signed-in person reads at one school, newest first: on the staff side, a member of its staff today reads those for everyone and for the staff; on the parent side, a parent who has said yes to a child still at the school reads those for everyone and for the families. Anyone else reads none. An unknown side is refused (hint rahat_update_side).';
