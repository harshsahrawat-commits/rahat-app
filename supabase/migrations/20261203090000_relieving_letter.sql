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
--     own last days, and it does not pass to whoever receives her files, by
--     the clock or by the admin's hand-over, nor counts among the files her
--     leaving list says pass on.
--   * The principal who signs it reads it through its signing only while she
--     is asked to sign; once it is issued it is the admin's and Mr Khan's.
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

-- ─── §6 a letter about a colleague: the admin's hand-over, the leaving list, its signers ─

-- 20261101200000's: the admin's hand-over of a leaver's documents leaves a
-- letter about a colleague with the account that wrote it, as the clock does
-- (§5).
create or replace function public.hand_over_documents(p_school_id uuid, p_from_user uuid, p_to_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin hands documents over'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if exists (select 1 from public.staff st where st.user_id = p_from_user and st.school_id = p_school_id
              and (st.left_on is null or st.left_on >= v_today))
     or not exists (select 1 from public.staff st where st.user_id = p_to_user and st.school_id = p_school_id
                     and (st.left_on is null or st.left_on >= v_today)) then
    raise exception 'documents pass from someone who has left to someone on the staff today'
      using errcode = 'check_violation', hint = 'documents_share';
  end if;
  update public.workspace_documents d set owner_id = p_to_user, locked_by = null, locked_until = null
   where d.school_id = p_school_id and d.owner_id = p_from_user
     -- A letter about a colleague stays with the account that wrote it (§5).
     and d.staff_id is null;
  get diagnostics v_count = row_count;
  delete from public.document_shares sh
   where sh.school_id = p_school_id and sh.user_id = p_to_user
     and sh.document_id in (select d.id from public.workspace_documents d where d.owner_id = p_to_user);
  return v_count;
end;
$$;
revoke execute on function public.hand_over_documents(uuid, uuid, uuid) from public, anon;
grant execute on function public.hand_over_documents(uuid, uuid, uuid) to authenticated;
comment on function public.hand_over_documents(uuid, uuid, uuid) is
  'The admin hands every document of someone who has left to a member of current staff (decision 19), but a letter about a member of staff (a relieving letter), which stays with the account that wrote it. Returns how many moved.';

