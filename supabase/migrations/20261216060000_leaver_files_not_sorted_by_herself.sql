-- A fix to how a leaver's working files are sorted (F-068, migration
-- 20261213110000), found by the sensitive reviewer.
--
-- WHY THIS EXISTS.
--   #1371: Harsh decided on 12 December 2026 that a leaver never sorts her
--   own files, because people make mistakes: Rahat sorts them and only the
--   admin corrects Rahat. But when the leaver is herself the school's admin
--   (Mrs Anita Mehra, admin and Class teacher of 8-B, last day 31 December),
--   the database let her Change her own files' parts and Drop the passages
--   Rahat found in them, and her card offered both. Now change_file_part_on()
--   and drop_file_piece_on() refuse the leaver herself (files_not_admin),
--   file_sort_on() gives her can_change false, and file_parts_on() gives her
--   no parts. Another admin of the school still corrects Rahat as before.
--
--   #1368 needs no change here: the passage of a part that stopped being
--   hers still shows on the admin's card with no part, which the page has
--   said "goes to nobody" since #1369, as the pass-on does. A test now holds
--   the card and the pass-on to that on a real database.
--
-- WHAT IT DOES. Replaces the four functions, each with its body as
-- 20261213110000 wrote it and only the lines marked #1371 added.
-- Their grants are unchanged (no role but the owner runs them; the signed-in
-- wrappers change_file_part(), drop_file_piece(), file_sort_for() and
-- file_parts_for() call them). The reverse is in supabase/reverse/.

create or replace function public.change_file_part_on(
  p_school uuid, p_user uuid, p_today date, p_document uuid, p_part text, p_ref uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.workspace_documents%rowtype;
  v_leaver uuid;
begin
  if not public.leaver_files_admin_on(p_school, p_user, p_today) then
    raise exception 'only the school''s admin changes where a leaver''s file goes'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  select * into v_doc from public.workspace_documents d where d.id = p_document and d.school_id = p_school;
  -- The leaver never sorts her own files, even when she is the admin (#1371).
  if v_doc.owner_id = p_user then
    raise exception 'a leaver does not change where her own files go'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  select st.id into v_leaver from public.staff st
   where st.school_id = p_school and st.user_id = v_doc.owner_id and st.left_on is not null and st.left_on >= p_today
   for no key update;
  if v_doc.id is null or v_leaver is null or not public.leaver_file_is_sortable(v_doc) then
    raise exception 'a file''s part changes only before the end of its owner''s last day'
      using errcode = 'check_violation', hint = 'files_not_leaving';
  end if;
  if (p_part is null) <> (p_ref is null) or p_part is not null and not exists (
    select 1 from public.leaver_part_holders_on(p_school, v_leaver, p_today) h where h.part = p_part and h.ref = p_ref) then
    raise exception 'that is not a part of her work'
      using errcode = 'check_violation', hint = 'files_not_her_part';
  end if;
  insert into public.leaver_file_sorts (school_id, leaver_id, document_id, version_no, part, ref, by, changed_by)
  values (p_school, v_leaver, p_document, v_doc.version_no, p_part, p_ref, 'admin', p_user);
end;
$$;
revoke execute on function public.change_file_part_on(uuid, uuid, date, uuid, text, uuid) from public, anon, authenticated, service_role;

create or replace function public.drop_file_piece_on(
  p_school uuid, p_user uuid, p_today date, p_piece uuid, p_drop boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_leaver uuid;
  v_leaver_user uuid;
begin
  if not public.leaver_files_admin_on(p_school, p_user, p_today) then
    raise exception 'only the school''s admin drops a passage of a leaver''s file'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  select st.id, st.user_id into v_leaver, v_leaver_user
    from public.leaver_file_pieces p
    join public.leaver_file_sorts s on s.id = p.sort_id and s.school_id = p.school_id
    join public.staff st on st.id = s.leaver_id and st.school_id = s.school_id
   where p.id = p_piece and p.school_id = p_school and st.left_on is not null and st.left_on >= p_today;
  -- The leaver never drops a passage of her own files, even when she is the admin (#1371).
  if v_leaver_user = p_user then
    raise exception 'a leaver does not drop a passage of her own files'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  if v_leaver is null then
    raise exception 'a passage is dropped only before the end of its owner''s last day'
      using errcode = 'check_violation', hint = 'files_not_leaving';
  end if;
  update public.leaver_file_pieces p
     set dropped_by = case when coalesce(p_drop, true) then p_user end,
         dropped_at = case when coalesce(p_drop, true) then now() end
   where p.id = p_piece and p.school_id = p_school;
end;
$$;
revoke execute on function public.drop_file_piece_on(uuid, uuid, date, uuid, boolean) from public, anon, authenticated, service_role;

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
                    'id', p.id, 'part', p.part, 'ref', p.ref, 'label', ph.label, 'holder_name', ph.holder_name,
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

create or replace function public.file_parts_on(p_school uuid, p_leaver uuid, p_today date, p_user uuid)
returns table (part text, ref uuid, label text, holder_name text)
language sql stable security definer set search_path = '' as $$
  select h.part, h.ref, h.label, h.holder_name
    from public.staff st
    cross join lateral public.leaver_part_holders_on(p_school, p_leaver, greatest(p_today, st.left_on + 1)) h
   where st.id = p_leaver and st.school_id = p_school and st.left_on >= p_today
     and public.leaver_files_admin_on(p_school, p_user, p_today)
     and st.user_id is distinct from p_user
   order by h.label, h.part, h.ref;
$$;
revoke execute on function public.file_parts_on(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
