-- School structure, step 3: sessions, terms, Classes, Sections, subjects and settings.
--
-- WHY THIS EXISTS. docs/school-architecture.md (parts 5, 6 and 10) describes a
-- school as the school itself describes it: an academic session split into
-- terms; the school's own ordered list of Classes (Nursery, LKG, UKG, Class I
-- to XII, or whatever it uses); each session's Sections of each Class (8-B in
-- 2026-27); the school's own list of subjects and, for each session, which are
-- taught in each Class; and a few settings the school chooses. Rahat has none
-- of these today: an old one-subject "class" carries a free-text year and an
-- optional 1-12 number, so Nursery to UKG cannot even be stored (issue #72).
-- This migration adds them as the admin's to set up. Nothing else reads them
-- yet: step 4 hangs Class teachers and teaching groups on them, and step 5
-- moves children, attendance and tests onto Sections.
--
-- WHAT IT DOES.
--   §1 academic_sessions, and schools.current_session_id: the admin names the
--      session, sets its dates and chooses which one is current.
--   §2 session_terms: the parts of a session, with dates inside it.
--   §3 class_levels: the school's Classes, in the school's order. The hidden
--      primary/secondary split is worked out here, by trigger, from the level.
--   §4 sections: one Class in one session. One Section may be left unnamed,
--      when it is the Class's only Section that session ("Class IV").
--   §5 subjects and class_subjects ("subjects taught in each Class").
--   §6 school_settings: the word for Class, the word for Section, the pass mark.
--   §7 section_label(): the one rule that writes a Section's label (IV-A).
--   §8 access: every member of staff reads all of it; only the admin writes.
--
-- WHO MAY DO WHAT. Read by is_school_staff() (the five account kinds), written
-- by is_admin() (20260922120000). A parent, who is never staff, reads nothing;
-- the parent functions will label a child's Section through definer functions
-- in step 5, as they label an old class today. One policy per command, never
-- FOR ALL, so each says exactly who it admits. Choosing the current session is
-- a column on schools, whose update policy admits the principal; a trigger keeps
-- that one column the admin's. The rules below say nothing to anyone else:
-- a BEFORE trigger runs ahead of an insert's policy check, so each first steps
-- aside for a signed-in caller who is not the school's admin and lets the
-- policy refuse them. Otherwise a teacher, or another school's staff, could
-- learn another school's dates or Section names from the wording of a refusal.
--
-- NOTHING IS LOST WHEN THE STRUCTURE CHANGES (issue #73). Today every foreign
-- key into an old class cascades, so deleting a class deletes its attendance,
-- tests and marks. Here:
--   * A Section points at its session and its Class with ON DELETE RESTRICT: a
--     Class or a session that has Sections cannot be deleted. Step 5 points
--     children's places, attendance and tests at the Section with RESTRICT too,
--     so a Section that holds records can never be deleted either.
--   * A subject that is taught in any Class cannot be deleted (RESTRICT); the
--     admin archives it instead.
--   * Only parts of a thing go with it: a session's terms, and the set of
--     subjects taught in a Class, are removed with the session or the Class.
--     They are set-up, not records.
-- Deleting a whole school still cascades to all of it, as for every table.
--
-- THE HIDDEN SPLIT (part 14; issue #79). class_levels.division is always set by
-- trigger from standard_level through the existing derive_division(): Classes
-- I to V, the pre-primary levels (zero and below) and a Class with no level
-- are primary; VI to XII are secondary. A client cannot write it. Sections copy
-- their Class's value, and follow it when the Class's level changes. Nothing
-- reads these columns until step 5; they exist now so step 5 inherits them
-- already correct. The admin screens ask for the level as an explicit choice,
-- so a blank is never left by accident.
--
-- SUBJECTS. A subject that has been taught in any Class cannot be deleted; the
-- admin stops offering it (archived_at) once no current or later session
-- teaches it, and an archived subject is not newly set in a Class. The same
-- rule holds from the other side: a session that teaches a withdrawn subject
-- cannot have its end date moved back into the future. A row of "subjects
-- taught in a Class" never moves, because step 4 hangs teaching groups on it.
--
-- DATES. A school's sessions may not overlap (one set of dates covers the
-- whole school, part 13 open question 6), a term lies inside its session, and
-- one session's terms may not overlap. The checks lock the parent row first,
-- so two edits at the same moment cannot both slip past.
--
-- THE FIRST SESSION IS THE CURRENT ONE. A school's first session becomes its
-- current session in the same statement that adds it, so a school never has
-- sessions but no current one by accident. After that, which session is
-- current is the admin's choice.
--
-- EVERY REFUSAL CARRIES A CODE. Each rule below raises with a short, stable
-- HINT (session_overlap, name_unnamed_first, ...). lib/school/setup-errors.ts
-- turns the hint into plain words for the admin, so a message here can be
-- reworded without breaking a screen, and its tests fail if a hint goes
-- missing.
--
-- SETTINGS ARE CHECKED HERE, not only in the app. school_setting_is_valid()
-- knows every setting in lib/settings/registry.ts and its allowed values; an
-- unknown key or a malformed value is refused, so no page can be broken by a
-- stored value. Adding a setting later means re-pouring that function.
--
-- ADDITIVE. No existing table, policy or function changes behaviour: schools
-- gains one nullable column and one trigger that fires only when that column
-- changes. The deployed app does not know these tables exist.

-- Every page reads schools, and the ALTER below takes its strongest lock. If a
-- long transaction already holds a lock on schools, wait at most ten seconds
-- and fail (to be retried) rather than queue every page behind the push.
set lock_timeout = '10s';

-- ─── §1 academic sessions ────────────────────────────────────────────────────

create table public.academic_sessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint academic_sessions_name_check
    check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  constraint academic_sessions_dates_check check (ends_on > starts_on)
);
alter table public.academic_sessions enable row level security;
create unique index academic_sessions_name_uq on public.academic_sessions (school_id, lower(name));
create trigger academic_sessions_updated_at before update on public.academic_sessions
  for each row execute function public.set_updated_at();

-- The current session. Composite, so it can only name a session of this same
-- school. NO ACTION (the default), not RESTRICT: deleting a whole school deletes
-- its sessions in the same statement, and NO ACTION checks only at the end of
-- it, by which time the school row is gone too. Deleting the current session on
-- its own is refused: the admin chooses another one first.
alter table public.schools add column current_session_id uuid;
alter table public.schools add constraint schools_current_session_fkey
  foreign key (current_session_id, id) references public.academic_sessions (id, school_id);
create index schools_current_session_idx on public.schools (current_session_id, id);

-- ─── §2 terms ────────────────────────────────────────────────────────────────
-- Ordered by their dates, which may not overlap, so no separate order is kept.

create table public.session_terms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade,
  constraint session_terms_name_check
    check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  constraint session_terms_dates_check check (ends_on >= starts_on)
);
alter table public.session_terms enable row level security;
create unique index session_terms_name_uq on public.session_terms (session_id, lower(name));
create index session_terms_session_idx on public.session_terms (session_id, school_id);
create index session_terms_school_idx on public.session_terms (school_id);
create trigger session_terms_updated_at before update on public.session_terms
  for each row execute function public.set_updated_at();

