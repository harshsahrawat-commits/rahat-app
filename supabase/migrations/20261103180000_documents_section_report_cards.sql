-- A Section's report cards, from the Class teacher to the principal (the
-- documents' core, pull request 11, part b; the owner's answers 1a and 2a of
-- 3 November 2026; mock-up https://claude.ai/artifact/1PTf1J6xdYzbGwf5BrPvgG).
--
-- WHY THIS EXISTS. Your Class › Report cards (part a, no migration) shows the
-- Class teacher every child's card for a term, filled from the register, the
-- published marks and the remarks. Three places on a card are records Rahat
-- does not keep: what the child says ("In the child's words"), the parent's
-- feedback and the result of the year. The owner's answer 1a: the Class
-- teacher types them on each child's card, and a place left empty prints as a
-- blank line to fill in by hand at the meeting. She then sends the cards to
-- the principal, who issues them child by child and sends back only a card
-- that needs changing, with a note (answer 2a). One card per child per term:
-- issuing again for that term replaces the earlier card (the owner's rule of
-- 3 November 2026, "Yes, it replaces it"), so the issued card records its
-- term.
--
-- issue_requests (20261101200000) was drawn for a whole Section sent at
-- once, one open request per Section and kind, ending as a whole. Answer 2a
-- needs each card's own state, so a card gets its own row here, and
-- issue_requests stays unused, to be dropped in a later contract step once
-- nothing names it.
--
-- WHAT IT DOES.
--   §1 issued_documents.term_id: the term a report card is for, set at issue
--      and frozen with the rest (issued_documents_guard() freezes every
--      column but the printing and the family's release).
--   §2 Who prepares a child's card: report_cards_may_prepare(), the
--      children placed today in the Sections the person is Class teacher of
--      (children_i_class_teach(), 20261003230000) and whoever may issue for
--      the child (documents_may_issue(), the admin included).
--   §3 report_card_entries: what is typed on a child's card for a term, one
--      row per place; written only through write_report_card_entry().
--   §4 report_card_requests: one row per child and term, the card's journey:
--      waiting with the principal, sent back with a note, issued. Written
--      only through send_report_cards(), send_back_report_card() and
--      finish_issue().
--   §5 start_issue() takes the term (p_term): a report card's term is one of
--      the current session's, and while a printed card for the child and
--      term stands, a new one must replace it (hint documents_card_standing).
--      Without a term it behaves exactly as before.
--   §6 finish_issue(): once the PDF is filed, the child's card for that term
--      reads issued.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables nobody reads yet, new
-- functions nobody calls yet, and a column that is empty for every issue the
-- deployed app makes. start_issue() gains a last argument with a default, so
-- the deployed app's calls, which name the eight it knows, reach the same
-- behaviour; the eight-argument function is dropped in the same transaction,
-- so no call is ambiguous between the two. finish_issue() does what it did,
-- then updates report card rows only the new screens make.
--
-- HINTS raised here: report_card_not_yours, report_card_field,
-- report_card_body, report_card_term, report_card_waiting,
-- report_card_not_in_section, report_card_note, report_card_gone,
-- report_card_reply, documents_card_standing.
--
-- REVERSE: supabase/reverse/20261103180000_documents_section_report_cards.sql.

set lock_timeout = '10s';

-- ─── §1 the term a report card is for ───────────────────────────────────────

alter table public.issued_documents add column term_id uuid;
alter table public.issued_documents
  add constraint issued_documents_term_fkey foreign key (term_id, school_id) references public.session_terms (id, school_id),
  add constraint issued_documents_term_check check (term_id is null or kind = 'report_card');
create index issued_documents_card_term_idx on public.issued_documents (student_id, term_id) where term_id is not null;
comment on column public.issued_documents.term_id is
  'The term a report card is for (pull request 11): one card per child per term, a new one replacing the card standing. Empty for every other kind.';

-- ─── §2 who prepares a child's card ─────────────────────────────────────────

create or replace function public.report_cards_may_prepare(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_school_staff(s)
     and exists (select 1 from public.students st where st.id = p_student and st.school_id = s)
     and (public.documents_may_issue(s, p_student) or p_student in (select public.children_i_class_teach()));
$$;
revoke execute on function public.report_cards_may_prepare(uuid, uuid) from public, anon;
grant execute on function public.report_cards_may_prepare(uuid, uuid) to authenticated;
comment on function public.report_cards_may_prepare(uuid, uuid) is
  'Whether the signed-in person prepares this child''s report card: the child''s Class teacher today, or whoever may issue for the child (the admin, or reports.issue for the child).';

-- ─── §3 what is typed on a card ─────────────────────────────────────────────

create table public.report_card_entries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  term_id uuid not null,
  -- The place on the card, as the layout's chip names it (lib/documents/fields.ts).
  field text not null,
  body text not null,
  written_by uuid references auth.users(id) on delete set null,
  written_at timestamptz not null default now(),
  unique (student_id, term_id, field),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  foreign key (term_id, school_id) references public.session_terms (id, school_id) on delete cascade,
  constraint report_card_entries_field_check check (field in ('words.child', 'words.parent', 'words.result')),
  constraint report_card_entries_body_check check (body = btrim(body) and char_length(body) between 1 and 2000)
);
comment on table public.report_card_entries is
  'What is typed on a child''s report card for a term, for the places Rahat keeps no record of: the child''s own words, the parent''s feedback and the result of the year (the owner''s answer 1a of 3 November 2026). A place with no row prints as a blank line. Read by whoever prepares the card (report_cards_may_prepare()); written only through write_report_card_entry().';
alter table public.report_card_entries enable row level security;
create index report_card_entries_school_idx on public.report_card_entries (school_id);
create index report_card_entries_term_idx on public.report_card_entries (term_id);

grant select on public.report_card_entries to authenticated;
-- report_cards_may_prepare() written out, so the child sets are worked out
-- once per read rather than once per row.
create policy report_card_entries_read on public.report_card_entries for select to authenticated
  using (
    public.is_school_staff(school_id)
    and (public.is_admin(school_id)
         or student_id in (select public.children_in_scope('reports.issue'))
         or student_id in (select public.children_i_class_teach()))
  );

-- ─── §4 a card's journey to the principal ───────────────────────────────────

create table public.report_card_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  term_id uuid not null,
  -- The Section it was sent from: the child's Section when it was sent.
  section_id uuid not null,
  status text not null,
  note text,
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  -- The principal's note when it is sent back; cleared when it is sent again.
  reply text,
  replied_by uuid references auth.users(id) on delete set null,
  replied_at timestamptz,
  -- The card it became, once printed; the newest when it was issued again.
  issued_document_id uuid,
  unique (student_id, term_id),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  foreign key (term_id, school_id) references public.session_terms (id, school_id) on delete cascade,
  foreign key (section_id, school_id) references public.sections (id, school_id) on delete cascade,
  foreign key (issued_document_id, school_id) references public.issued_documents (id, school_id),
  constraint report_card_requests_status_check check (status in ('waiting', 'sent_back', 'issued')),
  constraint report_card_requests_note_check check (note is null or (note = btrim(note) and char_length(note) between 1 and 1000)),
  constraint report_card_requests_reply_check check (reply is null or (reply = btrim(reply) and char_length(reply) between 1 and 1000)),
  constraint report_card_requests_state_check check (
    (status = 'sent_back') = (reply is not null and replied_at is not null)
    and (status <> 'issued' or issued_document_id is not null)
  )
);
comment on table public.report_card_requests is
  'A child''s report card for a term on its way to the principal (the owner''s answer 2a of 3 November 2026): waiting, sent back with a note, or issued. One row per child and term. Read by its sender, whoever prepares the card and the admin; written only through send_report_cards(), send_back_report_card() and finish_issue().';
