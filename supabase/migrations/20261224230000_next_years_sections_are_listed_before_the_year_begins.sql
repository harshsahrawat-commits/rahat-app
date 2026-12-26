-- Next year's Sections are arranged as lists before the new school year
-- begins (should-have c46 + b52, audit F-172 a; plan version 2 of 22 December
-- 2026, approved by the coordinator).
--
-- WHY THIS EXISTS. In March a school decides where each child sits next
-- year: who moves up into which Section, who repeats, who leaves. Rahat had
-- no place for that work (docs/school-architecture.md, "Promotion"). The owner
-- decided how it runs: whoever holds Section allotment arranges it, and Rahat
-- starts by keeping each Section together (F-172 a, 5 December 2026); a
-- school's own way of mixing is set when it is onboarded, never as a switch
-- (30 November 2026); Rahat itself forms the groups (22 December 2026,
-- 14:54Z); no principal approves a list, which counts once saved (14:44Z);
-- only a saved list moves children (14:53Z). The coordinator's reading of the
-- owner's words of 14:54Z is that the holder of the NEW Class arranges it:
-- Mr Sen, holding Section allotment for Class VI, arranges the children
-- coming up from Class V.
--
-- WHAT IT ADDS.
--   §1 The school's way, the setting next_year_sections_way: keep_together
--      (the start for a school with none) or spread_by_results. It is
--      written when the school is onboarded and has no switch in School
--      set-up. school_setting_is_valid() is re-poured with it.
--   §2 next_year_lists: one list for each new Class and next school year,
--      open, saved or done (done is the first day's, 20261225010000). An
--      approval step later adds a status and nothing else.
--      next_year_list_children: one line for each child for next year, on
--      the list of the Class they go into: a Section of that Class, leaving,
--      or not yet placed (no Section), and what filled it (kept together,
--      spread by results, by hand) with who and when. Nothing about a
--      child's place changes until the first day.
--   §3 Who reads them: the admin, the school's principal, and whoever
--      places children in the list's Class next year (pupils.place, which
--      Section allotment brings for its Classes). Not next year's Class
--      teachers, not the office, never a family.
--   §4 Which children are on a list: each child starts on the list of the
--      first Class after their own, in the school's own order, that has a
--      Section next year (a Class added in between takes them); the school's
--      last Class starts on its own list, as leaving, because they have
--      finished school. Each line keeps the Class the child was in this year
--      when it was made, and counts only while that is still their Class: on
--      the list they start on; on their own Class's list when a person marked
--      them repeating; or on any list when a person marked them leaving. Any
--      other line stops counting (a line Rahat filled on a list they no longer
--      start on, or a line made before their Class was corrected during the
--      year), and the child is back on the list they start on, not yet
--      placed, for its holder to place. So the present top Class of a growing
--      school, filled as leaving, moves onto the new top Class's list once it
--      has a Section next year. A Class the school no longer runs (no Section
--      this year or next) is passed over. When the Class after a child's runs
--      this year but has no Section next year (not made yet, or closed), the
--      child waits on no list, and the admin and the principal see them
--      waiting (next_year_children_waiting()): Rahat neither skips a Class nor
--      marks a child as leaving on a guess (the coordinator, 22 December 2026,
--      16:34Z, from Harsh's "a school never starts a year without its
--      Sections", 14:53Z). A child no longer at the school, or already given
--      a place in next year, is on no list. A list goes with its year or its
--      Class, so it never stops the admin removing either.
--   §5 open_next_year_list(Class, next year): makes the list and, the first
--      time its holder opens it, fills every child on it the school's way.
--      Keep together matches Sections by name (3-A to 4-A). Spread by results
--      ranks the children by this year's published results and deals them
--      out band by band (the top, middle and bottom thirds, then the children
--      with no published marks), so every Section gets the same number from
--      each band and the same number of children, give or take one: Harsh's
--      "10 high, 25 middle and 5 to 10 poor achievers" in each (22 December
--      2026, 14:43Z). Plain code, no model.
--   §6 set_next_year_place(list, child, outcome, Section): placed in a
--      Section of the list's Class, leaving, or repeating. Repeating hands
--      the child to the list of their own Class, not yet placed, for its
--      holder to place, and is refused while that Class has no Section next
--      year; the holder who marked it may take the child back. A saved list
--      on which a child becomes not yet placed (handed a repeater, a repeater
--      marked on it, or the Section a child was placed in removed) is open
--      again, with the reason in the ledger.
--   §7 save_next_year_list(list): refused while a child on it is not yet
--      placed (naming the child), then saved; no approval. A saved list stays
--      open to change until the first day makes its places.
--   §8 next_year_list_lines(list) and next_year_seats(next year): what the
--      page reads, worked out here once. A Section over its seats is only
--      counted, never refused: Rahat never refuses a child because a Section
--      is full (docs/school-architecture.md, part 5).
--
-- WHO READS AND WRITES. Both tables are read by the people of §3 and written
-- only by the functions here, each security definer with search_path '' and
-- each checking its caller: to open, change or save a list the caller places
-- children in a Section of its Class next year, or is the admin. No marks
-- are read out to anyone: the spread reads them inside the function. Opening
-- the marks of the children coming up to the person arranging them is its
-- own migration, 20261225003000.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables nobody reads yet, new
-- functions, and one new setting key, which only widens the validator.

set lock_timeout = '10s';

-- ─── §1 the school's way ────────────────────────────────────────────────────
-- As 20261224180000 left it, with next_year_sections_way.

create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'private_visits_from_age' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 10 and 18 and value::numeric = trunc(value::numeric)
      end
    when 'bus_handover_class' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 12 and value::numeric = trunc(value::numeric)
      end
    when 'bus_phone' then jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{10,15}$'
    when 'progress_card_up_to' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 2 and value::numeric = trunc(value::numeric)
      end
    when 'ptm_times' then
      -- The types first, so a value of the wrong shape is refused, never an error.
      case when jsonb_typeof(value) <> 'object'
             or jsonb_typeof(value -> 'from') is distinct from 'string'
             or jsonb_typeof(value -> 'per_slot') is distinct from 'number'
             or jsonb_typeof(value -> 'minutes') is distinct from 'number'
           then false
           else (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value -> 'per_slot')::numeric between 1 and 100
             and (value -> 'per_slot')::numeric = trunc((value -> 'per_slot')::numeric)
             and (value -> 'minutes')::numeric between 5 and 240
             and (value -> 'minutes')::numeric = trunc((value -> 'minutes')::numeric)
             and (value - 'from' - 'per_slot' - 'minutes') = '{}'::jsonb
      end
    when 'homework_hand_in' then value in ('"in_class"'::jsonb, '"online_too"'::jsonb)
    when 'next_year_sections_way' then value in ('"keep_together"'::jsonb, '"spread_by_results"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, by 20261224080000 with progress_card_up_to, by 20261224175000 with ptm_times, by 20261224180000 with homework_hand_in, and by 20261224230000 with next_year_sections_way.';

-- The school's way of filling next year's lists: its setting, or keep_together.
create or replace function public.next_year_sections_way(p_school uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select ss.value #>> '{}' from public.school_settings ss
      where ss.school_id = p_school and ss.key = 'next_year_sections_way'),
    'keep_together');
$$;
revoke execute on function public.next_year_sections_way(uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_sections_way(uuid) is
  'The way a school''s next-year lists are filled: its next_year_sections_way setting (written when it is onboarded), or keep_together. Internal: called by open_next_year_list(). Lane 2 (c46 + b52).';

-- ─── §2 the lists ───────────────────────────────────────────────────────────

create table public.next_year_lists (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The next school year, and the Class the list arranges in it.
  session_id uuid not null,
  class_level_id uuid not null,
  -- open (being arranged), saved (counts from then), done (the first day made its places).
  status text not null default 'open',
  -- When the school's way first filled it: a list made only because a child
  -- was handed to it (repeating) is filled when its holder first opens it.
  filled_at timestamptz,
  opened_by uuid,
  opened_at timestamptz not null default now(),
  saved_by uuid,
  saved_at timestamptz,
  unique (id, school_id),
  unique (id, session_id, school_id),
  unique (session_id, class_level_id),
  -- A list goes with its school year or its Class: the admin removes a year (or
  -- a Class) only once nothing else holds it, and a list never holds it.
  foreign key (session_id, school_id) references public.academic_sessions (id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels (id, school_id) on delete cascade,
  foreign key (opened_by, school_id) references public.staff (id, school_id) on delete set null (opened_by),
  foreign key (saved_by, school_id) references public.staff (id, school_id) on delete set null (saved_by),
  constraint next_year_lists_status_check check (status in ('open', 'saved', 'done')),
  constraint next_year_lists_saved_check check ((status = 'open') = (saved_at is null))
);
comment on table public.next_year_lists is
  'One list for each new Class and next school year (c46 + b52, F-172 a): whoever holds Section allotment for that Class arranges which children go into which of its Sections, and saves; no approval. Read by the admin, the school''s principal and whoever places children in the Class next year; written only through open_next_year_list(), set_next_year_place() and save_next_year_list(). Lane 2.';

create table public.next_year_list_children (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  list_id uuid not null,
  student_id uuid not null,
  admission_id uuid not null,
  -- The child's Class this year when the line was made: the line counts only
  -- while it still is (next_year_children_lines()), so a Class corrected
  -- during the year never carries an old line along.
  from_class_level_id uuid not null,
  -- placed (in to_section_id, a Section of the list's Class next year), leaves, or null: not yet placed.
  outcome text,
  to_section_id uuid,
  -- What filled the line: the school's way (kept_together, spread_by_results) or a person (by_hand).
  filled_by text not null,
  set_by uuid,
  set_at timestamptz not null default now(),
  unique (id, school_id),
  -- One line for each child for next year: the list it is on is the Class they go into.
  unique (session_id, student_id),
  foreign key (list_id, session_id, school_id) references public.next_year_lists (id, session_id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (admission_id, student_id, school_id) references public.student_admissions (id, student_id, school_id) on delete restrict,
  foreign key (from_class_level_id, school_id) references public.class_levels (id, school_id) on delete cascade,
  -- The Section is next year's: removing it leaves the child not yet placed (below).
  foreign key (to_section_id, session_id, school_id) references public.sections (id, session_id, school_id)
    on delete set null (to_section_id),
  foreign key (set_by, school_id) references public.staff (id, school_id) on delete set null (set_by),
  constraint next_year_list_children_outcome_check check (outcome is null or outcome in ('placed', 'leaves')),
  constraint next_year_list_children_section_check check ((outcome = 'placed') = (to_section_id is not null)),
  constraint next_year_list_children_filled_check check (filled_by in ('kept_together', 'spread_by_results', 'by_hand'))
);
comment on table public.next_year_list_children is
  'One line for each child for next year (c46 + b52): on the list of the Class they go into, a Section of it, leaving, or not yet placed, and what filled it (the school''s way, or a person by hand). Nothing about the child''s place changes until the first day (20261225010000). Read and written as next_year_lists. Lane 2.';
create index next_year_list_children_list_idx on public.next_year_list_children (list_id);
create index next_year_list_children_section_idx on public.next_year_list_children (to_section_id);

-- Removing next year's Section a child was placed in leaves them not yet
-- placed, and their list open again if it was saved.
create or replace function public.next_year_list_children_section_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list public.next_year_lists%rowtype;
begin
  if old.to_section_id is not null and new.to_section_id is null and new.outcome = 'placed' then
    new.outcome := null;
    update public.next_year_lists set status = 'open', saved_by = null, saved_at = null
     where id = new.list_id and status = 'saved'
    returning * into v_list;
    if v_list.id is not null then
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (new.school_id, public.my_staff_id(new.school_id), 'next_year_list', v_list.id, 'next_year_list.reopened',
              jsonb_build_object('reason', 'section_removed', 'student_id', new.student_id,
                                 'section_id', old.to_section_id, 'class_level_id', v_list.class_level_id,
                                 'session_id', v_list.session_id));
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.next_year_list_children_section_gone() from public, anon, authenticated, service_role;
comment on function public.next_year_list_children_section_gone() is
  'Trigger only: when next year''s Section a child was placed in is removed, the child''s line is left not yet placed, and a saved list is open again (ledger: next_year_list.reopened, reason section_removed). Lane 2 (c46 + b52).';
create trigger next_year_list_children_section_gone
  before update of to_section_id on public.next_year_list_children
  for each row execute function public.next_year_list_children_section_gone();

-- ─── §3 who reads them ──────────────────────────────────────────────────────

-- Whether the signed-in person places children in a Section of this Class in
-- this school year (Section allotment for the Class, an ability, the admin).
create or replace function public.next_year_list_arranger(p_school uuid, p_class_level uuid, p_session uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sections sec
     where sec.school_id = p_school and sec.class_level_id = p_class_level and sec.session_id = p_session
       and sec.id = any(public.sections_in_scope_list('pupils.place'))
  );
$$;
revoke execute on function public.next_year_list_arranger(uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_list_arranger(uuid, uuid, uuid) is
  'Internal: whether the signed-in person places children in a Section of the Class in that school year (pupils.place: Section allotment for the Class, an ability, or the admin), so arranges its list. Lane 2 (c46 + b52).';

create or replace function public.next_year_list_visible(p_school uuid, p_class_level uuid, p_session uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin(p_school)
      or p_school in (select public.schools_i_principal())
      or public.next_year_list_arranger(p_school, p_class_level, p_session);
$$;
revoke execute on function public.next_year_list_visible(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.next_year_list_visible(uuid, uuid, uuid) to authenticated;
comment on function public.next_year_list_visible(uuid, uuid, uuid) is
  'Who reads a next-year list: the admin, the school''s principal, and whoever arranges it (next_year_list_arranger). Never the office as such, next year''s Class teachers or a family. Used by the two tables'' read rules. Lane 2 (c46 + b52).';

alter table public.next_year_lists enable row level security;
grant select on public.next_year_lists to authenticated;
create policy next_year_lists_read on public.next_year_lists for select to authenticated
  using (public.next_year_list_visible(school_id, class_level_id, session_id));

alter table public.next_year_list_children enable row level security;
grant select on public.next_year_list_children to authenticated;
create policy next_year_list_children_read on public.next_year_list_children for select to authenticated
  using (exists (
    select 1 from public.next_year_lists l
     where l.id = next_year_list_children.list_id
       and public.next_year_list_visible(l.school_id, l.class_level_id, l.session_id)
  ));

-- ─── §4 which children are on a list ────────────────────────────────────────

-- The school year just before a next school year: the latest one ending before it starts.
create or replace function public.next_year_year_before(p_session uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select prev.id
    from public.academic_sessions nxt
    join public.academic_sessions prev
      on prev.school_id = nxt.school_id and prev.ends_on < nxt.starts_on and prev.archived_at is null
   where nxt.id = p_session
   order by prev.ends_on desc, prev.id
   limit 1;
$$;
revoke execute on function public.next_year_year_before(uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_year_before(uuid) is
  'Internal: the school year just before a next school year (the latest one, not archived, ending before it starts). Lane 2 (c46 + b52).';

-- The Class just before, and just after, a Class in the school's own order,
-- among the Classes that have a Section in the given school year: a Class the
-- school no longer runs (its row stays, with its past Sections) is passed over.
create or replace function public.class_before(p_class_level uuid, p_year uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select cl.id from public.class_levels x
    join public.class_levels cl on cl.school_id = x.school_id and (cl.sort_order, cl.id) < (x.sort_order, x.id)
   where x.id = p_class_level
     and exists (select 1 from public.sections sec where sec.class_level_id = cl.id and sec.session_id = p_year)
   order by cl.sort_order desc, cl.id desc
   limit 1;
$$;
revoke execute on function public.class_before(uuid, uuid) from public, anon, authenticated, service_role;
create or replace function public.class_after(p_class_level uuid, p_year uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select cl.id from public.class_levels x
    join public.class_levels cl on cl.school_id = x.school_id and (cl.sort_order, cl.id) > (x.sort_order, x.id)
   where x.id = p_class_level
     and exists (select 1 from public.sections sec where sec.class_level_id = cl.id and sec.session_id = p_year)
   order by cl.sort_order, cl.id
   limit 1;
$$;
revoke execute on function public.class_after(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.class_before(uuid, uuid) is
  'Internal: the Class just before this one in the school''s own order (sort_order) among those with a Section in that school year, or none. Rahat never works a child''s next Class out by adding one. Lane 2 (c46 + b52).';
comment on function public.class_after(uuid, uuid) is
  'Internal: the Class just after this one in the school''s own order (sort_order) among those with a Section in that school year, or none. Lane 2 (c46 + b52).';

-- The Class whose list this year's children of a Class start on, for a next
-- school year: the first Class after theirs with a Section next year, unless
-- the Class after theirs this year comes first (it runs this year and not
-- next: none, so they wait); the Class itself when no Class comes after it in
-- either year (the school's last Class: they finish school).
create or replace function public.next_year_start_class(p_class_level uuid, p_session uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case
           when nn.id is null and nw.id is null then p_class_level
           when nn.id is not null and (nw.id is null or (nn.sort_order, nn.id) <= (nw.sort_order, nw.id)) then nn.id
         end
    from (select public.class_after(p_class_level, p_session) as nxt_next,
                 public.class_after(p_class_level, public.next_year_year_before(p_session)) as nxt_now) x
    left join public.class_levels nn on nn.id = x.nxt_next
    left join public.class_levels nw on nw.id = x.nxt_now;
$$;
revoke execute on function public.next_year_start_class(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_start_class(uuid, uuid) is
  'Internal: the Class whose next-year list this year''s children of a Class start on: the first Class after it with a Section in the next school year (a Class added in between included); the Class itself when none comes after it in either year (the school''s last Class); none when the Class after it this year has no Section next year (they wait, next_year_children_waiting()). Lane 2 (c46 + b52).';

-- This year's children at the school for a next school year: each child with
-- an open place in the year just before it, while their admission is open and
-- their record is not archived, and not yet given a place in the next year
-- itself (a new admission, or a list already carried out).
create or replace function public.next_year_children_here(p_session uuid)
returns table (student_id uuid, admission_id uuid, place_id uuid, section_id uuid, class_level_id uuid)
language sql stable security definer set search_path = '' as $$
  select e.student_id, e.admission_id, e.id, e.section_id, sec.class_level_id
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id
    join public.student_admissions a on a.id = e.admission_id and a.left_on is null
    join public.students st on st.id = e.student_id and st.archived_at is null
   where e.session_id = public.next_year_year_before(p_session) and e.valid_to is null
     and not exists (select 1 from public.enrollments n where n.student_id = e.student_id and n.session_id = p_session);
$$;
revoke execute on function public.next_year_children_here(uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_children_here(uuid) is
  'Internal: the children a next school year''s lists are made of: an open place in the year just before it, still at the school, and no place yet in the next year itself; each with that place''s Section and Class. Lane 2 (c46 + b52).';

-- Each of this year's children for a next school year: the Class whose list
-- they start on, if it has a Section next year, or else the Class they wait
-- for; and their line, if it counts. A line counts only while the child is
-- still in the Class it was made from, and that list's Class has a Section
-- next year: on the list they start on, on their own Class's list when a
-- person marked them repeating, or on any list when a person marked them
-- leaving.
create or replace function public.next_year_children_lines(p_session uuid)
returns table (student_id uuid, admission_id uuid, place_id uuid, section_id uuid, class_level_id uuid,
               starts_on_class_level_id uuid, waits_for_class_level_id uuid, line_id uuid, line_list_id uuid)
language sql stable security definer set search_path = '' as $$
  with here as (
    select h.* from public.next_year_children_here(p_session) h
  ),
  -- "materialized" works each Class's start out once: left to Postgres, a
  -- step used once is folded into the query below and worked out again for
  -- every child (2,000 children took 5 to 10 seconds to read or open one
  -- list, and Supabase stops a signed-in query at about 8; with it, 0.1).
  classes as materialized (
    select c.class_level_id, st.start,
           st.start is not null and exists (
             select 1 from public.sections sec where sec.session_id = p_session and sec.class_level_id = st.start
           ) as start_runs,
           public.class_after(c.class_level_id, public.next_year_year_before(p_session)) as next_now
      from (select distinct h.class_level_id from here h) c
      cross join lateral (select public.next_year_start_class(c.class_level_id, p_session) as start) st
  )
  select h.student_id, h.admission_id, h.place_id, h.section_id, h.class_level_id,
         case when c.start_runs then c.start end,
         case when not c.start_runs then coalesce(c.start, c.next_now) end,
         ln.id, ln.list_id
    from here h
    join classes c on c.class_level_id = h.class_level_id
    left join lateral (
      select line.id, line.list_id
        from public.next_year_list_children line
        join public.next_year_lists l on l.id = line.list_id
       where line.session_id = p_session and line.student_id = h.student_id
         and line.from_class_level_id = h.class_level_id
         and exists (select 1 from public.sections sec
                      where sec.session_id = p_session and sec.class_level_id = l.class_level_id)
         and ((c.start_runs and l.class_level_id = c.start)
              or (line.filled_by = 'by_hand' and (l.class_level_id = h.class_level_id or line.outcome = 'leaves')))
    ) ln on true;
$$;
revoke execute on function public.next_year_children_lines(uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_children_lines(uuid) is
  'Internal: each of this year''s children for a next school year (next_year_children_here()), with the Class whose list they start on when it has a Section next year (next_year_start_class()), else the Class they wait for, and their line when it counts: while the child is still in the Class it was made from and its list''s Class has a Section next year, on the list they start on, on their own Class''s list when a person marked them repeating, or on any list when a person marked them leaving. Lane 2 (c46 + b52).';

-- Every child on a list now: those whose line counts on it, and those who
-- start on it with no line that counts; each with this year's place, and only
-- while the child is at the school.
create or replace function public.next_year_list_members(p_list uuid)
returns table (student_id uuid, admission_id uuid, place_id uuid, this_year_section_id uuid,
               this_year_class_level_id uuid, line_id uuid)
language sql stable security definer set search_path = '' as $$
  select k.student_id, k.admission_id, k.place_id, k.section_id, k.class_level_id, k.line_id
    from public.next_year_lists l
    cross join lateral public.next_year_children_lines(l.session_id) k
   where l.id = p_list
     and (k.line_list_id = l.id or (k.line_id is null and k.starts_on_class_level_id = l.class_level_id));
$$;
revoke execute on function public.next_year_list_members(uuid) from public, anon, authenticated, service_role;
comment on function public.next_year_list_members(uuid) is
  'Internal: the children on a next-year list now: those whose line counts on it, and those who start on it (next_year_children_lines()) with no line that counts, so not yet placed; only children still at the school and not yet given a place in the next year, each with this year''s place. Lane 2 (c46 + b52).';

-- The children waiting for next year on no list, for the admin and the
-- school's principal: the Class after theirs has no Section next year yet.
create or replace function public.next_year_children_waiting(p_session uuid)
returns table (student_id uuid, this_year_section_id uuid, this_year_class_level_id uuid,
               waits_for_class_level_id uuid)
language sql stable security definer set search_path = '' as $$
  select k.student_id, k.section_id, k.class_level_id, k.waits_for_class_level_id
    from public.academic_sessions s
    cross join lateral public.next_year_children_lines(s.id) k
   where s.id = p_session
     and (public.is_admin(s.school_id) or s.school_id in (select public.schools_i_principal()))
     and k.line_id is null and k.starts_on_class_level_id is null
   order by k.class_level_id, k.section_id, k.student_id;
$$;
revoke execute on function public.next_year_children_waiting(uuid) from public, anon, service_role;
grant execute on function public.next_year_children_waiting(uuid) to authenticated;
comment on function public.next_year_children_waiting(uuid) is
  'For the admin and the school''s principal: this year''s children on no list for a next school year, because the Class they go into (waits_for_class_level_id) has no Section in it yet; they join its list once it has one. Rahat neither skips a Class nor marks them leaving (the coordinator, 22 December 2026). Lane 2 (c46 + b52).';

-- ─── §5 opening a list ──────────────────────────────────────────────────────

create or replace function public.open_next_year_list(p_class_level uuid, p_session uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session public.academic_sessions%rowtype;
  v_class public.class_levels%rowtype;
  v_list public.next_year_lists%rowtype;
  v_before uuid;
  v_way text;
  v_staff uuid;
  v_filled_by text;
  v_filled integer := 0;
  v_added integer;
  v_secs uuid[];
  v_band integer[];
  v_total integer[];
  v_band_now integer;
  v_pick integer;
  v_child record;
begin
  select * into v_session from public.academic_sessions where id = p_session;
  select * into v_class from public.class_levels where id = p_class_level;
  if v_session.id is null or v_class.id is null or v_class.school_id <> v_session.school_id
     or not (public.is_admin(v_session.school_id)
             or public.next_year_list_arranger(v_session.school_id, v_class.id, v_session.id)) then
    raise exception 'only whoever places children in this Class next year arranges its list'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.sections sec
                  where sec.session_id = v_session.id and sec.class_level_id = v_class.id) then
    raise exception 'this Class has no Sections in that school year yet'
      using errcode = 'check_violation', hint = 'next_year_no_sections';
  end if;
  if v_session.archived_at is not null then
    raise exception 'this school year is archived' using errcode = 'check_violation', hint = 'next_year_archived';
  end if;
  v_before := public.next_year_year_before(v_session.id);
  if v_before is null then
    raise exception 'there is no school year before this one to arrange children from'
      using errcode = 'check_violation', hint = 'next_year_no_year_before';
  end if;
  v_staff := public.my_staff_id(v_session.school_id);

  insert into public.next_year_lists (school_id, session_id, class_level_id, opened_by)
  values (v_session.school_id, v_session.id, v_class.id, v_staff)
  on conflict (session_id, class_level_id) do nothing;
  select * into v_list from public.next_year_lists
   where session_id = v_session.id and class_level_id = v_class.id for update;
  if v_list.filled_at is not null or v_list.status = 'done' then
    return v_list.id;
  end if;

  v_way := public.next_year_sections_way(v_session.school_id);
  v_filled_by := case v_way when 'spread_by_results' then 'spread_by_results' else 'kept_together' end;
  -- The last Class's own children: they have finished school.
  insert into public.next_year_list_children
    (school_id, session_id, list_id, student_id, admission_id, from_class_level_id, outcome, filled_by, set_by)
  select v_session.school_id, v_session.id, v_list.id, m.student_id, m.admission_id, m.this_year_class_level_id,
         'leaves', v_filled_by, v_staff
    from public.next_year_list_members(v_list.id) m
   where m.line_id is null and m.this_year_class_level_id = v_class.id
  -- A child on it with no line that counts may still have one that no longer
  -- does (on another Class's list): it is replaced.
  on conflict (session_id, student_id) do update
     set list_id = excluded.list_id, admission_id = excluded.admission_id,
         from_class_level_id = excluded.from_class_level_id, outcome = excluded.outcome,
         to_section_id = excluded.to_section_id, filled_by = excluded.filled_by, set_by = excluded.set_by,
         set_at = now();
  get diagnostics v_filled = row_count;

  if v_way = 'spread_by_results' then
    -- Next year's Sections of the Class, in the order of their names.
    select array_agg(sec.id order by lower(coalesce(sec.name, '')), sec.id) into v_secs
      from public.sections sec
     where sec.session_id = v_session.id and sec.class_level_id = v_class.id;
    v_total := array_fill(0, array[cardinality(v_secs)]);
    -- The children coming up, highest result first, in four bands: the top,
    -- middle and bottom thirds of those with published marks, then those
    -- with none. Each child goes to the Section with the fewest of their band
    -- so far, then the fewest children, then the first by name: every Section
    -- gets the same number from each band, give or take one, and the same
    -- number of children, give or take one.
    for v_child in
      with coming as (
        select m.student_id, m.admission_id, m.this_year_class_level_id
          from public.next_year_list_members(v_list.id) m
         where m.line_id is null and m.this_year_class_level_id <> v_class.id
      ),
      -- This year's published results: each test's mark as a share of its
      -- maximum, averaged with every test counting once.
      results as (
        select c.student_id, avg(mk.obtained_marks / a.max_marks) as score
          from coming c
          join public.marks mk on mk.student_id = c.student_id and mk.status = 'submitted'
                              and mk.obtained_marks is not null
          join public.assessments a on a.id = mk.assessment_id and a.session_id = v_before
                                   and a.published_at is not null and a.archived_at is null
         group by c.student_id
      )
      select c.student_id, c.admission_id, c.this_year_class_level_id,
             case when r.score is null then 4
                  else ntile(3) over (partition by r.score is null order by r.score desc, c.student_id) end as band,
             r.score
        from coming c
        left join results r on r.student_id = c.student_id
       order by band, r.score desc nulls last, c.student_id
    loop
      if v_child.band is distinct from v_band_now then
        v_band := array_fill(0, array[cardinality(v_secs)]);
        v_band_now := v_child.band;
      end if;
      v_pick := 1;
      for i in 2 .. cardinality(v_secs) loop
        if v_band[i] < v_band[v_pick] or (v_band[i] = v_band[v_pick] and v_total[i] < v_total[v_pick]) then
          v_pick := i;
        end if;
      end loop;
      insert into public.next_year_list_children
        (school_id, session_id, list_id, student_id, admission_id, from_class_level_id, outcome, to_section_id,
         filled_by, set_by)
      values (v_session.school_id, v_session.id, v_list.id, v_child.student_id, v_child.admission_id,
              v_child.this_year_class_level_id, 'placed', v_secs[v_pick], v_filled_by, v_staff)
      on conflict (session_id, student_id) do update
         set list_id = excluded.list_id, admission_id = excluded.admission_id,
             from_class_level_id = excluded.from_class_level_id, outcome = excluded.outcome,
             to_section_id = excluded.to_section_id, filled_by = excluded.filled_by, set_by = excluded.set_by,
             set_at = now();
      v_band[v_pick] := v_band[v_pick] + 1;
      v_total[v_pick] := v_total[v_pick] + 1;
      v_filled := v_filled + 1;
    end loop;
  else
    -- Kept together: each child to the Section of next year with the name of
    -- theirs this year (3-A to 4-A); with none of that name, not yet placed.
    insert into public.next_year_list_children
      (school_id, session_id, list_id, student_id, admission_id, from_class_level_id, outcome, to_section_id,
       filled_by, set_by)
    select v_session.school_id, v_session.id, v_list.id, m.student_id, m.admission_id, m.this_year_class_level_id,
           case when nxt.id is null then null else 'placed' end, nxt.id, v_filled_by, v_staff
      from public.next_year_list_members(v_list.id) m
      join public.sections here on here.id = m.this_year_section_id
      left join lateral (
        select sec.id from public.sections sec
         where sec.session_id = v_session.id and sec.class_level_id = v_class.id
           and lower(coalesce(sec.name, '')) = lower(coalesce(here.name, ''))
         order by sec.id
         limit 1
      ) nxt on true
     where m.line_id is null and m.this_year_class_level_id <> v_class.id
    on conflict (session_id, student_id) do update
       set list_id = excluded.list_id, admission_id = excluded.admission_id,
           from_class_level_id = excluded.from_class_level_id, outcome = excluded.outcome,
           to_section_id = excluded.to_section_id, filled_by = excluded.filled_by, set_by = excluded.set_by,
           set_at = now();
    get diagnostics v_added = row_count;
    v_filled := v_filled + v_added;
  end if;

  update public.next_year_lists set filled_at = now(), opened_by = coalesce(opened_by, v_staff)
   where id = v_list.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_session.school_id, v_staff, 'next_year_list', v_list.id, 'next_year_list.opened',
          jsonb_build_object('class_level_id', v_class.id, 'session_id', v_session.id, 'way', v_way,
                             'children', v_filled));
  return v_list.id;
end;
$$;
revoke execute on function public.open_next_year_list(uuid, uuid) from public, anon, service_role;
grant execute on function public.open_next_year_list(uuid, uuid) to authenticated;
comment on function public.open_next_year_list(uuid, uuid) is
  'Opens a Class''s list for next school year, for whoever places children in that Class next year: the first time, fills every child on it the school''s way (keep together: the Section of the same name; spread by results: dealt out by this year''s published results so that each Section has as many from the top, middle and bottom thirds and from the children with no published marks, give or take one; the last Class''s own children leaving). Returns the list. Lane 2 (c46 + b52).';

-- ─── §6 changing one child ──────────────────────────────────────────────────

create or replace function public.set_next_year_place(
  p_list uuid,
  p_student uuid,
  p_outcome text,
  p_to_section uuid default null
) returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.next_year_lists%rowtype;
  v_member record;
  v_target uuid;
  v_target_list public.next_year_lists%rowtype;
  v_staff uuid;
begin
  select * into v_list from public.next_year_lists where id = p_list for update;
  if v_list.id is null or not public.next_year_list_arranger(v_list.school_id, v_list.class_level_id, v_list.session_id) then
    raise exception 'only whoever places children in this Class next year arranges its list'
      using errcode = 'insufficient_privilege';
  end if;
  if v_list.status = 'done' then
    raise exception 'this list''s places are already made' using errcode = 'check_violation', hint = 'next_year_list_done';
  end if;
  if p_outcome is null or p_outcome not in ('placed', 'leaves', 'repeats') then
    raise exception 'a child is placed in a Section, leaves, or repeats'
      using errcode = 'check_violation', hint = 'next_year_outcome';
  end if;
  select m.* into v_member from public.next_year_list_members(v_list.id) m where m.student_id = p_student;
  if not found and p_outcome in ('placed', 'leaves') then
    -- A child of the Class feeding this list who was marked as repeating sits
    -- on their own Class's list; this list's holder may take them back.
    select k.student_id, k.admission_id, k.place_id, k.section_id as this_year_section_id,
           k.class_level_id as this_year_class_level_id, k.line_id, own.id as own_list_id
      into v_member
      from public.next_year_children_lines(v_list.session_id) k
      join public.next_year_lists own on own.id = k.line_list_id and own.class_level_id = k.class_level_id
     where k.student_id = p_student and k.starts_on_class_level_id = v_list.class_level_id;
    if found then
      perform 1 from public.next_year_lists where id = v_member.own_list_id and status = 'done' for update;
      if found then
        raise exception 'that Class''s places for next year are already made'
          using errcode = 'check_violation', hint = 'next_year_list_done';
      end if;
    end if;
  end if;
  if v_member.student_id is null then
    raise exception 'this child is not on this list' using errcode = 'check_violation', hint = 'next_year_not_on_list';
  end if;
  if p_outcome = 'placed' and not exists (
    select 1 from public.sections sec
     where sec.id = p_to_section and sec.session_id = v_list.session_id and sec.class_level_id = v_list.class_level_id
  ) then
    raise exception 'a child on this list is placed in one of its Class''s Sections next year'
      using errcode = 'check_violation', hint = 'next_year_section_not_in_class';
  end if;
  if p_outcome <> 'placed' and p_to_section is not null then
    raise exception 'only a child placed in a Section has one' using errcode = 'check_violation', hint = 'next_year_outcome';
  end if;
  v_staff := public.my_staff_id(v_list.school_id);
  v_target := v_list.id;

  -- Repeating hands the child to the list of their own Class next year, not
  -- yet placed, for its holder to place; that list is made if it is not there,
  -- and never for a Class with no Section next year, whose list nobody opens.
  v_target_list := v_list;
  if p_outcome = 'repeats' and v_member.this_year_class_level_id <> v_list.class_level_id then
    if not exists (select 1 from public.sections sec
                    where sec.session_id = v_list.session_id and sec.class_level_id = v_member.this_year_class_level_id) then
      raise exception 'the child''s own Class has no Sections in that school year yet'
        using errcode = 'check_violation', hint = 'next_year_no_sections';
    end if;
    insert into public.next_year_lists (school_id, session_id, class_level_id, opened_by)
    values (v_list.school_id, v_list.session_id, v_member.this_year_class_level_id, v_staff)
    on conflict (session_id, class_level_id) do nothing;
    select * into v_target_list from public.next_year_lists
     where session_id = v_list.session_id and class_level_id = v_member.this_year_class_level_id for update;
    if v_target_list.status = 'done' then
      raise exception 'that Class''s places for next year are already made'
        using errcode = 'check_violation', hint = 'next_year_list_done';
    end if;
    v_target := v_target_list.id;
  end if;
  -- A saved list on which a child becomes not yet placed (a repeater handed to
  -- it, or marked on it) is open again, for its holder to place the child and
  -- save it once more.
  if p_outcome = 'repeats' and v_target_list.status = 'saved' then
    update public.next_year_lists set status = 'open', saved_by = null, saved_at = null where id = v_target;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_list.school_id, v_staff, 'next_year_list', v_target, 'next_year_list.reopened',
            jsonb_build_object('reason', case when v_target = v_list.id then 'repeats_on_own_list' else 'repeater_handed_in' end,
                               'student_id', p_student,
                               'class_level_id', v_target_list.class_level_id, 'session_id', v_list.session_id));
  end if;

  insert into public.next_year_list_children
    (school_id, session_id, list_id, student_id, admission_id, from_class_level_id, outcome, to_section_id,
     filled_by, set_by, set_at)
  values (v_list.school_id, v_list.session_id, v_target, p_student, v_member.admission_id,
          v_member.this_year_class_level_id,
          case p_outcome when 'repeats' then null else p_outcome end,
          case p_outcome when 'placed' then p_to_section end,
          'by_hand', v_staff, now())
  on conflict (session_id, student_id) do update
     set list_id = excluded.list_id, outcome = excluded.outcome, to_section_id = excluded.to_section_id,
         admission_id = excluded.admission_id, from_class_level_id = excluded.from_class_level_id,
         filled_by = 'by_hand', set_by = excluded.set_by, set_at = now();

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_list.school_id, v_staff, 'student', p_student, 'student.next_year_place_set',
          jsonb_build_object('list_id', v_target, 'from_list_id', v_list.id, 'outcome', p_outcome,
                             'to_section_id', p_to_section, 'session_id', v_list.session_id));
end;
$$;
revoke execute on function public.set_next_year_place(uuid, uuid, text, uuid) from public, anon, service_role;
grant execute on function public.set_next_year_place(uuid, uuid, text, uuid) to authenticated;
comment on function public.set_next_year_place(uuid, uuid, text, uuid) is
  'Changes one child on a next-year list, for whoever places children in its Class next year: placed in one of the Class''s Sections next year, leaving, or repeating (handed to the list of the child''s own Class, not yet placed). Recorded as by hand, with who and when. Lane 2 (c46 + b52).';

-- ─── §7 saving a list ───────────────────────────────────────────────────────

create or replace function public.save_next_year_list(p_list uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.next_year_lists%rowtype;
  v_unplaced uuid;
  v_staff uuid;
begin
  select * into v_list from public.next_year_lists where id = p_list for update;
  if v_list.id is null or not public.next_year_list_arranger(v_list.school_id, v_list.class_level_id, v_list.session_id) then
    raise exception 'only whoever places children in this Class next year saves its list'
      using errcode = 'insufficient_privilege';
  end if;
  if v_list.status = 'done' then
    raise exception 'this list''s places are already made' using errcode = 'check_violation', hint = 'next_year_list_done';
  end if;
  select m.student_id into v_unplaced
    from public.next_year_list_members(v_list.id) m
    left join public.next_year_list_children c on c.id = m.line_id
   where c.id is null or c.outcome is null
   order by m.student_id
   limit 1;
  if v_unplaced is not null then
    raise exception 'a child on this list is not yet placed'
      using errcode = 'check_violation', hint = 'next_year_child_unplaced', detail = v_unplaced::text;
  end if;
  v_staff := public.my_staff_id(v_list.school_id);
  update public.next_year_lists set status = 'saved', saved_by = v_staff, saved_at = now() where id = v_list.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_list.school_id, v_staff, 'next_year_list', v_list.id, 'next_year_list.saved',
          jsonb_build_object('class_level_id', v_list.class_level_id, 'session_id', v_list.session_id));
end;
$$;
revoke execute on function public.save_next_year_list(uuid) from public, anon, service_role;
grant execute on function public.save_next_year_list(uuid) to authenticated;
comment on function public.save_next_year_list(uuid) is
  'Saves a next-year list, for whoever places children in its Class next year: refused while a child on it is not yet placed (hint next_year_child_unplaced, the child in the detail); no approval. It counts from then, and stays open to change until the first day makes its places. Lane 2 (c46 + b52).';

-- ─── §8 what the page reads ─────────────────────────────────────────────────

create or replace function public.next_year_list_lines(p_list uuid)
returns table (student_id uuid, this_year_section_id uuid, this_year_class_level_id uuid, line_id uuid,
               outcome text, to_section_id uuid, filled_by text, set_by uuid, set_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.student_id, m.this_year_section_id, m.this_year_class_level_id, m.line_id,
         c.outcome, c.to_section_id, c.filled_by, c.set_by, c.set_at
    from public.next_year_lists l
    cross join lateral public.next_year_list_members(l.id) m
    left join public.next_year_list_children c on c.id = m.line_id
   where l.id = p_list and public.next_year_list_visible(l.school_id, l.class_level_id, l.session_id)
   order by m.this_year_section_id, m.student_id;
$$;
revoke execute on function public.next_year_list_lines(uuid) from public, anon, service_role;
grant execute on function public.next_year_list_lines(uuid) to authenticated;
comment on function public.next_year_list_lines(uuid) is
  'Every child on a next-year list now, for whoever may read it: this year''s Section, and the line (a Section, leaving, or nothing: not yet placed) with what filled it. A child with no line is not yet placed. Lane 2 (c46 + b52).';

create or replace function public.next_year_seats(p_session uuid)
returns table (section_id uuid, class_level_id uuid, capacity integer, on_lists integer, already_placed integer)
language sql stable security definer set search_path = '' as $$
  with on_lists as (
    -- The lines that count, once for the whole year, by Section.
    select c.to_section_id, count(*)::integer as n
      from public.next_year_children_lines(p_session) k
      join public.next_year_list_children c on c.id = k.line_id
      join public.next_year_lists l on l.id = c.list_id
     where l.status <> 'done' and c.outcome = 'placed'
     group by c.to_section_id
  )
  select sec.id, sec.class_level_id, sec.capacity, coalesce(ol.n, 0),
         (select count(*)::integer from public.enrollments e
           where e.section_id = sec.id and e.valid_to is null)
    from public.sections sec
    left join on_lists ol on ol.to_section_id = sec.id
   where sec.session_id = p_session
     and public.next_year_list_visible(sec.school_id, sec.class_level_id, sec.session_id)
   order by sec.class_level_id, lower(coalesce(sec.name, '')), sec.id;
$$;
revoke execute on function public.next_year_seats(uuid) from public, anon, service_role;
grant execute on function public.next_year_seats(uuid) to authenticated;
comment on function public.next_year_seats(uuid) is
  'For each Section of a next school year the caller may read the list of: its seats, the children the lists place in it, and those already given a place in it (a new admission). Only counted: a Section over its seats is never refused. Lane 2 (c46 + b52).';
