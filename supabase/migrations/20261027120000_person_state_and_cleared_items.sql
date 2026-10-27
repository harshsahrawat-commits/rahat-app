-- Each person's own row, and the items they have cleared: the two small pieces
-- the home page and the bell need to tell a person what is new for them.
--
-- WHY THIS EXISTS. The owner settled the home page on 26 and 27 October 2026
-- (docs/build-plan.md, step 1). "For your information" holds anything new
-- related to the person; an item stays there for 30 days or until the person
-- clears it, and the items that arrived since their previous visit carry a
-- "New" tag. A visit ends after an hour away from Rahat, so a reload, or a
-- quick look back within the hour, keeps the tags (Q4, option (a), 27 October
-- 2026). Rahat had nowhere to remember either: when a person last looked, or
-- what they cleared. The build plan calls the first "the per-person row"
-- (section 4.2), built once here for the markers and switches later
-- capabilities add (the memory plan's last_seen_at, the helper's switches).
--
-- WHAT IT DOES.
--   §1 person_state: one row per person per school. last_seen_at is when they
--      were last seen anywhere in Rahat at that school; new_since is where
--      the "New" tags start, the end of their previous visit (empty before
--      their first visit ended, so everything counts as new).
--   §2 cleared_items: one row for each item a person cleared, by the item's
--      key ("new-child:<student id>"). The rows are never changed or removed:
--      an item older than 30 days has left the list by its own date.
--   §3 belongs_to_school(): whether the signed-in person is current staff of
--      the school, or a parent there with a confirmed link. Both tables keep
--      to it, so a person who has left, a parent still deciding whether an
--      invitation is theirs, and a stranger keep no row there.
--   §4 note_visit(): records that the person is in Rahat now and answers
--      where their "New" tags start. It runs as the caller, under the rules of
--      §1, and writes at most once a minute.
--
-- Each person reads and writes only their own rows; nobody else's, the
-- school's staff included. Nothing here says who may see a record: the items
-- themselves are read under their own rules.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables and two new functions;
-- nothing existing changes, and the deployed app uses none of them.

set lock_timeout = '10s';

-- ─── §3 who may keep a row at a school (first, because the rules use it) ─────

create or replace function public.belongs_to_school(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.is_school_staff(s)
      or exists (
        select 1 from public.guardians g
         where g.user_id = (select auth.uid())
           and g.school_id = s
           and public.guardian_has_confirmed_link(g.id, g.school_id)
      );
$$;

comment on function public.belongs_to_school(uuid) is
  'Whether the signed-in person is current staff of the school (is_school_staff) or a parent there with at least one confirmed link (guardian_has_confirmed_link). The rule for keeping a person_state or cleared_items row there.';
revoke execute on function public.belongs_to_school(uuid) from public, anon;
grant execute on function public.belongs_to_school(uuid) to authenticated;

-- ─── §1 person_state: one row per person per school ─────────────────────────

create table public.person_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  new_since timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, school_id),
  constraint person_state_new_since_check check (new_since is null or new_since <= last_seen_at)
);

comment on table public.person_state is
  'The per-person row (docs/build-plan.md, section 4.2): one per person per school. last_seen_at: last seen in Rahat at this school. new_since: where the "New" tags start, the end of the previous visit; empty until a first visit has ended. A visit ends after an hour away (the owner, 27 October 2026). Written through note_visit().';

alter table public.person_state enable row level security;
create index person_state_school_idx on public.person_state(school_id);
create trigger person_state_updated_at before update on public.person_state
  for each row execute function public.set_updated_at();

grant select, insert, update on public.person_state to authenticated;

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

-- ─── §2 cleared_items: what each person has cleared ─────────────────────────

create table public.cleared_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  item_key text not null,
  cleared_at timestamptz not null default now(),
  primary key (user_id, school_id, item_key),
  constraint cleared_items_key_check check (char_length(item_key) between 1 and 200 and item_key !~ '\s')
);

comment on table public.cleared_items is
  'Each item a person cleared from "For your information" and the bell, by the item''s key (lib/waiting). Rows are never changed or removed. Read and written only by the person.';

alter table public.cleared_items enable row level security;
create index cleared_items_school_idx on public.cleared_items(school_id);

grant select, insert on public.cleared_items to authenticated;

create policy cleared_items_own_read on public.cleared_items for select
  to authenticated
  using (user_id = (select auth.uid()) and public.belongs_to_school(school_id));

create policy cleared_items_own_insert on public.cleared_items for insert
  to authenticated
  with check (user_id = (select auth.uid()) and public.belongs_to_school(school_id));

-- ─── §4 note_visit(): the person is here now ────────────────────────────────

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

reset lock_timeout;