alter table public.report_card_requests enable row level security;
create index report_card_requests_waiting_idx on public.report_card_requests (school_id) where status = 'waiting';
create index report_card_requests_section_idx on public.report_card_requests (section_id, term_id);

grant select on public.report_card_requests to authenticated;
create policy report_card_requests_read on public.report_card_requests for select to authenticated
  using (
    public.is_school_staff(school_id)
    and (sent_by = (select auth.uid())
         or public.is_admin(school_id)
         or student_id in (select public.children_in_scope('reports.issue'))
         or student_id in (select public.children_i_class_teach()))
  );

-- A term of the school's current session, or null.
create or replace function public.report_card_term_ok(s uuid, p_term uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.session_terms t join public.schools sch on sch.id = t.school_id and sch.current_session_id = t.session_id
     where t.id = p_term and t.school_id = s
  );
$$;
revoke execute on function public.report_card_term_ok(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.report_card_term_ok(uuid, uuid) is
  'Whether a term is one of the school''s current session''s. Called only by the report card functions.';

-- Typing on a card: an empty body clears the place. Refused while the card
-- waits with the principal, so whoever issues it reads what was sent.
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
revoke execute on function public.write_report_card_entry(uuid, uuid, text, text) from public, anon;
grant execute on function public.write_report_card_entry(uuid, uuid, text, text) to authenticated;
comment on function public.write_report_card_entry(uuid, uuid, text, text) is
  'Types (or, with an empty body, clears) one place on a child''s report card for a term: the child''s words, the parent''s feedback or the result of the year. Whoever prepares the card, never while it waits with the principal.';

-- "Send to the principal": the Class teacher of the Section today sends the
-- cards of the children named, each placed in the Section today. A card
-- already waiting or issued is left as it is; one sent back goes again, its
-- note cleared. Returns how many were sent.
create or replace function public.send_report_cards(p_section uuid, p_term uuid, p_students uuid[], p_note text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_count integer;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.my_responsibilities() r
     where r.school_id = v_school and r.code = 'class_teacher' and r.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section sends its report cards'
      using errcode = 'insufficient_privilege', hint = 'documents_not_class_teacher';
  end if;
  if not public.report_card_term_ok(v_school, p_term) then
    raise exception 'a report card is for a term of the current session'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;
  if char_length(coalesce(v_note, '')) > 1000 then
    raise exception 'a note is up to 1,000 characters'
      using errcode = 'check_violation', hint = 'report_card_note';
  end if;
  if p_students is null or cardinality(p_students) = 0 or exists (
    select 1 from unnest(p_students) as k(id)
     where not exists (
       select 1 from public.enrollments e
        where e.student_id = k.id and e.school_id = v_school and e.section_id = p_section
          and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)
     )
  ) then
    raise exception 'each card sent is of a child placed in this Section today'
      using errcode = 'check_violation', hint = 'report_card_not_in_section';
  end if;
  with sent as (
    insert into public.report_card_requests (school_id, student_id, term_id, section_id, status, note, sent_by)
    select distinct v_school, k.id, p_term, p_section, 'waiting', v_note, (select auth.uid())
      from unnest(p_students) as k(id)
    on conflict (student_id, term_id)
    do update set status = 'waiting', note = excluded.note, sent_by = excluded.sent_by, sent_at = now(),
                  section_id = excluded.section_id, reply = null, replied_by = null, replied_at = null
     where public.report_card_requests.status = 'sent_back'
    returning 1
  )
  select count(*) into v_count from sent;
  if v_count > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, public.my_staff_id(v_school), 'section', p_section, 'report_cards.sent',
            jsonb_build_object('count', v_count, 'term', p_term));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.send_report_cards(uuid, uuid, uuid[], text) from public, anon;
