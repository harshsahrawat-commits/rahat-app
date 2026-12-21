-- Reverse of migration 20261221230000_issue_tick_for_each_document_kind.sql:
-- one tick, reports.issue, issues every kind of document again, and only the
-- admin issues a relieving letter.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The six ticks leave every kind and every ability given or
-- taken for them, including one an admin set by hand: someone given only
-- "Issue certificates" issues nothing again, and someone refused only one
-- kind issues every kind again while they hold reports.issue.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

-- The functions as the migrations before it left them, before the codes go.
create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

create or replace function public.my_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry but marks.enter. pupils.admit (#1025); a child''s record, the register and published marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000). The admin sees published marks only and enters none (audit F-028, F-073). Read by has_ability(), children_in_scope() and sections_in_scope().';

create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; receives the board''s circulars; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
           'health.manage', 'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
           'circulars.receive'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'notices.send', 'documents.capture', 'tasks.review'],
     'school', false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.',
     array['pay.manage', 'fees.manage'],
     'school', false),
    (s, 'medical', 'custom', 'Medical',
     'Nurse and doctor: finds any child, and sees and records every child''s health information.',
     array['health.manage'],
     'school', false),
    (s, 'library_lab', 'custom', 'Library and laboratory',
     'Librarian and laboratory staff: finds any child and, when built, keeps the library.',
     array['library.manage'],
     'school', false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

create or replace function public.documents_may_issue(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_school_staff(s) and (
    public.is_admin(s)
    or (p_student is null and public.has_ability(s, 'reports.issue'))
    or (p_student is not null and p_student in (select public.children_in_scope('reports.issue')))
  );
$$;
revoke execute on function public.documents_may_issue(uuid, uuid) from public, anon;
grant execute on function public.documents_may_issue(uuid, uuid) to authenticated;
comment on function public.documents_may_issue(uuid, uuid) is
  'Whether the signed-in person may issue a document about this child (or a school-wide one when empty): the admin, or whoever holds reports.issue for the child or the school (decision 8).';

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
  if v_staff is not null then
    if not public.is_admin(p_school_id) then
      raise exception 'only the school''s admin issues a letter about a member of staff'
        using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
    end if;
    if p_kind <> 'letter' or p_student is not null then
      raise exception 'a document about a member of staff is a letter about nobody else'
        using errcode = 'check_violation', hint = 'documents_kind';
    end if;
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
  'Issue, part one: numbers and dates an issue (no gaps per school, kind and session) before its PDF is printed, keeping the verification code only as its hash. A correction names the printed issue it replaces, of the same kind, child and member of staff and not yet replaced. A report card may name its term (one of the current session''s): while a printed card for the child and term stands, a new one must replace it (documents_card_standing). A Workspace document about a member of staff (a relieving letter) is issued by the admin alone, as a letter about that person. Whoever may issue for the child; the admin.';

create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_school_staff(d.school_id) then coalesce(
      case
        when d.owner_id = (select auth.uid()) then 'own'
        else (select sh.access from public.document_shares sh
               where sh.document_id = d.id and sh.user_id = (select auth.uid()))
      end,
      (select 'view' from public.document_issue_requests r
        where r.document_id = d.id and public.documents_may_issue(r.school_id, r.student_id)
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
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. While they are current staff of its school: by owning it or its being shared with them; whoever may issue a document sent to be issued may view it. In their last days after leaving (my_leaving_days()): view, for what they owned on their last day, passed on since or not, unless it is in the Deleted list, was made for a child or is about a member of staff.';

create or replace function public.send_back_issue_request(p_request uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.document_issue_requests%rowtype;
begin
  select * into r from public.document_issue_requests x where x.id = p_request and x.closed_at is null;
  if r.id is null or not coalesce(public.documents_may_issue(r.school_id, r.student_id), false) then
    raise exception 'no such request waiting for you to issue'
      using errcode = 'insufficient_privilege', hint = 'documents_request_gone';
  end if;
  if p_reply is null or btrim(p_reply) = '' or char_length(btrim(p_reply)) > 1000 then
    raise exception 'say what to change, in up to 1,000 characters'
      using errcode = 'check_violation', hint = 'documents_issue_reply';
  end if;
  update public.document_issue_requests x
     set closed_at = now(), closed_by = (select auth.uid()), outcome = 'sent_back', reply = btrim(p_reply)
   where x.id = r.id;
end;
$$;
revoke execute on function public.send_back_issue_request(uuid, text) from public, anon;
grant execute on function public.send_back_issue_request(uuid, text) to authenticated;
comment on function public.send_back_issue_request(uuid, text) is
  'Send back: whoever may issue a waiting document returns it to its sender with a note saying what to change. The document can then be changed again.';

create or replace function public.issue_requests_waiting(p_school_id uuid)
returns table (id uuid, document_id uuid, kind text, student_id uuid, title text, note text, sent_by uuid, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.document_id, r.kind, r.student_id, r.title, r.note, r.sent_by, r.sent_at
    from public.document_issue_requests r
   where r.school_id = p_school_id and r.closed_at is null
     and r.sent_by is distinct from (select auth.uid())
     and public.documents_may_issue(r.school_id, r.student_id)
   order by r.sent_at;
$$;
revoke execute on function public.issue_requests_waiting(uuid) from public, anon;
grant execute on function public.issue_requests_waiting(uuid) to authenticated;
comment on function public.issue_requests_waiting(uuid) is
  'The documents sent to be issued that the signed-in person may issue (the admin, or whoever holds reports.issue for the child or the school), other than the ones they sent, the oldest first. Empty for anyone else.';

create or replace function public.release_issued_document(p_issue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.issued_documents%rowtype;
begin
  select * into r from public.issued_documents i where i.id = p_issue;
  if r.id is null or r.student_id is null or not public.documents_may_issue(r.school_id, r.student_id) then
    raise exception 'you do not issue this school''s documents for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if r.kind = 'report_card' or r.pdf_file_id is null or r.family_visible_from is not null then
    raise exception 'only a printed document about a child, not a report card and not shown already, is shown to the family here'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  update public.issued_documents i set family_visible_from = now() where i.id = r.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (r.school_id, public.my_staff_id(r.school_id), 'issued_document', r.id, 'document.released',
          jsonb_build_object('kind', r.kind, 'number', r.number));
end;
$$;
revoke execute on function public.release_issued_document(uuid) from public, anon;
grant execute on function public.release_issued_document(uuid) to authenticated;
comment on function public.release_issued_document(uuid) is
  'The issuer''s "Show it to the family on Rahat": shows a printed document about a child, other than a report card, to the child''s family from now on, once, and writes one ledger line. Whoever may issue for the child (documents_may_issue).';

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

drop policy document_issue_requests_read on public.document_issue_requests;
create policy document_issue_requests_read on public.document_issue_requests for select to authenticated
  using (
    public.is_school_staff(school_id)
    and (sent_by = (select auth.uid())
         or public.documents_may_issue(school_id, student_id)
         or public.document_access(document_id) in ('own', 'edit'))
  );

-- Who reads an issued document, as 20261203090000 left it.
create or replace function public.issued_document_readable(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issued_documents i
     where i.id = p_issue
       and ((public.is_school_staff(i.school_id)
             and ((i.student_id is null and i.staff_id is null)
                  or i.issued_by = (select auth.uid())
                  or public.is_admin(i.school_id)
                  or i.student_id in (select public.children_in_scope('pupils.details'))
                  or (i.pdf_file_id is not null and i.staff_id in (select public.my_staff_ids()))))
            or (i.pdf_file_id is not null
                and i.staff_id in (select l.staff_id from public.my_leaving_days() l)))
  );
$$;
comment on function public.issued_document_readable(uuid) is
  'Whether the signed-in person may read an issued document. Current staff: by the child''s details rule, as its issuer, as the admin, any of them for a document about nobody, and the person a printed letter is about. In their last days after leaving (my_leaving_days()): a printed letter about them, such as their relieving letter.';

drop policy issued_documents_read on public.issued_documents;
-- The same rule as issued_document_readable(), written out so the child
-- scope is worked out once per read rather than once per row (a school holds
-- tens of thousands of report cards).
create policy issued_documents_read on public.issued_documents for select to authenticated
  using (
    (public.is_school_staff(school_id)
     and ((student_id is null and staff_id is null)
          or issued_by = (select auth.uid())
          or public.is_admin(school_id)
          or student_id in (select public.children_in_scope('pupils.details'))
          or (pdf_file_id is not null and staff_id in (select public.my_staff_ids()))))
    or (staff_id is not null and pdf_file_id is not null
        and staff_id in (select l.staff_id from public.my_leaving_days() l))
  );

drop function public.documents_kinds_i_issue(uuid, uuid);
drop function public.documents_may_issue_kind(uuid, uuid, text, boolean);
drop function public.documents_issue_code(text, boolean);

-- The ticks leave every ability and every kind before the database forgets them.
alter table public.staff_abilities drop constraint staff_abilities_relieving_whole_school;
delete from public.staff_abilities
 where code in ('documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving');
update public.staff_kinds k
   set codes = array(select c from unnest(k.codes) with ordinality as t(c, ord)
                      where c not in ('documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                                      'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving')
                      order by ord)
 where k.codes && array['documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                        'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving'];

reset lock_timeout;
