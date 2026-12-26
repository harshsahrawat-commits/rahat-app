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
--   documents_letter_being_written): while a letter about Mr Khan is being
--   written in someone else's Workspace, nobody else makes one, so the admin
--   and Mrs Iyer, who cannot see each other's Workspace, never issue two
--   letters that both stand. A maker's own letters are as before: the
--   admin's page lists them, and the admin could always make another.
--
-- A letter about a member of staff is being written
-- (staff_letter_being_written()) until it is issued as a printed copy, and
-- only while somebody can still issue it:
--
-- - An issue made from it collects signatures and the signing can still
--   complete, even once the letter itself is in the Deleted list: its
--   sender is still on the staff, to tap or to finish it, or it completes
--   with the last signature (completes = 'issuer_signs', whose place passes
--   on when the sender leaves, signing_place_holder()) and a signature is
--   still to come. Only its sender completes or withdraws it once every
--   signature is in (tap_to_complete(), withdraw_signing()), so one tapped
--   already, or signed by everyone, whose completing failed and whose
--   sender then left, can never complete and stops nobody (part 46's third
--   review of #1573).
-- - It is not deleted, and its owner or a colleague it is shared with may
--   issue relieving letters today: on the staff and the admin or holding
--   the tick (relieving_letter_issuer_today(), which asks for them what
--   documents_may_issue_kind() asks for the signed-in person). A letter Mr
--   Verma left unfinished when his own last day passed, or after the admin
--   took the tick away from him, and shared with nobody who issues them,
--   stays with him, where nobody else opens, deletes or takes it over; it no
--   longer stops the admin, or the admin after her, making Mr Khan's letter
--   (docs/leaving.md, "When the admin writing it leaves"). Shared with Mrs
--   Kapoor, who issues them too, it still stops a second, since she can
--   still issue it.
--
-- restore_document() asks the same: a letter about a member of staff that
-- would be being written again once back from the Deleted list comes back
-- only while nobody else is writing one about them, so a letter deleted for
-- a colleague's cannot return beside it; one issued already, or one nobody
-- may issue any more, comes back as before.
--
-- AT MOST ONE CAN BE ISSUED. Whoever wrote it, a person who leaves has at
-- most one relieving letter that can be issued (the coordinator's rule after
-- the second review of this change, 22 December 2026). The two refusals
-- above keep a second writer from starting, but a letter can be being
-- written again later: the admin gives the tick back to Mr Verma, his own
-- last day is moved later, he shares it with Mrs Kapoor, who issues them,
-- or the admin writes a second of her own. So issued_documents refuses the
-- second wherever it comes from (issued_documents_one_relieving_letter(),
-- hint documents_letter_standing): an issue about a member of staff is not
-- numbered while another letter about them stands (printed, and not
-- replaced by a printed correction) or is being signed and can still
-- complete, and not printed while another stands, unless it is the
-- correction of the one that stands. The page of a relieving letter offers
-- the one that stands as the copy Issue replaces, so the second writer
-- issues the correction ("This replaces NGPS/LT/2026-27/0001").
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
-- the admin a new one or the return of a deleted one, and the admin is
-- never refused their own. restore_document() takes the same argument and
-- answers as before for every document about nobody. The deployed app
-- issues a second relieving letter about the same person only as the
-- correction of the first, which its Issue panel offers on that letter's
-- own page; a second that is no correction, which only the admin could
-- start and which this change exists to stop, it now shows as a failed
-- Issue. Production holds no relieving letter today.
--
-- REVERSE: supabase/reverse/20261223160000_whoever_issues_relieving_letters_makes_them.sql.

set lock_timeout = '10s';

-- Whether a person may issue the school's relieving letters today, asked
-- about a letter's writer rather than the signed-in person: what
-- documents_may_issue_kind(s, null, 'letter', true) answers when they ask
-- it themselves (is_school_staff(), then is_admin() or has_ability() through
-- holds_ability()'s kind and given abilities, a school-wide taking away
-- winning). A test compares the two for each way of holding it.
create function public.relieving_letter_issuer_today(s uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.role, coalesce(k.codes, '{}') as codes
      from public.staff st
      left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
     where st.school_id = s and st.user_id = p_user
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  ab as (
    select a.given, a.scope
      from public.staff_abilities a
      join me on me.id = a.staff_id
     where a.school_id = s and a.code = public.documents_issue_code('letter', true)
       and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
       and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  )
  select p_user is not null
     and exists (select 1 from me where me.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom'))
     and (
       exists (select 1 from me where me.role = 'admin')
       or (not exists (select 1 from ab where not ab.given and ab.scope = 'school')
           and (exists (select 1 from me where public.documents_issue_code('letter', true) = any(me.codes))
                or exists (select 1 from ab where ab.given)))
     );
$$;
revoke execute on function public.relieving_letter_issuer_today(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.relieving_letter_issuer_today(uuid, uuid) is
  'Whether a person may issue the school''s relieving letters today, as documents_may_issue_kind(s, null, ''letter'', true) answers it for them: on the staff today, and the admin or holding documents.issue_relieving by their kind or a given ability not taken away school-wide. Called only by staff_letter_being_written(). Audit F-062, 20261223160000.';

-- Whether a letter about a member of staff is being written, so that nobody
-- else makes another (see above): not issued as a printed copy, and somebody
-- can still issue it, through a signing that can still complete, deleted or
-- not, or, not deleted, as its owner or a colleague it is shared with who
-- may issue relieving letters today.
create function public.staff_letter_being_written(s uuid, p_document uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_documents d
     where d.id = p_document and d.school_id = s and d.staff_id is not null and not d.is_template
       and not exists (
         select 1 from public.issued_documents i
          where i.school_id = s and i.source_document_id = d.id and i.pdf_file_id is not null
       )
       and (
         exists (
           select 1 from public.issued_documents i
             join public.document_signings g on g.issue_id = i.id and g.school_id = i.school_id
            where i.school_id = s and i.source_document_id = d.id
              and g.completed_at is null and g.withdrawn_at is null
              and (public.signing_staff_today(s, g.sent_by)
                   or (g.completes = 'issuer_signs' and exists (
                         select 1 from public.document_signers x
                          where x.signing_id = g.id
                            and not exists (select 1 from public.document_signatures sg where sg.signer_id = x.id))))
         )
         or (d.deleted_at is null and (
               public.relieving_letter_issuer_today(s, d.owner_id)
               or exists (
                 select 1 from public.document_shares sh
                  where sh.document_id = d.id and sh.school_id = s
                    and public.relieving_letter_issuer_today(s, sh.user_id)
               )
             ))
       )
  );
$$;
revoke execute on function public.staff_letter_being_written(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.staff_letter_being_written(uuid, uuid) is
  'Whether a letter about a member of staff is being written: not issued as a printed copy, and somebody can still issue it: a signing of it that can still complete (its sender on the staff, or completed by the last signature while one is still to come), deleted or not; or, not deleted, its owner or a colleague it is shared with who may issue relieving letters today (relieving_letter_issuer_today()). Called only by create_staff_letter(), staff_letters_being_written() and restore_document(). Audit F-062, 20261223160000.';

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
       and public.staff_letter_being_written(p_school_id, d.id)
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
     and public.staff_letter_being_written(s, d.id)
     -- One's own deleted letter, still being signed, is not one to open:
     -- the leaver's page shows its signing, and its owner may make another.
     and (d.deleted_at is null or d.owner_id <> (select auth.uid()))
   order by d.created_at desc;
$$;
revoke execute on function public.staff_letters_being_written(uuid) from public, anon;
grant execute on function public.staff_letters_being_written(uuid) to authenticated;
comment on function public.staff_letters_being_written(uuid) is
  'For whoever issues the school''s relieving letters: each letter about a member of staff being written (staff_letter_being_written(); one''s own only when not deleted), newest first, with whose Workspace it is in and whether that is the asker''s own. Nothing for anyone else. Audit F-062, 20261223160000.';

-- The owner restores a document from the Deleted list, as 20261101200000
-- made it; a letter about a member of staff that would be being written
-- again only while nobody else is writing one about them (see above).
create or replace function public.restore_document(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'deleted');
begin
  if v.owner_id <> (select auth.uid()) then
    raise exception 'only the owner restores a document'
      using errcode = 'insufficient_privilege', hint = 'documents_no_access';
  end if;
  if v.staff_id is not null and not v.is_template then
    -- As create_staff_letter(): a maker pressing Make letter meanwhile waits, then sees this one back.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('create_staff_letter ' || v.staff_id::text, 0));
  end if;
  update public.workspace_documents d set deleted_at = null, deleted_by = null where d.id = v.id;
  -- Back in the Workspace, is it being written again? An issued letter, or
  -- one nobody may issue any more, is not, and comes back beside anyone's.
  -- The refusal undoes the restore above.
  if v.staff_id is not null and not v.is_template
     and public.staff_letter_being_written(v.school_id, v.id)
     and exists (
       select 1 from public.workspace_documents d
        where d.school_id = v.school_id and d.staff_id = v.staff_id and d.id <> v.id
          and d.owner_id <> (select auth.uid())
          and public.staff_letter_being_written(v.school_id, d.id)
     ) then
    raise exception 'someone else is now writing a relieving letter about this member of staff'
      using errcode = 'unique_violation', hint = 'documents_letter_being_written';
  end if;
end;
$$;
revoke execute on function public.restore_document(uuid) from public, anon;
grant execute on function public.restore_document(uuid) to authenticated;
comment on function public.restore_document(uuid) is
  'The owner restores a document from the Deleted list; a letter about a member of staff that would be being written again only while nobody else is writing one about them (staff_letter_being_written(), audit F-062, 20261223160000).';

-- At most one relieving letter about a member of staff can be issued, whoever
-- wrote it (see above): numbered while another stands or is being signed and
-- can still complete, or printed while another stands, it is refused unless
-- it is the correction of the one that stands. The rules above keep a second
-- writer from starting; this one holds whatever happened meanwhile (a tick
-- given back, a last day moved later, a letter shared with a colleague who
-- issues them, the admin's own second letter).
create function public.issued_documents_one_relieving_letter() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.staff_id is null
     or (tg_op = 'UPDATE' and not (old.pdf_file_id is null and new.pdf_file_id is not null)) then
    return new;
  end if;
  -- Two issues about the same person numbered or printed at once: the second waits, then sees the first.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('relieving letter issued ' || new.staff_id::text, 0));
  if exists (
    select 1 from public.issued_documents i
     where i.school_id = new.school_id and i.staff_id = new.staff_id
       and i.id <> new.id and i.id is distinct from new.replaces_id
       and (
         -- One that stands: printed, and not replaced by a printed correction.
         (i.pdf_file_id is not null
          and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null))
         -- On numbering, also one being signed whose signing can still complete, as staff_letter_being_written() counts it.
         or (tg_op = 'INSERT' and i.pdf_file_id is null and exists (
               select 1 from public.document_signings g
                where g.issue_id = i.id and g.school_id = i.school_id
                  and g.completed_at is null and g.withdrawn_at is null
                  and (public.signing_staff_today(i.school_id, g.sent_by)
                       or (g.completes = 'issuer_signs' and exists (
                             select 1 from public.document_signers x
                              where x.signing_id = g.id
                                and not exists (select 1 from public.document_signatures sg where sg.signer_id = x.id))))))
       )
  ) then
    raise exception 'this member of staff already has a relieving letter issued or being signed; issue this one as its correction'
      using errcode = 'check_violation', hint = 'documents_letter_standing';
  end if;
  return new;
end;
$$;
revoke execute on function public.issued_documents_one_relieving_letter() from public, anon, authenticated, service_role;
create trigger issued_documents_one_relieving_letter before insert or update of pdf_file_id on public.issued_documents
  for each row execute function public.issued_documents_one_relieving_letter();
comment on function public.issued_documents_one_relieving_letter() is
  'At most one relieving letter about a member of staff can be issued: one numbered while another stands (printed, not replaced by a printed correction) or is being signed and can still complete, or printed while another stands, is refused unless it corrects the one that stands (hint documents_letter_standing). Audit F-062, 20261223160000.';