grant execute on function public.send_report_cards(uuid, uuid, uuid[], text) to authenticated;
comment on function public.send_report_cards(uuid, uuid, uuid[], text) is
  '"Send to the principal": the Class teacher of a Section sends the report cards for a term of the children named (each placed in the Section today), with a note. Cards already waiting or issued stay as they are; a card sent back goes again. Returns how many were sent.';

-- "Send back": whoever may issue for the child returns a waiting card to the
-- Class teacher with a note saying what to change; it can be typed on again.
create or replace function public.send_back_report_card(p_request uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.report_card_requests%rowtype;
begin
  select * into q from public.report_card_requests x where x.id = p_request and x.status = 'waiting';
  if q.id is null or not coalesce(public.documents_may_issue(q.school_id, q.student_id), false) then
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
revoke execute on function public.send_back_report_card(uuid, text) from public, anon;
grant execute on function public.send_back_report_card(uuid, text) to authenticated;
comment on function public.send_back_report_card(uuid, text) is
  '"Send back": whoever may issue for the child returns a waiting report card to the Class teacher with a note saying what to change. The other cards of the Section are not touched.';

-- ─── §5 issuing a report card for its term ──────────────────────────────────

drop function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text);

-- As 20261103160000 made it, and the term: a report card's term is one of the
-- current session's, recorded on the issue, and while a printed card for the
-- child and term stands (not replaced by a printed correction), a new one
-- must name it as the card it replaces.
create function public.start_issue(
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
                                       layout_id, source_document_id, replaces_id, verification_hash, term_id)
  values (p_school_id, p_kind, v_session, v_seq, v_number, btrim(p_title), v_today, (select auth.uid()), p_student,
          p_layout, p_source_document, p_replaces, p_code_hash, p_term)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, public.my_staff_id(p_school_id), 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'replaces', p_replaces, 'term', p_term));
  return query select v_id, v_number, v_today;
end;
$$;
revoke execute on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text, uuid) to authenticated;
comment on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text, uuid) is
  'Issue, part one: numbers and dates an issue (no gaps per school, kind and session) before its PDF is printed, keeping the verification code only as its hash. A correction names the printed issue it replaces, of the same kind and child and not yet replaced. A report card may name its term (one of the current session''s): while a printed card for the child and term stands, a new one must replace it (documents_card_standing). Whoever may issue for the child; the admin.';

-- ─── §6 issued: the card's row reads issued once the PDF is filed ───────────

-- As 20261103140000 made it, and then a report card's row for its child and
-- term reads issued, naming the card. A print that fails leaves it as it was.
create or replace function public.finish_issue(p_issue uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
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
end;
$$;
revoke execute on function public.finish_issue(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_issue(uuid, uuid) to service_role;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. A request to issue its document closes as issued, and a report card''s row for its child and term reads issued. The service role only.';

reset lock_timeout;
