-- ─── Functions ────────────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into public.teachers (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ─── Tables ───────────────────────────────────────────────────────────────

create table if not exists public.teachers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  school_name text,
  city text,
  role text,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  name text not null,
  section text,
  grade smallint,
  subject text not null,
  academic_year text not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists classes_teacher_idx
  on public.classes(teacher_id) where archived_at is null;

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  roll_no text,
  full_name text not null,
  father_name text,
  mother_name text,
  date_of_birth date,
  archived_at timestamptz,
  position int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists students_class_idx
  on public.students(class_id) where archived_at is null;

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  name text not null,
  max_marks numeric(6,2) not null,
  conducted_on date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists assessments_class_idx
  on public.assessments(class_id) where archived_at is null;

create table if not exists public.marks (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  obtained_marks numeric(6,2),
  status text not null default 'submitted',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id)
);
create index if not exists marks_assessment_idx on public.marks(assessment_id);
create index if not exists marks_student_idx on public.marks(student_id);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  day date not null,
  status text not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id, day)
);
create index if not exists attendance_class_day_idx on public.attendance(class_id, day);
create index if not exists attendance_student_idx on public.attendance(student_id);

-- ─── RLS ──────────────────────────────────────────────────────────────────

alter table public.teachers    enable row level security;
alter table public.classes     enable row level security;
alter table public.students    enable row level security;
alter table public.assessments enable row level security;
alter table public.marks       enable row level security;
alter table public.attendance  enable row level security;

drop policy if exists teachers_self_read   on public.teachers;
drop policy if exists teachers_self_update on public.teachers;
drop policy if exists classes_owner_all     on public.classes;
drop policy if exists students_owner_all    on public.students;
drop policy if exists assessments_owner_all on public.assessments;
drop policy if exists marks_owner_all       on public.marks;
drop policy if exists attendance_owner_all  on public.attendance;

create policy teachers_self_read on public.teachers
  for select using (id = (select auth.uid()));
create policy teachers_self_update on public.teachers
  for update using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy classes_owner_all on public.classes
  for all using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy students_owner_all on public.students
  for all using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy assessments_owner_all on public.assessments
  for all using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy marks_owner_all on public.marks
  for all using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy attendance_owner_all on public.attendance
  for all using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));

-- ─── Grants ───────────────────────────────────────────────────────────────
-- Auto-expose was disabled at project creation, so we explicitly grant the
-- authenticated role table-level access. RLS still enforces row-level checks.

grant select, insert, update, delete on public.teachers    to authenticated;
grant select, insert, update, delete on public.classes     to authenticated;
grant select, insert, update, delete on public.students    to authenticated;
grant select, insert, update, delete on public.assessments to authenticated;
grant select, insert, update, delete on public.marks       to authenticated;
grant select, insert, update, delete on public.attendance  to authenticated;

-- ─── Triggers ─────────────────────────────────────────────────────────────

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists teachers_updated_at    on public.teachers;
drop trigger if exists classes_updated_at     on public.classes;
drop trigger if exists students_updated_at    on public.students;
drop trigger if exists assessments_updated_at on public.assessments;
drop trigger if exists marks_updated_at       on public.marks;
drop trigger if exists attendance_updated_at  on public.attendance;

create trigger teachers_updated_at    before update on public.teachers    for each row execute function public.set_updated_at();
create trigger classes_updated_at     before update on public.classes     for each row execute function public.set_updated_at();
create trigger students_updated_at    before update on public.students    for each row execute function public.set_updated_at();
create trigger assessments_updated_at before update on public.assessments for each row execute function public.set_updated_at();
create trigger marks_updated_at       before update on public.marks       for each row execute function public.set_updated_at();
create trigger attendance_updated_at  before update on public.attendance  for each row execute function public.set_updated_at();
