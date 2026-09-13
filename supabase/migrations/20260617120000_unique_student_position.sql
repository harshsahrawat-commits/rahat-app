-- Audit findings M1, L14, L15: roster position reuse + insert race.
--
-- nextPosition() used to count only ACTIVE students, so archiving a student
-- freed their slot — then add-a-student followed by restore could leave two
-- ACTIVE students sharing one position, and the roster (ordered by position)
-- rendered them in an unstable order. There was also no DB guard against two
-- concurrent inserts computing the same position.
--
-- Fix: a unique(class_id, position) constraint so a position can never be
-- duplicated within a class — including archived rows, which keep reserving
-- their slot so a restore never collides. The app now computes nextPosition
-- over ALL rows and retries once on a unique-violation.

-- 1. Renumber any existing duplicate / gapped positions so the constraint can
--    be added on top of current production data. Order-preserving: rows keep
--    their current visual order (by position, then created_at, then id as a
--    deterministic tiebreak); only rows whose number actually changes are
--    touched. Runs over active AND archived rows together. No constraint
--    exists yet, so the intermediate state during the UPDATE is harmless.
with renumbered as (
  select
    id,
    row_number() over (
      partition by class_id
      order by position, created_at, id
    ) as new_position
  from public.students
)
update public.students s
set position = r.new_position
from renumbered r
where s.id = r.id
  and s.position is distinct from r.new_position;

-- 2. Enforce uniqueness going forward.
alter table public.students
  add constraint students_class_position_unique unique (class_id, position);