-- ─── §3 Classes ──────────────────────────────────────────────────────────────
-- standard_level: Class I is 1 and Class XII is 12; pre-primary sits at zero and
-- below (the usual list uses Nursery -2, LKG -1, UKG 0, and -3 is free for a
-- year before Nursery). Null when the admin says the Class matches none of the
-- usual ones. It is never used to work out a child's next Class (part 8).

create table public.class_levels (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  short_name text not null,
  sort_order integer not null,
  standard_level smallint,
  division text not null default 'primary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint class_levels_name_check
    check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  constraint class_levels_short_name_check
    check (short_name = btrim(short_name) and short_name <> '' and char_length(short_name) <= 12),
  constraint class_levels_standard_level_check check (standard_level between -3 and 12),
  constraint class_levels_division_check check (division in ('primary', 'secondary'))
);
alter table public.class_levels enable row level security;
-- Both names are unique in the school: two Classes with one short name would
-- give two Sections the same label.
create unique index class_levels_name_uq on public.class_levels (school_id, lower(name));
create unique index class_levels_short_name_uq on public.class_levels (school_id, lower(short_name));
create trigger class_levels_updated_at before update on public.class_levels
  for each row execute function public.set_updated_at();

-- ─── §4 Sections ─────────────────────────────────────────────────────────────

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  class_level_id uuid not null,
  name text,
  capacity integer,
  division text not null default 'primary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  -- For steps 4 and 5: a place in a Section, or a teaching group drawn from
  -- Sections, can then be required to be in the Section's own session.
  unique (id, session_id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete restrict,
  foreign key (class_level_id, school_id)
    references public.class_levels (id, school_id) on delete restrict,
  constraint sections_name_check
    check (name is null or (name = btrim(name) and name <> '' and char_length(name) <= 20)),
  -- Recorded, never enforced: Rahat does not refuse a child because a Section
  -- is full (part 5).
  constraint sections_capacity_check check (capacity between 1 and 999),
  constraint sections_division_check check (division in ('primary', 'secondary'))
);
alter table public.sections enable row level security;
-- One Section per name per Class per session; coalesce makes the unnamed
-- Section count too, so a Class has at most one.
create unique index sections_name_uq
  on public.sections (session_id, class_level_id, lower(coalesce(name, '')));