-- 20261202160000's: her leaving list counts only the working files that pass
-- on, never a letter about a colleague, which stays with her account (§5).
create or replace function public.staff_leaving_stands(p_school uuid, p_staff uuid, p_day date)
returns table (
  item text, ref uuid, on_day date, until_day date, title text,
  person_id uuid, group_id uuid, period_id uuid, dept_id uuid, takers uuid[]
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_saved date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_after date;
  v_next date;
  v_office uuid;
  v_user uuid;
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin reads what stands on a member of staff'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_admin';
  end if;
  -- The day being typed, or else the one saved.
  select coalesce(p_day, st.left_on), st.left_on, st.user_id into v_left, v_saved, v_user
    from public.staff st where st.id = p_staff and st.school_id = p_school;
  if v_left is null then
    return;
  end if;
  v_after := greatest(v_left + 1, v_today);
  v_next := v_left + 1;
  select d.id into v_office from public.departments d where d.school_id = p_school and d.built_in_key = 'office';

  return query
  select 'substitution'::text, s.id, s.on_date, null::date, null::text,
         null::uuid, l.teaching_group_id, l.period_id, null::uuid,
         coalesce((
           select array_agg(distinct a.who order by a.who)
             from public.teaching_group_sections gs
            cross join lateral public.cover_arrangers_on(p_school, gs.section_id, s.on_date, p_staff) as a(who)
            where gs.teaching_group_id = l.teaching_group_id and gs.school_id = p_school
         ), '{}'::uuid[])
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
   where s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null and s.on_date >= v_after
   order by s.on_date, l.period_id;

  return query
  select 'meeting'::text, m.id, nd.day, m.until_on, m.title,
         null::uuid, null::uuid, null::uuid, null::uuid, '{}'::uuid[]
    from public.meetings m
    cross join lateral (
      select min(g.day)::date as day
        from generate_series(greatest(v_after, m.starts_on), coalesce(m.until_on, m.starts_on), interval '1 day') as g(day)
       where public.meeting_falls_on(m.starts_on, m.weekdays, m.until_on, g.day::date)
         and not exists (
           select 1 from public.meeting_days_off o where o.meeting_id = m.id and o.on_date = g.day::date
         )
    ) nd
   where m.school_id = p_school and m.organiser_staff_id = p_staff and m.cancelled_at is null
     and coalesce(m.until_on, m.starts_on) >= v_after and nd.day is not null
   order by nd.day, m.title;

  if p_day is not null or v_left >= v_today then
    return query
    select 'leave'::text, l.id, l.starts_on, l.ends_on, null::text,
           l.staff_id, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array_agg(a.who order by a.who)
               from public.leave_approvers_without(p_school, l.staff_id, v_after, p_staff) as a(who)
           ), '{}'::uuid[])
      from public.staff_leaves l
     where l.school_id = p_school and l.state = 'applied' and l.staff_id <> p_staff
       and p_staff in (select public.leave_approvers(p_school, l.staff_id, v_today))
     order by l.starts_on, l.id;
  end if;

  return query
  select 'request'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid,
         case when nh.who is null then v_office end,
         case when nh.who is null then '{}'::uuid[] else array[nh.who] end
    from public.request_recipients rr
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
    left join lateral (
      -- The post's holder the day after, as requests_upkeep() finds them.
      select x.staff_id as who from (
        select ra.staff_id, ra.valid_from
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where rr.via = 'class_teacher' and ra.school_id = p_school and ra.section_id = rr.via_section_id
           and ra.code = 'class_teacher'
           and ra.valid_from <= v_after and (ra.valid_to is null or ra.valid_to >= v_after)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_after)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ra.staff_id <> p_staff and ra.staff_id is distinct from r.asker_staff_id
        union all
        select ta.staff_id, ta.valid_from
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
         where rr.via = 'subject_teacher' and ta.school_id = p_school and ta.teaching_group_id = rr.via_teaching_group_id
           and ta.valid_from <= v_after and (ta.valid_to is null or ta.valid_to >= v_after)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_after)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id <> p_staff and ta.staff_id is distinct from r.asker_staff_id
      ) x
      order by x.valid_from desc
      limit 1
    ) nh on true
   where rr.school_id = p_school and rr.current and rr.kind = 'staff' and rr.staff_id = p_staff and r.state = 'open'
   order by r.sent_at, r.id;

  return query
  select 'handling'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid, rr.department_id, '{}'::uuid[]
    from public.request_recipients rr
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
   where rr.school_id = p_school and rr.current and rr.kind in ('office', 'department')
     and rr.claimed_by = p_staff and r.state = 'open'
   order by r.sent_at, r.id;

  if p_day is not null or v_left >= v_today then
    return query
    select 'job'::text, j.job_id, null::date, null::date, dj.name,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(distinct m2.staff_id order by m2.staff_id)
               from public.department_member_jobs j2
               join public.department_members m2 on m2.id = j2.member_id and m2.school_id = j2.school_id
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where j2.job_id = j.job_id and j2.school_id = p_school and m2.staff_id <> p_staff
                and m2.valid_from <= v_after and (m2.valid_to is null or m2.valid_to >= v_after)
                and (st2.joined_on is null or st2.joined_on <= v_after)
                and (st2.left_on is null or st2.left_on >= v_after)
           ), '{}'::uuid[])
      from public.department_members m
      join public.department_member_jobs j on j.member_id = m.id and j.school_id = m.school_id
      join public.department_jobs dj on dj.id = j.job_id and dj.school_id = j.school_id and dj.retired_at is null
     where m.school_id = p_school and m.staff_id = p_staff
       and m.valid_from <= v_left and (m.valid_to is null or m.valid_to >= v_left)
     order by m.department_id, dj.name;

    return query
    select 'head'::text, m.id, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(m2.staff_id order by m2.staff_id)
               from public.department_members m2
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where m2.department_id = m.department_id and m2.school_id = p_school and m2.staff_id <> p_staff
                and m2.is_head and m2.head_from <= v_after
                and least(coalesce(m2.head_to, 'infinity'::date), coalesce(m2.valid_to, 'infinity'::date)) >= v_after
                and (st2.left_on is null or st2.left_on >= v_after)
           ), '{}'::uuid[])
      from public.department_members m
     where m.school_id = p_school and m.staff_id = p_staff and m.is_head
       and m.head_from <= v_left
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_left
     order by m.department_id;
  end if;

  -- Her classes after the day: one handed over with Apply on the plan for
  -- her notice period goes to its colleague (person_id); one not handed over
  -- stays hers and needs a substitute each time it runs, arranged by whoever
  -- arranges substitutions for its Sections (L6b).
  return query
  select 'lesson'::text, g.teaching_group_id, hand.from_on, null::date, null::text,
         hand.staff_id, g.teaching_group_id, null::uuid, null::uuid,
         case when hand.staff_id is not null then '{}'::uuid[] else coalesce((
           select array_agg(distinct a.who order by a.who)
             from public.teaching_group_sections gs
            cross join lateral public.cover_arrangers_on(p_school, gs.section_id, v_after, p_staff) as a(who)
            where gs.teaching_group_id = g.teaching_group_id and gs.school_id = p_school
         ), '{}'::uuid[]) end
    from (
      -- A lesson runs until its own end, else its session's, and not on or
      -- after its group's closing day (notice_plan_apply(), the recheck).
      select l.teaching_group_id
        from public.lessons l
        join public.academic_sessions ses on ses.id = l.session_id and ses.school_id = l.school_id
        join public.teaching_groups tg on tg.id = l.teaching_group_id and tg.school_id = l.school_id
       where l.school_id = p_school and l.staff_id = p_staff and coalesce(l.valid_to, ses.ends_on) >= v_after
         and (tg.closed_on is null or tg.closed_on > v_after)
      union
      -- A class handed over with Apply, while its group still runs after the day.
      select c.teaching_group_id
        from public.notice_plan_changes c
        join public.teaching_groups tg on tg.id = c.teaching_group_id and tg.school_id = c.school_id
        join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
       where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'group' and c.last_change <> 'given_back'
         and ses.ends_on >= v_after and (tg.closed_on is null or tg.closed_on > v_after)
    ) g
    left join lateral (
      -- A hand-over not yet begun moves with a day typed in place of a saved
      -- one, as notice_plan_follows_last_day() moves it once that day is
      -- saved; otherwise it keeps its own day: with no saved day (saving a
      -- first day moves nothing) or one Rahat kept (refused again on save).
      select c.staff_id, hd.d as from_on
        from public.notice_plan_changes c
        join public.staff hs on hs.id = c.staff_id and hs.school_id = c.school_id
        cross join lateral (
          select case when c.from_on > v_today and c.last_change <> 'kept'
                           and p_day is not null and v_saved is not null and p_day <> v_saved
                      then greatest(v_next, v_today + 1, coalesce(hs.joined_on, v_next))
                      else c.from_on end as d
        ) hd
       where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'group'
         and c.teaching_group_id = g.teaching_group_id and c.last_change <> 'given_back'
         -- Only a colleague still here then (the day shown, or the day after
         -- hers if later): one whose own last day comes first takes nothing.
         and (hs.left_on is null or hs.left_on >= greatest(hd.d, v_after))
       order by c.applied_at desc, c.id
       limit 1
    ) hand on true
   order by g.teaching_group_id;

  if p_day is not null or v_left >= v_today then
    -- Her Class teacher posts, each with who holds it the day after: the
    -- colleague Apply gave it to, else whoever is already set to start then.
    -- With nobody, the admin's Waiting for you says so after the day.
    return query
    select 'class_teacher'::text, ra.section_id, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce(
             (select array[c.staff_id] from public.notice_plan_changes c
                join public.staff cs on cs.id = c.staff_id and cs.school_id = c.school_id
                -- The day the post reaches the colleague, moved with a typed
                -- day as for her classes above.
                cross join lateral (
                  select case when c.from_on > v_today and c.last_change <> 'kept'
                                   and p_day is not null and v_saved is not null and p_day <> v_saved
                              then greatest(v_next, v_today + 1, coalesce(cs.joined_on, v_next))
                              else c.from_on end as d
                ) hd
               where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher'
                 and c.section_id = ra.section_id and c.last_change <> 'given_back'
                 and (cs.left_on is null or cs.left_on >= greatest(hd.d, v_after))
                 -- and still holds the post Apply gave them then: one the
                 -- admin has since given to someone else is not named.
                 and (c.post_id is null or exists (
                   select 1 from public.responsibility_assignments pa
                    where pa.id = c.post_id and pa.school_id = c.school_id and pa.staff_id = c.staff_id
                      and (pa.valid_to is null or pa.valid_to >= greatest(hd.d, v_after))))
               order by c.applied_at desc, c.id limit 1),
             (select array[nx.staff_id] from public.responsibility_assignments nx
                join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
               where nx.school_id = p_school and nx.section_id = ra.section_id and nx.code = 'class_teacher'
                 and nx.staff_id <> p_staff and nx.valid_from <= v_after and (nx.valid_to is null or nx.valid_to >= v_after)
                 and (st.left_on is null or st.left_on >= v_after)
               order by nx.valid_from desc, nx.id limit 1),
             '{}'::uuid[])
      from public.responsibility_assignments ra
     where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'class_teacher'
       and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
     order by ra.section_id;
  end if;

  if v_user is not null then
    -- Signatures still waiting on her, each with who signs in her place the
    -- day after (signing_place_next_holder()).
    return query
    select 'signature'::text, g.id, null::date, null::date, i.title,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array[st.id] from public.staff st
              where st.school_id = p_school and st.user_id = public.signing_place_next_holder(ds.id, v_left, v_after)
                and st.id <> p_staff
           ), '{}'::uuid[])
      from public.document_signers ds
      join public.document_signings g on g.id = ds.signing_id and g.school_id = ds.school_id
      join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
     where ds.school_id = p_school and ds.user_id = v_user
       and g.withdrawn_at is null and g.completed_at is null
       and not exists (select 1 from public.document_signatures sg where sg.signer_id = ds.id)
     order by g.sent_at, ds.position;

    -- Her working files, each with whom it passes to the day after
    -- (leaver_files_receiver_on()), her posts judged against the day being
    -- typed, as her Class teacher posts above are (#1153).
    return query
    -- Counted only: the admin never reads a colleague's working files' names.
  select 'files'::text, null::uuid, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array[st.id] from public.staff st
              where st.school_id = p_school and st.user_id = public.leaver_files_receiver_on(p_school, p_staff, v_after, v_left)
                and st.id <> p_staff
           ), '{}'::uuid[])
      from public.workspace_documents d
     -- Every one she owns, those in her Deleted list too, as documents_pass_on_leavers() moves them,
     -- but a letter about a colleague, which stays with her account (§5).
     where d.school_id = p_school and d.owner_id = v_user and d.staff_id is null
     order by d.created_at, d.id;
  end if;

  -- Her notices still collecting answers after the day, each with who holds
  -- it then besides the admin (notice_next_holders()).
  return query
  select 'notice'::text, nt.id, nt.due_on, null::date, nt.title,
         null::uuid, null::uuid, null::uuid, null::uuid,
         public.notice_next_holders(nt.id, v_after)
    from public.notices nt
   where nt.school_id = p_school
     and (nt.sender_staff_id = p_staff or (nt.sender_staff_id is null and v_user is not null and nt.sender_user_id = v_user))
     and nt.withdrawn_at is null and nt.due_on is not null and nt.due_on >= v_after
   order by nt.due_on, nt.id;
