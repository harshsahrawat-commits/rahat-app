-- The relieving letter, Rahat's first document about a member of staff (the
-- leaving plan, L11: docs/leaving-plan.md, Part 9 and check 8; Harsh's answer
-- 9a of 29 November 2026).
--
-- Until now every issued document was about a child or about nobody, and one
-- about nobody was read by every member of staff. Now, with Mr Khan's last day
-- on Monday 16 November 2026:
--   * Once his last day is saved, the admin makes his relieving letter from
--     his page in School set-up (create_staff_letter()): a Rahat document in
--     her own Workspace, remembered as about him (workspace_documents.staff_id).
--   * Only the admin issues it, as a letter (start_issue() carries him over to
--     issued_documents.staff_id), usually sent for the principal's signature
--     first; a correction stays about him.
--   * The issued letter is read by the admin, its issuer, and Mr Khan himself
--     once printed: while he works at the school and in his last days
--     (my_leaving_days(), 20261202230000), Tuesday 17 and Wednesday 18
--     November. No other member of staff reads it, and from Thursday 19
--     November neither does he (it reaches him by email instead: L13).
--   * It is never carried by a notice (issued, or as a template), and never
--     "sent to be issued" to whoever issues the school's documents.
--   * If the admin who was writing it leaves, she no longer views it in her
--     own last days, and it does not pass to whoever receives her files.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: the two columns are new and empty, so
-- every existing issued document keeps exactly the readers it had; the
-- deployed app never calls create_staff_letter(), and start_issue() keeps its
-- arguments and answers for every document not about a member of staff.
--
-- Reverse: supabase/reverse/20261203090000_relieving_letter.sql.

set lock_timeout = '10s';

-- ─── §1 who a document is about ─────────────────────────────────────────────

alter table public.workspace_documents
  add column staff_id uuid,
  add constraint workspace_documents_staff_fkey foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete set null (staff_id),
  add constraint workspace_documents_one_person_check check (staff_id is null or student_id is null);
comment on column public.workspace_documents.staff_id is
  'The member of staff this document is about (a relieving letter), set once by create_staff_letter(); Issue files it as about them. Empty for every other document.';
create index workspace_documents_staff_idx on public.workspace_documents (staff_id) where staff_id is not null;

alter table public.issued_documents
  add column staff_id uuid,
  add constraint issued_documents_staff_fkey foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete restrict,
  add constraint issued_documents_staff_check check (staff_id is null or (student_id is null and kind = 'letter'));
comment on column public.issued_documents.staff_id is
  'The member of staff a letter is about (a relieving letter), carried over by start_issue() from the Workspace document. Read by the admin, its issuer and that person; empty for a document about a child or the school.';
create index issued_documents_staff_idx on public.issued_documents (staff_id) where staff_id is not null;

-- ─── §2 making the letter ───────────────────────────────────────────────────

-- The admin's "Make the relieving letter" on a leaver's page in School set-up:
-- a Rahat document in the admin's own Workspace, its words filled on the
-- server from the person's record (app/actions/relieving-letter.ts), and
-- remembered as about that member of staff of the school, whose last day is
-- saved. Returns its id.
create or replace function public.create_staff_letter(
  p_school_id uuid, p_staff uuid, p_title text, p_body jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.documents_staff_check(p_school_id);
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin makes a letter about a member of staff'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if p_staff is null or not exists (
    select 1 from public.staff st where st.id = p_staff and st.school_id = p_school_id and st.left_on is not null
  ) then
    raise exception 'a relieving letter is for a member of this school''s staff whose last day is saved'
      using errcode = 'check_violation', hint = 'documents_staff_letter';
  end if;
  v_id := public.create_document(p_school_id, 'document', p_title, p_body, null, false);
  update public.workspace_documents d set staff_id = p_staff where d.id = v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_staff_letter(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.create_staff_letter(uuid, uuid, text, jsonb) to authenticated;
comment on function public.create_staff_letter(uuid, uuid, text, jsonb) is
  'The admin''s "Make the relieving letter": a Rahat document in the admin''s own Workspace, about a member of the school''s staff whose last day is saved (workspace_documents.staff_id). Returns its id. The leaving plan, L11.';

-- ─── §3 issuing it ──────────────────────────────────────────────────────────

-- 20261103180000's, and a document about a member of staff: its person is
-- carried over from the Workspace document it is issued from, only the admin
-- issues it, it is a letter about nobody else, and a correction replaces a
-- letter about the same person.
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

-- A letter about a member of staff is issued by the admin from the Workspace,
-- never sent to whoever issues the school's documents, who may not read it.
create or replace function public.document_issue_requests_not_staff() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.workspace_documents d where d.id = new.document_id and d.staff_id is not null) then
    raise exception 'a letter about a member of staff is issued by the admin, not sent to be issued'
      using errcode = 'check_violation', hint = 'documents_staff_letter';
  end if;
  return new;
end;
$$;
revoke execute on function public.document_issue_requests_not_staff() from public, anon, authenticated, service_role;
create trigger document_issue_requests_not_staff before insert on public.document_issue_requests
  for each row execute function public.document_issue_requests_not_staff();

