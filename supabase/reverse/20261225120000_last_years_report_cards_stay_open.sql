-- Reverse of 20261225120000_last_years_report_cards_stay_open.sql: report cards
-- belong to the current session's terms alone again. The five functions go back
-- to what they said before, and the seven new ones are dropped. A card already
-- issued or shown stays so.

set lock_timeout = '10s';

create or replace function public.start_issue(
  p_school_id uuid, p_kind text, p_title text, p_student uuid, p_layout uuid,
  p_source_document uuid, p_replaces uuid, p_code_hash text, p_term uuid default null
) returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_session_name text;
  v_prefix text;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_staff uuid;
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
  -- The member of staff the Workspace document is about, if any.
  select d.staff_id into v_staff from public.workspace_documents d
   where d.id = p_source_document and d.school_id = p_school_id;
  if v_staff is not null and (p_kind <> 'letter' or p_student is not null) then
    raise exception 'a document about a member of staff is a letter about nobody else'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  -- The kind's own tick (20261221230000): a relieving letter needs "Issue
  -- relieving letters", every other kind its own; the admin holds them all.
  if not public.documents_may_issue_kind(p_school_id, p_student, p_kind, v_staff is not null) then
    raise exception 'you do not issue this kind of document for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  -- A document waiting to be issued is issued only by someone who issues the
  -- kind it was sent as, for its child: issuing it closes the request, so a
  -- colleague with another kind's tick would close one that is not theirs.
  if exists (select 1 from public.document_issue_requests r
              where r.document_id = p_source_document and r.school_id = p_school_id and r.closed_at is null
                and not public.documents_may_issue_kind(r.school_id, r.student_id, r.kind, false)) then
    raise exception 'this document waits to be issued as a kind you do not issue'
      using errcode = 'insufficient_privilege', hint = 'documents_waiting_kind';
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
             and r.kind = p_kind and r.student_id is not distinct from p_student
             and r.staff_id is not distinct from v_staff and r.pdf_file_id is not null
             and not exists (select 1 from public.issued_documents n where n.replaces_id = r.id and n.pdf_file_id is not null))) then
    raise exception 'an issue needs the current session, and its child, layout, document and the printed issue it replaces (not yet replaced) from this school'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  if p_term is not null and (p_kind <> 'report_card' or not public.report_card_term_ok(p_school_id, p_term)) then
    raise exception 'a report card is for a term of the current session'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;
  -- One number at a time per school, kind and session: no gaps, no repeats.
  perform pg_advisory_xact_lock(hashtextextended('documents.numbers:' || p_school_id::text || ':' || p_kind || ':' || v_session::text, 0));
  -- One card per child and term: a new one replaces the card that stands.
  if p_term is not null and exists (
    select 1 from public.issued_documents c
     where c.school_id = p_school_id and c.kind = 'report_card' and c.student_id = p_student and c.term_id = p_term
       and c.pdf_file_id is not null
       and not exists (select 1 from public.issued_documents n where n.replaces_id = c.id and n.pdf_file_id is not null)
       and c.id is distinct from p_replaces
  ) then
    raise exception 'this child already has a report card for this term; issue the new one in its place'
      using errcode = 'check_violation', hint = 'documents_card_standing';
  end if;
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.issued_documents i
   where i.school_id = p_school_id and i.kind = p_kind and i.session_id = v_session;
  v_number := v_prefix || '/' || public.documents_kind_code(p_kind) || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
  insert into public.issued_documents (school_id, kind, session_id, seq, number, title, issued_on, issued_by, student_id,
                                       staff_id, layout_id, source_document_id, replaces_id, verification_hash, term_id)
  values (p_school_id, p_kind, v_session, v_seq, v_number, btrim(p_title), v_today, (select auth.uid()), p_student,
          v_staff, p_layout, p_source_document, p_replaces, p_code_hash, p_term)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, public.my_staff_id(p_school_id), 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'replaces', p_replaces, 'term', p_term));
  return query select v_id, v_number, v_today;
end;
$$;
comment on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text, uuid) is
  'Issue, part one: numbers and dates an issue (no gaps per school, kind and session) before its PDF is printed, keeping the verification code only as its hash. A correction names the printed issue it replaces, of the same kind, child and member of staff and not yet replaced. A report card may name its term (one of the current session''s): while a printed card for the child and term stands, a new one must replace it (documents_card_standing). A Workspace document about a member of staff (a relieving letter) is issued as a letter about that person. Whoever holds the kind''s issue tick for the child or the school (documents_may_issue_kind(); a relieving letter documents.issue_relieving); the admin.';

