-- Reverse of migration 20261222100000_fee_payments_and_receipts.sql: fee
-- payments and receipts (fees, part 3) come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- It refuses while any payment has been recorded, because a payment and its
-- receipt are never deleted. Otherwise it loses nothing: fee_child_months(),
-- fee_school_months(), the issued documents' read rule and the kinds go back
-- to what 20261222010000 and 20261221230000 made them.
--
-- HOW TO USE IT: deploy application code that no longer records payments
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

do $$
begin
  if exists (select 1 from public.fee_payments)
     or exists (select 1 from public.issued_documents where kind in ('fee_receipt', 'fee_cancellation')) then
    raise exception 'fee payments or receipts exist; this reverse would orphan them';
  end if;
end;
$$;

-- As 20261221230000 made them.
create or replace function public.issued_document_readable(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issued_documents i
     where i.id = p_issue
       and ((public.is_school_staff(i.school_id)
             and ((i.student_id is null and i.staff_id is null)
                  or i.issued_by = (select auth.uid())
                  or public.is_admin(i.school_id)
                  or i.student_id in (select public.children_in_scope('pupils.details'))
                  or (i.pdf_file_id is not null and i.staff_id in (select public.my_staff_ids()))
                  or (i.staff_id is not null and public.documents_may_issue_kind(i.school_id, null, 'letter', true))))
            or (i.pdf_file_id is not null
                and i.staff_id in (select l.staff_id from public.my_leaving_days() l)))
  );
$$;
comment on function public.issued_document_readable(uuid) is
  'Whether the signed-in person may read an issued document. Current staff: by the child''s details rule, as its issuer, as the admin, any of them for a document about nobody, the person a printed letter is about, and whoever issues relieving letters for a letter about a member of staff (20261221230000). In their last days after leaving (my_leaving_days()): a printed letter about them, such as their relieving letter.';

drop policy issued_documents_read on public.issued_documents;
-- The same rule as issued_document_readable(), written out so the child
-- scope is worked out once per read rather than once per row (a school holds
-- tens of thousands of report cards); the tick is asked only of a letter
-- about a member of staff.
create policy issued_documents_read on public.issued_documents for select to authenticated
  using (
    (public.is_school_staff(school_id)
     and ((student_id is null and staff_id is null)
          or issued_by = (select auth.uid())
          or public.is_admin(school_id)
          or student_id in (select public.children_in_scope('pupils.details'))
          or (pdf_file_id is not null and staff_id in (select public.my_staff_ids()))
          or (staff_id is not null and public.documents_may_issue_kind(school_id, null, 'letter', true))))
    or (staff_id is not null and pdf_file_id is not null
        and staff_id in (select l.staff_id from public.my_leaving_days() l))
  );

drop function public.fee_school_months(uuid, uuid);
drop function public.fee_child_months(uuid, uuid, uuid);
-- As 20261222010000 made them.
create function public.fee_child_months(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select f.month, f.head_id, f.head, f.choice, f.amount, f.concession, f.due, f.due_on
      from public.fee_months_of(s, stu, p_session) f;
end;
$$;
revoke execute on function public.fee_child_months(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_child_months(uuid, uuid, uuid) to authenticated;
comment on function public.fee_child_months(uuid, uuid, uuid) is
  'What a child owes in a session, month by month and head by head (docs/fees.md), for the child''s family, whoever keeps fees, the principal and the child''s Class teacher today (hint fees_not_yours otherwise).';

create function public.fee_school_months(s uuid, p_session uuid)
returns table (student_id uuid, month date, due numeric, due_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select st.id, f.month, sum(f.due), min(f.due_on)
      from public.students st
      cross join lateral public.fee_months_of(s, st.id, p_session) f
     where st.school_id = s
       and exists (select 1 from public.enrollments e
                    where e.school_id = s and e.student_id = st.id and e.session_id = p_session
                      and e.status <> 'entered_in_error')
     group by st.id, f.month
     order by st.id, f.month;
end;
$$;
revoke execute on function public.fee_school_months(uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_school_months(uuid, uuid) to authenticated;
comment on function public.fee_school_months(uuid, uuid) is
  'What every child of the school owes in a session, one line a child and a month, for whoever keeps fees and the principal (hint fees_not_yours otherwise).';

drop function public.fees_receipt_data(uuid);
drop function public.fees_issue_shown(uuid);
drop function public.fees_print_again(uuid, text);
drop function public.fees_cancel_payment(uuid, text, date, text, text);
drop function public.fees_record_payment(uuid, uuid, uuid, date, text, text, text, jsonb, text);
drop function public.fees_paid_of(uuid, uuid, uuid);
drop trigger issued_documents_fees_current on public.issued_documents;
drop function public.issued_documents_fees_current();
drop trigger fee_heads_paid_guard on public.fee_heads;
drop function public.fee_heads_paid_guard();
drop table public.fee_payment_lines;
drop table public.fee_payments;
drop function public.fee_payment_lines_guard();
drop function public.fee_payments_guard();
drop function public.fees_issue_start(uuid, uuid, text, text, uuid, text);

-- As 20261202120000 made it.
alter table public.issued_documents drop constraint issued_documents_fees_check;
alter table public.issued_documents drop constraint issued_documents_kind_check;
alter table public.issued_documents add constraint issued_documents_kind_check
  check (public.documents_kind_code(kind) is not null or kind in ('progress_record', 'transfer_cover'));

reset lock_timeout;
