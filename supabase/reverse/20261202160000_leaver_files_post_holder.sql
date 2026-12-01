-- Reverse of migration 20261202160000_leaver_files_post_holder.sql: a
-- leaver's working files reach only the colleague Apply gave her Class
-- teacher post to, as 20261201150000 made it, and no longer a Class teacher
-- set in Roles alone.

set lock_timeout = '10s';

create or replace function public.leaver_files_receiver_on(p_school uuid, p_staff uuid, p_on date) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    -- The admin's own choice first, then the colleague who took her Class teacher post (20261201140000).
    (select st.user_id from public.leaver_files lf
       join public.staff st on st.id = lf.chosen_id and st.school_id = lf.school_id
      where lf.school_id = p_school and lf.staff_id = p_staff
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)),
    (select st.user_id from public.notice_plan_changes c
       join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
      where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher' and c.last_change <> 'given_back'
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)
      order by c.applied_at, c.id limit 1),
    (select st.user_id from public.staff st
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null and st.id <> p_staff
        and (st.left_on is null or st.left_on >= p_on)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver_on(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver_on(uuid, uuid, date) is
  'Who would receive a member of staff''s working files on a day: the colleague the admin chose (leaver_files), else the colleague who took her Class teacher post (notice_plan_changes), else the admin; each only while their own last day has not passed by then (L7a; L7b). Called only by leaver_files_receiver() and staff_leaving_stands().';
