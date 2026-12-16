-- A passage Rahat found in a leaver's working file for a part she stops
-- holding before her last day goes where a whole file sorted to that part
-- goes, instead of to nobody (#1368).
--
-- WHY THIS EXISTS. Rahat can pick a passage out of one of a leaver's files
-- for the holder of another part of her work: the paragraph about Aarav's
-- inhaler in Mrs Gupta's "Hindi plan, 6-B", for the Class teacher of 6-B
-- (card D-0015; Harsh's checks 14 and 20). If the admin ends that post of
-- hers before her last day, documents_pass_on_leavers_on() made nothing of
-- the passage, so nobody received it, and since #1369 the admin's card said
-- so. A whole file sorted to the same post goes "as before", to whoever
-- receives her files (leaver_files_receiver_on()), which the sensitive
-- reviewer showed is Ms Kapoor, the next Class teacher of 6-B, in the same
-- case. Now the passage goes there too, and file_sort_on() names that
-- receiver, so the card says where it goes.
--
-- WHAT IT DOES. Replaces file_sort_on() (body as 20261216060000 wrote it)
-- and documents_pass_on_leavers_on() (body as 20261213110000 wrote it), with
-- only the lines marked #1368 changed. Grants are unchanged. The reverse is
-- in supabase/reverse/.

set lock_timeout = '10s';

create or replace function public.file_sort_on(p_school uuid, p_leaver uuid, p_today date, p_user uuid)
returns table (
  document_id uuid, title text, kind text, part text, ref uuid, label text, holder_id uuid, holder_name text,
  reason text, by text, unsure text, sorted_at timestamptz, pieces jsonb, can_change boolean, passed boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_user uuid;
  v_day date;
  v_default uuid;
  v_passed boolean;
  v_parted uuid[];
  v_change boolean;
begin
  select st.left_on, st.user_id into v_left, v_user from public.staff st where st.id = p_leaver and st.school_id = p_school;
  if v_left is null or v_user is null
     or not (public.leaver_files_admin_on(p_school, p_user, p_today) or (p_user = v_user and p_today <= v_left)) then
    return;
  end if;
  -- Change and Drop: the admin, up to the end of her last day, as
  -- change_file_part_on() and drop_file_piece_on() allow; never the leaver
  -- herself, even when she is the admin (#1371).
  v_change := public.leaver_files_admin_on(p_school, p_user, p_today) and p_today <= v_left and p_user <> v_user;
  -- Where they go: on the day after her last day, or today once that has come.
  v_day := greatest(p_today, v_left + 1);
  v_default := public.leaver_files_receiver_on(p_school, p_leaver, v_day);
  select lf.passed_at is not null, lf.part_documents into v_passed, v_parted
    from public.leaver_files lf where lf.school_id = p_school and lf.staff_id = p_leaver;
  v_passed := coalesce(v_passed, false);
  return query
  with h as (select * from public.leaver_part_holders_on(p_school, p_leaver, v_day)),
  docs as (
    select d.* from public.workspace_documents d
     where d.school_id = p_school and public.leaver_file_is_sortable(d)
       and (d.owner_id = v_user or d.id in (
         select x.id from public.leaver_files lf cross join lateral unnest(lf.passed_documents) x(id)
          where lf.school_id = p_school and lf.staff_id = p_leaver))
  ),
  -- Before her files pass: the sort that stands now (at the file's present
  -- words). Once they passed: the one each file passed by, its part only for a
  -- file that went to its part, and only the passages that went or were dropped.
  n as (
    select x.document_id, x.part, x.ref, x.reason, x.unsure, x.by, x.at, x.rahat_sort
      from public.leaver_file_sort_now(p_school, p_leaver) x where not v_passed
    union all
    select y.document_id,
           case when y.document_id = any (v_parted) then y.part end,
           case when y.document_id = any (v_parted) then y.ref end,
           y.reason, y.unsure, y.by, y.at,
           (select r.id from public.leaver_file_sorts r
             where r.document_id = y.document_id and r.school_id = p_school and r.leaver_id = p_leaver and r.by = 'rahat'
             order by r.at desc, r.id desc limit 1)
      from (
        select distinct on (s.document_id) s.document_id, s.part, s.ref, s.reason, s.unsure, s.by, s.at
          from public.leaver_file_sorts s
         where v_passed and s.school_id = p_school and s.leaver_id = p_leaver
         order by s.document_id, s.at desc, s.id desc
      ) y
  ),
  def as (
    select st.id, coalesce(nullif(btrim(st.full_name), ''), st.email) as name
      from public.staff st where st.school_id = p_school and st.user_id = v_default
     order by st.id limit 1
  )
  select d.id, d.title, d.kind, n.part, n.ref, h.label,
         -- Not sure, or sorted to a part she no longer holds: whoever receives
         -- her files as before, as documents_pass_on_leavers_on() sends it.
         case when v_passed then ow.id when n.part is null or h.part is null then (select def.id from def) else h.holder_id end,
         case when v_passed then ow.name when n.part is null or h.part is null then (select def.name from def) else h.holder_name end,
         coalesce(n.reason, ''), n.by, n.unsure, n.at,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', p.id, 'part', p.part, 'ref', p.ref, 'label', ph.label,
                    -- A passage for a part she no longer holds goes where a whole
                    -- file sorted to it goes: to whoever receives her files as
                    -- before, as documents_pass_on_leavers_on() sends it (#1368).
                    -- Once passed, such a passage names who has its document now.
                    'holder_name', case when ph.part is not null then ph.holder_name
                                        when not v_passed then (select def.name from def)
                                        else (select coalesce(nullif(btrim(st.full_name), ''), st.email)
                                                from public.workspace_documents e
                                                join public.staff st on st.school_id = p_school and st.user_id = e.owner_id
                                               where e.id = p.excerpt_id
                                               order by st.id limit 1) end,
                    'passage', p.passage, 'reason', p.reason, 'dropped', p.dropped_at is not null) order by p.id)
             from public.leaver_file_pieces p
             left join h ph on ph.part = p.part and ph.ref = p.ref
            where p.sort_id = n.rahat_sort and p.school_id = p_school
              and (not v_passed or p.excerpt_id is not null or p.dropped_at is not null)
              and (n.part is null or (p.part, p.ref) is distinct from (n.part, n.ref))), '[]'::jsonb),
         v_change,
         v_passed
    from docs d
    left join n on n.document_id = d.id
    left join h on h.part = n.part and h.ref = n.ref
    left join lateral (
      select st.id, coalesce(nullif(btrim(st.full_name), ''), st.email) as name
        from public.staff st where st.school_id = p_school and st.user_id = d.owner_id
       order by st.id limit 1) ow on true
   -- Not sure first, then the files still waiting for Rahat, then by part.
   order by (n.by is not null and n.part is null) desc, (n.by is null) desc, h.label nulls first, d.title, d.id;
end;
$$;
revoke execute on function public.file_sort_on(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;

create or replace function public.documents_pass_on_leavers_on(p_limit integer, p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_to uuid;
  v_admin uuid;
  v_docs uuid[];
  v_parted uuid[];
  v_holders jsonb;
  v_made integer;
  v_done integer := 0;
  pc record;
  v_excerpt uuid;
  v_title text;
begin
  for v in
    select st.id, st.school_id, st.user_id, coalesce(nullif(btrim(st.full_name), ''), st.email, 'A colleague') as name
      from public.staff st
     where st.left_on < p_today and st.user_id is not null
       -- Someone whose files have nobody to go to waits, without holding up the rest.
       and public.leaver_files_receiver_on(st.school_id, st.id, p_today) is distinct from st.user_id
       and public.leaver_files_receiver_on(st.school_id, st.id, p_today) is not null
       and exists (select 1 from public.workspace_documents d
                    where d.school_id = st.school_id and d.owner_id = st.user_id and d.staff_id is null)
       and not exists (select 1 from public.leaver_files lf where lf.school_id = st.school_id and lf.staff_id = st.id and lf.passed_at is not null)
     order by st.left_on, st.id
     limit greatest(coalesce(p_limit, 0), 0)
     -- Her Save of a later last day at this moment is waited for.
     for no key update of st
  loop
    v_to := public.leaver_files_receiver_on(v.school_id, v.id, p_today);
    if v_to is null or v_to = v.user_id then
      continue;
    end if;
    -- A part nobody holds yet keeps its files with the admin (Part 10's
    -- "waits with the admin"), until someone takes it.
    select st.user_id into v_admin from public.staff st
     where st.school_id = v.school_id and st.role = 'admin' and st.user_id is not null and st.id <> v.id
       and (st.joined_on is null or st.joined_on <= p_today) and (st.left_on is null or st.left_on >= p_today)
     order by st.created_at, st.id limit 1;
    -- Her parts are read as the admin sees them, so while the school has no
    -- admin her sorted files wait with her rather than go as if unsorted.
    if v_admin is null and exists (
      select 1 from public.leaver_file_sorts s where s.school_id = v.school_id and s.leaver_id = v.id) then
      continue;
    end if;
    v_admin := coalesce(v_admin, v_to);

    -- Each whole file: to its part's holder, or as before when not sure.
    with dest as (
      select d.id,
             public.leaver_file_is_sortable(d) and n.part is not null and h.part is not null as to_part,
             case when public.leaver_file_is_sortable(d) and n.part is not null and h.part is not null
                  then coalesce(h.holder_user, v_admin) else v_to end as to_user
        from public.workspace_documents d
        left join public.leaver_file_sort_now(v.school_id, v.id) n on n.document_id = d.id
        left join public.leaver_part_holders_on(v.school_id, v.id, p_today) h on h.part = n.part and h.ref = n.ref
       where d.school_id = v.school_id and d.owner_id = v.user_id
         -- A letter she was writing about a colleague stays with her account,
         -- which opens nothing once her last day has passed (20261203090000).
         and d.staff_id is null
    ),
    moved as (
      update public.workspace_documents d set owner_id = dest.to_user, locked_by = null, locked_until = null
        from dest
       where d.id = dest.id
      returning d.id, d.owner_id, dest.to_part
    )
    select coalesce(array_agg(moved.id order by moved.id), '{}'),
           coalesce(array_agg(moved.id order by moved.id) filter (where moved.to_part), '{}'),
           coalesce(jsonb_object_agg(moved.id::text, moved.owner_id), '{}'::jsonb)
      into v_docs, v_parted, v_holders from moved;

    -- Each kept passage: a document of its own for its part's holder.
    v_made := 0;
    for pc in
      -- A passage for a part she no longer holds goes as a whole file sorted
      -- to it does: to whoever receives her files as before (#1368).
      select p.id, p.passage, d.title, h.part is not null as to_part,
             case when h.part is null then v_to else coalesce(h.holder_user, v_admin) end as to_user
        from public.leaver_file_sort_now(v.school_id, v.id) n
        join public.workspace_documents d on d.id = n.document_id and d.school_id = v.school_id
        join public.leaver_file_pieces p on p.sort_id = n.rahat_sort and p.school_id = v.school_id
        left join public.leaver_part_holders_on(v.school_id, v.id, p_today) h on h.part = p.part and h.ref = p.ref
       where d.id = any (v_docs) and public.leaver_file_is_sortable(d) and p.dropped_at is null
         and (n.part is null or (p.part, p.ref) is distinct from (n.part, n.ref))
       order by d.id, p.id
    loop
      v_title := 'From ' || left(v.name, 80) || '''s ''' || left(pc.title, 100) || '''';
      insert into public.workspace_documents (school_id, owner_id, kind, title)
      values (v.school_id, pc.to_user, 'document', btrim(v_title))
      returning id into v_excerpt;
      perform public.save_document_version_unchecked(v_excerpt, v.school_id, public.leaver_excerpt_body(pc.passage), null, null);
      update public.leaver_file_pieces p set excerpt_id = v_excerpt where p.id = pc.id;
      v_holders := v_holders || jsonb_build_object(v_excerpt::text, pc.to_user);
      -- Only one that went to its part moves on with that part later, as a
      -- whole file does (#1368).
      if pc.to_part then
        v_parted := v_parted || v_excerpt;
      end if;
      v_made := v_made + 1;
    end loop;

    -- The receiver's own shares on them stay, so a later last day that gives
    -- the files back leaves the receiver what they could open before.
    insert into public.leaver_files (school_id, staff_id, passed_to, passed_at, passed_documents, passed_holders, part_documents, followed_at)
    values (v.school_id, v.id, v_to, now(), v_docs, v_holders, v_parted, now())
    on conflict (school_id, staff_id) do update
      set passed_to = excluded.passed_to, passed_at = excluded.passed_at, passed_documents = excluded.passed_documents,
          passed_holders = excluded.passed_holders, part_documents = excluded.part_documents, followed_at = excluded.followed_at;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v.school_id, null, 'staff', v.id, 'staff.files_passed',
            jsonb_build_object('documents', cardinality(v_docs), 'passages', v_made));
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
revoke execute on function public.documents_pass_on_leavers_on(integer, date) from public, anon, authenticated, service_role;
comment on function public.documents_pass_on_leavers_on(integer, date) is
  'The pass-on on a day (F-068; L7a): for each member of staff whose last day has passed (at most p_limit a call), each working file Rahat or the admin sorted to a part goes to whoever holds that part that day, or to the admin while nobody does; each passage the admin kept becomes a document of its own for its part''s holder; a file or passage for a part she no longer holds, and every other file, a not sure one included, goes to leaver_files_receiver_on(), as before (#1368); a letter about a colleague stays. Kept in leaver_files and leaver_file_pieces. Called only by documents_pass_on_leavers().';

reset lock_timeout;