end;
$$;
revoke execute on function public.staff_leaving_stands(uuid, uuid, date) from public, anon;
grant execute on function public.staff_leaving_stands(uuid, uuid, date) to authenticated;
comment on function public.staff_leaving_stands(uuid, uuid, date) is
  'For the school''s admin: what stands on a member of staff after a last day, the day given (the one being typed, before Save) or else the saved one: substitutions, meetings they organise, leave waiting on them, requests to them or they are handling, department jobs and headships (C3), and their classes (handed over or not), Class teacher posts, signatures waiting on them, notices still collecting answers and working files (L7b), each with who takes it on.';

-- 20261201140000's: the principal who signs a relieving letter reads it
-- through its signing only while she is asked to; once it is issued it is
-- the admin's and the person's it is about (§4).
create or replace function public.signing_reaches_me(p_signing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.document_signings g
     where g.id = p_signing and public.is_school_staff(g.school_id)
       and (g.sent_by = (select auth.uid())
            -- A signer of a letter about a member of staff (a relieving letter)
            -- reaches it only while its signing is open: once it is issued it is
            -- the admin's and that person's alone (20261203090000).
            or ((g.completed_at is null and g.withdrawn_at is null
                 or not exists (select 1 from public.issued_documents i where i.id = g.issue_id and i.staff_id is not null))
                and (exists (select 1 from public.document_signers x
                              where x.signing_id = g.id and x.user_id = (select auth.uid()))
                     -- A place someone signed in a leaver's stead stays readable to them.
                     or exists (select 1 from public.document_signatures d
                                 join public.document_signers x on x.id = d.signer_id
                                 where x.signing_id = g.id and d.user_id = (select auth.uid()))))
            -- Whoever holds a leaver's place reaches the signing only while that
            -- place still waits to be signed on an open signing, never what she
            -- signed herself or a signing that is over (L7a).
            or (g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
                and exists (select 1 from public.document_signers x
                             where x.signing_id = g.id
                               and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
                               and public.signing_place_holder(x.id) = (select auth.uid())))
            or public.issued_document_readable(g.issue_id))
  );
$$;
revoke execute on function public.signing_reaches_me(uuid) from public, anon;
grant execute on function public.signing_reaches_me(uuid) to authenticated;
comment on function public.signing_reaches_me(uuid) is
  'Whether the signed-in member of staff may read a signing: its sender, a signer, whoever signed a place on it, whoever holds a leaver''s place still to sign on an open signing (signing_place_holder()), or whoever may read its issue (issued_document_readable()), while current staff of the school. A signer of a letter about a member of staff reaches it only while its signing is open.';

reset lock_timeout;
