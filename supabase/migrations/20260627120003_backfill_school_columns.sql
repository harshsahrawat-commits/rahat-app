-- M1 re-pour (3/6): backfill school_id + division down every table from its
-- parent, then assert (inside the transaction) that nothing was left unstamped
-- and no child's school_id diverges from its parent's. NO-OP on the wiped clean
-- slate (zero rows ⇒ zero updates, guards pass trivially). If any row exists and
-- can't be reconciled, this RAISEs and the whole migration aborts — a loud
-- failure beats a silent cross-tenant stamp (runbook rule).

update public.classes
  set school_id = teacher_id,
      division = public.derive_division(grade)
  where school_id is null;

update public.students s
  set school_id = c.school_id, division = c.division
  from public.classes c
  where s.class_id = c.id and s.school_id is null;

update public.assessments a
  set school_id = c.school_id
  from public.classes c
  where a.class_id = c.id and a.school_id is null;

update public.marks m
  set school_id = st.school_id, division = st.division
  from public.students st
  where m.student_id = st.id and m.school_id is null;

update public.attendance at
  set school_id = c.school_id, division = c.division
  from public.classes c
  where at.class_id = c.id and at.school_id is null;

do $$
declare bad int;
begin
  -- no NULLs left
  select count(*) into bad from (
    select 1 from public.classes     where school_id is null or division is null
    union all select 1 from public.students    where school_id is null or division is null
    union all select 1 from public.assessments where school_id is null
    union all select 1 from public.marks       where school_id is null or division is null
    union all select 1 from public.attendance  where school_id is null or division is null
  ) q;
  if bad > 0 then
    raise exception 'M1 backfill: % row(s) left with NULL school_id/division', bad;
  end if;

  -- every child's school_id equals its parent's (the whole point of the re-pour)
  select count(*) into bad from public.students s
    join public.classes c on c.id = s.class_id where s.school_id <> c.school_id;
  if bad > 0 then raise exception 'M1 backfill: % student(s) school_id <> class', bad; end if;

  select count(*) into bad from public.assessments a
    join public.classes c on c.id = a.class_id where a.school_id <> c.school_id;
  if bad > 0 then raise exception 'M1 backfill: % assessment(s) school_id <> class', bad; end if;

  select count(*) into bad from public.marks m
    join public.students s on s.id = m.student_id where m.school_id <> s.school_id;
  if bad > 0 then raise exception 'M1 backfill: % mark(s) school_id <> student', bad; end if;

  select count(*) into bad from public.attendance a
    join public.students s on s.id = a.student_id where a.school_id <> s.school_id;
  if bad > 0 then raise exception 'M1 backfill: % attendance school_id <> student', bad; end if;
end $$;
