-- Reverse of 20261223180000_each_kind_of_staff_can_have_its_own_notice_days.sql:
-- staff_notice_began() as 20261216100000 left it, counting the school's staff
-- notice days alone, and no notice_days on staff_kinds. A kind's own number,
-- if an admin set one meanwhile, is lost with the column; every member of
-- staff then gives the school's number again.

set lock_timeout = '10s';

create or replace function public.staff_notice_began(p_school uuid, p_staff uuid, p_last date, p_typing boolean) returns date
language sql stable security definer set search_path = '' as $$
  select least(
    (select st.left_on_saved_on from public.staff st where st.school_id = p_school and st.id = p_staff),
    -- Her Rahat notice, while open or settled by the save that began this
    -- stretch of a saved last day: one settled by a leaving later called off
    -- (her last day emptied since) belongs to that old leaving.
    (select min((n.given_at at time zone 'Asia/Kolkata')::date) from public.staff_leaving_notices n
       join public.staff st on st.id = n.staff_id and st.school_id = n.school_id
      where n.school_id = p_school and n.staff_id = p_staff and n.taken_back_at is null
        and (n.settled_at is null or (n.settled_at at time zone 'Asia/Kolkata')::date >= st.left_on_saved_on)),
    -- A last day being typed now would be saved today.
    case when p_typing then (now() at time zone 'Asia/Kolkata')::date end,
    -- The school's notice period before her last day always counts.
    p_last - coalesce(
      (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
        where ss.school_id = p_school and ss.key = 'staff_notice_days' and jsonb_typeof(ss.value) = 'number'),
      30));
$$;
revoke execute on function public.staff_notice_began(uuid, uuid, date, boolean) from public, anon, authenticated, service_role;
comment on function public.staff_notice_began(uuid, uuid, date, boolean) is
  'The day a member of staff''s notice period began (#1167): the earliest of the day her last day was first saved (staff.left_on_saved_on), the day she gave notice in Rahat (open, or settled by the save that began her current last day), today while a last day is being typed (p_typing), and her last day (p_last) less the school''s staff notice days (30 when unset). Called only by leaver_files_receiver_on().';

alter table public.staff_kinds drop column notice_days;
