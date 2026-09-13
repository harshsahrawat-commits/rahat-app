-- M1 re-pour (2/6): add nullable school_id (+ division) to the live tables, and
-- create in_division() now that classes.division exists. Additive: columns are
-- nullable here; migration 3 backfills them and migration 4 enforces NOT NULL.

alter table public.classes     add column school_id uuid, add column division text;
alter table public.students    add column school_id uuid, add column division text;
alter table public.assessments add column school_id uuid;
alter table public.marks       add column school_id uuid, add column division text;
alter table public.attendance  add column school_id uuid, add column division text;

create index classes_school_idx        on public.classes(school_id);
create index students_school_div_idx   on public.students(school_id, division);
create index assessments_school_idx    on public.assessments(school_id);
create index marks_school_div_idx      on public.marks(school_id, division);
create index attendance_school_div_idx on public.attendance(school_id, division);

-- in_division(school, division): does the caller hold a class_assignment to a
-- class in this division of this school? This is the everything-wide division
-- access unit (ADR 0008) — a teacher assigned to ANY class in a division reads
-- the full record of EVERY student in that division. SECURITY DEFINER avoids
-- recursion through class_assignments/staff RLS.
create or replace function public.in_division(s uuid, div text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.class_assignments ca
    join public.classes c on c.id = ca.class_id and c.school_id = ca.school_id
    join public.staff st on st.id = ca.staff_id
    where st.user_id = (select auth.uid())
      and ca.school_id = s
      and c.division = div
  );
$$;

revoke execute on function public.in_division(uuid, text) from public, anon;
grant execute on function public.in_division(uuid, text) to authenticated;
