-- A family asks the school for a certificate from the child's page, and the
-- office makes it from the school's own certificate and sends it to be issued
-- (the office plan's A3, "Ask for a certificate"; should-have b50, 22 December
-- 2026; docs/documents.md, "A certificate a family asks for").
--
-- WHY THIS EXISTS. The office already makes a certificate for a child from
-- the school's own page and sends it to whoever issues certificates, and the
-- family downloads it from the child's Documents. But a parent could not ask
-- for one: they wrote a message, and nobody's list showed it. With this, Mr
-- Khan asks on Friday evening for Zoya's bonafide certificate "for her
-- passport"; on Monday it is in the office's list, Mrs Gupta makes it with
-- one press, filled from Zoya's record, and sends it to the principal; once
-- the principal issues it Mr Khan sees it in Zoya's Documents, and the
-- request closes by itself.
--
-- WHAT IT DOES.
--   certificate_requests: one row for each asking. Nobody signed in reads or
--     writes the table; these functions are its only way in:
--   certificates_a_family_may_ask_for()  the names of the school's own
--                          certificates in use, for the parent's list, but
--                          never a transfer certificate;
--   ask_for_certificate()  a parent of the child, with the certificate (one
--                          of the school's, or a name they write) and what
--                          it is for;
--   take_back_certificate_request()  either parent, while it is open;
--   parent_child_certificate_requests()  a parent's read of their child's;
--   certificate_requests_for_office()  the office's read: the open ones of
--                          the school, or every one of one child;
--   make_requested_certificate()  the office starts the document for a
--                          request, in its maker's own Workspace, as
--                          create_document_from_layout() does, and the
--                          request remembers it;
--   answer_certificate_request()  the office closes one it did not issue
--                          through Rahat: given on paper, or declined with
--                          the reason the family reads.
--   certificate_request_settles(): once a document made for a request is
--     issued (its PDF is filed, which for a signed one is when everyone has
--     signed), the request closes as issued. A trigger, so finish_issue() and
--     signing stay as they are.
--
-- THE RULES.
--   A family asks as long as it opens the child's pages (is_guardian_of(): a
--     confirmed parent, until 90 days after the last day, when a character
--     certificate is often wanted). One open request for the same certificate
--     at a time, and at most ten open for a child.
--   The office is whoever admits children (pupils.admit: the office by
--     default, and the admin), who keep the children's records, and only for
--     the children they hold it for (children_in_scope()): someone who admits
--     for Class 7 alone reads and answers no request of Class 3. Who issues
--     the certificate stays each school's choice (20261221230000).
--   A transfer or school leaving certificate is not asked for here: the family
--     tells the school the child is leaving, and the leaving steps make it.
--   Issuing, sending back and showing the family stay exactly as they were
--     (20261103140000): a request only starts the document and follows it.
--   Nothing is deleted. A closed or taken-back request stays as it was.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new table and new functions nobody
-- calls yet, and a trigger that finds nothing to do while the table is empty.
--
-- REVERSE: supabase/reverse/20261223100000_families_ask_for_a_certificate.sql.

set lock_timeout = '10s';

-- ─── the requests ───────────────────────────────────────────────────────────

