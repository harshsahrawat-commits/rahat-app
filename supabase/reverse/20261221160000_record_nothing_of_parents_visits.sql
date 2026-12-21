-- Reverse of 20261221160000_record_nothing_of_parents_visits.sql: puts back
-- person_state's three policies and note_visit() as 20261027120000 made them,
-- so a parent's visit is recorded again from now on. The visit times the
-- migration deleted are not brought back.

drop policy person_state_own_read on public.person_state;
drop policy person_state_own_insert on public.person_state;
drop policy person_state_own_update on public.person_state;

create policy person_state_own_read on public.person_state for select
  to authenticated
  using (user_id = (select auth.uid()) and public.belongs_to_school(school_id));

create policy person_state_own_insert on public.person_state for insert
  to authenticated
  with check (user_id = (select auth.uid()) and public.belongs_to_school(school_id));

create policy person_state_own_update on public.person_state for update
  to authenticated
  using (user_id = (select auth.uid()) and public.belongs_to_school(school_id))
  with check (user_id = (select auth.uid()) and public.belongs_to_school(school_id));

comment on table public.person_state is
  'The per-person row (docs/build-plan.md, section 4.2): one per person per school. last_seen_at: last seen in Rahat at this school. new_since: where the "New" tags start, the end of the previous visit; empty until a first visit has ended. A visit ends after an hour away (the owner, 27 October 2026). Written through note_visit().';

create or replace function public.note_visit(p_school_id uuid) returns timestamptz
  language plpgsql security invoker set search_path = '' as $$
declare
  v_new_since timestamptz;
begin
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
  'Records that the signed-in person is in Rahat at this school now, at most once a minute, and returns where their "New" tags start (person_state.new_since; null before a first visit has ended). Runs as the caller, so person_state''s rules apply: a person who does not belong to the school is refused.';
revoke execute on function public.note_visit(uuid) from public, anon;
grant execute on function public.note_visit(uuid) to authenticated;
