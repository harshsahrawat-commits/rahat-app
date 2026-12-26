-- Fees: a child's earlier years, so last year's unpaid fees can still be seen
-- and paid once the school has moved on to the new year (issue #1606).
--
-- WHY THIS EXISTS. On 1 April 2027 NextGen makes 2027-28 its current session.
-- Kabir's family still owes ₹14,000 for February and March 2027. Every fees
-- screen asked only for the current session, so those months vanished from
-- Accounts, the admin and the family alike, and Mr Arun (Accounts; keeps
-- fees) could not take the money and give a receipt. The database already
-- works out any session's fees (fee_child_months(), fee_school_months()) and
-- takes a payment or a family's "I've paid" for any session with a fee plan
-- (fees_record_payment(), fees_claim_payment()), and a receipt already
-- prints the session it pays for. What the family lacks is the list of
-- earlier sessions: it cannot read the schools or academic_sessions tables,
-- so fees_child_session() names only the current one.
--
-- WHAT IT DOES. fees_child_earlier_sessions(s, stu) names the sessions before
-- the school's current one that have a fee plan and in which the child held a
-- place (one not entered in error), oldest first: the only sessions whose
-- fees fee_months_of() can charge the child. Who may ask is exactly who may
-- see the child's fees today (fee_child_readable()): the child's family while
-- its window is open, whoever keeps fees, the principal and the child's
-- Class teacher today, and nobody while the school keeps fees off. A child
-- who joined this year has no earlier session. Whether anything is still
-- owed in one is for fee_child_months() to say, as for the current session.
--
-- fees_earlier_sessions(s) names the school's sessions before the current
-- one that have a fee plan, oldest first, for whoever keeps fees and the
-- principal (with fees on), as fee_school_months() answers them: the Fees
-- page, a Section's fees and "Fees not paid" ask it for last year's dues, so
-- no screen works out which years count again.
--
-- It only adds a function, so the app now deployed is untouched (expand).

create or replace function public.fees_child_earlier_sessions(s uuid, stu uuid)
returns table (session_id uuid, name text, starts_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select se.id, se.name, se.starts_on
      from public.schools sch
      join public.academic_sessions cur on cur.id = sch.current_session_id and cur.school_id = sch.id
      join public.academic_sessions se on se.school_id = sch.id and se.starts_on < cur.starts_on
     where sch.id = s
       and exists (select 1 from public.fee_plans fp where fp.school_id = s and fp.session_id = se.id)
       and exists (select 1 from public.enrollments e
                    where e.school_id = s and e.student_id = stu and e.session_id = se.id
                      and e.status <> 'entered_in_error')
     order by se.starts_on, se.id;
end;
$$;
revoke execute on function public.fees_child_earlier_sessions(uuid, uuid) from public, anon, service_role;
grant execute on function public.fees_child_earlier_sessions(uuid, uuid) to authenticated;
comment on function public.fees_child_earlier_sessions(uuid, uuid) is
  'The sessions before the school''s current one that have a fee plan and in which the child held a place, oldest first, so last year''s unpaid fees stay in sight and can be paid (docs/fees.md, part 10; issue #1606). For whoever may see the child''s fees (hint fees_not_yours otherwise): a family cannot read the sessions table.';

-- The school's earlier sessions with a fee plan, for the school-wide pages.
create or replace function public.fees_earlier_sessions(s uuid)
returns table (session_id uuid, name text, starts_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select se.id, se.name, se.starts_on
      from public.schools sch
      join public.academic_sessions cur on cur.id = sch.current_session_id and cur.school_id = sch.id
      join public.academic_sessions se on se.school_id = sch.id and se.starts_on < cur.starts_on
     where sch.id = s
       and exists (select 1 from public.fee_plans fp where fp.school_id = s and fp.session_id = se.id)
     order by se.starts_on, se.id;
end;
$$;
revoke execute on function public.fees_earlier_sessions(uuid) from public, anon, service_role;
grant execute on function public.fees_earlier_sessions(uuid) to authenticated;
comment on function public.fees_earlier_sessions(uuid) is
  'The school''s sessions before its current one that have a fee plan, oldest first, so the Fees page, a Section''s fees and Fees not paid show last year''s dues apart from this year''s (docs/fees.md, part 10; issue #1606). For whoever keeps fees and the principal (hint fees_not_yours otherwise).';
