-- Reverse of migration 20261202190000_leaver_files_post_handed_on_in_notice.sql:
-- leaver_files_receiver_on() counts again only a Class teacher post of hers
-- running on her last day, as 20261202160000 left it, and the day her last
-- day was first saved is no longer kept on her staff row.

set lock_timeout = '10s';

create or replace function public.leaver_files_receiver_on(p_school uuid, p_staff uuid, p_on date, p_left date) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    -- The admin's own choice first.
    (select st.user_id from public.leaver_files lf
       join public.staff st on st.id = lf.chosen_id and st.school_id = lf.school_id
      where lf.school_id = p_school and lf.staff_id = p_staff
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)),
    -- Then the colleague Apply gave her Class teacher post to (20261201140000),
    -- while they still hold the post Apply gave them, as staff_leaving_stands()
    -- names them: one the admin has since given to someone else is skipped.
    (select st.user_id from public.notice_plan_changes c
       join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
      where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher' and c.last_change <> 'given_back'
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)
        and (c.post_id is null or exists (
          select 1 from public.responsibility_assignments pa
           where pa.id = c.post_id and pa.school_id = c.school_id and pa.staff_id = c.staff_id
             and (pa.valid_to is null or pa.valid_to >= p_on)))
      order by c.applied_at, c.id limit 1),
    -- Then whoever holds one of her Class teacher posts that day, however it
    -- was given, such as in Roles (#1153). Her posts are those running on her
    -- last day: the one given, else the saved one, else the day before.
    (select st.user_id
       from public.staff lv
       cross join lateral (select least(coalesce(p_left, lv.left_on, p_on - 1), p_on - 1) as d) ld
       join public.responsibility_assignments ra
         on ra.school_id = lv.school_id and ra.staff_id = lv.id and ra.code = 'class_teacher'
       join public.responsibility_assignments nx
         on nx.school_id = ra.school_id and nx.section_id = ra.section_id and nx.code = 'class_teacher'
       join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
      where lv.school_id = p_school and lv.id = p_staff
        and ra.valid_from <= ld.d and (ra.valid_to is null or ra.valid_to >= ld.d)
        and nx.staff_id <> p_staff and nx.valid_from <= p_on and (nx.valid_to is null or nx.valid_to >= p_on)
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)
      order by ra.section_id, nx.valid_from desc, nx.id limit 1),
    -- Else the admin.
    (select st.user_id from public.staff st
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null and st.id <> p_staff
        and (st.left_on is null or st.left_on >= p_on)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver_on(uuid, uuid, date, date) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver_on(uuid, uuid, date, date) is
  'Who would receive a member of staff''s working files on a day, her last day given (null: the saved one): the colleague the admin chose (leaver_files), else the colleague Apply gave her Class teacher post to while they still hold it (notice_plan_changes), else whoever holds one of her Class teacher posts that day however it was given (#1153), else the admin; each only while their own last day has not passed by then (L7a; L7b). Called only by the three-argument form and staff_leaving_stands().';

drop function public.staff_notice_began(uuid, uuid, date, boolean);
drop trigger staff_left_on_saved_on_keep on public.staff;
drop function public.staff_left_on_saved_on_keep();
alter table public.staff drop column left_on_saved_on;
