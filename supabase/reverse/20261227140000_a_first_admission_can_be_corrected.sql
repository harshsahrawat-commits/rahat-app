-- Reverse of 20261227140000_a_first_admission_can_be_corrected.sql: a child's
-- first admission is fixed again once recorded, and nothing marks what Rahat
-- filled in. Corrections already made stay as they were saved, and only the
-- lines of who corrected a first admission and why are lost (the ledger,
-- events, keeps each as student.first_admission_corrected).
-- student_admissions_guard() goes back as 20261003230000 left it.

set lock_timeout = '10s';

drop function public.correct_first_admission(uuid, date, uuid, date, uuid, text);

create or replace function public.student_admissions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    -- Dated, never overwritten: the start stays; an open admission may be
    -- ended once; the Class admitted into and a leaving reason may be
    -- corrected.
    if new.admitted_on is distinct from old.admitted_on
       or (old.left_on is not null and new.left_on is distinct from old.left_on) then
      raise exception 'an admission''s dates are fixed once recorded (admission %)', old.id
        using errcode = 'check_violation', hint = 'admission_is_dated';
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

drop table public.first_admission_corrections;

drop trigger student_admissions_filled_in_is_rahats on public.student_admissions;
drop function public.admission_filled_in_is_rahats();

alter table public.student_admissions
  drop column admitted_on_filled_in,
  drop column class_level_filled_in;
