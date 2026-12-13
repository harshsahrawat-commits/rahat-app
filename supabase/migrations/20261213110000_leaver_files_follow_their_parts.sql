-- A leaver's working files follow the parts of her work (the leaving plan,
-- L17a; Part 11; the owner's audit answer F-068 of 5 December 2026 and his
-- decisions of 12 December 2026, approved to build at 01:29Z that day).
--
-- WHY THIS EXISTS. Mrs Gupta teaches Hindi to 6-A, 6-B, 6-C, 7-A and 7-B and
-- is Class teacher of 6-B. Until now, on the day after her last day, all her
-- working files went to one colleague (the admin's pick, else the next Class
-- teacher of 6-B, else the admin), so Mr Verma, who took Hindi in 6-A, never
-- received her 6-A worksheets. Now Rahat sorts each file to the part of her
-- work it serves (lib/leaving/file-sort.ts, one Claude call a file), and a
-- passage inside a file that another part's holder must act on (the
-- paragraph about Aarav's inhaler inside her 6-B Hindi plan, for the Class
-- teacher of 6-B) goes to that holder as a document of its own. Each file
-- then follows whoever holds its part, then and later: when Ms Kapoor joins
-- and becomes Class teacher of 6-B, the 6-B Class teacher files move to her
-- that day. The leaver never sorts her own files (people make mistakes,
-- Harsh 12 December 2026); the admin can change a file's part or drop a
-- passage up to the end of her last day.
--
-- WHAT IT DOES.
--   §1 leaver_file_sorts: one row for each answer of Rahat's and each change
--      of the admin's, never changed; the newest is the file's part. "Not
--      sure" (no part) sends the file as before. leaver_file_pieces: the
--      passages of a Rahat answer, each for another part, with the admin's
--      drop and, once it has passed, the document it became. No role reads
--      or writes either table: the functions below are the way in.
--   §2 leaver_part_holders_on(): her parts on a day, labelled as the sort
--      names them ("Hindi, 6-A", "Class teacher of 6-B"), each with whoever
--      holds it that day (the handover package's answer, handover_parts_on()).
--   §3 For Rahat's clock: leaver_files_to_sort() gives the files to sort,
--      save_file_sort() keeps an answer.
--   §4 For the admin: change_file_part() and drop_file_piece(), up to the end
--      of her last day; file_sort_for(), the admin's and her view of where
--      each file goes; file_excerpt_from(), the "Rahat" tag on a passage's
--      document for whoever may open it.
--   §5 The pass-on: documents_pass_on_leavers() sends each sorted file to its
--      part's holder (to the admin while nobody holds it), each kept passage
--      as a new document to its part's holder, and every other file as
--      before. documents_follow_parts() moves them on when a part's holder
--      changes (Rahat's clock, each hour). A last day moved later gives the
--      files back and moves the passages' documents to the Deleted list.
--      handover_files() names each file's present holder.
--
-- Her diary, her chats with Rahat, her leave and her pay are not workspace
-- documents and never pass; a letter about a colleague (workspace_documents
-- .staff_id) stays with her account, as before (20261203090000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables and new functions it
-- never calls; documents_pass_on_leavers(), leaver_files_come_back() and
-- handover_files() keep their signatures and give the same answers while no
-- file is sorted (nothing sorts until the clock's new step is deployed); one
-- nullable column on leaver_files, which the deployed app does not select.
--
-- REVERSE: supabase/reverse/20261213110000_leaver_files_follow_their_parts.sql.

set lock_timeout = '10s';

-- ─── §1 the sort, and its passages ─────────────────────────────────────────

create table public.leaver_file_sorts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The member of staff who is leaving, and one of her working files.
  leaver_id uuid not null,
  document_id uuid not null,
  -- The file's version Rahat read (0 for an upload); a newer version is sorted again.
  version_no integer not null default 0,
  -- The part it goes with (as in handover_notes); empty when not sure.
  part text,
  ref uuid,
  -- One plain sentence for the admin.
  reason text not null default '',
  -- Why Rahat is not sure; empty for a part, and for the admin's change.
  unsure text,
  -- Rahat's answer, or the admin's change.
  by text not null,
  changed_by uuid references auth.users(id) on delete set null,
  at timestamptz not null default clock_timestamp(),
  unique (id, school_id),
  foreign key (leaver_id, school_id) references public.staff (id, school_id) on delete cascade,
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade,
  constraint leaver_file_sorts_part_check check (part in ('group', 'class_teacher', 'head', 'job') and ref is not null or part is null and ref is null),
  constraint leaver_file_sorts_by_check check (
    by = 'rahat' and changed_by is null and (part is null) = (unsure is not null)
    or by = 'admin' and changed_by is not null and unsure is null),
  constraint leaver_file_sorts_unsure_check check (unsure in ('model', 'check', 'refused', 'failed', 'no_key', 'no_parts', 'too_large', 'unreadable')),
  constraint leaver_file_sorts_reason_check check (char_length(reason) <= 300),
  constraint leaver_file_sorts_version_check check (version_no >= 0)
);
comment on table public.leaver_file_sorts is
  'Where each working file of a leaving member of staff goes (F-068, L17a): one row for each answer of Rahat''s and each change of the admin''s, never changed or deleted, the newest counting; no part means not sure, and the file goes as before (leaver_files_receiver()). Read and written only through the leaver file functions.';
create index leaver_file_sorts_doc_idx on public.leaver_file_sorts (document_id, at desc);
create index leaver_file_sorts_leaver_idx on public.leaver_file_sorts (school_id, leaver_id);
alter table public.leaver_file_sorts enable row level security;
-- No grant to anon, authenticated or service_role: the functions below are the way in.

create table public.leaver_file_pieces (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  -- The Rahat answer that found it.
  sort_id uuid not null,
  -- The other part it is for.
  part text not null,
  ref uuid not null,
  -- The file's own words, checked against the file before they were kept.
  passage text not null,
  reason text not null default '',
  -- The admin dropped it before her last day ended: it goes to nobody.
  dropped_by uuid references auth.users(id) on delete set null,
  dropped_at timestamptz,
  -- The document it became on the day after her last day.
  excerpt_id uuid,
  foreign key (sort_id, school_id) references public.leaver_file_sorts (id, school_id) on delete cascade,
  foreign key (excerpt_id, school_id) references public.workspace_documents (id, school_id) on delete set null (excerpt_id),
  constraint leaver_file_pieces_part_check check (part in ('group', 'class_teacher', 'head', 'job')),
  constraint leaver_file_pieces_passage_check check (btrim(passage) <> '' and char_length(passage) <= 4000),
  constraint leaver_file_pieces_reason_check check (char_length(reason) <= 300),
  constraint leaver_file_pieces_dropped_check check ((dropped_at is null) = (dropped_by is null))
);
comment on table public.leaver_file_pieces is
  'A passage inside a leaving member of staff''s working file that another part''s holder must have (F-068, L17a): the file''s own words, the admin''s drop before her last day ended, and the document it became on the day after. Read and written only through the leaver file functions.';
create index leaver_file_pieces_sort_idx on public.leaver_file_pieces (sort_id);
create index leaver_file_pieces_excerpt_idx on public.leaver_file_pieces (excerpt_id) where excerpt_id is not null;
alter table public.leaver_file_pieces enable row level security;
-- No grant to anon, authenticated or service_role: the functions below are the way in.

-- Whom Rahat gave each of her files to, and when the clock last checked
-- whether their parts changed hands.
alter table public.leaver_files
  add column passed_holders jsonb not null default '{}'::jsonb,
  add column followed_at timestamptz,
  add column part_documents uuid[] not null default '{}',
  add constraint leaver_files_holders_check check (jsonb_typeof(passed_holders) = 'object');
comment on column public.leaver_files.passed_holders is
  'For each document Rahat passed or made from her files (its id), the account Rahat last gave it to (F-068): a file its holder has since handed to someone else stays there, when its part changes hands and when her last day moves later.';
comment on column public.leaver_files.followed_at is
  'When documents_follow_parts() last checked whether the parts of her passed files changed hands (F-068), so each hour reaches the leavers checked longest ago first.';
comment on column public.leaver_files.part_documents is
  'The documents that passed to a part''s holder (F-068): files sorted to a part at the words they had, and the documents made from her passages. Only these follow their part later; a file that went as before stays where it went, even if an older sort named a part.';

-- ─── §2 her parts, labelled, and who holds each on a day ───────────────────

create or replace function public.leaver_part_holders_on(p_school uuid, p_leaver uuid, p_day date)
returns table (part text, ref uuid, label text, holder_id uuid, holder_user uuid, holder_name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_viewer uuid;
begin
  -- The handover package as the school's admin sees it that day (every part,
  -- every holder); with no admin, as she sees it up to her last day.
  select st.user_id into v_viewer from public.staff st
   where st.school_id = p_school and st.role = 'admin' and st.user_id is not null
     and (st.joined_on is null or st.joined_on <= p_day) and (st.left_on is null or st.left_on >= p_day)
   order by st.created_at, st.id limit 1;
  if v_viewer is null then
    select st.user_id into v_viewer from public.staff st where st.id = p_leaver and st.school_id = p_school;
  end if;
  return query
  with rows_ as (
    select p.part, p.ref, p.holder_id, p.holder_name, p.opens_on
      from public.handover_parts_on(p_school, p_leaver, p_day, v_viewer) p
  ),
  held as (
    -- Whoever holds it that day: the first to have taken it, if several.
    select distinct on (r.part, r.ref) r.part, r.ref, r.holder_id, r.holder_name
      from rows_ r
     where r.holder_id is not null and r.opens_on <= p_day
     order by r.part, r.ref, r.opens_on, r.holder_id
  )
  select pr.part, pr.ref,
         case pr.part
           when 'group' then (
             select sj.name || ', ' || coalesce(tg.name, (
               select string_agg(public.section_label(cl.name, cl.short_name, sec.name), ', ' order by cl.sort_order, sec.name)
                 from public.teaching_group_sections tgs
                 join public.sections sec on sec.id = tgs.section_id and sec.school_id = tgs.school_id
                 join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
                where tgs.teaching_group_id = tg.id and tgs.school_id = tg.school_id), 'a class')
               from public.teaching_groups tg
               join public.subjects sj on sj.id = tg.subject_id and sj.school_id = tg.school_id
              where tg.id = pr.ref and tg.school_id = p_school)
           when 'class_teacher' then (
             select 'Class teacher of ' || public.section_label(cl.name, cl.short_name, sec.name)
               from public.sections sec
               join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
              where sec.id = pr.ref and sec.school_id = p_school)
           when 'head' then (
             select 'Head of ' || d.name || ' department' from public.departments d where d.id = pr.ref and d.school_id = p_school)
           else (
             select dj.name || ' (job)' from public.department_jobs dj where dj.id = pr.ref and dj.school_id = p_school)
         end,
         h.holder_id, hs.user_id, h.holder_name
    from (select distinct r.part, r.ref from rows_ r) pr
    left join held h on h.part = pr.part and h.ref = pr.ref
    left join public.staff hs on hs.id = h.holder_id and hs.school_id = p_school
   order by pr.part, pr.ref;
end;
$$;
revoke execute on function public.leaver_part_holders_on(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leaver_part_holders_on(uuid, uuid, date) is
  'A leaving member of staff''s parts (handover_parts_on(), as the admin sees them) on a day, each labelled as Rahat''s sort names it ("Hindi, 6-A", "Class teacher of 6-B", "Head of Finance department", "Payslips (job)"), with whoever holds it that day (the first to have taken it, if several), or nobody (F-068). Called only by the leaver file functions.';

-- Her working files Rahat sorts: hers, not about a colleague, not in the
-- Deleted list, not a template.
create or replace function public.leaver_file_is_sortable(d public.workspace_documents) returns boolean
language sql immutable set search_path = '' as $$
  select d.staff_id is null and d.deleted_at is null and not d.is_template;
$$;
revoke execute on function public.leaver_file_is_sortable(public.workspace_documents) from public, anon, authenticated, service_role;

-- The sort that stands for each of a leaver's files now, and the newest of
-- Rahat's (whose passages count): the admin's change at any version, Rahat's
-- only at the file's present version, so words she changed after Rahat read
-- them are never sent on by an older sort.
create or replace function public.leaver_file_sort_now(p_school uuid, p_leaver uuid)
returns table (document_id uuid, part text, ref uuid, reason text, unsure text, by text, at timestamptz, rahat_sort uuid)
language sql stable security definer set search_path = '' as $$
  with current_ as (
    select s.* from public.leaver_file_sorts s
      join public.workspace_documents d on d.id = s.document_id and d.school_id = s.school_id
     where s.school_id = p_school and s.leaver_id = p_leaver
       and (s.by = 'admin' or s.version_no >= d.version_no)
  )
  select n.document_id, n.part, n.ref, n.reason, n.unsure, n.by, n.at,
         (select r.id from current_ r where r.document_id = n.document_id and r.by = 'rahat'
           order by r.at desc, r.id desc limit 1)
    from (
      select distinct on (s.document_id) s.document_id, s.part, s.ref, s.reason, s.unsure, s.by, s.at
        from current_ s
       order by s.document_id, s.at desc, s.id desc
    ) n;
$$;
revoke execute on function public.leaver_file_sort_now(uuid, uuid) from public, anon, authenticated, service_role;

-- ─── §3 for Rahat's clock ──────────────────────────────────────────────────

create or replace function public.leaver_files_to_sort_on(p_limit integer, p_today date)
returns table (
  school_id uuid, leaver_id uuid, leaver_name text, document_id uuid, kind text, title text,
  version_no integer, body jsonb, storage_path text, content_type text, parts jsonb
)
language sql stable security definer set search_path = '' as $$
  with leavers as (
    -- Everyone whose last day is saved and still to come, or today, with her
    -- parts; one with no parts has nothing to sort to, and her files go as before.
    select st.id, st.school_id, st.user_id, coalesce(nullif(btrim(st.full_name), ''), st.email, 'A member of staff') as name, st.left_on, pt.parts
      from public.staff st
      cross join lateral (
        select coalesce(jsonb_agg(jsonb_build_object('key', h.part || ':' || h.ref, 'label', h.label) order by h.part, h.label, h.ref), '[]'::jsonb) as parts
          from public.leaver_part_holders_on(st.school_id, st.id, p_today) h
      ) pt
     where st.left_on is not null and st.left_on >= p_today and st.user_id is not null
       and jsonb_array_length(pt.parts) > 0
  )
  select lv.school_id, lv.id, lv.name, d.id, d.kind, d.title, d.version_no,
         (select v.body from public.document_versions v where v.document_id = d.id and v.version_no = d.version_no),
         fl.storage_path, fl.content_type, lv.parts
    from leavers lv
    join public.workspace_documents d on d.school_id = lv.school_id and d.owner_id = lv.user_id
    left join public.files fl on fl.id = d.file_id and fl.school_id = d.school_id
   where public.leaver_file_is_sortable(d)
     -- The admin's change stands: Rahat does not sort it again.
     and not exists (select 1 from public.leaver_file_sorts s where s.document_id = d.id and s.by = 'admin')
     -- Not yet sorted at this version; a failed call is tried again, three
     -- times a version at most, and a missing key until there is one.
     and not exists (
       select 1 from public.leaver_file_sorts s
        where s.document_id = d.id and s.by = 'rahat' and s.version_no >= d.version_no
          and (s.unsure is null or s.unsure not in ('failed', 'no_key')))
     and (select count(*) from public.leaver_file_sorts s
           where s.document_id = d.id and s.by = 'rahat' and s.version_no >= d.version_no
             and (s.unsure is null or s.unsure <> 'no_key')) < 3
   order by lv.left_on, lv.id, d.created_at, d.id
   limit greatest(coalesce(p_limit, 0), 0);
$$;
revoke execute on function public.leaver_files_to_sort_on(integer, date) from public, anon, authenticated, service_role;

create or replace function public.leaver_files_to_sort(p_limit integer)
returns table (
  school_id uuid, leaver_id uuid, leaver_name text, document_id uuid, kind text, title text,
  version_no integer, body jsonb, storage_path text, content_type text, parts jsonb
)
language sql stable security definer set search_path = '' as $$
  select * from public.leaver_files_to_sort_on(p_limit, (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.leaver_files_to_sort(integer) from public, anon, authenticated;
grant execute on function public.leaver_files_to_sort(integer) to service_role;
comment on function public.leaver_files_to_sort(integer) is
  'For Rahat''s clock: up to p_limit working files to sort (F-068), of members of staff whose last day is saved and still to come: hers, not about a colleague, not deleted, not a template, not changed by the admin, not yet sorted at their version; each with her name, the file''s words (a Rahat document''s newest body) or where its bytes are, and her parts as {key, label}. The service role only.';

create or replace function public.save_file_sort_on(
  p_school uuid, p_leaver uuid, p_document uuid, p_version integer, p_part_key text,
  p_reason text, p_unsure text, p_pieces jsonb, p_today date
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_left date;
  v_doc public.workspace_documents%rowtype;
  v_part text;
  v_ref uuid;
  v_sort uuid;
  v_piece jsonb;
  v_pp text;
  v_pr uuid;
begin
  select st.user_id, st.left_on into v_user, v_left
    from public.staff st where st.id = p_leaver and st.school_id = p_school
   for no key update;
  select * into v_doc from public.workspace_documents d where d.id = p_document and d.school_id = p_school;
  -- The file changed hands, was deleted, or her last day passed while Rahat read it: nothing to keep.
  if v_user is null or v_left is null or v_left < p_today or v_doc.id is null
     or v_doc.owner_id <> v_user or not public.leaver_file_is_sortable(v_doc) or p_version > v_doc.version_no then
    return false;
  end if;
  -- The admin changed it while Rahat read it: the admin's change stands.
  if exists (select 1 from public.leaver_file_sorts s where s.document_id = p_document and s.by = 'admin') then
    return false;
  end if;
  if p_part_key is not null then
    v_part := split_part(p_part_key, ':', 1);
    begin
      v_ref := nullif(split_part(p_part_key, ':', 2), '')::uuid;
    exception when invalid_text_representation then
      v_ref := null;
    end;
    if v_ref is null or not exists (
      select 1 from public.leaver_part_holders_on(p_school, p_leaver, p_today) h where h.part = v_part and h.ref = v_ref) then
      raise exception 'that is not a part of her work'
        using errcode = 'check_violation', hint = 'files_not_her_part';
    end if;
  end if;
  insert into public.leaver_file_sorts (school_id, leaver_id, document_id, version_no, part, ref, reason, unsure, by)
  values (p_school, p_leaver, p_document, greatest(coalesce(p_version, 0), 0), v_part, v_ref,
          left(btrim(coalesce(p_reason, '')), 300), case when v_part is null then coalesce(p_unsure, 'model') end, 'rahat')
  returning id into v_sort;
  for v_piece in select * from jsonb_array_elements(coalesce(p_pieces, '[]'::jsonb)) loop
    v_pp := split_part(v_piece ->> 'partKey', ':', 1);
    begin
      v_pr := nullif(split_part(v_piece ->> 'partKey', ':', 2), '')::uuid;
    exception when invalid_text_representation then
      v_pr := null;
    end;
    if v_pr is null or (v_pp = v_part and v_pr = v_ref) or not exists (
      select 1 from public.leaver_part_holders_on(p_school, p_leaver, p_today) h where h.part = v_pp and h.ref = v_pr) then
      raise exception 'a passage goes to another part of her work'
        using errcode = 'check_violation', hint = 'files_not_her_part';
    end if;
    insert into public.leaver_file_pieces (school_id, sort_id, part, ref, passage, reason)
    values (p_school, v_sort, v_pp, v_pr, v_piece ->> 'passage', left(btrim(coalesce(v_piece ->> 'reason', '')), 300));
  end loop;
  return true;
end;
$$;
revoke execute on function public.save_file_sort_on(uuid, uuid, uuid, integer, text, text, text, jsonb, date) from public, anon, authenticated, service_role;

create or replace function public.save_file_sort(
  p_school uuid, p_leaver uuid, p_document uuid, p_version integer, p_part_key text,
  p_reason text, p_unsure text, p_pieces jsonb
) returns boolean
language sql security definer set search_path = '' as $$
  select public.save_file_sort_on(p_school, p_leaver, p_document, p_version, p_part_key, p_reason, p_unsure, p_pieces,
                                  (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.save_file_sort(uuid, uuid, uuid, integer, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_file_sort(uuid, uuid, uuid, integer, text, text, text, jsonb) to service_role;
comment on function public.save_file_sort(uuid, uuid, uuid, integer, text, text, text, jsonb) is
  'For Rahat''s clock: keeps Rahat''s sort of one of a leaver''s working files (F-068): its part key ("group:<id>"; null when not sure, with why), its reason and its passages ([{partKey, passage, reason}], each for another of her parts). Refuses a part that is not hers; keeps nothing, and returns false, when the file left her, her last day passed, or the admin changed it meanwhile. The service role only.';

-- ─── §4 the admin's changes and the views ──────────────────────────────────

-- The admin on a day, or nobody.
create or replace function public.leaver_files_admin_on(p_school uuid, p_user uuid, p_today date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (
    select 1 from public.staff st
     where st.school_id = p_school and st.user_id = p_user and st.role = 'admin'
       and (st.joined_on is null or st.joined_on <= p_today) and (st.left_on is null or st.left_on >= p_today));
$$;
revoke execute on function public.leaver_files_admin_on(uuid, uuid, date) from public, anon, authenticated, service_role;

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

create or replace function public.change_file_part(p_school uuid, p_document uuid, p_part text, p_ref uuid) returns void
language sql security definer set search_path = '' as $$
  select public.change_file_part_on(p_school, (select auth.uid()), (now() at time zone 'Asia/Kolkata')::date, p_document, p_part, p_ref);
$$;
revoke execute on function public.change_file_part(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.change_file_part(uuid, uuid, text, uuid) to authenticated;
comment on function public.change_file_part(uuid, uuid, text, uuid) is
  'The admin changes which part of a leaver''s work one of her working files goes with (F-068), or sends it as before with no part (null), up to the end of her last day; Rahat does not sort it again. Nobody else, the leaver included, changes it.';

create or replace function public.drop_file_piece_on(
  p_school uuid, p_user uuid, p_today date, p_piece uuid, p_drop boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_leaver uuid;
begin
  if not public.leaver_files_admin_on(p_school, p_user, p_today) then
    raise exception 'only the school''s admin drops a passage of a leaver''s file'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  select st.id into v_leaver
    from public.leaver_file_pieces p
    join public.leaver_file_sorts s on s.id = p.sort_id and s.school_id = p.school_id
    join public.staff st on st.id = s.leaver_id and st.school_id = s.school_id
   where p.id = p_piece and p.school_id = p_school and st.left_on is not null and st.left_on >= p_today;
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

create or replace function public.drop_file_piece(p_school uuid, p_piece uuid, p_drop boolean default true) returns void
language sql security definer set search_path = '' as $$
  select public.drop_file_piece_on(p_school, (select auth.uid()), (now() at time zone 'Asia/Kolkata')::date, p_piece, p_drop);
$$;
revoke execute on function public.drop_file_piece(uuid, uuid, boolean) from public, anon;
grant execute on function public.drop_file_piece(uuid, uuid, boolean) to authenticated;
comment on function public.drop_file_piece(uuid, uuid, boolean) is
  'The admin drops a passage Rahat found in a leaver''s working file, so it goes to nobody, or keeps it again (p_drop false), up to the end of her last day (F-068).';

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
  -- change_file_part_on() and drop_file_piece_on() allow.
  v_change := public.leaver_files_admin_on(p_school, p_user, p_today) and p_today <= v_left;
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

create or replace function public.file_sort_for(p_school uuid, p_leaver uuid)
returns table (
  document_id uuid, title text, kind text, part text, ref uuid, label text, holder_id uuid, holder_name text,
  reason text, by text, unsure text, sorted_at timestamptz, pieces jsonb, can_change boolean, passed boolean
)
language sql stable security definer set search_path = '' as $$
  select * from public.file_sort_on(p_school, p_leaver, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid()));
$$;
revoke execute on function public.file_sort_for(uuid, uuid) from public, anon;
grant execute on function public.file_sort_for(uuid, uuid) to authenticated;
comment on function public.file_sort_for(uuid, uuid) is
  'Where each of a leaver''s working files goes (F-068), for the admin at any time and for her up to the end of her last day: each file with its part and label, whoever takes it (or, when not sure, whoever receives her files as before), Rahat''s reason or the admin''s change, and the passages going to other parts with the admin''s drops; once her files passed, whoever holds each now. A file sorted to a part she no longer holds goes, and is named, as before (label null). can_change is true for the admin up to the end of her last day, when Change and Drop work; passed is true once her files have passed. Not sure first, then files Rahat has still to read. Nothing for anyone else: a colleague learns nothing of it before it passes.';

-- The parts the admin may send a file to, for Change on the leaver's page.
create or replace function public.file_parts_on(p_school uuid, p_leaver uuid, p_today date, p_user uuid)
returns table (part text, ref uuid, label text, holder_name text)
language sql stable security definer set search_path = '' as $$
  select h.part, h.ref, h.label, h.holder_name
    from public.staff st
    cross join lateral public.leaver_part_holders_on(p_school, p_leaver, greatest(p_today, st.left_on + 1)) h
   where st.id = p_leaver and st.school_id = p_school and st.left_on >= p_today
     and public.leaver_files_admin_on(p_school, p_user, p_today)
   order by h.label, h.part, h.ref;
$$;
revoke execute on function public.file_parts_on(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;

create or replace function public.file_parts_for(p_school uuid, p_leaver uuid)
returns table (part text, ref uuid, label text, holder_name text)
language sql stable security definer set search_path = '' as $$
  select * from public.file_parts_on(p_school, p_leaver, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid()));
$$;
revoke execute on function public.file_parts_for(uuid, uuid) from public, anon;
grant execute on function public.file_parts_for(uuid, uuid) to authenticated;
comment on function public.file_parts_for(uuid, uuid) is
  'The parts of a leaver''s work the admin may send one of her working files to (F-068), labelled as file_sort_for() labels them, with whoever takes each the day after her last day: for the admin up to the end of her last day, nothing for anyone else.';

create or replace function public.file_excerpt_from(p_document uuid)
returns table (leaver_name text, file_title text, label text, reason text)
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(st.full_name), ''), st.email), d.title, coalesce(h.label, ''), p.reason
    from public.leaver_file_pieces p
    join public.leaver_file_sorts s on s.id = p.sort_id and s.school_id = p.school_id
    join public.staff st on st.id = s.leaver_id and st.school_id = s.school_id
    join public.workspace_documents d on d.id = s.document_id and d.school_id = s.school_id
    left join lateral (
      select x.label from public.leaver_part_holders_on(p.school_id, s.leaver_id, (now() at time zone 'Asia/Kolkata')::date) x
       where x.part = p.part and x.ref = p.ref) h on true
   where p.excerpt_id = p_document and public.document_access(p_document) is not null
   limit 1;
$$;
revoke execute on function public.file_excerpt_from(uuid) from public, anon;
grant execute on function public.file_excerpt_from(uuid) to authenticated;
comment on function public.file_excerpt_from(uuid) is
  'For a document Rahat made from a passage of a leaver''s working file (F-068): her name, the file it came from, the part it went to and Rahat''s one-line reason, so the screen tags it "Rahat"; for whoever may open the document, else nothing.';

-- ─── §5 the pass-on, the daily move and the give-back ──────────────────────

-- A passage as a Rahat document: one paragraph for each of its lines.
create or replace function public.leaver_excerpt_body(p_passage text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('type', 'doc', 'content', coalesce((
    select jsonb_agg(jsonb_build_object('type', 'paragraph', 'content',
             jsonb_build_array(jsonb_build_object('type', 'text', 'text', btrim(t.line)))) order by t.n)
      from regexp_split_to_table(p_passage, '\n') with ordinality t(line, n)
     where btrim(t.line) <> ''), '[]'::jsonb));
$$;
revoke execute on function public.leaver_excerpt_body(text) from public, anon, authenticated, service_role;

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
      select p.id, p.passage, d.title, coalesce(h.holder_user, v_admin) as to_user
        from public.leaver_file_sort_now(v.school_id, v.id) n
        join public.workspace_documents d on d.id = n.document_id and d.school_id = v.school_id
        join public.leaver_file_pieces p on p.sort_id = n.rahat_sort and p.school_id = v.school_id
        join public.leaver_part_holders_on(v.school_id, v.id, p_today) h on h.part = p.part and h.ref = p.ref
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
      v_parted := v_parted || v_excerpt;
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
  'The pass-on on a day (F-068; L7a): for each member of staff whose last day has passed (at most p_limit a call), each working file Rahat or the admin sorted to a part goes to whoever holds that part that day, or to the admin while nobody does; each passage the admin kept becomes a document of its own for its part''s holder; every other file, a not sure one included, goes to leaver_files_receiver_on(), as before; a letter about a colleague stays. Kept in leaver_files and leaver_file_pieces. Called only by documents_pass_on_leavers().';

create or replace function public.documents_pass_on_leavers(p_limit integer) returns integer
language sql security definer set search_path = '' as $$
  select public.documents_pass_on_leavers_on(p_limit, (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.documents_pass_on_leavers(integer) from public, anon, authenticated;
grant execute on function public.documents_pass_on_leavers(integer) to service_role;
comment on function public.documents_pass_on_leavers(integer) is
  'For Rahat''s clock: the working files of each member of staff whose last day has passed (at most p_limit people a call) pass on, once: each sorted file to its part''s holder, each kept passage as a document of its own, the rest to leaver_files_receiver() (documents_pass_on_leavers_on()). Returns how many people''s files passed. The service role only. L7a, #1108; 20261203090000; F-068.';

create or replace function public.documents_follow_parts_on(p_limit integer, p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_files integer;
  v_passages integer;
  v_holders jsonb;
  v_moved integer := 0;
begin
  for v in
    select lf.school_id, lf.staff_id, lf.part_documents, lf.passed_holders
      from public.leaver_files lf
      join public.staff st on st.id = lf.staff_id and st.school_id = lf.school_id
     where lf.passed_at is not null and st.left_on < p_today and st.left_on >= p_today - 400
       and exists (select 1 from public.leaver_file_sorts s where s.school_id = lf.school_id and s.leaver_id = lf.staff_id)
     order by lf.followed_at nulls first, lf.staff_id
     limit greatest(coalesce(p_limit, 0), 0)
     for no key update of lf
  loop
    -- A sorted file, or a passage's document, whose part someone else holds
    -- now moves to them, while it is still with whoever Rahat gave it to: one
    -- its holder handed to someone else stays there. A part nobody holds now
    -- keeps its files where they are.
    with h as (
      select x.part, x.ref, x.holder_user from public.leaver_part_holders_on(v.school_id, v.staff_id, p_today) x
       where x.holder_user is not null
    ),
    -- The sort it passed by: the newest, which nothing changes after her last
    -- day; its holder's own edits since do not stop it following its part.
    sorted as (
      select distinct on (s.document_id) s.document_id, s.part, s.ref
        from public.leaver_file_sorts s
       where s.school_id = v.school_id and s.leaver_id = v.staff_id and s.document_id = any (v.part_documents)
       order by s.document_id, s.at desc, s.id desc
    ),
    want as (
      select n.document_id as id, h.holder_user, false as passage
        from sorted n
        join h on h.part = n.part and h.ref = n.ref
      union all
      select p.excerpt_id, h.holder_user, true
        from public.leaver_file_pieces p
        join public.leaver_file_sorts s on s.id = p.sort_id and s.school_id = p.school_id
        join h on h.part = p.part and h.ref = p.ref
       where s.school_id = v.school_id and s.leaver_id = v.staff_id and p.excerpt_id = any (v.part_documents)
    ),
    moved as (
      update public.workspace_documents d set owner_id = want.holder_user, locked_by = null, locked_until = null
        from want
       where d.id = want.id and d.school_id = v.school_id
         and d.staff_id is null and d.deleted_at is null and not d.is_template
         and d.owner_id <> want.holder_user
         and d.owner_id = (v.passed_holders ->> d.id::text)::uuid
      returning d.id, d.owner_id, want.passage
    )
    select count(*) filter (where not moved.passage), count(*) filter (where moved.passage),
           coalesce(jsonb_object_agg(moved.id::text, moved.owner_id), '{}'::jsonb)
      into v_files, v_passages, v_holders from moved;

    update public.leaver_files lf set followed_at = now(), passed_holders = lf.passed_holders || v_holders
     where lf.school_id = v.school_id and lf.staff_id = v.staff_id;
    if v_files + v_passages > 0 then
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v.school_id, null, 'staff', v.staff_id, 'staff.files_moved',
              jsonb_build_object('documents', v_files, 'passages', v_passages));
      v_moved := v_moved + v_files + v_passages;
    end if;
  end loop;
  return v_moved;
end;
$$;
revoke execute on function public.documents_follow_parts_on(integer, date) from public, anon, authenticated, service_role;

create or replace function public.documents_follow_parts(p_limit integer) returns integer
language sql security definer set search_path = '' as $$
  select public.documents_follow_parts_on(p_limit, (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.documents_follow_parts(integer) from public, anon, authenticated;
grant execute on function public.documents_follow_parts(integer) to service_role;
comment on function public.documents_follow_parts(integer) is
  'For Rahat''s clock, each hour: for up to p_limit leavers whose files passed in the last 400 days, checked longest ago first, each sorted file and each passage''s document still with whoever Rahat gave it to moves to whoever holds its part today, when that is someone new (Harsh, 12 December 2026: a final replacement takes over a part''s files; an interim holder keeps a part the replacement does not take). A part nobody holds now keeps its files where they are. Returns how many documents moved. The service role only (F-068).';

-- A last day moved later or cleared: her files that passed come back, from
-- whoever Rahat gave them to, and the documents made from her passages move
-- to their Deleted lists; all of it may pass again after the new day. One its
-- holder has since handed to someone else stays there, as before.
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
   where d.school_id = new.school_id and d.id = any (lf.passed_documents)
     and d.owner_id = coalesce((lf.passed_holders ->> d.id::text)::uuid, lf.passed_to);
  update public.workspace_documents d set deleted_at = now(), deleted_by = d.owner_id, locked_by = null, locked_until = null
   where d.school_id = new.school_id and d.deleted_at is null
     and d.owner_id = (lf.passed_holders ->> d.id::text)::uuid
     and d.id in (
       select p.excerpt_id from public.leaver_file_pieces p
         join public.leaver_file_sorts s on s.id = p.sort_id and s.school_id = p.school_id
        where s.school_id = new.school_id and s.leaver_id = new.id and p.excerpt_id is not null);
  update public.leaver_files f set passed_to = null, passed_at = null, passed_documents = '{}', passed_holders = '{}', part_documents = '{}', followed_at = null
   where f.school_id = new.school_id and f.staff_id = new.id;
  return null;
end;
$$;
revoke execute on function public.leaver_files_come_back() from public, anon, authenticated, service_role;
comment on function public.leaver_files_come_back() is
  'A last day moved later or cleared: her working files that passed come back to her from whoever Rahat gave them to, and the documents made from her passages move to their Deleted lists, never erased; one its holder handed to someone else stays there (L7a; F-068). Fired only by its trigger on staff.';

-- 20261211230000's, with each file's present holder: a sorted file reaches
-- its part's holder, not the receiver of her other files.
create or replace function public.handover_files(p_school uuid, p_leaver uuid)
returns table (document_id uuid, passed_to uuid, passed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.id, coalesce(d.owner_id, lf.passed_to), lf.passed_at
    from public.leaver_files lf
    cross join lateral unnest(lf.passed_documents) as x(id)
    left join public.workspace_documents d on d.id = x.id and d.school_id = lf.school_id
   where lf.school_id = p_school and lf.staff_id = p_leaver and lf.passed_at is not null
     and public.is_school_staff(p_school)
     and (public.is_admin(p_school) or coalesce(d.owner_id, lf.passed_to) = (select auth.uid()))
   order by x.id;
$$;
comment on function public.handover_files(uuid, uuid) is
  'A leaver''s working files that passed on the day after her last day (leaver_files), with whoever holds each now, for her handover package: to the admin, and to whoever holds a file, so it appears in that person''s parts and nobody else''s (L16; F-068).';

reset lock_timeout;
