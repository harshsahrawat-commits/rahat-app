-- A leaver's working files reach a Class teacher set in Roles too (#1153).
--
-- Harsh's order of 1 December 2026 (option a): a leaver's working files go to
-- the colleague the admin chose, else to her Class teacher post's next
-- holder, else to the admin. leaver_files_receiver_on() (20261201150000)
-- counted as the next holder only a colleague handed the post with Apply on
-- the plan for her notice period (notice_plan_changes), so when the admin set
-- Mr Rao as 3-A's Class teacher in Roles alone, her page named him but her
-- files went to the admin.
--
-- Now the second step keeps Apply's colleague first, while they still hold
-- the post Apply gave them, and then takes whoever
-- holds one of her Class teacher posts on the day asked, as
-- staff_leaving_stands() names the post's holder (20261201160000): her posts
-- are her Class teacher assignments running up to her last day, and the
-- holder is a colleague other than her, at the school on that day, with an
-- account. Only this function changes; its callers, leaver_files_receiver()
-- and staff_leaving_stands(), and its grants stay as they are.

set lock_timeout = '10s';

create or replace function public.leaver_files_receiver_on(p_school uuid, p_staff uuid, p_on date) returns uuid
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
    -- was given, such as in Roles (#1153).
    (select st.user_id
       from public.staff lv
       join public.responsibility_assignments ra
         on ra.school_id = lv.school_id and ra.staff_id = lv.id and ra.code = 'class_teacher'
       join public.responsibility_assignments nx
         on nx.school_id = ra.school_id and nx.section_id = ra.section_id and nx.code = 'class_teacher'
       join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
      where lv.school_id = p_school and lv.id = p_staff
        and ra.valid_from < p_on
        and (ra.valid_to is null or ra.valid_to >= least(coalesce(lv.left_on, p_on - 1), p_on - 1))
        and nx.staff_id <> p_staff and nx.valid_from <= p_on and (nx.valid_to is null or nx.valid_to >= p_on)
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)
      order by ra.section_id, nx.valid_from desc, nx.id limit 1),
    -- Else the admin.
    (select st.user_id from public.staff st
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null and st.id <> p_staff
        and (st.left_on is null or st.left_on >= p_on)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver_on(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver_on(uuid, uuid, date) is
  'Who would receive a member of staff''s working files on a day: the colleague the admin chose (leaver_files), else the colleague Apply gave her Class teacher post to (notice_plan_changes), else whoever holds one of her Class teacher posts that day however it was given (#1153), else the admin; each only while their own last day has not passed by then (L7a; L7b). Called only by leaver_files_receiver() and staff_leaving_stands().';