create index sections_session_idx on public.sections (session_id, school_id);
create index sections_class_level_idx on public.sections (class_level_id, school_id);
create index sections_school_idx on public.sections (school_id);
create trigger sections_updated_at before update on public.sections
  for each row execute function public.set_updated_at();

-- ─── §5 subjects, and the subjects taught in each Class ─────────────────────

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  short_name text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint subjects_name_check
    check (name = btrim(name) and name <> '' and char_length(name) <= 60),
  constraint subjects_short_name_check
    check (short_name is null or (short_name = btrim(short_name) and short_name <> '' and char_length(short_name) <= 12))
);
alter table public.subjects enable row level security;
create unique index subjects_name_uq on public.subjects (school_id, lower(name));
create trigger subjects_updated_at before update on public.subjects
  for each row execute function public.set_updated_at();

-- taught_to: 'whole_section' (every child of every Section of the Class studies
-- it) or 'by_choice' (each child chooses, within a named choice such as "Second
-- language"; the choice's name groups the options, and step 6's subject-choices
-- grid shows one column per choice).
create table public.class_subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  class_level_id uuid not null,
  subject_id uuid not null,
  taught_to text not null default 'whole_section',
  choice_block text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  unique (session_id, class_level_id, subject_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade,
  foreign key (class_level_id, school_id)
    references public.class_levels (id, school_id) on delete cascade,
  foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete restrict,
  constraint class_subjects_taught_to_check
    check (
      (taught_to = 'whole_section' and choice_block is null)
      or (taught_to = 'by_choice' and choice_block is not null
          and choice_block = btrim(choice_block) and choice_block <> ''
          and char_length(choice_block) <= 40)
    )
);
alter table public.class_subjects enable row level security;
create index class_subjects_session_idx on public.class_subjects (session_id, school_id);
create index class_subjects_class_level_idx on public.class_subjects (class_level_id, school_id);
create index class_subjects_subject_idx on public.class_subjects (subject_id, school_id);
create index class_subjects_school_idx on public.class_subjects (school_id);
create trigger class_subjects_updated_at before update on public.class_subjects
  for each row execute function public.set_updated_at();

-- ─── §6 settings ─────────────────────────────────────────────────────────────
-- One row per setting a school has chosen; a missing row means the default in
-- lib/settings/registry.ts. The pass mark has no default. Nothing reads it
-- until step 6; from then on, while none is set, Rahat draws no pass line
-- (owner's decision, part 9).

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
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration.';

revoke execute on function public.school_setting_is_valid(text, jsonb) from public, anon;
grant execute on function public.school_setting_is_valid(text, jsonb) to authenticated;

create table public.school_settings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  key text not null,
  value jsonb not null,
  -- The member of staff who last changed it, stamped by trigger. Set to null,
  -- and the setting kept, if that person's staff row is removed.
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, key),
  unique (id, school_id),
  foreign key (updated_by, school_id)
    references public.staff (id, school_id) on delete set null (updated_by),
  constraint school_settings_value_check check (public.school_setting_is_valid(key, value))
);
alter table public.school_settings enable row level security;
create index school_settings_updated_by_idx on public.school_settings (updated_by, school_id);

