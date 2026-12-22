-- Whoever keeps fees sees which children are leaving and their last day
-- (audit d55, the transfer certificate held for unpaid fees; the coordinator's
-- go on 22 December 2026, to open only after Harsh's answer, because it
-- widens who sees a leaving date).
--
-- Harsh's words behind it: on 22 December 2026, "both certificates always go
-- out at once. Accounts still see what each family owes and follows it up",
-- in place of his audit pick F-021 (b) of 5 December, under which each school
-- chose whether the certificate waited for the fees (docs/leaving.md, "Unpaid
-- fees and the transfer certificate"). So Accounts must know a child is
-- leaving, and the day, to follow the fees up before the family goes, since
-- the certificate no longer waits for them. Until now Mr Arun (Accounts)
-- could not: the leaving lives on the child's admission (student_admissions,
-- read by the admin and whoever admits, places or reads a child's details)
-- and on the family's notice (child_leaving_notices, read through
-- schools_i_read_leaving_children()), and Accounts holds neither.
--
-- fee_leavers(s) tells whoever keeps fees at the school today, with the fees
-- module on (schools_i_keep_fees(): Accounts, the admin, anyone given "Keep
-- fees"), only two things for each leaving child: the child, and the last day.
-- Never the reason, the new school, who told it, the notice, or anything else
-- on the admission. The last day is transfer_last_day()'s, the rule the
-- transfer package and the clock already use: the day the office recorded on
-- the child's newest admission while no admission is open, else the day an
-- open family notice names. Only last days from the first day of the school's
-- current session on: the fees pages show that session, and a child who left
-- before it is not on them. Only a child who is at the school at all
-- (transfer_last_day()'s since, the day this stay began, is empty once every
-- admission was entered in error): a family's notice for a child whose only
-- admission the office took back stays open, and that child was never there.
--
-- The screens: "Fees not paid" puts the last day beside the child's name, and
-- the child's fees page says it, with what is still owed up to it.
--
-- Safe for the deployed app: a new function the app does not call yet.
--
-- REVERSE: supabase/reverse/20261224160000_whoever_keeps_fees_sees_a_leaving_childs_last_day.sql.

set lock_timeout = '10s';

create function public.fee_leavers(s uuid)
returns table (student_id uuid, last_day date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from date;
begin
  if s is null or s not in (select public.schools_i_keep_fees()) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  select ses.starts_on into v_from
    from public.schools sc
    join public.academic_sessions ses on ses.id = sc.current_session_id and ses.school_id = sc.id
   where sc.id = s;
  if v_from is null then
    return;
  end if;
  return query
  select st.id, d.last_day
    from public.students st
    cross join lateral public.transfer_last_day(st.school_id, st.id) d
   where st.school_id = s
     -- Only children who may be leaving at all, so the rule is asked for few.
     and (exists (select 1 from public.student_admissions a
                   where a.school_id = st.school_id and a.student_id = st.id
                     and a.left_on >= v_from and a.entered_in_error_at is null)
          or exists (select 1 from public.child_leaving_notices n
                      where n.school_id = st.school_id and n.student_id = st.id
                        and n.taken_back_at is null and n.settled_at is null))
     and d.last_day >= v_from
     -- A child whose every admission was entered in error was never at the school.
     and d.since is not null
   order by st.id;
end;
$$;
revoke execute on function public.fee_leavers(uuid) from public, anon, service_role;
grant execute on function public.fee_leavers(uuid) to authenticated;
comment on function public.fee_leavers(uuid) is
  'For whoever keeps fees at the school (schools_i_keep_fees()): each leaving child and their last day, as transfer_last_day() decides it (recorded on the newest admission, else an open family notice), from the first day of the current session on, for a child with an admission not entered in error. Nothing else about the leaving: no reason, notice or admission (audit d55, 20261224160000).';
