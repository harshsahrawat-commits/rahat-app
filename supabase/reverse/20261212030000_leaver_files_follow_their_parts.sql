-- Reverse of 20261212030000_leaver_files_follow_their_parts.sql: Rahat's sort
-- of a leaver's working files, its passages, the daily move and their
-- functions are dropped, and documents_pass_on_leavers(),
-- leaver_files_come_back() and handover_files() are made again as
-- 20261203090000, 20261201140000 and 20261211230000 left them. Files that
-- already passed to their parts' holders, and documents made from passages,
-- stay where they are: this does not move them back. The sorts and passages
-- go with their tables, so on a database that holds any, find them first
-- (select count(*) from leaver_file_sorts) and decide with the owner before
-- running this.

set lock_timeout = '10s';

drop function public.handover_files(uuid, uuid);
create or replace function public.handover_files(p_school uuid, p_leaver uuid)
returns table (document_id uuid, passed_to uuid, passed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, lf.passed_to, lf.passed_at
    from public.leaver_files lf
    cross join lateral unnest(lf.passed_documents) as d(id)
   where lf.school_id = p_school and lf.staff_id = p_leaver and lf.passed_at is not null
     and public.is_school_staff(p_school)
     and (public.is_admin(p_school) or lf.passed_to = (select auth.uid()))
   order by d.id;
$$;
revoke execute on function public.handover_files(uuid, uuid) from public, anon;
grant execute on function public.handover_files(uuid, uuid) to authenticated;
comment on function public.handover_files(uuid, uuid) is
  'A leaver''s working files that passed on the day after her last day (leaver_files), for her handover package: to the admin, and to whoever received them, so they appear in that person''s parts and nobody else''s (L16).';

create or replace function public.leaver_files_come_back() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lf public.leaver_files%rowtype;
begin
  select * into lf from public.leaver_files f where f.school_id = new.school_id and f.staff_id = new.id and f.passed_at is not null for update;
  if lf.staff_id is null or new.user_id is null
     or (new.left_on is not null and new.left_on < (now() at time zone 'Asia/Kolkata')::date) then
    return null;
  end if;
  update public.workspace_documents d set owner_id = new.user_id, locked_by = null, locked_until = null
   where d.school_id = new.school_id and d.id = any (lf.passed_documents) and d.owner_id = lf.passed_to;
  update public.leaver_files f set passed_to = null, passed_at = null, passed_documents = '{}'
   where f.school_id = new.school_id and f.staff_id = new.id;
  return null;
end;
$$;
revoke execute on function public.leaver_files_come_back() from public, anon, authenticated, service_role;
comment on function public.leaver_files_come_back() is
  'A last day moved later or cleared: her working files that passed and are still with their receiver come back to her (L7a). Fired only by its trigger on staff.';

drop function public.documents_pass_on_leavers(integer);
create or replace function public.documents_pass_on_leavers(p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v record;
  v_to uuid;
  v_docs uuid[];
  v_done integer := 0;
begin
  for v in
    select st.id, st.school_id, st.user_id
      from public.staff st
     where st.left_on < v_today and st.user_id is not null
       -- Someone whose files have nobody to go to waits, without holding up the rest.
       and public.leaver_files_receiver(st.school_id, st.id) is distinct from st.user_id
       and public.leaver_files_receiver(st.school_id, st.id) is not null
       and exists (select 1 from public.workspace_documents d
                    where d.school_id = st.school_id and d.owner_id = st.user_id and d.staff_id is null)
       and not exists (select 1 from public.leaver_files lf where lf.school_id = st.school_id and lf.staff_id = st.id and lf.passed_at is not null)
     order by st.left_on, st.id
     limit greatest(coalesce(p_limit, 0), 0)
     -- Her Save of a later last day at this moment is waited for.
     for no key update of st
  loop
    v_to := public.leaver_files_receiver(v.school_id, v.id);
    if v_to is null or v_to = v.user_id then
      continue;
    end if;
    with moved as (
      update public.workspace_documents d set owner_id = v_to, locked_by = null, locked_until = null
       where d.school_id = v.school_id and d.owner_id = v.user_id
         -- A letter she was writing about a colleague stays with her account,
         -- which opens nothing once her last day has passed (20261203090000).
         and d.staff_id is null
      returning d.id
    )
    select coalesce(array_agg(moved.id order by moved.id), '{}') into v_docs from moved;
    -- The receiver's own shares on them stay, so a later last day that gives
    -- the files back leaves the receiver what they could open before.
    insert into public.leaver_files (school_id, staff_id, passed_to, passed_at, passed_documents)
    values (v.school_id, v.id, v_to, now(), v_docs)
    on conflict (school_id, staff_id) do update
      set passed_to = excluded.passed_to, passed_at = excluded.passed_at, passed_documents = excluded.passed_documents;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v.school_id, null, 'staff', v.id, 'staff.files_passed', jsonb_build_object('documents', cardinality(v_docs)));
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
comment on function public.documents_pass_on_leavers(integer) is
  'For Rahat''s clock: the working files of each member of staff whose last day has passed (at most p_limit people a call) move to leaver_files_receiver(), once, kept in leaver_files; a letter about a colleague stays behind. Returns how many people''s files moved. The service role only. L7a, #1108; 20261203090000.';
revoke execute on function public.documents_pass_on_leavers(integer) from public, anon, authenticated;
grant execute on function public.documents_pass_on_leavers(integer) to service_role;

drop function public.documents_follow_parts(integer);
drop function public.documents_follow_parts_on(integer, date);
drop function public.documents_pass_on_leavers_on(integer, date);
drop function public.leaver_excerpt_body(text);
drop function public.file_excerpt_from(uuid);
drop function public.file_parts_for(uuid, uuid);
drop function public.file_parts_on(uuid, uuid, date, uuid);
drop function public.file_sort_for(uuid, uuid);
drop function public.file_sort_on(uuid, uuid, date, uuid);
drop function public.drop_file_piece(uuid, uuid, boolean);
drop function public.drop_file_piece_on(uuid, uuid, date, uuid, boolean);
drop function public.change_file_part(uuid, uuid, text, uuid);
drop function public.change_file_part_on(uuid, uuid, date, uuid, text, uuid);
drop function public.leaver_files_admin_on(uuid, uuid, date);
drop function public.save_file_sort(uuid, uuid, uuid, integer, text, text, text, jsonb);
drop function public.save_file_sort_on(uuid, uuid, uuid, integer, text, text, text, jsonb, date);
drop function public.leaver_files_to_sort(integer);
drop function public.leaver_files_to_sort_on(integer, date);
drop function public.leaver_file_sort_now(uuid, uuid);
drop function public.leaver_file_is_sortable(public.workspace_documents);
drop function public.leaver_part_holders_on(uuid, uuid, date);

alter table public.leaver_files
  drop constraint leaver_files_holders_check,
  drop column followed_at,
  drop column part_documents,
  drop column passed_holders;
drop table public.leaver_file_pieces;
drop table public.leaver_file_sorts;

reset lock_timeout;
