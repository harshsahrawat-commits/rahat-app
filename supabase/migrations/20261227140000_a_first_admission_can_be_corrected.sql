-- The office can correct a child's first admission, and certificates hold
-- back only what Rahat filled in itself (#1895, option B, which the
-- coordinator chose on 26 December 2026).
--
-- WHY THIS EXISTS. A certificate prints the day of a child's first admission
-- and the Class it was into (#1873). For a child from the school's old list
-- Rahat could not tell which of the two the list really gave, so it held back
-- the Class and put a note beside the day of every admission older than the
-- school's first day in Rahat. That rule was wrong both ways. Ishaan, whose
-- list row says 4 April 2019, Class 1, printed with no Class though the
-- school's own records gave it. And a school made in Rahat on 10 March 2027
-- whose old list was loaded on 20 March with 1 April 2027 named as the
-- stand-in day printed "1 April 2027, Class 7" for Kabir, admitted in 2019,
-- with no note at all. Nor could anyone put a wrong first admission right:
-- its day was fixed for good once recorded.
--
-- WHAT IT DOES.
--   §1 Two marks on each admission: the day (admitted_on_filled_in) and the
--      Class (class_level_filled_in) that Rahat filled in itself when it
--      loaded the school's list, because the list did not say. The list
--      import sets them (lib/adapting/student-list.ts). An admission already
--      loaded from a list before its school's first day in Rahat is marked
--      both ways, so it prints as it did before this change. Only Rahat's own
--      functions set or clear a mark, or change the Class an admission
--      already names: never a person's own write.
--   §2 first_admission_corrections: one line for each correction, with both
--      the day and Class before it and after, the marks it cleared, who made
--      it, when and why. Nothing is overwritten without its line.
--   §3 student_admissions_guard() lets an admission's day move only in the
--      same moment its correction is written down here, which only §4 does,
--      and then refuses one that would cover another admission's days.
--   §4 correct_first_admission(): whoever admits the child corrects the day
--      and the Class of their first admission from the school's admission
--      register, and both marks are cleared. A new day after today, before the
--      child was born, after they left, or after a day the school already has
--      them on record (a place in a Section, a house, club or team, a bus, a
--      library book) is refused, and so is a page read before someone else
--      changed the day or the Class.
-- Certificates already issued are not touched: they stay as they were
-- printed, and the page names them before Save. A child's fee months and
-- places do not move, because the new day comes no later than their first
-- place, bus or library book began (fee_months_of() needs a place in the
-- month too).
--
-- WHO READS AND WRITES. first_admission_corrections: the admin, the principal
-- and whoever admits that child; written by correct_first_admission() alone,
-- which asks i_admit_child(), as correct_last_day() and withdraw_student() do.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: two columns with a
-- default, a new table, a new trigger and a new function, and the guard
-- replaced under its own name. The trigger student_admissions_guard is left
-- as it is, so the condition #1932 (20261226210000) gives it stays. The
-- deployed app reads neither mark and never writes one, nor changes an
-- admission's Class itself; it goes on holding back old-list admissions by
-- the school's first day until the new code reads the marks.
--
-- The reverse is supabase/reverse/20261227140000_a_first_admission_can_be_corrected.sql.

set lock_timeout = '10s';

-- ─── §1 what Rahat filled in ────────────────────────────────────────────────

alter table public.student_admissions
  add column admitted_on_filled_in boolean not null default false,
  add column class_level_filled_in boolean not null default false;
comment on column public.student_admissions.admitted_on_filled_in is
  'Rahat filled the day in: the Rahat team named it for a row of the school''s list that gave none. A certificate prints it with a note to check it against the admission register; correct_first_admission() clears it (#1895).';
comment on column public.student_admissions.class_level_filled_in is
  'Rahat filled the Class in: the school''s list did not say into which Class the child was admitted, so the one they were in was written. A certificate leaves it out; correct_first_admission() clears it (#1895).';

-- A person's own write never sets or clears a mark: only Rahat's loader and
-- its own functions, which run as their owner, do (as admission_error_is_rahats()).
-- Nor does it change the Class an admission already names, for a Class
-- changed by hand would leave no line in first_admission_corrections and keep
-- its mark, so certificates would go on leaving it out. An empty Class is
-- still filled by the child's first place (enroll_student()).
create function public.admission_filled_in_is_rahats()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon', 'service_role') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.admitted_on_filled_in or new.class_level_filled_in then
      raise exception 'only Rahat marks what it filled in on an admission'
        using errcode = 'check_violation', hint = 'admission_filled_in_is_rahats';
    end if;
  elsif (new.admitted_on_filled_in, new.class_level_filled_in) is distinct from (old.admitted_on_filled_in, old.class_level_filled_in) then
    raise exception 'only Rahat marks what it filled in on an admission (admission %)', old.id
      using errcode = 'check_violation', hint = 'admission_filled_in_is_rahats';
  elsif old.class_level_id is not null and new.class_level_id is distinct from old.class_level_id then
    raise exception 'an admission''s Class is corrected with correct_first_admission(), which writes it down (admission %)', old.id
      using errcode = 'check_violation', hint = 'admission_class_is_corrected';
  end if;
  return new;
end;
$$;
revoke execute on function public.admission_filled_in_is_rahats() from public, anon, authenticated, service_role;
comment on function public.admission_filled_in_is_rahats() is
  'Trigger only: a person''s own write never sets or clears what Rahat filled in on an admission, nor changes the Class it names; the loader and correct_first_admission() do (#1895).';
create trigger student_admissions_filled_in_is_rahats
  before insert or update on public.student_admissions
  for each row execute function public.admission_filled_in_is_rahats();

-- What is already loaded keeps its notes: an admission the loader wrote from
-- a list (import_records), dated before its school came to Rahat, is the one
-- the rule of #1873 held back. One the office typed prints as it stands.
update public.student_admissions a
   set admitted_on_filled_in = true, class_level_filled_in = true
  from public.schools s
 where s.id = a.school_id
   and a.admitted_on < (s.created_at at time zone 'Asia/Kolkata')::date
   and exists (
     select 1 from public.import_records r
      where r.school_id = a.school_id and r.kind = 'admissions' and r.rahat_id = a.id
   );

-- ─── §2 the corrections written down ────────────────────────────────────────

create table public.first_admission_corrections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  admission_id uuid not null,
  -- The first admission as corrected, and as it stood before.
  admitted_on date not null,
  class_level_id uuid not null,
  was_admitted_on date not null,
  was_class_level_id uuid,
  -- What Rahat had filled in before, which the correction cleared.
  was_admitted_on_filled_in boolean not null,
  was_class_level_filled_in boolean not null,
  why text not null,
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  constraint first_admission_corrections_why_check
    check (why = btrim(why) and char_length(why) between 1 and 200),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (admission_id, student_id, school_id) references public.student_admissions(id, student_id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete restrict,
  foreign key (was_class_level_id, school_id) references public.class_levels(id, school_id) on delete restrict,
  foreign key (recorded_by, school_id) references public.staff(id, school_id) on delete set null (recorded_by)
);
create index first_admission_corrections_admission_idx on public.first_admission_corrections (admission_id, student_id, school_id);
create index first_admission_corrections_student_idx on public.first_admission_corrections (student_id, school_id);
create index first_admission_corrections_school_idx on public.first_admission_corrections (school_id);
create index first_admission_corrections_class_idx on public.first_admission_corrections (class_level_id, school_id);
create index first_admission_corrections_was_class_idx on public.first_admission_corrections (was_class_level_id, school_id);
create index first_admission_corrections_recorded_by_idx on public.first_admission_corrections (recorded_by, school_id);
comment on table public.first_admission_corrections is
  'Each correction of a child''s first admission, with the day and Class before and after, what Rahat had filled in, who, when and why (#1895). Written only by correct_first_admission().';

alter table public.first_admission_corrections enable row level security;
revoke all on public.first_admission_corrections from anon, authenticated, service_role;
grant select (id, school_id, student_id, admission_id, admitted_on, class_level_id, was_admitted_on, was_class_level_id,
              was_admitted_on_filled_in, was_class_level_filled_in, why, recorded_by, recorded_at)
  on public.first_admission_corrections to authenticated;
create policy first_admission_corrections_staff_read on public.first_admission_corrections for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
    or student_id in (select public.children_i_admit())
  );