-- A letter about a member of staff is never carried by a notice: neither
-- issued, for families, nor as a template copied into each colleague's
-- Workspace.
create or replace function public.notice_attachments_not_staff() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.issue_id is not null
      and exists (select 1 from public.issued_documents i where i.id = new.issue_id and i.staff_id is not null))
     or (new.template_document_id is not null
         and exists (select 1 from public.workspace_documents d where d.id = new.template_document_id and d.staff_id is not null)) then
    raise exception 'a letter about a member of staff is never attached to a notice'
      using errcode = 'check_violation', hint = 'documents_staff_letter';
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_attachments_not_staff() from public, anon, authenticated, service_role;
create trigger notice_attachments_not_staff before insert or update of issue_id, template_document_id on public.notice_attachments
  for each row execute function public.notice_attachments_not_staff();

-- ─── §4 who reads it ────────────────────────────────────────────────────────

-- 20261101200000's, and a document about a member of staff: no longer read by
-- every member of staff, but by the admin, its issuer and, once printed, the
-- person it is about, while at the school and in their last days.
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

-- 20261202230000's, and in his last days a leaver also reads the PDF of a
-- printed letter about him (issued_document_readable() above).
create or replace function public.file_readable(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.files f
     where f.id = p_file and f.erasing_since is null
       and (
         (public.is_school_staff(f.school_id) and (
           f.uploaded_by = (select auth.uid())
           or exists (select 1 from public.workspace_documents d
                       where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.document_layouts l
                       where l.example_file_id = f.id and public.is_admin(l.school_id))
           or exists (select 1 from public.document_settings ds where ds.logo_file_id = f.id)
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and public.issued_document_readable(i.id))
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null)
           or exists (select 1 from public.deck_pictures p
                        join public.document_settings ds on ds.slides_template_id = p.document_id
                       where p.file_id = f.id)
         ))
         or (exists (select 1 from public.my_leaving_days() l where l.school_id = f.school_id) and (
           exists (select 1 from public.workspace_documents d
                    where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null
                         and p.added_at < (select min(l.last_day + 1)::timestamp at time zone 'Asia/Kolkata'
                                             from public.my_leaving_days() l where l.school_id = f.school_id))
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and i.staff_id is not null and public.issued_document_readable(i.id))
         ))
       )
  );
$$;
comment on function public.file_readable(uuid) is
  'Whether the signed-in person may read a file. A member of staff: their own upload, an upload or original in a document they may open, an example card (the admin), the school''s logo, the PDF of an issued document they may read, a picture of a presentation they may open, or a picture of the school''s slide template. In their last days after leaving: the upload of a document of theirs they may view, a picture added to it by the end of their last day, and the PDF of a printed letter about them (their relieving letter), nothing else. Parents read their child''s PDFs through parent_child_documents().';

-- ─── §5 a letter about a colleague, when its writer leaves ─────────────────

-- 20261202230000's, and in her own last days a leaver no longer views a letter
-- she was writing about a colleague, as she no longer views one made for a
-- child.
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

-- 20261201140000's, and a letter about a colleague (a relieving letter the
-- admin was writing when she left) does not pass to whoever receives her
-- files: it stays with her account, which opens nothing after her last day,
-- and the admin after her makes a new one.
create or replace function public.documents_pass_on_leavers(p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v record;
  v_to uuid;
  v_docs uuid[];
  v_done integer := 0;
begin
  for v in
    select st.id, st.school_id, st.user_id
      from public.staff st
     where st.left_on < v_today and st.user_id is not null
       -- Someone whose files have nobody to go to waits, without holding up the rest.
       and public.leaver_files_receiver(st.school_id, st.id) is distinct from st.user_id
       and public.leaver_files_receiver(st.school_id, st.id) is not null
       and exists (select 1 from public.workspace_documents d
                    where d.school_id = st.school_id and d.owner_id = st.user_id and d.staff_id is null)
       and not exists (select 1 from public.leaver_files lf where lf.school_id = st.school_id and lf.staff_id = st.id and lf.passed_at is not null)
     order by st.left_on, st.id
     limit greatest(coalesce(p_limit, 0), 0)
     -- Her Save of a later last day at this moment is waited for.
     for no key update of st
  loop
    v_to := public.leaver_files_receiver(v.school_id, v.id);
    if v_to is null or v_to = v.user_id then
      continue;
    end if;
    with moved as (
      update public.workspace_documents d set owner_id = v_to, locked_by = null, locked_until = null
       where d.school_id = v.school_id and d.owner_id = v.user_id
         -- A letter she was writing about a colleague stays with her account,
         -- which opens nothing once her last day has passed (20261203090000).
         and d.staff_id is null
      returning d.id
    )
    select coalesce(array_agg(moved.id order by moved.id), '{}') into v_docs from moved;
    -- The receiver's own shares on them stay, so a later last day that gives
    -- the files back leaves the receiver what they could open before.
    insert into public.leaver_files (school_id, staff_id, passed_to, passed_at, passed_documents)
    values (v.school_id, v.id, v_to, now(), v_docs)
    on conflict (school_id, staff_id) do update
      set passed_to = excluded.passed_to, passed_at = excluded.passed_at, passed_documents = excluded.passed_documents;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v.school_id, null, 'staff', v.id, 'staff.files_passed', jsonb_build_object('documents', cardinality(v_docs)));
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
comment on function public.documents_pass_on_leavers(integer) is
  'For Rahat''s clock: the working files of each member of staff whose last day has passed (at most p_limit people a call) move to leaver_files_receiver(), once, kept in leaver_files; a letter about a colleague stays behind. Returns how many people''s files moved. The service role only. L7a, #1108; 20261203090000.';

reset lock_timeout;
