-- Reverse of migration 20261227160000_a_leavers_files_open_from_the_new_teachers_joining_day.sql:
-- a leaver's file that is not made for one child opens to its new owner at
-- once again, also before their joining day, and moves on to its part's new
-- holder before it too.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Nothing is left out: the migration changed only
-- two functions and wrote no rows.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- As 20261225020000.
create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_school_staff(d.school_id)
         and (d.student_id is null or public.staff_has_joined(d.school_id)) then coalesce(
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
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. While they are current staff of its school: by owning it or its being shared with them, a document made for a child only from their joining day (#1580); whoever may issue the kind of a document sent to be issued, for its child, may view it. In their last days after leaving (my_leaving_days()): view, for what they owned on their last day, passed on since or not, unless it is in the Deleted list, was made for a child or is about a member of staff.';

-- As 20261213110000.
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

reset lock_timeout;
