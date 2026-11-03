-- Reverse of migration 20261103160000_documents_child_documents.sql: puts
-- parent_child_documents() and start_issue() back as
-- 20261101200000_documents_core.sql made them, and the unique rule on
-- issued_documents.replaces_id back in place of the index that counts only
-- printed corrections.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing is deleted. The family's list again says only
-- whether a document was replaced. If a correction was tried again after its
-- printing failed, two issues name the same replaced one and the old unique
-- rule cannot come back: this script then stops before changing anything and
-- says so, since issued documents are never deleted.

set lock_timeout = '10s';

do $$
begin
  if exists (select replaces_id from public.issued_documents where replaces_id is not null
              group by replaces_id having count(*) > 1) then
    raise exception 'a correction was tried again after its printing failed: two issues name the same replaced issue, so the unique rule on replaces_id cannot come back';
  end if;
end;
$$;

alter table public.issued_documents add constraint issued_documents_replaces_id_key unique (replaces_id);
drop index public.issued_documents_one_correction;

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
  if v_session is null
     or (p_student is not null and not exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school_id))
     or (p_layout is not null and not exists (
           select 1 from public.document_layouts l where l.id = p_layout and l.school_id = p_school_id and l.status = 'active' and l.kind = p_kind))
     or (p_source_document is not null and public.document_access(p_source_document) is null)
     or (p_replaces is not null and not exists (
           select 1 from public.issued_documents r where r.id = p_replaces and r.school_id = p_school_id
             and r.kind = p_kind and r.student_id is not distinct from p_student and r.pdf_file_id is not null
             and not exists (select 1 from public.issued_documents n where n.replaces_id = r.id))) then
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
  'Issue, part one, by whoever may issue (documents_may_issue): numbers the document PREFIX/CODE/SESSION/0001 without gaps, dates it today in India, keeps the verification code''s hash and writes one ledger line. The PDF is printed with these and filed by finish_issue().';

drop function public.parent_child_documents(uuid);

create function public.parent_child_documents(p_student uuid)
returns table (id uuid, kind text, number text, title text, issued_on date, storage_path text, replaced boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path,
         exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_on desc, i.number desc;
$$;
revoke execute on function public.parent_child_documents(uuid) from public, anon;
grant execute on function public.parent_child_documents(uuid) to authenticated;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, released to the family, newest first, each with the PDF''s path for a short-lived link and whether a correction replaced it.';

reset lock_timeout;
