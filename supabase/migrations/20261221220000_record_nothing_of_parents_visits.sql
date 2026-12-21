-- Rahat records nothing about when a parent looks at things.
--
-- WHY THIS EXISTS. The owner decided on 5 December 2026 (audit F-076) that
-- Rahat keeps no record of when a parent last opened it: the parents' "For
-- your information" shows the day each item arrived instead of a "New" tag.
-- Until now note_visit() (20261027120000) wrote person_state.last_seen_at and
-- new_since for a parent as it does for staff, and the parents' lists used
-- new_since to tag "New". Staff keep their "New" tags exactly as today.
--
-- WHAT IT DOES.
--   §1 Deletes the visit times already kept for parents: every person_state
--      row of a person with no staff row at that school, of whatever kind
--      (the school's own kinds included). A person who is both staff and a
--      parent there keeps their row, as staff.
--   §2 person_state's three policies now ask for current staff of the school
--      (is_school_staff) in place of staff or a parent (belongs_to_school), so
--      the database itself refuses to keep a parent's row. cleared_items keeps
--      belongs_to_school: a parent still clears items.
--   §3 note_visit() writes nothing and answers null for anyone who is not
--      staff at the school, instead of raising a row-level security error.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The deployed parent endpoint calls
-- note_visit() for each school and reads the answer as null (everything
-- "New"); that still works, it just records nothing. Staff paths unchanged.
-- The reverse is supabase/reverse/20261221220000_...; it cannot bring back
-- the visit times deleted in §1, which is the point.

set lock_timeout = '10s';

-- §1 the visit times already kept for parents
-- (tested by running this statement as it stands: rls.integration.test.ts)
delete from public.person_state ps
 where not exists (
   select 1 from public.staff st
    where st.user_id = ps.user_id
      and st.school_id = ps.school_id
 );

-- §2 only staff keep a row
drop policy person_state_own_read on public.person_state;
drop policy person_state_own_insert on public.person_state;
drop policy person_state_own_update on public.person_state;

create policy person_state_own_read on public.person_state for select
  to authenticated
  using (user_id = (select auth.uid()) and public.is_school_staff(school_id));

create policy person_state_own_insert on public.person_state for insert
  to authenticated
  with check (user_id = (select auth.uid()) and public.is_school_staff(school_id));

create policy person_state_own_update on public.person_state for update
  to authenticated
  using (user_id = (select auth.uid()) and public.is_school_staff(school_id))
  with check (user_id = (select auth.uid()) and public.is_school_staff(school_id));

comment on table public.person_state is
  'The per-person row (docs/build-plan.md, section 4.2): one per member of staff per school; a parent has none, because Rahat records nothing about when a parent looks at things (the owner, 5 December 2026, audit F-076). last_seen_at: last seen in Rahat at this school. new_since: where the "New" tags start, the end of the previous visit; empty until a first visit has ended. A visit ends after an hour away (the owner, 27 October 2026). Written through note_visit().';

-- §3 note_visit() records staff only
create or replace function public.note_visit(p_school_id uuid) returns timestamptz
  language plpgsql security invoker set search_path = '' as $$
declare
  v_new_since timestamptz;
begin
  -- Rahat records nothing about a parent's visits (audit F-076): anyone who is
  -- not current staff here writes nothing and is told no start.
  if not public.is_school_staff(p_school_id) then
    return null;
  end if;

  -- A visit ends after an hour away: coming back later moves the start of
  -- the "New" tags to the end of the visit before. Within the hour it stays.
  insert into public.person_state as ps (user_id, school_id, last_seen_at)
  values ((select auth.uid()), p_school_id, now())
  on conflict (user_id, school_id) do update
    set new_since = case
          when ps.last_seen_at < now() - interval '1 hour' then ps.last_seen_at
          else ps.new_since
        end,
        last_seen_at = now()
    where ps.last_seen_at < now() - interval '1 minute'
  returning ps.new_since into v_new_since;

  -- Seen less than a minute ago: nothing to write, the start stays as it is.
  if not found then
    select ps.new_since into v_new_since
      from public.person_state ps
     where ps.user_id = (select auth.uid()) and ps.school_id = p_school_id;
  end if;
  return v_new_since;
end;
$$;

comment on function public.note_visit(uuid) is
  'Records that the signed-in member of staff is in Rahat at this school now, at most once a minute, and returns where their "New" tags start (person_state.new_since; null before a first visit has ended). Anyone who is not current staff at the school writes nothing and gets null: Rahat records nothing about a parent''s visits (audit F-076).';
revoke execute on function public.note_visit(uuid) from public, anon;
grant execute on function public.note_visit(uuid) to authenticated;

reset lock_timeout;
