-- Tell the admin of a certificate request that only they can answer (#1844).
--
-- An office person who is also a parent never answers their own family's
-- request (20261226110000): the admin or a colleague does. When nobody else is
-- in the Office, only the admin is left, and nothing told them: their "Waiting
-- for you" holds the office's work only when it is theirs to do (#1025).
--
-- certificate_requests_only_the_admin_can_answer() is that list, for the admin
-- alone. Who is in the Office today is request_office_today(), the one answer
-- to that question everywhere: everyone in it admits every child
-- (20261226120000), so a request is the admin's when each of them is left out
-- of it, or when nobody is there. Someone on leave today still counts, because
-- the request can wait for them; an admin with a place in the Office does not,
-- because the question is who there is besides the admin.
--
-- Whose own family's a request is was asked of the signed-in person only. It
-- moves, word for word, to certificate_request_is_own_familys(), which can be
-- asked of anyone, and certificate_request_left_to_others() asks it, so the
-- rule stays in one place.
--
-- Safe for the app as deployed: no function changes its arguments, answers or
-- rights, and nothing calls the new list until the screen that ships with it.
-- Reverse: supabase/reverse/20261226130000_*.sql.

create function public.certificate_request_is_own_familys(p_request uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.certificate_requests r
    where r.id = p_request
      and (r.asked_by_user_id = p_user
           or exists (
             select 1
             from public.student_guardians sg
             join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
             where sg.school_id = r.school_id and sg.student_id = r.student_id and g.user_id = p_user
               and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
               and not (sg.denied_at is not null and sg.denied_by = g.user_id)
           ))
  );
$$;
revoke execute on function public.certificate_request_is_own_familys(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.certificate_request_is_own_familys(uuid, uuid) is
  'Whether a certificate request is this sign-in''s own family''s: about a child they confirmed as theirs, however long ago the child left, or one they sent themselves. For the certificate request functions only; 20261226130000.';

create or replace function public.certificate_request_left_to_others(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.certificate_requests r
    where r.id = p_request
      and not public.is_admin(r.school_id)
      and public.certificate_request_is_own_familys(r.id, (select auth.uid()))
  );
$$;

create function public.certificate_requests_only_the_admin_can_answer(p_school uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id
  from public.certificate_requests r
  join public.students st on st.id = r.student_id and st.school_id = r.school_id
  where r.school_id = p_school
    and public.is_admin(p_school)
    and st.archived_at is null
    and r.closed_at is null and r.taken_back_at is null
    and not exists (
      select 1
      from public.staff s
      where s.id in (select public.request_office_today(p_school)) and s.school_id = p_school
        and s.role <> 'admin'
        and not public.certificate_request_is_own_familys(r.id, s.user_id)
    );
$$;
revoke execute on function public.certificate_requests_only_the_admin_can_answer(uuid) from public, anon;
grant execute on function public.certificate_requests_only_the_admin_can_answer(uuid) to authenticated;
comment on function public.certificate_requests_only_the_admin_can_answer(uuid) is
  'The school''s open certificate requests that nobody in the Office today can answer, because it is their own family''s or nobody is in the Office: the admin''s to answer, and shown in their Waiting for you. For the school''s admin; nothing for anyone else. 20261226130000.';