-- ─── §7 a Section's label ────────────────────────────────────────────────────
-- The Class's short name and the Section's name, IV-A; an unnamed Section is
-- shown by the Class's full name alone, "Class IV" (part 5). lib/school/labels.ts
-- applies the same rule on screen, and the RLS suite checks the two agree.

create or replace function public.section_label(
  class_name text, class_short_name text, section_name text
) returns text
  language sql immutable set search_path = '' as $$
  select case
    when section_name is null then class_name
    else class_short_name || '-' || section_name
  end;
$$;

comment on function public.section_label(text, text, text) is
  'A Section''s label: the Class''s short name and the Section''s name (IV-A), or the Class''s name for an unnamed Section. Same rule as lib/school/labels.ts.';

revoke execute on function public.section_label(text, text, text) from public, anon;
grant execute on function public.section_label(text, text, text) to authenticated;

-- ─── the checks that keep the structure true ─────────────────────────────────
-- Trigger functions: security definer so they can read and lock rows the
-- caller's policies might hide, search_path locked, callable by no one.

create or replace function public.academic_sessions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Anyone but the school's admin is refused by the table's policy. Say and
  -- read nothing first: BEFORE triggers run ahead of the policy's check, and a
  -- specific refusal here would tell a stranger about another school's dates
  -- or Sections.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.school_id is distinct from old.school_id then
    raise exception 'a session cannot move to another school (session %)', old.id
      using errcode = 'check_violation', hint = 'session_moves_school';
  end if;
  -- Dates that are missing or run backwards are refused by the table's own
  -- constraints, with their own message; a range cannot even be built from them.
  if new.starts_on is null or new.ends_on is null or new.ends_on <= new.starts_on then
    return new;
  end if;

  -- Serialise changes to one school's sessions, then look for an overlap.
  perform 1 from public.schools where id = new.school_id for no key update;
  if exists (
    select 1 from public.academic_sessions a
    where a.school_id = new.school_id and a.id <> new.id
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
  ) then
    raise exception 'sessions of one school cannot overlap (session %)', new.id
      using errcode = 'check_violation', hint = 'session_overlap';
  end if;

  if tg_op = 'UPDATE' then
    if (new.starts_on <> old.starts_on or new.ends_on <> old.ends_on) and exists (
      select 1 from public.session_terms t
      where t.session_id = new.id and (t.starts_on < new.starts_on or t.ends_on > new.ends_on)
    ) then
      raise exception 'a term would fall outside its session (session %)', new.id
        using errcode = 'check_violation', hint = 'session_would_strand_term';
    end if;
    if new.archived_at is not null and old.archived_at is null and exists (
      select 1 from public.schools s where s.id = new.school_id and s.current_session_id = new.id
    ) then
      raise exception 'the current session cannot be archived (session %)', new.id
        using errcode = 'check_violation', hint = 'current_session_archived';
    end if;
    -- A subject stops being offered only once no session that has yet to end
    -- teaches it (subjects_guard). Moving a session's end date forward must
    -- not walk around that rule from the other side.
    if new.ends_on <> old.ends_on
       and new.ends_on >= (now() at time zone 'Asia/Kolkata')::date
       and old.ends_on < (now() at time zone 'Asia/Kolkata')::date
       and exists (
         select 1
         from public.class_subjects cs
         join public.subjects sj on sj.id = cs.subject_id and sj.school_id = cs.school_id
         where cs.session_id = new.id and cs.school_id = new.school_id
           and sj.archived_at is not null
       )
    then
      raise exception 'a session teaching a subject the school no longer offers cannot be given a later end date (session %)', new.id
        using errcode = 'check_violation', hint = 'session_teaches_withdrawn_subject';
    end if;
  end if;
  return new;