-- ─── §3 a day moves only with its correction ────────────────────────────────

-- As 20261003230000 left it, but an admission's day may move in the moment
-- correct_first_admission() writes the correction down, and then may not
-- cover another admission's days.
create or replace function public.student_admissions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corrected boolean := false;
begin
  -- Whoever may not admit children is refused by the table rules instead.
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'pupils.admit') then
    return new;
  end if;
  -- Serialise changes to one child's admissions and places.
  perform 1 from public.students where id = new.student_id for no key update;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id or new.school_id is distinct from old.school_id then
      raise exception 'an admission keeps its child (admission %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    -- Dated, never overwritten: the start moves only with its correction
    -- written down in this same moment, which correct_first_admission()
    -- alone can write; an open admission may be ended once; the Class
    -- admitted into and a leaving reason may be corrected.
    if new.admitted_on is distinct from old.admitted_on then
      v_corrected := exists (
        select 1 from public.first_admission_corrections c
         where c.admission_id = old.id and c.recorded_at = now()
           and c.was_admitted_on = old.admitted_on and c.admitted_on = new.admitted_on
      );
    end if;
    if (new.admitted_on is distinct from old.admitted_on and not v_corrected)
       or (old.left_on is not null and new.left_on is distinct from old.left_on) then
      raise exception 'an admission''s dates are fixed once recorded (admission %)', old.id
        using errcode = 'check_violation', hint = 'admission_is_dated';
    end if;
    if v_corrected and exists (
      select 1 from public.student_admissions a
      where a.student_id = new.student_id and a.id <> new.id and a.entered_in_error_at is null
        and daterange(a.admitted_on, a.left_on, '[]') && daterange(new.admitted_on, new.left_on, '[]')
    ) then
      raise exception 'this child already has an admission covering those dates (child %)', new.student_id
        using errcode = 'check_violation', hint = 'admission_overlaps';
    end if;
    if old.left_on is null and new.left_on is not null then
      if exists (
        select 1 from public.enrollments e
        where e.admission_id = new.id and e.valid_to is null
      ) then
        raise exception 'end the child''s place in a Section before the admission (admission %)', new.id
          using errcode = 'check_violation', hint = 'admission_has_open_place';
      end if;
      if exists (
        select 1 from public.enrollments e
        where e.admission_id = new.id and e.valid_to > new.left_on
      ) then
        raise exception 'a place would last beyond the last day at school (admission %)', new.id
          using errcode = 'check_violation', hint = 'place_after_leaving';
      end if;
    end if;
    return new;
  end if;

  -- A child's admissions never overlap; the unique index keeps one open.
  if exists (
    select 1 from public.student_admissions a
    where a.student_id = new.student_id and a.id <> new.id
      and daterange(a.admitted_on, a.left_on, '[]') && daterange(new.admitted_on, new.left_on, '[]')
  ) then
    raise exception 'this child already has an admission covering those dates (child %)', new.student_id
      using errcode = 'check_violation', hint = 'admission_overlaps';
  end if;
  return new;
