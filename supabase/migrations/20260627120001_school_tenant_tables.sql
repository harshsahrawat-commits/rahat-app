-- M1 re-pour (1/6): school-as-tenant foundation.
--
-- Creates the new tenant tables (schools, staff, vocab, class_assignments,
-- student_health), the membership helpers (is_member, has_role, derive_division),
-- their RLS policies, and seeds the global role/division vocabulary. Additive and
-- safe: the existing 6 tables and their teacher-as-tenant RLS are UNTOUCHED here
-- (those are swapped in migrations 5–6). A defensive backfill converts any
-- existing teacher rows into one school + principal staff each; on the wiped,
-- clean-slate prod it is a no-op (zero teacher rows ⇒ nothing inserted).
--
-- in_division() is created in migration 2 (it reads classes.division, which does
-- not exist until then). The composite FKs from class_assignments/student_health
-- to classes/students are added in migration 4, once those parents carry
-- unique(id, school_id).

-- ── schools: the tenant root ────────────────────────────────────────────────
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  udise_code text,
  board text,
  academic_year_start_month smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.schools enable row level security;
create trigger schools_updated_at before update on public.schools
  for each row execute function public.set_updated_at();

-- ── staff: school membership + role (replaces the teachers table) ────────────
-- user_id is nullable so office-recorded historical staff without a login can
-- still be cited as actors. role is vocab-backed text (not an enum) so adding a
-- role is a data insert, not a migration.
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null,
  full_name text,
  email text,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, user_id),
  unique (id, school_id)
);
alter table public.staff enable row level security;
create index staff_user_idx on public.staff(user_id);
create index staff_school_idx on public.staff(school_id);
create trigger staff_updated_at before update on public.staff
  for each row execute function public.set_updated_at();

-- ── vocab: controlled vocabulary (global defaults + per-school overrides) ────
create table public.vocab (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete cascade,
  domain text not null,
  code text not null,
  label text not null,
  meta jsonb not null default '{}'::jsonb,
  sort_order int,
  created_at timestamptz not null default now()
);
alter table public.vocab enable row level security;
create unique index vocab_global_uq on public.vocab(domain, code) where school_id is null;
create unique index vocab_school_uq on public.vocab(school_id, domain, code) where school_id is not null;

-- ── class_assignments: which staff teach which classes (many-to-many) ────────
create table public.class_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  class_id uuid not null,
  created_at timestamptz not null default now(),
  unique (staff_id, class_id),
  foreign key (staff_id, school_id) references public.staff(id, school_id) on delete cascade
);
alter table public.class_assignments enable row level security;
create index class_assignments_school_idx on public.class_assignments(school_id);
create index class_assignments_class_idx on public.class_assignments(class_id);

-- ── student_health: medical data, isolated by table (counselor/principal) ───
-- Empty in M1 — created now so the new-table RLS checks cover it day one.
create table public.student_health (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  blood_group text,
  conditions text,
  allergies text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id)
);
alter table public.student_health enable row level security;
create index student_health_school_idx on public.student_health(school_id);
create trigger student_health_updated_at before update on public.student_health
  for each row execute function public.set_updated_at();

-- ── membership helpers (SECURITY DEFINER so a policy querying staff does not
-- recurse through staff's own RLS; search_path locked; EXECUTE limited) ───────
create or replace function public.is_member(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
  );
$$;

create or replace function public.has_role(s uuid, roles text[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s and st.role = any(roles)
  );
$$;

-- division derived from grade (ADR 0008): LKG/UKG/pre-primary (null/<=5) and
-- grades 1–5 ⇒ primary; 6–12 ⇒ secondary.
create or replace function public.derive_division(grade smallint) returns text
  language sql immutable set search_path = '' as $$
  select case
    when grade is null then 'primary'
    when grade between 6 and 12 then 'secondary'
    else 'primary'
  end;
$$;

revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.has_role(uuid, text[]) from public, anon;
revoke execute on function public.derive_division(smallint) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, text[]) to authenticated;
grant execute on function public.derive_division(smallint) to authenticated;

-- ── grants: authenticated reaches the tables; RLS then scopes every row ──────
grant select, insert, update, delete on public.schools to authenticated;
grant select, insert, update, delete on public.staff to authenticated;
grant select, insert, update, delete on public.vocab to authenticated;
grant select, insert, update, delete on public.class_assignments to authenticated;
grant select, insert, update, delete on public.student_health to authenticated;

-- ── RLS policies for the new tables (final shape; no later swap needed) ──────
create policy schools_member_read on public.schools for select
  using (public.is_member(id));
create policy schools_principal_update on public.schools for update
  using (public.has_role(id, array['principal']))
  with check (public.has_role(id, array['principal']));

create policy staff_member_read on public.staff for select
  using (public.is_member(school_id));
create policy staff_admin_write on public.staff for all
  using (public.has_role(school_id, array['principal', 'office']))
  with check (public.has_role(school_id, array['principal', 'office']));

create policy vocab_read on public.vocab for select
  using (school_id is null or public.is_member(school_id));
create policy vocab_admin_write on public.vocab for all
  using (school_id is not null and public.has_role(school_id, array['principal']))
  with check (school_id is not null and public.has_role(school_id, array['principal']));

create policy class_assignments_read on public.class_assignments for select
  using (public.is_member(school_id));
create policy class_assignments_write on public.class_assignments for all
  using (public.has_role(school_id, array['principal', 'office']))
  with check (public.has_role(school_id, array['principal', 'office']));

create policy student_health_rw on public.student_health for all
  using (public.has_role(school_id, array['counselor', 'principal']))
  with check (public.has_role(school_id, array['counselor', 'principal']));

-- ── seed global controlled vocabulary (school_id null = global default) ──────
insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'role', 'principal', 'Principal', 1),
  (null, 'role', 'teacher', 'Teacher', 2),
  (null, 'role', 'office', 'Office', 3),
  (null, 'role', 'counselor', 'Counselor', 4),
  (null, 'role', 'parent', 'Parent', 5),
  (null, 'division', 'primary', 'Primary', 1),
  (null, 'division', 'secondary', 'Secondary', 2);

-- ── defensive backfill (NO-OP on the wiped clean slate) ─────────────────────
-- Convention: a backfilled school reuses the teacher's uuid as its id, so the
-- later school_id backfill (migration 3) is a simple school_id = teacher_id.
insert into public.schools (id, slug, name)
  select t.id, 'school-' || replace(t.id::text, '-', ''), coalesce(t.school_name, 'My school')
  from public.teachers t
  on conflict do nothing;

insert into public.staff (school_id, user_id, role, full_name, email, onboarded_at)
  select t.id, t.id, 'principal', t.full_name, t.email, t.onboarded_at
  from public.teachers t
  on conflict (school_id, user_id) do nothing;

insert into public.class_assignments (school_id, staff_id, class_id)
  select c.teacher_id, st.id, c.id
  from public.classes c
  join public.staff st on st.school_id = c.teacher_id and st.user_id = c.teacher_id
  on conflict (staff_id, class_id) do nothing;