create table public.certificate_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The certificate's name as the family chose or wrote it. The office's
  -- screen finds the school's certificate in use by this name, so a newer
  -- version of the same certificate is the one it makes.
  certificate text not null,
  -- What it is for ("Zoya's passport").
  purpose text not null,
  -- Who asked: their guardian row and their name as it stood that day.
  asked_by_guardian_id uuid,
  asked_by_name text not null,
  asked_at timestamptz not null default now(),
  -- Taken back by either parent while it was open.
  taken_back_at timestamptz,
  taken_back_by_guardian_id uuid,
  -- The document the office started for it, who and when. Emptied if that
  -- document is removed for good, so another can be started.
  document_id uuid,
  -- The documents started for it before that one. The office may still issue
  -- one of these from its maker's Workspace, and that answers the request too.
  replaced_document_ids uuid[] not null default '{}',
  made_by_staff_id uuid,
  made_at timestamptz,
  -- How the school closed it: issued (the issue it became), given on paper,
  -- or declined with a reason.
  closed_at timestamptz,
  closed_by_staff_id uuid,
  outcome text,
  reply text,
  issued_document_id uuid,
  -- The form's own id for one press: a second press finds this row.
  request_key uuid not null,
  unique (id, school_id),
  unique (school_id, request_key),
  -- A child is never deleted once anything holds their records (#146).
  constraint certificate_requests_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  constraint certificate_requests_asked_by_fkey foreign key (asked_by_guardian_id, school_id)
    references public.guardians (id, school_id) on delete set null (asked_by_guardian_id),
  constraint certificate_requests_taken_back_by_fkey foreign key (taken_back_by_guardian_id, school_id)
    references public.guardians (id, school_id) on delete set null (taken_back_by_guardian_id),
  constraint certificate_requests_document_fkey foreign key (document_id, school_id)
    references public.workspace_documents (id, school_id) on delete set null (document_id),
  constraint certificate_requests_made_by_fkey foreign key (made_by_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (made_by_staff_id),
  constraint certificate_requests_closed_by_fkey foreign key (closed_by_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (closed_by_staff_id),
  constraint certificate_requests_issued_fkey foreign key (issued_document_id, school_id)
    references public.issued_documents (id, school_id),
  constraint certificate_requests_certificate_check check (
    certificate = btrim(certificate) and char_length(certificate) between 1 and 100
  ),
  constraint certificate_requests_purpose_check check (
    purpose = btrim(purpose) and char_length(purpose) between 1 and 200
  ),
  constraint certificate_requests_name_check check (
    asked_by_name = btrim(asked_by_name) and char_length(asked_by_name) between 1 and 200
  ),
  constraint certificate_requests_reply_check check (
    reply is null or (reply = regexp_replace(reply, '^\s+|\s+$', '', 'g') and char_length(reply) between 1 and 500)
  ),
  constraint certificate_requests_outcome_check check (outcome in ('issued', 'given', 'declined')),
  constraint certificate_requests_closed_check check (
    (closed_at is null) = (outcome is null)
    and (closed_at is null or taken_back_at is null)
    and (closed_at is not null or closed_by_staff_id is null)
    and (coalesce(outcome = 'issued', false) = (issued_document_id is not null))
    and (coalesce(outcome = 'declined', false) = (reply is not null))
    and (taken_back_at is not null or taken_back_by_guardian_id is null)
  )
);
comment on table public.certificate_requests is
  'A family asking the school for a certificate about their child (the office plan''s A3, b50): which one, what it is for, who asked, the document the office started for it, and how it ended (issued, given on paper, declined with a reason, or taken back). Nobody signed in reads or writes it directly: only the certificate request functions do. Nothing is deleted. 20261223100000.';
alter table public.certificate_requests enable row level security;
revoke all on public.certificate_requests from anon, authenticated, service_role;
-- One open request for the same certificate for a child, whatever its capitals.
create unique index certificate_requests_one_open on public.certificate_requests (student_id, lower(certificate))
  where taken_back_at is null and closed_at is null;
create index certificate_requests_school_open_idx on public.certificate_requests (school_id, asked_at)
  where taken_back_at is null and closed_at is null;
create index certificate_requests_student_idx on public.certificate_requests (student_id, school_id);
create index certificate_requests_document_idx on public.certificate_requests (document_id, school_id);
create index certificate_requests_issued_idx on public.certificate_requests (issued_document_id, school_id);
create index certificate_requests_asked_by_idx on public.certificate_requests (asked_by_guardian_id, school_id);
create index certificate_requests_taken_back_by_idx on public.certificate_requests (taken_back_by_guardian_id, school_id);
create index certificate_requests_made_by_idx on public.certificate_requests (made_by_staff_id, school_id);
create index certificate_requests_closed_by_idx on public.certificate_requests (closed_by_staff_id, school_id);

-- ─── the family ─────────────────────────────────────────────────────────────

-- The signed-in parent of a child who may ask today: their guardian row and
-- name (child_leaving_teller(), the confirmation gate), while the family still
-- opens the child's pages. Called only by the functions below.
create or replace function public.certificate_request_parent(s uuid, p_student uuid)
returns table (guardian_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select t.guardian_id, t.name
  from public.child_leaving_teller(s, p_student) t
  where public.is_guardian_of(s, p_student)
    and exists (select 1 from public.students st where st.id = p_student and st.school_id = s and st.archived_at is null);
$$;
revoke execute on function public.certificate_request_parent(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.certificate_request_parent(uuid, uuid) is
  'The signed-in parent''s guardian row and name for a child whose pages they still open, else nothing. For the certificate request functions only; 20261223100000.';

create or replace function public.certificates_a_family_may_ask_for(stu uuid)
returns table (name text)
language sql stable security definer set search_path = '' as $$
  select l.name
  from public.students st
  join public.document_layouts l on l.school_id = st.school_id and l.kind = 'certificate' and l.status = 'active'
  where st.id = stu
    and not public.transfer_is_tc_title(l.name)
    and exists (select 1 from public.certificate_request_parent(st.school_id, st.id))
  order by lower(l.name), l.name;
$$;
revoke execute on function public.certificates_a_family_may_ask_for(uuid) from public, anon;
grant execute on function public.certificates_a_family_may_ask_for(uuid) to authenticated;
comment on function public.certificates_a_family_may_ask_for(uuid) is
  'The names of the school''s own certificates in use, for the child''s parent to ask for one; names alone, never the page, and never a transfer certificate, which starts from telling the school the child is leaving. Nothing for anyone else. 20261223100000.';

-- Asks for a certificate. A second press with the same key returns the same
-- request.
create or replace function public.ask_for_certificate(
  p_school uuid, p_student uuid, p_certificate text, p_purpose text, p_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_certificate text := nullif(btrim(regexp_replace(coalesce(p_certificate, ''), '\s+', ' ', 'g')), '');
  v_purpose text := nullif(btrim(regexp_replace(coalesce(p_purpose, ''), '\s+', ' ', 'g')), '');
  v_who record;
  v_id uuid;
  v_of uuid;
begin
  select t.* into v_who from public.certificate_request_parent(p_school, p_student) t;
  if not found then
    raise exception 'only the child''s parents ask the school for his certificate'
      using errcode = 'insufficient_privilege', hint = 'certificate_not_yours';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'certificate_key';
  end if;
  if v_certificate is null or char_length(v_certificate) > 100 then
    raise exception 'which certificate, in at most 100 characters'
      using errcode = 'check_violation', hint = 'certificate_name';
  end if;
  if public.transfer_is_tc_title(v_certificate) then
    raise exception 'a transfer certificate starts from telling the school the child is leaving'
      using errcode = 'check_violation', hint = 'certificate_transfer';
  end if;
  if v_purpose is null or char_length(v_purpose) > 200 then
    raise exception 'what it is for, in at most 200 characters'
      using errcode = 'check_violation', hint = 'certificate_purpose';
  end if;

  -- Two askings at once for one child wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.students stu where stu.id = p_student for no key update;
  select r.id, r.student_id into v_id, v_of from public.certificate_requests r
  where r.school_id = p_school and r.request_key = p_key;
  if found then
    if v_of <> p_student then
      raise exception 'that key belongs to another child''s request'
        using errcode = 'check_violation', hint = 'certificate_key';
    end if;
    return v_id;
  end if;
  if exists (
    select 1 from public.certificate_requests r
    where r.student_id = p_student and lower(r.certificate) = lower(v_certificate)
      and r.taken_back_at is null and r.closed_at is null
  ) then
    raise exception 'the school already has the family''s request for this certificate'
      using errcode = 'check_violation', hint = 'certificate_open';
  end if;
  if (
    select count(*) from public.certificate_requests r
    where r.student_id = p_student and r.taken_back_at is null and r.closed_at is null
  ) >= 10 then
    raise exception 'ten requests for this child already wait'
      using errcode = 'check_violation', hint = 'certificate_too_many';
  end if;

  insert into public.certificate_requests
    (school_id, student_id, certificate, purpose, asked_by_guardian_id, asked_by_name, request_key)
  values (p_school, p_student, v_certificate, v_purpose, v_who.guardian_id, v_who.name, p_key)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, null, 'certificate_request', v_id, 'certificate_request.asked',
          jsonb_build_object('student_id', p_student, 'guardian_id', v_who.guardian_id));
  return v_id;
end;
$$;
revoke execute on function public.ask_for_certificate(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.ask_for_certificate(uuid, uuid, text, text, uuid) to authenticated;
comment on function public.ask_for_certificate(uuid, uuid, text, text, uuid) is
  'A parent of the child asks the school for a certificate: which one and what it is for. One open request for the same certificate at a time, at most ten open for a child. A transfer certificate is refused (certificate_transfer): it starts from telling the school the child is leaving. A second press with the same key returns the same request; recorded in the ledger. 20261223100000.';

create or replace function public.take_back_certificate_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.certificate_requests%rowtype;
  v_guardian uuid;
begin
  -- The lock waits for the school's closing if one is under way, so a request
  -- just issued is seen as closed.
  select r.* into v_r from public.certificate_requests r where r.id = p_request for update;
  if found then
    select t.guardian_id into v_guardian from public.certificate_request_parent(v_r.school_id, v_r.student_id) t;
  end if;
  if v_guardian is null then
    raise exception 'only the child''s parents take back their request'
      using errcode = 'insufficient_privilege', hint = 'certificate_not_yours';
  end if;
  if v_r.taken_back_at is not null then
    return;
  end if;
  if v_r.closed_at is not null then
    raise exception 'the school has already answered this request'
      using errcode = 'check_violation', hint = 'certificate_closed';
  end if;
  update public.certificate_requests
     set taken_back_at = now(), taken_back_by_guardian_id = v_guardian
   where id = v_r.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_r.school_id, null, 'certificate_request', v_r.id, 'certificate_request.taken_back',
          jsonb_build_object('student_id', v_r.student_id, 'guardian_id', v_guardian));
end;
$$;
revoke execute on function public.take_back_certificate_request(uuid) from public, anon;
grant execute on function public.take_back_certificate_request(uuid) to authenticated;
comment on function public.take_back_certificate_request(uuid) is
  'Takes back a family''s request for a certificate, by either parent, while the school has not answered it. Taking back twice does nothing more. Recorded in the ledger. 20261223100000.';

-- Where the documents started for a request stand together: signing (one is out
-- for signing), waiting (one is sent to be issued, or was numbered within ten
-- minutes and its PDF is not filed yet), making, or none (never started, or
-- the last one deleted since). One on its way counts even when its maker
-- deleted the working copy or a colleague started another. Ten minutes,
-- because an issue whose PDF never came keeps its number for good and must not
-- hold the request. Called only by the functions below.
create or replace function public.certificate_request_document_state(p_document uuid, p_replaced uuid[]) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (
      select 1 from public.issued_documents i
      join public.document_signings g on g.issue_id = i.id
      where i.source_document_id = any (p_replaced || p_document) and g.completed_at is null and g.withdrawn_at is null
    ) then 'signing'
    when exists (
      select 1 from public.document_issue_requests q
      where q.document_id = any (p_replaced || p_document) and q.closed_at is null
    ) or exists (
      select 1 from public.issued_documents i
      where i.source_document_id = any (p_replaced || p_document)
        and i.pdf_file_id is null and i.issued_at > now() - interval '10 minutes'
        and not exists (select 1 from public.document_signings g where g.issue_id = i.id)
    ) then 'waiting'
    when exists (select 1 from public.workspace_documents d where d.id = p_document and d.deleted_at is null) then 'making'
    else 'none'
  end;
$$;
revoke execute on function public.certificate_request_document_state(uuid, uuid[]) from public, anon, authenticated, service_role;
comment on function public.certificate_request_document_state(uuid, uuid[]) is
  'Where the documents started for a certificate request stand, the last one and those it replaced: none, making, waiting (to be issued, or its PDF to be filed) or signing. For the certificate request functions only; 20261223100000.';

-- The copy that answers a request today: the certificate it became, or the
-- newest printed correction of it. For the family (p_family), the newest of
-- those they were shown, which is the one in the child's Documents. A printed
-- copy has at most one printed correction (20261103160000). Called only by the
-- functions below.
create or replace function public.certificate_request_copy(p_issued uuid, p_family boolean) returns uuid
language sql stable security definer set search_path = '' as $$
  with recursive copies as (
    select i.id, i.school_id, i.family_visible_from, 0 as step from public.issued_documents i where i.id = p_issued
    union all
    select n.id, n.school_id, n.family_visible_from, c.step + 1
    from copies c
    join public.issued_documents n on n.replaces_id = c.id and n.school_id = c.school_id and n.pdf_file_id is not null
  )
  select c.id from copies c
  where not p_family or c.family_visible_from <= now()
  order by c.step desc
  limit 1;
$$;
revoke execute on function public.certificate_request_copy(uuid, boolean) from public, anon, authenticated, service_role;
comment on function public.certificate_request_copy(uuid, boolean) is
  'The copy of an issued certificate that stands today, its printed corrections followed; with p_family, the newest one the family was shown, or none. For the certificate request functions only; 20261223100000.';

create or replace function public.parent_child_certificate_requests(stu uuid)
returns table (
  id uuid, certificate text, purpose text, asked_by_name text, asked_at timestamptz,
  being_made boolean, taken_back_at timestamptz, closed_at timestamptz, outcome text, reply text,
  issued_number text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.certificate, r.purpose, r.asked_by_name, r.asked_at,
         r.closed_at is null and r.taken_back_at is null
           and public.certificate_request_document_state(r.document_id, r.replaced_document_ids) <> 'none',
         r.taken_back_at, r.closed_at, r.outcome, r.reply,
         i.number
  from public.certificate_requests r
  left join public.issued_documents i on i.id = public.certificate_request_copy(r.issued_document_id, true) and i.school_id = r.school_id
  where r.student_id = stu and public.is_guardian_of(r.school_id, stu)
  order by r.asked_at desc, r.id;
$$;
revoke execute on function public.parent_child_certificate_requests(uuid) from public, anon;
grant execute on function public.parent_child_certificate_requests(uuid) to authenticated;
comment on function public.parent_child_certificate_requests(uuid) is
  'A parent''s read of the certificates their family asked for this child, newest first: whether the office has started it, and how it ended. issued_number is that of the newest copy the family was shown, a correction included, and empty until then. Nothing for anyone else. 20261223100000.';

-- ─── the office ─────────────────────────────────────────────────────────────

create or replace function public.certificate_requests_for_office(p_school uuid, p_student uuid default null)
returns table (
  id uuid, student_id uuid, child_name text, certificate text, purpose text, asked_by_name text, asked_at timestamptz,
  document_id uuid, document_state text, document_opens boolean, made_by_name text, made_at timestamptz,
  taken_back_at timestamptz, closed_at timestamptz, closed_by_name text, outcome text, reply text, issued_document_id uuid
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.student_id, st.full_name, r.certificate, r.purpose, r.asked_by_name, r.asked_at,
         r.document_id, public.certificate_request_document_state(r.document_id, r.replaced_document_ids),
         r.document_id is not null and public.document_access(r.document_id) is not null,
         m.full_name, r.made_at, r.taken_back_at, r.closed_at, c.full_name, r.outcome, r.reply,
         public.certificate_request_copy(r.issued_document_id, false)
  from public.certificate_requests r
  join public.students st on st.id = r.student_id and st.school_id = r.school_id
  left join public.staff m on m.id = r.made_by_staff_id and m.school_id = r.school_id
  left join public.staff c on c.id = r.closed_by_staff_id and c.school_id = r.school_id
  where r.school_id = p_school
    and st.archived_at is null
    and r.student_id in (select public.children_in_scope('pupils.admit'))
    and case when p_student is null then r.closed_at is null and r.taken_back_at is null else r.student_id = p_student end
  order by r.asked_at, r.id;
$$;
revoke execute on function public.certificate_requests_for_office(uuid, uuid) from public, anon;
grant execute on function public.certificate_requests_for_office(uuid, uuid) to authenticated;
comment on function public.certificate_requests_for_office(uuid, uuid) is
  'The office''s read of the certificates families asked for: the school''s open ones, or every one of one child, the oldest first, with where the document started for each stands and the copy that stands of an issued one, its corrections followed. A child whose admission was entered in error is left out. For whoever admits children (pupils.admit: the office, and the admin), of the children they hold it for; nothing for anyone else. 20261223100000.';

-- The request, for the office to act on: locked, open, and of a child the
-- signed-in person admits children for. Called only by the functions below.
create or replace function public.certificate_request_for_change(p_request uuid) returns public.certificate_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.certificate_requests%rowtype;
begin
  select r.* into v_r from public.certificate_requests r where r.id = p_request for update;
  if v_r.id is null or v_r.student_id not in (select public.children_in_scope('pupils.admit')) then
    raise exception 'only the office answers a family''s request for a certificate'
      using errcode = 'insufficient_privilege', hint = 'certificate_not_office';
  end if;
  -- A child whose admission was entered in error is hidden from the whole
  -- school (enter_admission_in_error()), and so are their requests.
  if v_r.closed_at is not null or v_r.taken_back_at is not null
     or exists (select 1 from public.students st where st.id = v_r.student_id and st.archived_at is not null) then
    raise exception 'this request is no longer open'
      using errcode = 'check_violation', hint = 'certificate_closed';
  end if;
  return v_r;
end;
$$;
revoke execute on function public.certificate_request_for_change(uuid) from public, anon, authenticated, service_role;
comment on function public.certificate_request_for_change(uuid) is
  'A certificate request, locked for the office to act on, or a refusal: not someone who admits children for this child (certificate_not_office), or no longer open, a child entered in error included (certificate_closed). For the certificate request functions only; 20261223100000.';

-- Starts the document for a request in the maker's own Workspace, in one step
-- with remembering it, so a half-done press leaves neither. p_layout empty is
-- a page the office writes itself, for a school without that certificate in
-- Rahat. p_instead_of is the document the maker's screen showed (empty for
-- none): a colleague who started one meanwhile is never overtaken unseen.
create or replace function public.make_requested_certificate(
  p_request uuid, p_layout uuid, p_title text, p_body jsonb, p_instead_of uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.certificate_requests%rowtype := public.certificate_request_for_change(p_request);
  v_state text := public.certificate_request_document_state(v_r.document_id, v_r.replaced_document_ids);
  v_me uuid := public.my_staff_id(v_r.school_id);
  v_document uuid;
begin
  if v_state in ('waiting', 'signing') then
    raise exception 'the certificate made for this request is already on its way to be issued'
      using errcode = 'check_violation', hint = 'certificate_on_its_way';
  end if;
  if v_state = 'making' and v_r.document_id is distinct from p_instead_of then
    raise exception 'a colleague has already started this certificate'
      using errcode = 'check_violation', hint = 'certificate_started';
  end if;
  if p_layout is null then
    v_document := public.create_document(v_r.school_id, 'document', p_title, p_body, null, false);
    update public.workspace_documents d set student_id = v_r.student_id where d.id = v_document;
  else
    v_document := public.create_document_from_layout(v_r.school_id, p_layout, v_r.student_id, p_title, p_body);
  end if;
  update public.certificate_requests
     set document_id = v_document,
         replaced_document_ids = array_remove(v_r.replaced_document_ids || v_r.document_id, null),
         made_by_staff_id = v_me, made_at = now()
   where id = v_r.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_r.school_id, v_me, 'certificate_request', v_r.id, 'certificate_request.started',
          jsonb_build_object('student_id', v_r.student_id, 'document_id', v_document));
  return v_document;
end;
$$;
revoke execute on function public.make_requested_certificate(uuid, uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.make_requested_certificate(uuid, uuid, text, jsonb, uuid) to authenticated;
comment on function public.make_requested_certificate(uuid, uuid, text, jsonb, uuid) is
  'The office starts the document for a family''s request, in the maker''s own Workspace and for that child, from one of the school''s documents in use or an own page (p_layout empty), and the request remembers it. Refused while one is on its way to be issued (certificate_on_its_way), or when a colleague started one the maker had not seen (certificate_started). Returns the document''s id. 20261223100000.';

comment on column public.workspace_documents.student_id is
  'The child this document was made for from one of the school''s documents, set once by create_document_from_layout(), or for a family''s request by make_requested_certificate(); Issue files it on this child''s record. Empty when it names no child.';

create or replace function public.answer_certificate_request(p_request uuid, p_outcome text, p_reply text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.certificate_requests%rowtype := public.certificate_request_for_change(p_request);
  -- Line breaks and tabs at either end go too: a reason of blank lines is none.
  v_reply text := nullif(regexp_replace(coalesce(p_reply, ''), '^\s+|\s+$', '', 'g'), '');
  v_me uuid := public.my_staff_id(v_r.school_id);
begin
  if p_outcome is null or p_outcome not in ('given', 'declined') then
    raise exception 'the office closes a request as given on paper or declined; issuing closes it by itself'
      using errcode = 'check_violation', hint = 'certificate_outcome';
  end if;
  if (p_outcome = 'declined') <> (v_reply is not null) or char_length(v_reply) > 500 then
    raise exception 'declining says why, in at most 500 characters; a certificate given on paper needs no words'
      using errcode = 'check_violation', hint = 'certificate_reply';
  end if;
  if public.certificate_request_document_state(v_r.document_id, v_r.replaced_document_ids) in ('waiting', 'signing') then
    raise exception 'the certificate made for this request is already on its way to be issued'
      using errcode = 'check_violation', hint = 'certificate_on_its_way';
  end if;
  update public.certificate_requests
     set closed_at = now(), closed_by_staff_id = v_me, outcome = p_outcome, reply = v_reply
   where id = v_r.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_r.school_id, v_me, 'certificate_request', v_r.id, 'certificate_request.' || p_outcome,
          jsonb_build_object('student_id', v_r.student_id));
end;
$$;
revoke execute on function public.answer_certificate_request(uuid, text, text) from public, anon;
grant execute on function public.answer_certificate_request(uuid, text, text) to authenticated;
comment on function public.answer_certificate_request(uuid, text, text) is
  'The office closes a family''s request it did not issue through Rahat: given (on paper) or declined, with the reason the family reads. Refused while the certificate made for it is on its way to be issued. Recorded in the ledger. 20261223100000.';

-- ─── issued: the request closes once the PDF is filed ───────────────────────

create or replace function public.certificate_request_settles() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_by uuid;
  v_id uuid;
begin
  select st.id into v_by from public.staff st where st.user_id = new.issued_by and st.school_id = new.school_id;
  update public.certificate_requests r
     set closed_at = now(), closed_by_staff_id = v_by, outcome = 'issued', issued_document_id = new.id
   where new.source_document_id = any (r.replaced_document_ids || r.document_id) and r.school_id = new.school_id and r.student_id = new.student_id
     and r.closed_at is null and r.taken_back_at is null
  returning r.id into v_id;
  if v_id is not null then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (new.school_id, v_by, 'certificate_request', v_id, 'certificate_request.issued',
            jsonb_build_object('student_id', new.student_id, 'issued_document_id', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function public.certificate_request_settles() from public, anon, authenticated, service_role;
comment on function public.certificate_request_settles() is
  'Closes a family''s certificate request as issued once a document made for it, a replaced one included, is issued and its PDF filed (finish_issue(), a signed one included). 20261223100000.';
create trigger certificate_request_settles
  after update of pdf_file_id on public.issued_documents
  for each row
  when (old.pdf_file_id is null and new.pdf_file_id is not null
        and new.source_document_id is not null and new.student_id is not null)
  execute function public.certificate_request_settles();

reset lock_timeout;