create or replace function public.write_report_card_entry(p_student uuid, p_term uuid, p_field text, p_body text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  select st.school_id into v_school from public.students st where st.id = p_student;
  if v_school is null or not public.report_cards_may_prepare(v_school, p_student) then
    raise exception 'you do not prepare this child''s report card'
      using errcode = 'insufficient_privilege', hint = 'report_card_not_yours';
  end if;
  if p_field is null or p_field not in ('words.child', 'words.parent', 'words.result') then
    raise exception 'only the child''s words, the parent''s feedback and the result of the year are typed on a card'
      using errcode = 'check_violation', hint = 'report_card_field';
  end if;
  if char_length(coalesce(v_body, '')) > 2000 then
    raise exception 'a place on a card holds up to 2,000 characters'
      using errcode = 'check_violation', hint = 'report_card_body';
  end if;
  if not public.report_card_term_ok(v_school, p_term) then
    raise exception 'a report card is for a term of the current session'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;
  if exists (select 1 from public.report_card_requests q
              where q.student_id = p_student and q.term_id = p_term and q.status = 'waiting') then
    raise exception 'this card is waiting with the principal'
      using errcode = 'check_violation', hint = 'report_card_waiting';
  end if;
  if v_body is null then
    delete from public.report_card_entries x where x.student_id = p_student and x.term_id = p_term and x.field = p_field;
  else
    insert into public.report_card_entries (school_id, student_id, term_id, field, body, written_by)
    values (v_school, p_student, p_term, p_field, v_body, (select auth.uid()))
    on conflict (student_id, term_id, field)
    do update set body = excluded.body, written_by = excluded.written_by, written_at = now();
  end if;
end;
$$;
comment on function public.write_report_card_entry(uuid, uuid, text, text) is
  'Types (or, with an empty body, clears) one place on a child''s report card for a term: the child''s words, the parent''s feedback or the result of the year. Whoever prepares the card, never while it waits with the principal.';

create or replace function public.send_back_report_card(p_request uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.report_card_requests%rowtype;
begin
  select * into q from public.report_card_requests x where x.id = p_request and x.status = 'waiting';
  if q.id is null or not coalesce(public.documents_may_issue_kind(q.school_id, q.student_id, 'report_card', false), false) then
    raise exception 'no such card waiting for you to issue'
      using errcode = 'insufficient_privilege', hint = 'report_card_gone';
  end if;
  if p_reply is null or btrim(p_reply) = '' or char_length(btrim(p_reply)) > 1000 then
    raise exception 'say what to change, in up to 1,000 characters'
      using errcode = 'check_violation', hint = 'report_card_reply';
  end if;
  update public.report_card_requests x
     set status = 'sent_back', reply = btrim(p_reply), replied_by = (select auth.uid()), replied_at = now()
   where x.id = q.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (q.school_id, public.my_staff_id(q.school_id), 'student', q.student_id, 'report_card.sent_back',
          jsonb_build_object('term', q.term_id, 'request', q.id));
end;
$$;
comment on function public.send_back_report_card(uuid, text) is
  '"Send back": whoever may issue the child''s report card returns a waiting card to the Class teacher with a note saying what to change. The other cards of the Section are not touched.';

create or replace function public.finish_issue(p_issue uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  update public.issued_documents i set pdf_file_id = p_file, printed_at = now()
   where i.id = p_issue and i.pdf_file_id is null
     and exists (select 1 from public.files f where f.id = p_file and f.school_id = i.school_id
                  and f.content_type = 'application/pdf');
  if not found then
    raise exception 'this issue is already printed, or the file is not this school''s PDF'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  update public.document_issue_requests r
     set closed_at = now(), closed_by = i.issued_by, outcome = 'issued', issued_document_id = i.id
    from public.issued_documents i
   where i.id = p_issue and i.source_document_id is not null
     and r.document_id = i.source_document_id and r.school_id = i.school_id and r.closed_at is null;
  update public.report_card_requests q
     set status = 'issued', issued_document_id = i.id, reply = null, replied_by = null, replied_at = null
    from public.issued_documents i
   where i.id = p_issue and i.kind = 'report_card' and i.term_id is not null
     and q.student_id = i.student_id and q.term_id = i.term_id and q.school_id = i.school_id;
  update public.issued_documents i set family_visible_from = now()
   where i.id = p_issue and i.kind = 'report_card' and i.term_id is not null and i.family_visible_from is null
     and (
       exists (select 1 from public.report_card_releases rr
                 join public.enrollments e on e.section_id = rr.section_id and e.school_id = rr.school_id
                where rr.term_id = i.term_id and rr.school_id = i.school_id and e.student_id = i.student_id
                  and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today))
       or exists (select 1 from public.issued_documents prev
                   where prev.id = i.replaces_id and prev.family_visible_from is not null)
     );
end;
$$;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. A request to issue its document closes as issued, and a report card''s row for its child and term reads issued. A report card shows the family at once when its term was released in the child''s Section, or when it replaces a card the family saw. The service role only.';

create or replace function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text, term text, stands boolean
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number, t.name,
         i.kind <> 'fee_tax_certificate' or public.fees_tax_stands(i.id)
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  left join public.issued_documents prev
         on prev.id = i.replaces_id and prev.family_visible_from is not null and prev.family_visible_from <= now()
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  left join public.session_terms t on t.id = i.term_id and t.school_id = i.school_id
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_at desc, i.number desc;
$$;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too), the number of the printed correction that replaced it, a report card''s term, and whether it still stands (false only for a fee certificate for income tax that counted a payment since returned or cancelled).';

drop function if exists public.show_last_years_report_cards(uuid, uuid);
drop function if exists public.last_years_cards_to_show(uuid);
drop function if exists public.final_cards_not_sent(uuid);
drop function if exists public.shows_last_years_cards(uuid);
drop function if exists public.report_card_term_open(uuid, uuid);
drop function if exists public.last_years_card_places(uuid, uuid, uuid[]);
drop function if exists public.report_card_last_year(uuid);

-- The table's own description, as 20261103200000 gave it.
comment on table public.report_card_releases is
  'A Section''s report cards for a term, shown to the families by its Class teacher after the parent-teacher meeting (share_with_families()); a card of that term printed later for a child placed in the Section shows at once (finish_issue()). Read by the school''s staff; written only through share_with_families().';