end;
$$;
revoke execute on function public.student_admissions_guard() from public, anon, authenticated;

-- ─── §4 correcting a first admission ────────────────────────────────────────

create function public.correct_first_admission(p_student uuid, p_was date, p_was_class uuid, p_admitted_on date, p_class_level uuid, p_why text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_why text := nullif(btrim(regexp_replace(coalesce(p_why, ''), '\s+', ' ', 'g')), '');
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_adm public.student_admissions%rowtype;
  v_born date;
  v_first_place date;
  v_first_record date;
begin
  -- One answer for a child that is not there and one the person does not
  -- admit, so the refusal says nothing of either.
  if (select auth.uid()) is null or not public.i_admit_child(p_student) then
    raise exception 'only whoever admits this child corrects their first admission'
      using errcode = 'insufficient_privilege', hint = 'admission_not_allowed';
  end if;
  -- The child's turn first, as every move, plan, place and last day takes it.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || p_student::text, 0));
  select s.date_of_birth into v_born from public.students s where s.id = p_student for no key update;
  -- The first real admission, as a certificate reads it (lib/admissions/first-admission.ts):
  -- the earliest not entered in error, and on one day the one that names its Class.
  select a.* into v_adm from public.student_admissions a
   where a.student_id = p_student and a.entered_in_error_at is null
   order by a.admitted_on, (a.class_level_id is null), a.id
   limit 1
   for update;
  if not found then
    raise exception 'this child has no admission to correct (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_not_found';
  end if;
  -- The page sends the day and the Class it showed, so a save made from a page
  -- read before a colleague's correction of either is stopped, not laid over it.
  if v_adm.admitted_on is distinct from p_was or v_adm.class_level_id is distinct from p_was_class then
    raise exception 'this child''s first admission was changed since (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_changed';
  end if;
  if v_why is null or char_length(v_why) > 200 then
    raise exception 'a correction needs a reason of up to 200 characters'
      using errcode = 'check_violation', hint = 'admission_needs_reason';
  end if;
  if p_admitted_on is null then
    raise exception 'a first admission needs its day'
      using errcode = 'check_violation', hint = 'admission_day_needed';
  end if;
  -- A day after today is refused only when it is a new one: a child admitted in
  -- March from 1 April can still have their Class put right before April.
  if p_admitted_on > v_today and p_admitted_on is distinct from v_adm.admitted_on then
    raise exception 'a first admission cannot be after today (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_after_today';
  end if;
  if v_born is not null and p_admitted_on < v_born then
    raise exception 'a first admission cannot be before the child was born (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_before_birth';
  end if;
  if v_adm.left_on is not null and p_admitted_on > v_adm.left_on then
    raise exception 'a first admission cannot be after the child left (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_after_leaving';
  end if;
  -- A place in a Section starts no sooner than its admission, so a later day
  -- would leave the child sitting in a Section before they were admitted.
  select min(e.valid_from) into v_first_place from public.enrollments e
   where e.admission_id = v_adm.id and e.school_id = v_adm.school_id;
  if v_first_place is not null and p_admitted_on > v_first_place then
    raise exception 'a first admission cannot be after the child''s first place in a Section began (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_after_first_place';
  end if;
  -- So do a place in a house, club or team, a bus and a library book: each
  -- began on a day inside an admission. The first admission is the child's
  -- earliest, and a later one starts after it ended, so anything of the
  -- child's that began before the new day would be left before any admission.
  select min(d) into v_first_record from (
    select min(m.valid_from) as d from public.student_group_members m where m.student_id = p_student and m.school_id = v_adm.school_id
    union all
    select min(b.valid_from) from public.bus_places b where b.student_id = p_student and b.school_id = v_adm.school_id
    union all
    select min(l.issued_on) from public.library_loans l where l.student_id = p_student and l.school_id = v_adm.school_id
  ) r;
  if v_first_record is not null and p_admitted_on > v_first_record then
    raise exception 'a first admission cannot be after a day the school already has the child on record (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_after_first_record';
  end if;
  if p_class_level is null or not exists (
    select 1 from public.class_levels l where l.id = p_class_level and l.school_id = v_adm.school_id
  ) then
    raise exception 'a first admission needs one of the school''s Classes'
      using errcode = 'check_violation', hint = 'admission_class_needed';
  end if;
  if exists (
    select 1 from public.student_admissions a
    where a.student_id = p_student and a.id <> v_adm.id and a.entered_in_error_at is null
      and daterange(a.admitted_on, a.left_on, '[]') && daterange(p_admitted_on, v_adm.left_on, '[]')
  ) then
    raise exception 'this child already has an admission covering those dates (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_overlaps';
  end if;
  -- The same day and Class is a correction only where Rahat had filled one in:
  -- the office then confirms them from the admission register.
  if p_admitted_on = v_adm.admitted_on and p_class_level is not distinct from v_adm.class_level_id
     and not v_adm.admitted_on_filled_in and not v_adm.class_level_filled_in then
    raise exception 'that is already this child''s first admission (child %)', p_student
      using errcode = 'check_violation', hint = 'admission_same';
  end if;

  insert into public.first_admission_corrections (
    school_id, student_id, admission_id, admitted_on, class_level_id, was_admitted_on, was_class_level_id,
    was_admitted_on_filled_in, was_class_level_filled_in, why, recorded_by)
  values (
    v_adm.school_id, p_student, v_adm.id, p_admitted_on, p_class_level, v_adm.admitted_on, v_adm.class_level_id,
    v_adm.admitted_on_filled_in, v_adm.class_level_filled_in, v_why, public.my_staff_id(v_adm.school_id));
  update public.student_admissions
     set admitted_on = p_admitted_on, class_level_id = p_class_level,
         admitted_on_filled_in = false, class_level_filled_in = false
   where id = v_adm.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_adm.school_id, public.my_staff_id(v_adm.school_id), 'student', p_student, 'student.first_admission_corrected',
          jsonb_build_object('admission_id', v_adm.id, 'was_admitted_on', v_adm.admitted_on, 'admitted_on', p_admitted_on,
                             'was_class_level_id', v_adm.class_level_id, 'class_level_id', p_class_level));

  return jsonb_build_object(
    'admitted_on', p_admitted_on, 'class_level_id', p_class_level,
    'was_admitted_on', v_adm.admitted_on, 'was_class_level_id', v_adm.class_level_id);
end;
$$;
revoke execute on function public.correct_first_admission(uuid, date, uuid, date, uuid, text) from public, anon;
grant execute on function public.correct_first_admission(uuid, date, uuid, date, uuid, text) to authenticated;
comment on function public.correct_first_admission(uuid, date, uuid, date, uuid, text) is
  'Corrects the day and the Class of a child''s first admission from the school''s admission register, for whoever admits that child: both are written down with what they replace and why, and what Rahat had filled in is cleared (#1895).';
