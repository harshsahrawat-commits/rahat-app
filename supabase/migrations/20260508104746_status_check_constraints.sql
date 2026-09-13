-- Constrain marks.status and attendance.status to their known enums.
--
-- Both columns were declared `status text not null` in the initial schema
-- with no CHECK and no Postgres enum type. The TypeScript types
-- (`MarkStatus`, `AttendanceStatus`) are compile-time only — a signed-in
-- teacher (or a stolen session) calling the server actions directly from
-- devtools could pass an arbitrary string and the row would insert. A
-- single corrupted row makes the analysis page's `status === "submitted"`
-- filter exclude a student silently from class average + percentile.
--
-- The action layer now validates the literal union before insert (see
-- app/actions/marks.ts and app/actions/attendance.ts); this CHECK adds
-- the DB-level fallback so the invariant holds regardless of caller.
--
-- The four-value attendance enum was finalized in PR #20 (renamed for
-- teacher clarity — P / AB / L / ML, stored as the four codes below).

alter table public.marks
  add constraint marks_status_check
  check (status in ('submitted', 'absent'));

alter table public.attendance
  add constraint attendance_status_check
  check (status in ('present', 'absent', 'approved_leave', 'medical_leave'));
