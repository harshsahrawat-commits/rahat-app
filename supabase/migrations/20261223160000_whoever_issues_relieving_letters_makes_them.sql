-- Whoever issues the school's relieving letters makes them too (audit F-062;
-- Harsh, 5 December 2026: "I think this is specific to each school but
-- majorly it would belong to anyone in the office, or maybe the HR
-- department, or maybe even the legal department. Like I said it's very
-- specific to each school and this is more like a responsibility that can be
-- assigned to any type of employee in the school. This should be cleared out
-- when onboarding a school by asking them questions").
--
-- WHY THIS EXISTS. 20261221230000 gave issuing a relieving letter its own
-- tick, documents.issue_relieving ("Issue relieving letters"), which the
-- school gives through a kind or to one person, the admin holding it always.
-- Making the letter stayed the admin's alone (create_staff_letter(),
-- 20261203090000), so Mrs Iyer in the office, given the tick, could issue a
-- letter but never write one: she waited for the admin to make it and share
-- it with her. Now the same responsibility does both: whoever holds the tick
-- makes the letter in her own Workspace, from the Workspace page's
-- "Relieving letters" list, and issues it as before.
--
-- WHAT IT DOES. create_staff_letter() asks documents_may_issue_kind() for a
-- letter about a member of staff, the question start_issue() already asks,
-- in place of is_admin(). Its arguments, grant and the rest of its body are
-- as 20261203090000 left them. The admin still makes it from the leaver's
-- page in School set-up. With more than one maker, two more refusals:
--
-- - Nobody but the admin makes their own relieving letter (hint
--   documents_own_letter): Mrs Iyer, holding the tick and leaving herself,
--   would otherwise own the draft of her own letter, which the leaver never
--   reads while it is written, and issue it herself.
-- - One maker writes a person's letter at a time (hint
--   documents_letter_being_written): while a letter about Mr Khan waits in
--   someone else's Workspace, not deleted and not yet issued as a printed
--   copy, nobody else makes one, so the admin and Mrs Iyer, who cannot see
--   each other's Workspace, never issue two letters that both stand. A
--   letter in signing, or whose signing was withdrawn, is still being
--   written; a deleted one is not. A maker's own letters are as before: the
--   admin's page lists them, and the admin could always make another.
--
-- staff_letters_being_written(s) tells the makers which letters are being
-- written and by whom, since nobody reads another person's Workspace: the
-- Workspace page's "Relieving letters" says "Being written by Meena Iyer"
-- in place of Make letter, and opens one's own. It answers nothing to
-- anyone who does not issue relieving letters.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: the admin holds the tick in every
-- school (admin_holds()), so every letter the deployed app makes is still
-- made; the deployed app offers "Make letter" to the admin alone, so no
-- letter about a member of staff sits in anyone else's Workspace to refuse
-- the admin a new one, and the admin is never refused their own.
--
-- REVERSE: supabase/reverse/20261223160000_whoever_issues_relieving_letters_makes_them.sql.

set lock_timeout = '10s';

create or replace function public.create_staff_letter(
  p_school_id uuid, p_staff uuid, p_title text, p_body jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.documents_staff_check(p_school_id);
  if not public.documents_may_issue_kind(p_school_id, null, 'letter', true) then
    raise exception 'only whoever issues the school''s relieving letters makes a letter about a member of staff'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if p_staff is null or not exists (
    select 1 from public.staff st where st.id = p_staff and st.school_id = p_school_id and st.left_on is not null
  ) then
    raise exception 'a relieving letter is for a member of this school''s staff whose last day is saved'
      using errcode = 'check_violation', hint = 'documents_staff_letter';
  end if;
  if exists (
    select 1 from public.staff st where st.id = p_staff and st.school_id = p_school_id and st.user_id = (select auth.uid())
  ) and not public.is_admin(p_school_id) then
    raise exception 'nobody but the admin makes their own relieving letter'
      using errcode = 'insufficient_privilege', hint = 'documents_own_letter';
  end if;
  -- Two makers pressing Make letter at once for the same person: the second waits, then sees the first.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('create_staff_letter ' || p_staff::text, 0));
  if exists (
    select 1 from public.workspace_documents d
     where d.school_id = p_school_id and d.staff_id = p_staff
       and d.owner_id <> (select auth.uid())
       and d.deleted_at is null and not d.is_template
       and not exists (
         select 1 from public.issued_documents i
          where i.school_id = p_school_id and i.source_document_id = d.id and i.pdf_file_id is not null
       )
  ) then
    raise exception 'someone else is already writing a relieving letter about this member of staff'
      using errcode = 'unique_violation', hint = 'documents_letter_being_written';
  end if;
  v_id := public.create_document(p_school_id, 'document', p_title, p_body, null, false);
  update public.workspace_documents d set staff_id = p_staff where d.id = v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_staff_letter(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.create_staff_letter(uuid, uuid, text, jsonb) to authenticated;
comment on function public.create_staff_letter(uuid, uuid, text, jsonb) is
  '"Make letter": a Rahat document in the maker''s own Workspace, about a member of the school''s staff whose last day is saved (workspace_documents.staff_id), made by whoever issues the school''s relieving letters (documents_may_issue_kind(), the admin and the holders of documents.issue_relieving), never by the person it is about unless they are the admin, and not while someone else is writing one about them. Returns its id. The leaving plan, L11; audit F-062, 20261223160000.';

-- Which letters about staff are being written, and by whom, for those who
-- make them (see above). mine: in the asker's own Workspace, which the
-- asker opens; anyone else's opens only for those it is shared with.
create or replace function public.staff_letters_being_written(s uuid)
returns table (staff_id uuid, document_id uuid, writer text, mine boolean)
language sql stable security definer set search_path = '' as $$
  select d.staff_id,
         d.id,
         coalesce(nullif(btrim(w.full_name), ''), nullif(btrim(w.email), ''), ''),
         d.owner_id = (select auth.uid())
    from public.workspace_documents d
    left join lateral (
      select x.full_name, x.email from public.staff x
       where x.school_id = s and x.user_id = d.owner_id
       order by x.left_on desc nulls first
       limit 1
    ) w on true
   where public.documents_may_issue_kind(s, null, 'letter', true)
     and d.school_id = s
     and d.staff_id is not null
     and d.deleted_at is null
     and not d.is_template
     and not exists (
       select 1 from public.issued_documents i
        where i.school_id = s and i.source_document_id = d.id and i.pdf_file_id is not null
     )
   order by d.created_at desc;
$$;
revoke execute on function public.staff_letters_being_written(uuid) from public, anon;
grant execute on function public.staff_letters_being_written(uuid) to authenticated;
comment on function public.staff_letters_being_written(uuid) is
  'For whoever issues the school''s relieving letters: each letter about a member of staff being written (in a Workspace, not deleted, not issued as a printed copy), newest first, with whose Workspace it is in and whether that is the asker''s own. Nothing for anyone else. Audit F-062, 20261223160000.';
