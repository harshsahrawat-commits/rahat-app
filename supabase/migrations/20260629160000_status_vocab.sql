-- M2 (B5): marks/attendance status — hard CHECK → vocab-backed validation.
--
-- Today the allowed status values are baked into Postgres CHECK constraints, so a
-- school can't add (say) a 'half_day' attendance status without a migration. This
-- converts them to the controlled `vocab` table: the existing values are seeded as
-- global vocab, a trigger validates `status` against vocab (global defaults + the
-- row's own school overrides), and the hard CHECKs are dropped — ALL in one atomic
-- migration so there's never a window where a valid value is rejected (resolves C5).
--
-- Order matters and is atomic: (1) seed the vocab, (2) add the validating trigger
-- (which now passes for every existing value), (3) drop the CHECKs. Domains are
-- global (school_id null); a school extends a domain by inserting its own vocab row.
-- (App-layer JS still does a fast literal pre-check; this trigger is the DB floor and
-- the seam a school's custom statuses flow through once the UI is vocab-driven.)

-- ── 1) seed the existing statuses as global vocab ────────────────────────────
insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'marks_status', 'submitted', 'Submitted', 1),
  (null, 'marks_status', 'absent', 'Absent', 2),
  (null, 'attendance_status', 'present', 'Present', 1),
  (null, 'attendance_status', 'absent', 'Absent', 2),
  (null, 'attendance_status', 'approved_leave', 'Approved leave', 3),
  (null, 'attendance_status', 'medical_leave', 'Medical leave', 4);

-- ── 2) the validator: status must exist in vocab for its domain ──────────────
-- SECURITY DEFINER so it reads vocab regardless of the writer's RLS, scoped to
-- global defaults OR the row's own school's overrides — a school can never satisfy
-- the check with another school's custom code. tg_argv[0] is the vocab domain.
create or replace function public.validate_status_vocab() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_domain text := tg_argv[0];
begin
  if not exists (
    select 1 from public.vocab v
    where v.domain = v_domain
      and v.code = new.status
      and (v.school_id is null or v.school_id = new.school_id)
  ) then
    raise exception '% is not a valid % value', new.status, v_domain
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.validate_status_vocab() from public, anon, authenticated;

create trigger marks_status_vocab before insert or update on public.marks
  for each row execute function public.validate_status_vocab('marks_status');
create trigger attendance_status_vocab before insert or update on public.attendance
  for each row execute function public.validate_status_vocab('attendance_status');

-- ── 3) drop the hard CHECKs (the vocab trigger is now the source of truth) ───
alter table public.marks drop constraint if exists marks_status_check;
alter table public.attendance drop constraint if exists attendance_status_check;
