-- A kind of staff can have its own notice days (Harsh, 5 December 2026, audit
-- F-153, in the chat: "This is something that would be cleared in the
-- onboarding week. This number can be the same for every employee of the
-- school or even might vary").
--
-- Until now a school had one number for every member of staff, the setting
-- staff_notice_days (30 when unset, migration 20261130120000). Now each kind
-- of staff (staff_kinds) has notice_days, a whole number from 0 to 180, empty
-- for the school's number: Greenfield School can ask its teachers for 60
-- days while its office staff give the school's 30. Only the admin writes it,
-- through the kinds table's own admin-only update policy and the grant it
-- already has; it is no tick, so staff_kinds_guard() makes no new version.
--
-- staff_notice_began() (20261216100000), which decides when a member of
-- staff's notice period began and so who receives her working files
-- (leaver_files_receiver_on(), #1167), now counts her kind's days before her
-- last day, else the school's, else 30. The screens' "Less than the school's
-- 60 days' notice" reads the same number (lib/leaving/notice.ts).
--
-- Safe for the deployed app: a new column the app does not read yet, empty for
-- every kind, so every notice counts exactly as before until an admin fills it.

set lock_timeout = '10s';

alter table public.staff_kinds
  add column notice_days integer check (notice_days between 0 and 180);
comment on column public.staff_kinds.notice_days is
  'Days'' notice a member of staff on this kind gives before their last day, 0 to 180; empty for the school''s staff_notice_days (30 when unset). Set by the admin (audit F-153, 20261223180000).';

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
    -- The notice period before her last day always counts: her kind's days,
    -- else the school's, else 30.
    p_last - coalesce(
      (select k.notice_days from public.staff st
         join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
        where st.school_id = p_school and st.id = p_staff),
      (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
        where ss.school_id = p_school and ss.key = 'staff_notice_days' and jsonb_typeof(ss.value) = 'number'),
      30));
$$;
revoke execute on function public.staff_notice_began(uuid, uuid, date, boolean) from public, anon, authenticated, service_role;
comment on function public.staff_notice_began(uuid, uuid, date, boolean) is
  'The day a member of staff''s notice period began (#1167): the earliest of the day her last day was first saved (staff.left_on_saved_on), the day she gave notice in Rahat (open, or settled by the save that began her current last day), today while a last day is being typed (p_typing), and her last day (p_last) less her kind''s notice days, else the school''s staff notice days, else 30 (audit F-153, 20261223180000). Called only by leaver_files_receiver_on().';
