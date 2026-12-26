-- The day a library book's return date was last set
--
-- WHY THIS EXISTS. A family is told of a library book in Rahat when it is
-- given, and its late fee counts from the return date they were told. When
-- the book is renewed, or its return date is changed by hand, that date moves
-- (told_due, 20261224220000), but no row said on which day, so the family's
-- line could only carry the day the book was given: gone after its 30 days,
-- or cleared weeks before (found while building the family's Library page,
-- 26 December 2026). Each loan now keeps the day its return date was last
-- set, and library_child_books() hands it to the family's page.
--
-- BACKWARD COMPATIBLE. The column has a default, and library_child_books()
-- returns one column more than the deployed app reads.
--
-- To reverse: supabase/reverse/20261227210000_the_day_a_return_date_was_set.sql.

set lock_timeout = '10s';

alter table public.library_loans
  add column due_set_on date not null default ((now() at time zone 'Asia/Kolkata')::date);
comment on column public.library_loans.due_set_on is
  'The day the return date was last set: the day the loan was typed into Rahat, or that of the last renewal or change by hand.';

-- A change by hand before today left no day, so the last renewal, or the day
-- the loan was typed, is the best known.
update public.library_loans l
   set due_set_on = coalesce(l.renewed_on[cardinality(l.renewed_on)], (l.created_at at time zone 'Asia/Kolkata')::date);

create function public.library_loan_due_set() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.due_set_on := (now() at time zone 'Asia/Kolkata')::date;
  return new;
end;
$$;
revoke execute on function public.library_loan_due_set() from public, anon, authenticated, service_role;
create trigger library_loan_due_set before update of due_on on public.library_loans
  for each row when (new.due_on is distinct from old.due_on)
  execute function public.library_loan_due_set();

-- As 20261224220000 made it, with the day the return date was last set.
-- Dropped and made again, because a function's columns cannot be added to.
drop function public.library_child_books(uuid, uuid);
create function public.library_child_books(p_school uuid, p_student uuid)
returns table (
  loan_id uuid, accession_no text, title text, author text, issued_on date, due_on date, days_late integer,
  late_fee_charged text, late_fee_amount numeric, late_fee_most numeric, late_fee_so_far numeric,
  typed_on date, due_set_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, o.author, o.issued_on, o.due_on, o.days_late,
         l.late_fee_charged, l.late_fee_amount, l.late_fee_most,
         public.library_late_fee_for(l.late_fee_charged, l.late_fee_amount, l.late_fee_most, public.library_days_charged(l.id, (now() at time zone 'Asia/Kolkata')::date)),
         (l.created_at at time zone 'Asia/Kolkata')::date, l.due_set_on
    from public.library_loans_out(p_school, p_student => p_student) o
    join public.library_loans l on l.id = o.loan_id
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_child_books(uuid, uuid) from public, anon;
grant execute on function public.library_child_books(uuid, uuid) to authenticated;
comment on function public.library_child_books(uuid, uuid) is
  'The library books one child has now, with the day each is due, how many days late it is, the late fee it was given on, what that comes to today, the day it was typed into Rahat and the day its return date was last set: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';
