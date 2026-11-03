-- The documents' core, pull request 10, part c (first half): a child's
-- issued documents on their page, for the family as for staff, and a
-- correction that can be tried again after its printing failed.
--
-- WHY THIS EXISTS.
--
-- 1. The family's list. parent_child_documents() said whether an issue was
--    replaced, but not by which number, not which issue a correction
--    replaces, and not when the family first saw it. The parent's child page
--    now lists both copies of a corrected document, the old one marked
--    "Replaced by <number>" and still there to download (the owner's answer
--    of 3 November 2026, "Both, old one marked replaced"), and "For your
--    information" says, for 30 days, that a document reached the family or
--    was corrected. A function's columns cannot change in place, so it is
--    dropped and made again; nothing deployed calls it yet.
--
-- 2. Trying a correction again. A correction names the issue it replaces
--    (issued_documents.replaces_id), and a unique rule let only one issue
--    name it. start_issue() numbers an issue before Rahat prints it, so when
--    printing a correction failed, its unprinted row kept the name for ever
--    and the issue could never be corrected again. Issuing a document again
--    now corrects its earlier copy by default (the owner's answer of
--    3 November 2026, "Yes, it replaces it"), so this matters. Only a
--    printed correction holds the name now: the unique rule covers printed
--    rows alone, and start_issue() looks only at printed corrections. An
--    unprinted one never counts anywhere (verify_document() and the family's
--    list already read printed corrections alone).
--
-- Safe for the app deployed today: it never calls parent_child_documents(),
-- and start_issue() still refuses to correct an issue a printed correction
-- already replaced. Reverse: supabase/reverse/20261103160000_documents_child_documents.sql.

set lock_timeout = '10s';

-- ─── one printed correction per issue ───────────────────────────────────────

create unique index issued_documents_one_correction
  on public.issued_documents (replaces_id)
  where replaces_id is not null and pdf_file_id is not null;
alter table public.issued_documents drop constraint issued_documents_replaces_id_key;
comment on index public.issued_documents_one_correction is
  'An issue is replaced by one printed correction at most. An unprinted one (its printing failed) does not count, so the issuer can correct it again.';

create or replace function public.start_issue(
  p_school_id uuid, p_kind text, p_title text, p_student uuid, p_layout uuid,
  p_source_document uuid, p_replaces uuid, p_code_hash text
) returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_session_name text;
  v_prefix text;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.documents_may_issue(p_school_id, p_student) then
    raise exception 'you do not issue this school''s documents for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if public.documents_kind_code(p_kind) is null
     or (p_kind in ('report_card', 'certificate') and p_student is null)
     or (p_kind = 'circular' and p_student is not null) then
    raise exception 'a report card or certificate is about a child, a circular is the school''s, a letter either'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'the verification code''s hash is 64 hex characters'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  select ds.number_prefix into v_prefix from public.document_settings ds where ds.school_id = p_school_id;
  if v_prefix is null then
    raise exception 'set the school''s number prefix in School set-up first'
      using errcode = 'check_violation', hint = 'documents_no_prefix';
  end if;
  select sch.current_session_id, ses.name into v_session, v_session_name
    from public.schools sch join public.academic_sessions ses on ses.id = sch.current_session_id
   where sch.id = p_school_id;
  -- The issue a correction replaces: printed, and not replaced yet by a
  -- printed correction (an unprinted one, whose printing failed, does not count).
  if v_session is null
     or (p_student is not null and not exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school_id))
     or (p_layout is not null and not exists (
           select 1 from public.document_layouts l where l.id = p_layout and l.school_id = p_school_id and l.status = 'active' and l.kind = p_kind))
     or (p_source_document is not null and public.document_access(p_source_document) is null)
     or (p_replaces is not null and not exists (
           select 1 from public.issued_documents r where r.id = p_replaces and r.school_id = p_school_id
             and r.kind = p_kind and r.student_id is not distinct from p_student and r.pdf_file_id is not null
             and not exists (select 1 from public.issued_documents n where n.replaces_id = r.id and n.pdf_file_id is not null))) then
    raise exception 'an issue needs the current session, and its child, layout, document and the printed issue it replaces (not yet replaced) from this school'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  -- One number at a time per school, kind and session: no gaps, no repeats.
  perform pg_advisory_xact_lock(hashtextextended('documents.numbers:' || p_school_id::text || ':' || p_kind || ':' || v_session::text, 0));
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.issued_documents i
   where i.school_id = p_school_id and i.kind = p_kind and i.session_id = v_session;
  v_number := v_prefix || '/' || public.documents_kind_code(p_kind) || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
  insert into public.issued_documents (school_id, kind, session_id, seq, number, title, issued_on, issued_by, student_id,
                                       layout_id, source_document_id, replaces_id, verification_hash)
  values (p_school_id, p_kind, v_session, v_seq, v_number, btrim(p_title), v_today, (select auth.uid()), p_student,
          p_layout, p_source_document, p_replaces, p_code_hash)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, public.my_staff_id(p_school_id), 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'replaces', p_replaces));
  return query select v_id, v_number, v_today;
end;
$$;
revoke execute on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text) to authenticated;
comment on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text) is
  'Issue, part one, by whoever may issue (documents_may_issue): numbers the document PREFIX/CODE/SESSION/0001 without gaps, dates it today in India, keeps the verification code''s hash and writes one ledger line. A correction names a printed issue no printed correction has replaced yet. The PDF is printed with these and filed by finish_issue().';

-- ─── the family's list ──────────────────────────────────────────────────────

drop function public.parent_child_documents(uuid);

-- A parent's issued documents for one child: those the family may see now,
-- printed, for a child of a link they confirmed. Each says when the family
-- first saw it, the number of the earlier copy it corrects (when the family
-- saw that one too) and the number of the printed correction that replaced
-- it, as the public check page says it.
create function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  left join public.issued_documents prev
         on prev.id = i.replaces_id and prev.family_visible_from is not null and prev.family_visible_from <= now()
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_at desc, i.number desc;
$$;
revoke execute on function public.parent_child_documents(uuid) from public, anon;
grant execute on function public.parent_child_documents(uuid) to authenticated;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too) and the number of the printed correction that replaced it.';

reset lock_timeout;
