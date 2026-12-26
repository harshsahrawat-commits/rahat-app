-- Reverse of 20261226130000: the rule goes back inside
-- certificate_request_left_to_others(), as 20261226110000 has it, and the
-- admin's list goes. No data changes. The deployed app must no longer call
-- the list.

create or replace function public.certificate_request_left_to_others(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.certificate_requests r
    where r.id = p_request
      and not public.is_admin(r.school_id)
      and (r.asked_by_user_id = (select auth.uid())
           or exists (
             select 1
             from public.student_guardians sg
             join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
             where sg.school_id = r.school_id and sg.student_id = r.student_id and g.user_id = (select auth.uid())
               and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
               and not (sg.denied_at is not null and sg.denied_by = g.user_id)
           ))
  );
$$;

drop function public.certificate_requests_only_the_admin_can_answer(uuid);
drop function public.certificate_request_is_own_familys(uuid, uuid);