end;
$$;

comment on function public.academic_sessions_guard() is
  'A school''s sessions do not overlap, contain their terms, and the current one is not archived; a session never moves school. Step 3 of the school rebuild.';
revoke execute on function public.academic_sessions_guard() from public, anon, authenticated;
create trigger academic_sessions_guard
  before insert or update on public.academic_sessions
  for each row execute function public.academic_sessions_guard();

-- A school's first session becomes its current one (see the header).
create or replace function public.academic_sessions_first_is_current()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Runs as the caller for the guard on schools: an admin passes it, and a
  -- no-JWT connection is exempt. No one else can add a session at all.
  update public.schools set current_session_id = new.id
  where id = new.school_id and current_session_id is null;
  return null;
end;
$$;

comment on function public.academic_sessions_first_is_current() is
  'Makes a school''s first academic session its current one. Step 3 of the school rebuild.';
revoke execute on function public.academic_sessions_first_is_current() from public, anon, authenticated;
create trigger academic_sessions_first_is_current
  after insert on public.academic_sessions
  for each row execute function public.academic_sessions_first_is_current();

create or replace function public.session_terms_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_starts date;
  v_ends date;
begin
  -- Anyone but the school's admin is refused by the table's policy. Say and
  -- read nothing first: BEFORE triggers run ahead of the policy's check, and a
  -- specific refusal here would tell a stranger about another school's dates
  -- or Sections.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.session_id is distinct from old.session_id then
    raise exception 'a term cannot move to another session (term %)', old.id
      using errcode = 'check_violation', hint = 'term_moves_session';
  end if;
  -- As for sessions: impossible dates are the constraints' to refuse.
  if new.starts_on is null or new.ends_on is null or new.ends_on < new.starts_on then
    return new;
  end if;

  -- Serialise changes to one session's terms (and against a change of the
  -- session's own dates), then check the dates.
  select a.starts_on, a.ends_on into v_starts, v_ends
    from public.academic_sessions a
    where a.id = new.session_id and a.school_id = new.school_id
    for no key update;
  -- No session of THIS school: leave it to the foreign key to refuse, so a
  -- session id belonging to another school is answered by the plain key
  -- error and never by a rule that would describe that school's dates.
  if v_starts is null then
    return new;
  end if;
  if new.starts_on < v_starts or new.ends_on > v_ends then
    raise exception 'a term must fall inside its session (term %)', new.id
      using errcode = 'check_violation', hint = 'term_outside_session';
  end if;
  if exists (
    select 1 from public.session_terms t
    where t.session_id = new.session_id and t.school_id = new.school_id and t.id <> new.id
      and daterange(t.starts_on, t.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
  ) then
    raise exception 'terms of one session cannot overlap (term %)', new.id
      using errcode = 'check_violation', hint = 'term_overlap';
  end if;
  return new;
end;
$$;

comment on function public.session_terms_guard() is
  'A term lies inside its session and does not overlap the session''s other terms; it never moves session. Step 3 of the school rebuild.';
revoke execute on function public.session_terms_guard() from public, anon, authenticated;
create trigger session_terms_guard
  before insert or update on public.session_terms
  for each row execute function public.session_terms_guard();

-- Choosing the current session is the admin's (part 10). schools_principal_update
-- admits the principal to the row, so this column is guarded on its own. The
-- no-JWT exemption is the one explained in 20260922120000: the Rahat team, the
-- seed, migrations.
create or replace function public.schools_current_session_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.current_session_id is not distinct from old.current_session_id then
    return new;
  end if;
  if (select auth.uid()) is not null and not public.is_admin(new.id) then
    raise exception 'only an admin may choose the current session (school %)', new.id
      using errcode = 'insufficient_privilege', hint = 'not_admin';
  end if;
  if new.current_session_id is not null and exists (
    select 1 from public.academic_sessions a
    where a.id = new.current_session_id and a.archived_at is not null
  ) then
    raise exception 'an archived session cannot be the current one (school %)', new.id
      using errcode = 'check_violation', hint = 'archived_session_current';
  end if;
  return new;
end;
$$;

comment on function public.schools_current_session_guard() is
  'Only an admin (or a no-JWT connection) chooses a school''s current session, and never an archived one. Step 3 of the school rebuild.';
revoke execute on function public.schools_current_session_guard() from public, anon, authenticated;
create trigger schools_current_session_guard
  before update of current_session_id on public.schools
  for each row when (old.current_session_id is distinct from new.current_session_id)
  execute function public.schools_current_session_guard();

-- The hidden split is worked out, never written by a client.
create or replace function public.class_levels_set_division()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.division := public.derive_division(new.standard_level);
  return new;
end;
$$;

comment on function public.class_levels_set_division() is
  'Sets class_levels.division from standard_level (derive_division). Internal only; never shown on screen (docs/school-architecture.md, part 14).';
revoke execute on function public.class_levels_set_division() from public, anon, authenticated;
create trigger class_levels_set_division
  before insert or update on public.class_levels
  for each row execute function public.class_levels_set_division();

-- When a Class's level changes its split, its Sections follow.
create or replace function public.class_levels_division_follows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.sections s set division = new.division
  where s.class_level_id = new.id and s.division is distinct from new.division;
  return null;
end;
$$;

comment on function public.class_levels_division_follows() is
  'Copies a Class''s changed division onto its Sections. Step 5 extends the chain to children''s places and records.';
revoke execute on function public.class_levels_division_follows() from public, anon, authenticated;
create trigger class_levels_division_follows
  after update on public.class_levels
  for each row when (new.division is distinct from old.division)
  execute function public.class_levels_division_follows();

create or replace function public.sections_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Anyone but the school's admin is refused by the table's policy. Say and
  -- read nothing first: BEFORE triggers run ahead of the policy's check, and a
  -- specific refusal here would tell a stranger about another school's dates
  -- or Sections.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.session_id is distinct from old.session_id
    or new.class_level_id is distinct from old.class_level_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a Section cannot move to another Class, session or school (section %)', old.id
      using errcode = 'check_violation', hint = 'section_moves';
  end if;

  -- Serialise changes to one Class's Sections, and take its split. No Class
  -- of THIS school: leave it to the foreign key to refuse, so a Class id from
  -- another school is answered by the plain key error and never by a rule
  -- that would describe that school's Sections.
  select c.division into new.division
    from public.class_levels c
    where c.id = new.class_level_id and c.school_id = new.school_id
    for no key update;
  if new.division is null then
    new.division := 'primary';
    return new;
  end if;

  -- An unnamed Section is the Class's only Section that session. Otherwise its
  -- label, the Class's name alone, would be ambiguous beside IV-B.
  if new.name is null and exists (
    select 1 from public.sections s
    where s.session_id = new.session_id and s.class_level_id = new.class_level_id
      and s.school_id = new.school_id and s.id <> new.id and s.name is not null
  ) then
    raise exception 'a Class with named Sections cannot also have an unnamed one (section %)', new.id
      using errcode = 'check_violation', hint = 'unnamed_beside_named';
  end if;
  if new.name is not null and exists (
    select 1 from public.sections s
    where s.session_id = new.session_id and s.class_level_id = new.class_level_id
      and s.school_id = new.school_id and s.id <> new.id and s.name is null
  ) then
    raise exception 'name the Class''s unnamed Section before adding another (section %)', new.id
      using errcode = 'check_violation', hint = 'name_unnamed_first';
  end if;
  return new;
end;
$$;

comment on function public.sections_guard() is
  'A Section keeps its Class, session and school, copies its Class''s division, and is unnamed only when it is its Class''s only Section that session. Step 3 of the school rebuild.';
revoke execute on function public.sections_guard() from public, anon, authenticated;
create trigger sections_guard
  before insert or update on public.sections
  for each row execute function public.sections_guard();

-- The subjects taught in a Class: a row keeps its session, Class and subject
-- (step 4 hangs teaching groups on these rows, so moving one would move the
-- groups with it); a subject the school no longer offers is not newly set; and
-- a choice's name takes the spelling already used for that choice in the
-- Class and session, so "Second language" and "second language" never become
-- two choices.
create or replace function public.class_subjects_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- As for the other rules: say nothing to anyone but the school's admin.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;

  if tg_op = 'UPDATE' and (
    new.session_id is distinct from old.session_id
    or new.class_level_id is distinct from old.class_level_id
    or new.subject_id is distinct from old.subject_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a subject taught in a Class cannot move to another session, Class or subject (row %)', old.id
      using errcode = 'check_violation', hint = 'class_subject_moves';
  end if;

  if tg_op = 'INSERT' and exists (
    select 1 from public.subjects sj
    where sj.id = new.subject_id and sj.school_id = new.school_id and sj.archived_at is not null
  ) then
    raise exception 'a subject no longer offered cannot be newly set in a Class (subject %)', new.subject_id
      using errcode = 'check_violation', hint = 'subject_not_offered';
  end if;

  if new.choice_block is not null then
    new.choice_block := coalesce((
      select cs.choice_block from public.class_subjects cs
      where cs.session_id = new.session_id and cs.class_level_id = new.class_level_id
        and cs.school_id = new.school_id and cs.id <> new.id
        and lower(cs.choice_block) = lower(new.choice_block)
      limit 1
    ), new.choice_block);
  end if;
  return new;
end;
$$;

comment on function public.class_subjects_guard() is
  'A subject taught in a Class keeps its session, Class and subject; an archived subject is not newly set; a choice name takes the spelling already used in its Class and session. Step 3 of the school rebuild.';
revoke execute on function public.class_subjects_guard() from public, anon, authenticated;
create trigger class_subjects_guard
  before insert or update on public.class_subjects
  for each row execute function public.class_subjects_guard();

-- A subject stops being offered only when no session that has not ended still
-- teaches it: past sessions keep it, the current and later ones must set it to
-- "not taught" first. "Ended" is judged by the day in India, as the app judges
-- it (lib/dates.ts): Rahat's schools are in India.
create or replace function public.subjects_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if new.archived_at is not null and old.archived_at is null and exists (
    select 1
    from public.class_subjects cs
    join public.academic_sessions a on a.id = cs.session_id
    where cs.subject_id = new.id
      and a.ends_on >= (now() at time zone 'Asia/Kolkata')::date
  ) then
    raise exception 'a subject still taught in a current or later session cannot stop being offered (subject %)', new.id
      using errcode = 'check_violation', hint = 'subject_still_taught';
  end if;
  return new;
end;
$$;

comment on function public.subjects_guard() is
  'A subject stops being offered only when no session that has not ended teaches it. Step 3 of the school rebuild.';
revoke execute on function public.subjects_guard() from public, anon, authenticated;
create trigger subjects_guard
  before update on public.subjects
  for each row execute function public.subjects_guard();

-- Who last changed a setting, and when: the caller's own staff row in that
-- school (nobody for a no-JWT connection), never a value sent by the client.
-- Only a change of value is a change. Removing a staff member empties
-- updated_by through its foreign key, which arrives here as an UPDATE with
-- the value untouched; that must not re-stamp the setting with the name of
-- whoever removed the person. So when the value is unchanged, updated_by may
-- only be emptied, never pointed at someone else, and updated_at stays.
create or replace function public.school_settings_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.value is not distinct from old.value
     and new.key is not distinct from old.key then
    -- Only two things may empty updated_by: nothing, or the foreign key when
    -- that staff row has gone. Anything else keeps what is there, so a client
    -- can neither name someone else nor rub out who changed the setting.
    if new.updated_by is distinct from old.updated_by
       and not (
         new.updated_by is null
         and old.updated_by is not null
         and not exists (select 1 from public.staff st where st.id = old.updated_by)
       )
    then
      new.updated_by := old.updated_by;
    end if;
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.updated_by := (
    select st.id from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = new.school_id
  );
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.school_settings_stamp() is
  'Stamps school_settings.updated_by and updated_at when a value changes, from the caller''s staff row; never from the client, and never re-stamped when a removed staff member is cleared. Step 3 of the school rebuild.';
revoke execute on function public.school_settings_stamp() from public, anon, authenticated;
create trigger school_settings_stamp
  before insert or update on public.school_settings
  for each row execute function public.school_settings_stamp();

-- ─── §8 access ───────────────────────────────────────────────────────────────
-- The API reaches the tables only as a signed-in person; the policies below then
-- decide. anon and service_role get nothing. The revoke comes first because a
-- new table in public inherits TRUNCATE, REFERENCES, TRIGGER and MAINTAIN for
-- all three API roles from the default privileges (issue #46); these tables
-- start without them. Plain Postgres, where the RLS suite runs, has no such
-- defaults, so the revoke is harmless there.

revoke all on public.academic_sessions, public.session_terms, public.class_levels,
  public.sections, public.subjects, public.class_subjects, public.school_settings
  from anon, authenticated, service_role;

grant select, insert, update, delete on public.academic_sessions to authenticated;
grant select, insert, update, delete on public.session_terms to authenticated;
grant select, insert, update, delete on public.class_levels to authenticated;
grant select, insert, update, delete on public.sections to authenticated;
grant select, insert, update, delete on public.subjects to authenticated;
grant select, insert, update, delete on public.class_subjects to authenticated;
grant select, insert, update, delete on public.school_settings to authenticated;

create policy academic_sessions_staff_read on public.academic_sessions for select to authenticated
  using (public.is_school_staff(school_id));
create policy academic_sessions_admin_insert on public.academic_sessions for insert to authenticated
  with check (public.is_admin(school_id));
create policy academic_sessions_admin_update on public.academic_sessions for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy academic_sessions_admin_delete on public.academic_sessions for delete to authenticated
  using (public.is_admin(school_id));

create policy session_terms_staff_read on public.session_terms for select to authenticated
  using (public.is_school_staff(school_id));
create policy session_terms_admin_insert on public.session_terms for insert to authenticated
  with check (public.is_admin(school_id));
create policy session_terms_admin_update on public.session_terms for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy session_terms_admin_delete on public.session_terms for delete to authenticated
  using (public.is_admin(school_id));

create policy class_levels_staff_read on public.class_levels for select to authenticated
  using (public.is_school_staff(school_id));
create policy class_levels_admin_insert on public.class_levels for insert to authenticated
  with check (public.is_admin(school_id));
create policy class_levels_admin_update on public.class_levels for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy class_levels_admin_delete on public.class_levels for delete to authenticated
  using (public.is_admin(school_id));

create policy sections_staff_read on public.sections for select to authenticated
  using (public.is_school_staff(school_id));
create policy sections_admin_insert on public.sections for insert to authenticated
  with check (public.is_admin(school_id));
create policy sections_admin_update on public.sections for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy sections_admin_delete on public.sections for delete to authenticated
  using (public.is_admin(school_id));

create policy subjects_staff_read on public.subjects for select to authenticated
  using (public.is_school_staff(school_id));
create policy subjects_admin_insert on public.subjects for insert to authenticated
  with check (public.is_admin(school_id));
create policy subjects_admin_update on public.subjects for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy subjects_admin_delete on public.subjects for delete to authenticated
  using (public.is_admin(school_id));

create policy class_subjects_staff_read on public.class_subjects for select to authenticated
  using (public.is_school_staff(school_id));
create policy class_subjects_admin_insert on public.class_subjects for insert to authenticated
  with check (public.is_admin(school_id));
create policy class_subjects_admin_update on public.class_subjects for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy class_subjects_admin_delete on public.class_subjects for delete to authenticated
  using (public.is_admin(school_id));

create policy school_settings_staff_read on public.school_settings for select to authenticated
  using (public.is_school_staff(school_id));
create policy school_settings_admin_insert on public.school_settings for insert to authenticated
  with check (public.is_admin(school_id));
create policy school_settings_admin_update on public.school_settings for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy school_settings_admin_delete on public.school_settings for delete to authenticated
  using (public.is_admin(school_id));

reset lock_timeout;
