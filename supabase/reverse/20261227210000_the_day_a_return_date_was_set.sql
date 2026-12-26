-- Reverse of migration 20261227210000_the_day_a_return_date_was_set.sql: a
-- library loan no longer keeps the day its return date was last set.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The day each return date was last set.
--
-- HOW TO USE IT: deploy application code that no longer reads due_set_on
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

drop function public.library_child_books(uuid, uuid);
create function public.library_child_books(p_school uuid, p_student uuid)
returns table (
  loan_id uuid, accession_no text, title text, author text, issued_on date, due_on date, days_late integer,
  late_fee_charged text, late_fee_amount numeric, late_fee_most numeric, late_fee_so_far numeric,
  typed_on date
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
         (l.created_at at time zone 'Asia/Kolkata')::date
    from public.library_loans_out(p_school, p_student => p_student) o
    join public.library_loans l on l.id = o.loan_id
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_child_books(uuid, uuid) from public, anon;
grant execute on function public.library_child_books(uuid, uuid) to authenticated;
comment on function public.library_child_books(uuid, uuid) is
  'The library books one child has now, with the day each is due, how many days late it is, the late fee it was given on, what that comes to today and the day it was typed into Rahat: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';

drop trigger library_loan_due_set on public.library_loans;
drop function public.library_loan_due_set();
alter table public.library_loans drop column due_set_on;
