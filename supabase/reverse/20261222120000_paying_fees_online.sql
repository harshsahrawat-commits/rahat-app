-- Reverse of migration 20261222120000_paying_fees_online.sql: paying the
-- school directly by UPI or bank transfer (fees, part 5) comes out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- It refuses while any family has said it paid, because a claim is never
-- deleted. The school's ways to pay are dropped with it: they are re-read
-- from the school's QR. fee_child_months() and fee_school_months() go back
-- to what 20261222100000 made them.
--
-- HOW TO USE IT: deploy application code that no longer offers paying
-- online first; then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

do $$
begin
  if exists (select 1 from public.fee_pay_claims) then
    raise exception 'families have said they paid; this reverse would lose their claims';
  end if;
end;
$$;

drop function public.fees_claim_not_received(uuid, text);
drop function public.fees_confirm_claim(uuid, date, text);
drop function public.fees_claim_payment(uuid, uuid, uuid, text, text, date, jsonb);
drop function public.fees_pay_note(uuid, uuid, date[]);
drop function public.fees_child_session(uuid, uuid);
drop function public.fees_note_of(uuid, uuid, date[]);

-- As 20261222100000 made them.
drop function public.fee_child_months(uuid, uuid, uuid);
-- 20261222010000's, and "paid": what stands paid of each line, from the
-- payments not returned or cancelled, with a line paid but no longer owed.
create function public.fee_child_months(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date, paid numeric
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  -- A line paid but no longer owed (his bus band ended after he paid for
  -- December) stays, with nothing due, so what was paid never drops out.
  return query
    select coalesce(f.month, pd.month), coalesce(f.head_id, pd.head_id), coalesce(f.head, h.name), f.choice,
           coalesce(f.amount, 0), coalesce(f.concession, 0), coalesce(f.due, 0),
           coalesce(f.due_on, make_date(extract(year from pd.month)::int, extract(month from pd.month)::int, h.due_day)),
           coalesce(pd.paid, 0)
      from public.fee_months_of(s, stu, p_session) f
      full join public.fees_paid_of(s, stu, p_session) pd on pd.head_id = f.head_id and pd.month = f.month
      left join public.fee_heads h on h.id = pd.head_id and h.school_id = s
     order by 1, coalesce(f.sort_order, h.sort_order), 3;
end;
$$;
revoke execute on function public.fee_child_months(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_child_months(uuid, uuid, uuid) to authenticated;
comment on function public.fee_child_months(uuid, uuid, uuid) is
  'What a child owes in a session, month by month and head by head, and what stands paid of each (docs/fees.md), for the child''s family, whoever keeps fees, the principal and the child''s Class teacher today (hint fees_not_yours otherwise).';

drop function public.fee_school_months(uuid, uuid);
-- 20261222010000's, and "paid" for each child's month, with a month paid but
-- no longer owed.
create function public.fee_school_months(s uuid, p_session uuid)
returns table (student_id uuid, month date, due numeric, due_on date, paid numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    with owed as (
      select st.id as student_id, f.month, sum(f.due) as due, min(f.due_on) as due_on
        from public.students st
        cross join lateral public.fee_months_of(s, st.id, p_session) f
       where st.school_id = s
         and exists (select 1 from public.enrollments e
                      where e.school_id = s and e.student_id = st.id and e.session_id = p_session
                        and e.status <> 'entered_in_error')
       group by st.id, f.month
    ),
    paid as (
      select p.student_id, l.month, sum(l.amount) as paid
        from public.fee_payments p
        join public.fee_payment_lines l on l.payment_id = p.id and l.school_id = p.school_id
       where p.school_id = s and p.session_id = p_session and p.status = 'received'
       group by p.student_id, l.month
    )
    select coalesce(o.student_id, pd.student_id), coalesce(o.month, pd.month), coalesce(o.due, 0),
           coalesce(o.due_on, pd.month), coalesce(pd.paid, 0)
      from owed o
      full join paid pd on pd.student_id = o.student_id and pd.month = o.month
     order by 1, 2;
end;
$$;
revoke execute on function public.fee_school_months(uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_school_months(uuid, uuid) to authenticated;
comment on function public.fee_school_months(uuid, uuid) is
  'What every child of the school owes in a session, and what stands paid, one line a child and a month, for whoever keeps fees and the principal (hint fees_not_yours otherwise).';

drop function public.fee_family_links(uuid);
drop function public.fees_waiting_of(uuid, uuid, uuid);
drop trigger fee_heads_claimed_guard on public.fee_heads;
drop function public.fee_heads_claimed_guard();
drop table public.fee_pay_claim_lines;
drop table public.fee_pay_claims;
drop function public.fee_pay_claim_lines_guard();
drop function public.fee_pay_claims_guard();
drop function public.fees_pay_ways(uuid, uuid);
drop function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text);
drop table public.fee_pay_settings;

reset lock_timeout;
