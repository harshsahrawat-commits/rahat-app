-- A leaver's files open to the next teacher from their joining day
-- (issue #2011).
--
-- WHY THIS EXISTS. The day after her last day, Mrs Sharma's working files pass
-- to whoever takes over her work. When that is Mr Rao, who joins the school in
-- five days, the files are his at once, because they pass only once (the
-- owner, 5 December 2026; #1760). A file made for one child already waits for
-- his joining day (#1580, the owner, 22 December 2026: before it a member of
-- staff reads no child). A file made for no one child opened to him the same
-- day, although it may hold a list such as "3-A: children who need extra
-- help". Every passage the admin kept for another part of her work is such a
-- file too.
--
-- WHAT CHANGES, in two functions.
-- document_access(): a document that came into someone's Workspace from a
-- colleague who left opens to them only from their joining day, and so does
-- everything that asks document_access(): its words,
-- its upload, its pictures and every change to it. That it came from someone
-- else is read from the document (its first version not saved by them, its
-- upload not theirs) and not from leaver_files: that list names nothing once
-- her last day is moved later, while a passage stays in Mr Rao's Deleted list
-- (leaver_files_come_back()), and hand_over_documents() writes no line in it.
-- A file a returning colleague once made, in which someone else has saved a
-- version since, waits too, however it came back: passed on, handed over, or
-- given back when her last day is cleared.
-- What they alone wrote opens at once, as before, and so do their own copy of a
-- document a notice carried to them (notice_copies) and one a colleague shared
-- with them that names no child; once a shared one has passed to them, it
-- waits like the rest.
-- The admin account counts before any joining day (staff_has_joined()).
-- Nobody else opens the files meanwhile: a colleague's working file is private
-- to its owner, from the principal and the admin too, and stays so.
-- documents_follow_parts_on(): a file or passage already with a colleague who
-- works here moves on to its part's new holder only once that holder has
-- joined. Rahat asks again every hour, so nothing is lost by waiting; moved
-- early, it would leave the colleague who uses it and open to nobody.
-- The admin account waits here like everyone: whoever has the file works
-- with it until then, and Rahat reads the leaver's parts as an admin who has
-- joined sees them (leaver_part_holders_on()).
-- Everything else in the two is word for word what it was (20261225020000,
-- 20261213110000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Same functions, same inputs and answers.
--
-- REVERSE: supabase/reverse/20261227160000_a_leavers_files_open_from_the_new_teachers_joining_day.sql.

set lock_timeout = '10s';

create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_school_staff(d.school_id)
         and (public.staff_has_joined(d.school_id)
              or (d.student_id is null
                  -- Theirs by passing on, not by making it: it waits for their joining day.
                  and (d.owner_id <> (select auth.uid())
                       or ((exists (select 1 from public.document_versions v
                                     where v.document_id = d.id and v.version_no = 1 and v.saved_by = (select auth.uid()))
                            or exists (select 1 from public.files f
                                        where f.id = d.file_id and f.uploaded_by = (select auth.uid()))
                            -- Their own copy of what a notice carried.
                            or exists (select 1 from public.notice_copies c
                                         join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
                                        where c.document_id = d.id and st.user_id = (select auth.uid())))
                           -- With what someone else wrote in it since, it waits as well.
                           and not exists (select 1 from public.document_versions v
                                            where v.document_id = d.id and v.version_no > 1
                                              and v.saved_by is distinct from (select auth.uid()))))))
      then coalesce(
      case
        when d.owner_id = (select auth.uid()) then 'own'
        else (select sh.access from public.document_shares sh
               where sh.document_id = d.id and sh.user_id = (select auth.uid()))
      end,
      (select 'view' from public.document_issue_requests r
        where r.document_id = d.id and public.documents_may_issue_kind(r.school_id, r.student_id, r.kind, false)
        limit 1)
    )
    when d.deleted_at is null and d.student_id is null and d.staff_id is null and exists (
      select 1 from public.my_leaving_days() l
       where l.school_id = d.school_id
         and (d.owner_id = (select auth.uid())
              or exists (select 1 from public.leaver_files lf
                          where lf.school_id = l.school_id and lf.staff_id = l.staff_id
                            and d.id = any (lf.passed_documents)))
    ) then 'view'
  end
  from public.workspace_documents d
  where d.id = p_document;
$$;
comment on function public.document_access(uuid) is
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. While they are current staff of its school: by owning it or its being shared with them, a document made for a child (#1580), and one of theirs that someone else began or has saved a version of since, such as a file or a passage passed on from a colleague who left, but not their own copy of what a notice carried (#2011), only from their joining day; whoever may issue the kind of a document sent to be issued, for its child, may view it. In their last days after leaving (my_leaving_days()): view, for what they owned on their last day, passed on since or not, unless it is in the Deleted list, was made for a child or is about a member of staff.';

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
         -- Someone who has not joined yet cannot open it: whoever has it keeps it until they do.
         and exists (select 1 from public.staff st
                      where st.school_id = v.school_id and st.user_id = x.holder_user
                        and (st.joined_on is null or st.joined_on <= p_today))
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

reset lock_timeout;
