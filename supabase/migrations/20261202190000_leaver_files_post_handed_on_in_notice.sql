-- A Class teacher post handed on during a leaver's notice period still sends
-- her working files to whoever took it (#1167).
--
-- Harsh's order of 1 December 2026 (option a): a leaver's working files go to
-- the colleague the admin chose, else to whoever takes her Class teacher post,
-- else to the admin; taking the post during her notice period still counts as
-- taking it (his answer on #1167, 1 December 00:51 UTC). Mrs Sharma is 3-A's
-- Class teacher with a last day of 31 December; on the Roles screen the admin
-- gives 3-A to Mr Rao from 20 December, so her post ends on 19 December.
-- leaver_files_receiver_on() (20261202160000) counted only a post of hers
-- running on her last day, so on 1 January her files went to the admin.
--
-- Now the third step also counts a Class teacher post of hers that ended
-- during her notice period (or the day before it began, as Roles ends a post
-- the day before its new holder starts), before her last day, if she held it
-- before that period began: a stand-in post taken up during her notice does
-- not count. Her notice period began on the day staff_notice_began() gives:
-- the earliest of the day her last day was first saved, the day she gave
-- notice in Rahat (open, or settled by that save, not by a leaving called
-- off before), today while a last day is being typed (saving
-- it now would make it today), and her last day less the school's staff notice
-- days (30 when unset, the notice period setting of 20261130120000), so the
-- school's notice period always counts.
--
-- The day her last day was first saved is kept on her staff row
-- (staff.left_on_saved_on), written only by the trigger below in the same
-- statement as the save, never read from the events ledger: any member of
-- staff can add a row to the ledger (events_member_insert), and the app writes
-- its staff.updated rows best-effort. Rows already saved are filled from the
-- ledger once, here. staff_leaving_stands() reaches all this through
-- leaver_files_receiver_on() and needs no change.

set lock_timeout = '10s';

alter table public.staff add column left_on_saved_on date;
comment on column public.staff.left_on_saved_on is
  'The day (Asia/Kolkata) her last day was first saved, since it was last empty (#1167). Written only by staff_left_on_saved_on_keep(); null with no last day, or for one loaded with her row.';

create or replace function public.staff_left_on_saved_on_keep() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- A last day that arrives with her row was not saved by anyone here.
    new.left_on_saved_on := null;
  elsif new.left_on is null then
    new.left_on_saved_on := null;
  elsif old.left_on is null then
    new.left_on_saved_on := (now() at time zone 'Asia/Kolkata')::date;
  else
    -- An edit of her name, or a last day moved, keeps the day it was first saved.
    new.left_on_saved_on := old.left_on_saved_on;
  end if;
  return new;
end;
$$;
revoke execute on function public.staff_left_on_saved_on_keep() from public, anon, authenticated, service_role;
create trigger staff_left_on_saved_on_keep before insert or update on public.staff
  for each row execute function public.staff_left_on_saved_on_keep();

-- Fill the day for last days already saved, from the ledger as it stands: the
-- first staff.updated row carrying a last day since one that took a saved last
-- day away. The trigger keeps it from now on.
alter table public.staff disable trigger staff_left_on_saved_on_keep;
with history as (
  select e.school_id, e.entity_id, e.created_at, e.payload -> 'left_on' as left_on,
         lag(e.payload -> 'left_on') over (partition by e.school_id, e.entity_id order by e.created_at, e.id) as before
    from public.events e
   where e.entity_type = 'staff' and e.action = 'staff.updated' and e.payload ? 'left_on'
),
cleared as (
  select h.school_id, h.entity_id, max(h.created_at) as at from history h
   where h.left_on = 'null'::jsonb and jsonb_typeof(h.before) = 'string'
   group by h.school_id, h.entity_id
),
first_saved as (
  select h.school_id, h.entity_id, min((h.created_at at time zone 'Asia/Kolkata')::date) as d
    from history h left join cleared c on c.school_id = h.school_id and c.entity_id = h.entity_id
   where jsonb_typeof(h.left_on) = 'string' and (c.at is null or h.created_at > c.at)
   group by h.school_id, h.entity_id
)
update public.staff st set left_on_saved_on = f.d
  from first_saved f
 where st.school_id = f.school_id and st.id = f.entity_id and st.left_on is not null;
alter table public.staff enable trigger staff_left_on_saved_on_keep;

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
      (select (ss.value #>> '{}')::integer from public.school_settings ss
        where ss.school_id = p_school and ss.key = 'staff_notice_days' and jsonb_typeof(ss.value) = 'number'),
      30));
$$;
revoke execute on function public.staff_notice_began(uuid, uuid, date, boolean) from public, anon, authenticated, service_role;
comment on function public.staff_notice_began(uuid, uuid, date, boolean) is
  'The day a member of staff''s notice period began (#1167): the earliest of the day her last day was first saved (staff.left_on_saved_on), the day she gave notice in Rahat (open, or settled by the save that began her current last day), today while a last day is being typed (p_typing), and her last day (p_last) less the school''s staff notice days (30 when unset). Called only by leaver_files_receiver_on().';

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
    -- last day (the one given, else the saved one, else the day before), and
    -- those she held before her notice period began that ended during it, or
    -- the day before it began, before her last day, because the admin handed
    -- them on early (#1167); a post running to her last day comes first.
    (select st.user_id
       from public.staff lv
       cross join lateral (select least(coalesce(p_left, lv.left_on, p_on - 1), p_on - 1) as d) ld
       cross join lateral (select public.staff_notice_began(lv.school_id, lv.id, ld.d, p_left is not null and p_left is distinct from lv.left_on) as d) nb
       join public.responsibility_assignments ra
         on ra.school_id = lv.school_id and ra.staff_id = lv.id and ra.code = 'class_teacher'
       join public.responsibility_assignments nx
         on nx.school_id = ra.school_id and nx.section_id = ra.section_id and nx.code = 'class_teacher'
       join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
      where lv.school_id = p_school and lv.id = p_staff
        and ra.valid_from <= ld.d
        and (ra.valid_to is null or ra.valid_to >= ld.d or (ra.valid_to >= nb.d - 1 and ra.valid_from < nb.d))
        and nx.staff_id <> p_staff and nx.valid_from <= p_on and (nx.valid_to is null or nx.valid_to >= p_on)
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)
      order by (ra.valid_to is null or ra.valid_to >= ld.d) desc, ra.section_id, nx.valid_from desc, nx.id limit 1),
    -- Else the admin.
    (select st.user_id from public.staff st
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null and st.id <> p_staff
        and (st.left_on is null or st.left_on >= p_on)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver_on(uuid, uuid, date, date) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver_on(uuid, uuid, date, date) is
  'Who would receive a member of staff''s working files on a day, her last day given (null: the saved one): the colleague the admin chose (leaver_files), else the colleague Apply gave her Class teacher post to while they still hold it (notice_plan_changes), else whoever holds one of her Class teacher posts that day however it was given (#1153), counting one she handed on during her notice period (#1167), else the admin; each only while their own last day has not passed by then (L7a; L7b). Called only by the three-argument form and staff_leaving_stands().';

