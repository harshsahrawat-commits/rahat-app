-- Three small rules the database should hold before the first school joins,
-- promoted together with step 5a (20261001120000).
--
-- WHY THIS EXISTS.
--   §1 One Class per teaching group (#188; the owner's decision, 1 October
--      2026). The admin could make a group of their own drawn from Sections of
--      different Classes (8-B and 9-A). Since step 5a tests, marks and
--      children's subjects hang off teaching groups, so such a group would put
--      two Classes in one test and one class average. Teaching Classes
--      together (multigrade) is designed for later
--      (docs/school-architecture.md, part 13); until then Rahat refuses it.
--      The School set-up action refuses it first, in words; this is the floor.
--   §2 The school's own row is the admin's (#131). Any principal could change
--      the school's name, board, UDISE code and web address through a direct
--      request (`schools_principal_update`, 20260627120001). School set-up is
--      the admin's (part 10), and the only screen that writes the row is the
--      admin's School details card. And the web address (`slug`) is fixed
--      once the school exists: changing it breaks every link and bookmark the
--      school's staff and parents have. The Rahat team, working on the
--      database with no sign-in, can still change it.
--   §3 A school's web address is never one of Rahat's own page names (#32).
--      Every school lives at app.userahat.com/<slug>, beside Rahat's own
--      pages; a school called `parent` could never open its home page, and
--      one called `app` would send its staff round in a circle. The address
--      is lowercase letters, digits and single hyphens, and not a reserved
--      word. The same list is lib/school/reserved-slugs.ts, and a test there
--      fails if a new top-level page or forwarding address is not reserved
--      here too. Production holds no school (#8), so no existing row breaks.
--
-- HINTS raised here: group_one_class (read by lib/school/setup-errors.ts),
-- school_address_fixed.

set lock_timeout = '10s';

-- ─── §1 one Class per teaching group ────────────────────────────────────────

create or replace function public.teaching_group_sections_one_class()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- As every set-up rule: step aside for a signed-in caller who is not the
  -- school's admin, so the policy refuses them and nothing here describes
  -- another school.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  -- Serialise the Sections added to one group, so two at once cannot both
  -- slip past the check.
  perform 1 from public.teaching_groups g where g.id = new.teaching_group_id for no key update;
  if exists (
    select 1
    from public.teaching_group_sections gs
    join public.sections other on other.id = gs.section_id and other.school_id = gs.school_id
    join public.sections added on added.id = new.section_id and added.school_id = new.school_id
    where gs.teaching_group_id = new.teaching_group_id and gs.id <> new.id
      and other.class_level_id <> added.class_level_id
  ) then
    raise exception 'a teaching group''s Sections come from one Class (group %)', new.teaching_group_id
      using errcode = 'check_violation', hint = 'group_one_class';
  end if;
  return new;
end;
$$;

comment on function public.teaching_group_sections_one_class() is
  'A teaching group draws its children from Sections of one Class only, until multigrade teaching is designed (#188).';
revoke execute on function public.teaching_group_sections_one_class() from public, anon, authenticated;
create trigger teaching_group_sections_one_class
  before insert on public.teaching_group_sections
  for each row execute function public.teaching_group_sections_one_class();

-- ─── §2 the school's own row is the admin's ─────────────────────────────────

drop policy schools_principal_update on public.schools;
create policy schools_admin_update on public.schools for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));

create or replace function public.schools_address_fixed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'a school''s web address is fixed once it exists (school %)', old.id
      using errcode = 'check_violation', hint = 'school_address_fixed';
  end if;
  return new;
end;
$$;

comment on function public.schools_address_fixed() is
  'Nobody signed in changes a school''s web address (slug); the Rahat team, with no sign-in, can (#131).';
revoke execute on function public.schools_address_fixed() from public, anon, authenticated;
create trigger schools_address_fixed
  before update of slug on public.schools
  for each row when (old.slug is distinct from new.slug)
  execute function public.schools_address_fixed();

-- ─── §3 a school's web address is never one of Rahat's own page names ───────

create or replace function public.school_slug_is_allowed(slug text) returns boolean
  language sql immutable set search_path = '' as $$
  select slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and char_length(slug) <= 63
    and slug <> all (array[
      'api', 'app', 'auth', 'login', 'log-in', 'marketing', 'meet-rahat',
      'our-journey', 'parent', 'privacy', 'register', 'sign-in', 'sign-up',
      'signin', 'signup', 'terms', 'trust'
    ]);
$$;

comment on function public.school_slug_is_allowed(text) is
  'A school''s web address: lowercase letters, digits and single hyphens, at most 63 characters, and not one of Rahat''s own page names (the same list as lib/school/reserved-slugs.ts) (#32).';
revoke execute on function public.school_slug_is_allowed(text) from public, anon;
grant execute on function public.school_slug_is_allowed(text) to authenticated;

alter table public.schools
  add constraint schools_slug_allowed check (public.school_slug_is_allowed(slug));

reset lock_timeout;
