-- The school transfer package, underneath (L8 of docs/leaving-plan.md, Part 7
-- and check 6). When a family gives notice, or the office records a child's
-- leaving, Rahat starts the child's package: the signed transfer certificate,
-- every report card, a progress record for this session up to the last day, a
-- character certificate where the school has one, and a cover page. The
-- office sees how many of those that apply are ready; the family gets them in
-- Documents; on the last day the office is reminded to release the child in
-- UDISE+.
--
-- WHAT THIS ADDS.
-- - Two kinds of issued document Rahat makes itself: a progress record (PR)
--   and a transfer package cover page (TP), numbered like any issue.
-- - schools.affiliation_no, the board's affiliation number, for the cover,
--   and the school's look readable by the service role, for printing.
-- - transfer_package(school, child): each of the five parts, whether it
--   applies and whether it is ready, for the office, the admin and the family.
-- - transfer_packages_due(), transfer_issue_start(), transfer_issue_shown():
--   the hourly clock issues the progress record and the cover page from the
--   evening of the last day, as the service role, and shows them to the family.
-- - transfer_progress_data(), transfer_cover_data(): what the clock prints.
-- - transfer_udise_releases and mark_udise_released(): the office's "Marked in
--   UDISE+", with who and when.
-- - transfer_package_sends: each time the package was emailed to the new
--   school, written by "Send to the new school" (L9) through
--   record_transfer_package_send().
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Only additions: two new kinds of
-- issued document that only the clock issues, once its code ships, a column nothing reads yet, new
-- tables and new functions.
--
-- REVERSE: supabase/reverse/20261202120000_transfer_package.sql.

set lock_timeout = '10s';

-- ── 1. Two new kinds ─────────────────────────────────────────────────────
-- Only issued_documents learns them: documents_kind_code() stays the list of
-- kinds staff work with, so a layout, an issue request, start_issue() and
-- every other staff path still refuse a progress record or a cover page,
-- which only Rahat's clock makes (transfer_issue_start(), which numbers them
-- PR and TP itself).
alter table public.issued_documents drop constraint issued_documents_kind_check;
alter table public.issued_documents add constraint issued_documents_kind_check
  check (public.documents_kind_code(kind) is not null or kind in ('progress_record', 'transfer_cover'));

-- ── 2. The school's affiliation number ───────────────────────────────────
-- Printed on the cover page beside the board and the UDISE code. The admin
-- saves it with the school's other details (schools_admin_update).
alter table public.schools add column affiliation_no text
  constraint schools_affiliation_no_check
  check (affiliation_no is null or (affiliation_no = btrim(affiliation_no) and char_length(affiliation_no) between 1 and 40));
comment on column public.schools.affiliation_no is
  'The school''s affiliation number with its board, printed on a leaving child''s transfer package cover page (L8). Empty until the admin saves it.';

-- Rahat's clock prints its two documents in the school's own look
-- (readDocumentLook() in lib/documents/look-read.ts), as the service role,
-- which until now read neither table. Only the columns the look needs.
grant select (school_id, font, number_prefix, logo_file_id, letterhead, heading_colour) on public.document_settings to service_role;
grant select (id, name) on public.schools to service_role;

-- ── 3. A transfer certificate, by its title ──────────────────────────────
-- The same test as looksLikeTransferCertificate() in lib/admissions/leaving.ts,
-- which finds the school's TC format by its name. Written with the letters,
-- digits and underscore of JavaScript's \b rather than Postgres's \m and \M,
-- which count letters such as é as part of a word, and with JavaScript's
-- spaces (a no-break space pasted from Word among them) where Postgres's \s
-- has only the plain ones, so the two agree on every title (the
-- tenant-isolation suite runs the same titles through both).
create or replace function public.transfer_is_tc_title(p_title text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_title ~* '(^|[^a-z0-9_])(transfer|leaving)($|[^a-z0-9_])|(^|[^a-z0-9_])t\.?[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]?c\.?(?![a-z])', false);
$$;
revoke execute on function public.transfer_is_tc_title(text) from public, anon, authenticated, service_role;
comment on function public.transfer_is_tc_title(text) is
  'Whether a certificate''s title names it a transfer certificate or school leaving certificate, as looksLikeTransferCertificate() in lib/admissions/leaving.ts does. Called only by the transfer package functions.';

-- ── 4. The child's last day, for the package ─────────────────────────────
-- The day the office recorded on his newest admission, while he holds no
-- newer open one; else the day his family named in a notice still open (not
-- taken back, not yet recorded). Empty for a child who is not leaving. With
-- the day this stay at the school began, so that a TC from an earlier stay of
-- a child admitted again does not count.
create or replace function public.transfer_last_day(p_school uuid, p_student uuid)
returns table (last_day date, admission_id uuid, recorded boolean, since date)
language sql stable security definer set search_path = '' as $$
  select x.last_day, x.admission_id, x.recorded, x.since from (
    select a.left_on as last_day, a.id as admission_id, true as recorded, a.admitted_on as since, 1 as pick
      from public.student_admissions a
     where a.school_id = p_school and a.student_id = p_student and a.left_on is not null
       and a.entered_in_error_at is null
       and not exists (select 1 from public.student_admissions o
                        where o.school_id = a.school_id and o.student_id = a.student_id
                          and o.left_on is null and o.entered_in_error_at is null)
    union all
    select n.last_day, null::uuid, false,
           (select max(o.admitted_on) from public.student_admissions o
             where o.school_id = n.school_id and o.student_id = n.student_id and o.entered_in_error_at is null),
           2
      from public.child_leaving_notices n
     where n.school_id = p_school and n.student_id = p_student
       and n.taken_back_at is null and n.settled_at is null
  ) x
  order by x.pick, x.last_day desc
  limit 1;
$$;
revoke execute on function public.transfer_last_day(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_last_day(uuid, uuid) to service_role;
comment on function public.transfer_last_day(uuid, uuid) is
  'A leaving child''s last day for the transfer package (L8): the day recorded on his newest admission while he holds no open one, else the day an open family notice names; with that admission, whether the office recorded it, and the day this stay at the school began. Empty when he is not leaving. Called by the transfer package functions and the clock.';

-- ── 5. The package, part by part ─────────────────────────────────────────
-- Who reads it: the school's admin, whoever records a child leaving
-- (pupils.admit, the office by default), and the child's own family.
create or replace function public.transfer_package(p_school uuid, p_student uuid)
returns table (part text, applies boolean, ready boolean, issue_id uuid, number text, issued_on date, last_day date, recorded boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date;
  v_recorded boolean;
  v_since date;
  v_family boolean;
begin
  if p_school is null or p_student is null then
    v_family := null;
  else
    v_family := not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit'));
  end if;
  if v_family is null or (v_family and not public.is_guardian_of(p_school, p_student)) then
    raise exception 'only the office, the admin and the child''s family read a transfer package'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  select d.last_day, d.recorded, d.since into v_last, v_recorded, v_since from public.transfer_last_day(p_school, p_student) d;
  if v_last is null then
    return;
  end if;

  -- An issue standing for the child: printed and not replaced by a printed
  -- correction. His family counts only what it has been shown (a report card
  -- before the parent-teacher meeting, a certificate not yet released), as
  -- its Documents does, and a correction only once it is shown too.
  return query
  with standing as (
    select i.* from public.issued_documents i
     where i.school_id = p_school and i.student_id = p_student and i.pdf_file_id is not null
       and (not v_family or (i.family_visible_from is not null and i.family_visible_from <= now()))
       and not exists (select 1 from public.issued_documents n
                        where n.replaces_id = i.id and n.pdf_file_id is not null
                          and (not v_family or (n.family_visible_from is not null and n.family_visible_from <= now())))
  ),
  tc as (
    select s.id, s.number, s.issued_on from standing s
     where s.kind = 'certificate' and public.transfer_is_tc_title(s.title) and s.issued_on >= v_since
     order by s.issued_at desc limit 1
  ),
  cards as (
    select count(*) as n, max(s.issued_on) as last_on from standing s where s.kind = 'report_card'
  ),
  -- Whether a part applies does not depend on who reads: a report card or a
  -- character certificate printed for him applies for his family too, ready
  -- for them only once shown, so the office and the family count alike.
  printed as (
    select i.kind, i.title, i.issued_on from public.issued_documents i
     where i.school_id = p_school and i.student_id = p_student and i.pdf_file_id is not null
       and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
  ),
  applying as (
    select exists (select 1 from printed x where x.kind = 'report_card') as has_cards,
           exists (select 1 from printed x where x.kind = 'certificate' and x.title ~* '\mcharacter\M' and x.issued_on >= v_since) as has_character
  ),
  progress as (
    select s.id, s.number, s.issued_on from standing s
     where s.kind = 'progress_record' and s.issued_on >= v_last order by s.issued_at desc limit 1
  ),
  character_layout as (
    select exists (select 1 from public.document_layouts l
                    where l.school_id = p_school and l.kind = 'certificate' and l.status = 'active'
                      and l.name ~* '\mcharacter\M') as has
  ),
  character_cert as (
    select s.id, s.number, s.issued_on from standing s
     where s.kind = 'certificate' and s.title ~* '\mcharacter\M' and s.issued_on >= v_since order by s.issued_at desc limit 1
  ),
  cover as (
    select s.id, s.number, s.issued_on from standing s
     where s.kind = 'transfer_cover' and s.issued_on >= v_last order by s.issued_at desc limit 1
  )
  select 'transfer_certificate'::text, true, tc.id is not null, tc.id, tc.number, tc.issued_on, v_last, v_recorded
    from (select 1) one left join tc on true
  union all
  select 'report_cards', applying.has_cards, cards.n > 0, null::uuid, null::text, cards.last_on, v_last, v_recorded from cards, applying
  union all
  select 'progress_record', true, progress.id is not null, progress.id, progress.number, progress.issued_on, v_last, v_recorded
    from (select 1) one left join progress on true
  union all
  select 'character_certificate', character_layout.has or applying.has_character, character_cert.id is not null,
         character_cert.id, character_cert.number, character_cert.issued_on, v_last, v_recorded
    from character_layout cross join applying left join character_cert on true
  union all
  select 'cover_page', true, cover.id is not null, cover.id, cover.number, cover.issued_on, v_last, v_recorded
    from (select 1) one left join cover on true;
end;
$$;
revoke execute on function public.transfer_package(uuid, uuid) from public, anon;
grant execute on function public.transfer_package(uuid, uuid) to authenticated;
comment on function public.transfer_package(uuid, uuid) is
  'A leaving child''s school transfer package (L8, docs/leaving-plan.md Part 7): one row for each of the transfer certificate, the report cards, the progress record, a character certificate and the cover page, with whether it applies (report cards when he has any; a character certificate when the school has one among its certificates), whether it is ready (printed and standing; for the family, shown to it), the standing issue (a TC or character certificate from this stay at the school), his last day and whether the office recorded it. Empty when he is not leaving. Read by the admin, whoever records a child leaving (pupils.admit) and his family.';

-- Which of his APAAR ID and PEN the school does not have, so the office's
-- package card can say so before the cover page prints a blank line for it.
create or replace function public.transfer_ids_missing(p_school uuid, p_student uuid)
returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin read what a transfer package lacks'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return array(
    select t from unnest(array['apaar', 'pen']) as t
     where not exists (select 1 from public.identity_claims c
                        where c.school_id = p_school and c.student_id = p_student and c.claim_type = t)
     order by array_position(array['apaar', 'pen'], t));
end;
$$;
revoke execute on function public.transfer_ids_missing(uuid, uuid) from public, anon;
grant execute on function public.transfer_ids_missing(uuid, uuid) to authenticated;
comment on function public.transfer_ids_missing(uuid, uuid) is
  'Which of a leaving child''s APAAR ID (apaar) and PEN (pen) the school holds no claim for, in that order (L8): the office''s package card says so, since the cover page prints a blank line for each. For the admin and whoever records a child leaving (pupils.admit).';

-- ── 6. What the clock issues ─────────────────────────────────────────────
-- The documents the cover page lists: his TC and character certificate from
-- this stay at the school, his report cards and this leaving's progress
-- record, each printed, shown to his family and not replaced by a correction
-- it has been shown, with when it was shown. The cover goes to his family, so
-- it lists only what his family has.
create or replace function public.transfer_cover_parts(p_school uuid, p_student uuid)
returns table (id uuid, kind text, title text, number text, issued_on date, shown_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.title, i.number, i.issued_on, i.family_visible_from
    from public.issued_documents i
    cross join public.transfer_last_day(p_school, p_student) d
   where i.school_id = p_school and i.student_id = p_student and i.pdf_file_id is not null
     and i.family_visible_from is not null and i.family_visible_from <= now()
     and not exists (select 1 from public.issued_documents n
                      where n.replaces_id = i.id and n.pdf_file_id is not null
                        and n.family_visible_from is not null and n.family_visible_from <= now())
     and (i.kind = 'report_card'
          or (i.kind = 'progress_record' and i.issued_on >= d.last_day)
          or (i.kind = 'certificate' and i.issued_on >= d.since
              and (public.transfer_is_tc_title(i.title) or i.title ~* '\mcharacter\M')));
$$;
revoke execute on function public.transfer_cover_parts(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.transfer_cover_parts(uuid, uuid) is
  'The documents a leaving child''s transfer package cover page lists (L8): his TC and character certificate from this stay, his report cards and this leaving''s progress record, each printed, shown to his family and not replaced by a correction shown to it, with when it was shown. Called only by the transfer package functions.';

-- Whether his cover page is due now, and the printed cover it then replaces.
-- It waits for this leaving's printed progress record, which it lists; once
-- printed, it is due again when a document it lists reaches his family after
-- it (a TC signed the day after, a corrected report card), and the new cover
-- replaces the old as a correction does. An unprinted try made in the last
-- hour counts as one in hand, so two clocks do not issue twice.
create or replace function public.transfer_cover_wanted(p_school uuid, p_student uuid)
returns table (wanted boolean, replaces uuid)
language sql stable security definer set search_path = '' as $$
  with d as (
    select * from public.transfer_last_day(p_school, p_student)
  ),
  covers as (
    select i.* from public.issued_documents i, d
     where i.school_id = p_school and i.student_id = p_student and i.kind = 'transfer_cover'
       and i.issued_on >= d.last_day
  ),
  printed as (
    select c.* from covers c
     where c.pdf_file_id is not null
       and not exists (select 1 from public.issued_documents n where n.replaces_id = c.id and n.pdf_file_id is not null)
     order by c.issued_at desc limit 1
  )
  select
    exists (select 1 from public.issued_documents i, d
             where i.school_id = p_school and i.student_id = p_student and i.kind = 'progress_record'
               and i.issued_on >= d.last_day and i.pdf_file_id is not null)
    and not exists (select 1 from covers c where c.pdf_file_id is null and c.issued_at > now() - interval '1 hour')
    and (not exists (select 1 from printed)
         or exists (select 1 from public.transfer_cover_parts(p_school, p_student) x, printed
                     where x.shown_at > printed.issued_at)),
    -- Only a printed correction holds the name (issued_documents_one_correction),
    -- so a try whose printing failed does not stop the next one replacing it.
    (select printed.id from printed
      where not exists (select 1 from public.issued_documents n where n.replaces_id = printed.id and n.pdf_file_id is not null));
$$;
revoke execute on function public.transfer_cover_wanted(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.transfer_cover_wanted(uuid, uuid) is
  'Whether a leaving child''s transfer package cover page is due (L8): once this leaving''s progress record is printed, while no cover is printed, or again when a document the cover lists reached his family after the printed one; with that printed cover, which the new one replaces. An unprinted try in the last hour holds it. Called only by the transfer package functions.';

-- Children whose recorded last day has come (from 6 PM India time on the day
-- itself, so the day's attendance is in) within the last 60 days, at a school
-- with a number prefix, still missing a progress record, or whose cover page
-- is due (transfer_cover_wanted()).
create or replace function public.transfer_packages_due(p_limit integer)
returns table (school_id uuid, student_id uuid, last_day date, kind text)
language sql stable security definer set search_path = '' as $$
  with now_in_india as (
    select (now() at time zone 'Asia/Kolkata') as t
  ),
  leavers as (
    select a.school_id, a.student_id, a.left_on
      from public.student_admissions a, now_in_india ni
     where a.left_on is not null and a.entered_in_error_at is null
       and a.left_on >= ni.t::date - 60
       and (a.left_on < ni.t::date or (a.left_on = ni.t::date and extract(hour from ni.t) >= 18))
       and not exists (select 1 from public.student_admissions o
                        where o.school_id = a.school_id and o.student_id = a.student_id
                          and o.left_on is null and o.entered_in_error_at is null)
       and exists (select 1 from public.document_settings ds where ds.school_id = a.school_id and ds.number_prefix is not null)
  )
  select x.school_id, x.student_id, x.left_on, x.kind from (
    select l.school_id, l.student_id, l.left_on, 'progress_record'::text as kind
      from leavers l
     where not exists (
       select 1 from public.issued_documents i
        where i.school_id = l.school_id and i.student_id = l.student_id and i.kind = 'progress_record'
          and i.issued_on >= l.left_on
          -- An unprinted try counts for an hour, so two clocks do not issue twice.
          and (i.pdf_file_id is not null or i.issued_at > now() - interval '1 hour')
     )
    union all
    select l.school_id, l.student_id, l.left_on, 'transfer_cover'
      from leavers l
     where (select w.wanted from public.transfer_cover_wanted(l.school_id, l.student_id) w)
  ) x
   order by x.left_on, x.student_id, x.kind = 'transfer_cover'
   limit greatest(coalesce(p_limit, 0), 0);
$$;
revoke execute on function public.transfer_packages_due(integer) from public, anon, authenticated;
grant execute on function public.transfer_packages_due(integer) to service_role;
comment on function public.transfer_packages_due(integer) is
  'For the hourly clock (L8): leaving children whose recorded last day has come (from 6 PM India time that day) within 60 days, at a school with a number prefix: the progress record when they still lack it (an unprinted try made in the last hour counts), and the cover page when transfer_cover_wanted() says it is due (after the printed progress record, and again when a document it lists reaches the family later). The progress record comes first. Service role only.';

-- Numbers and dates one of Rahat's own two documents for a leaving child, as
-- start_issue() numbers any issue, with no person as its issuer.
create or replace function public.transfer_issue_start(p_school uuid, p_student uuid, p_kind text, p_code_hash text)
returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_session_name text;
  v_prefix text;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_last date;
  v_recorded boolean;
  v_title text;
  v_name text;
  v_wanted boolean;
  v_replaces uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_kind is null or p_kind not in ('progress_record', 'transfer_cover') then
    raise exception 'Rahat issues only a progress record or a transfer package cover page'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'the verification code''s hash is 64 hex characters'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  select d.last_day, d.recorded into v_last, v_recorded from public.transfer_last_day(p_school, p_student) d;
  if v_last is null or not v_recorded or v_last > v_today then
    raise exception 'the child''s leaving is not recorded, or the last day has not come'
      using errcode = 'check_violation', hint = 'transfer_not_due';
  end if;
  select ds.number_prefix into v_prefix from public.document_settings ds where ds.school_id = p_school;
  select sch.current_session_id, ses.name into v_session, v_session_name
    from public.schools sch join public.academic_sessions ses on ses.id = sch.current_session_id
   where sch.id = p_school;
  if v_prefix is null or v_session is null then
    raise exception 'an issue needs the school''s number prefix and current session'
      using errcode = 'check_violation', hint = 'documents_no_prefix';
  end if;
  select st.full_name into v_name from public.students st where st.id = p_student and st.school_id = p_school;
  v_title := case p_kind
    when 'progress_record' then 'Progress record of ' || v_name || ' to ' || to_char(v_last, 'FMDD Mon YYYY')
    else 'School transfer package of ' || v_name
  end;
  perform pg_advisory_xact_lock(hashtextextended('documents.numbers:' || p_school::text || ':' || p_kind || ':' || v_session::text, 0));
  if p_kind = 'progress_record' then
    -- One at a time: a printed one, or one started in the last hour, stands.
    if exists (select 1 from public.issued_documents i
                where i.school_id = p_school and i.student_id = p_student and i.kind = p_kind and i.issued_on >= v_last
                  and (i.pdf_file_id is not null or i.issued_at > now() - interval '1 hour')) then
      raise exception 'this child already has this document for this leaving'
        using errcode = 'check_violation', hint = 'transfer_already';
    end if;
  else
    -- The cover lists the progress record, so it waits for it; a printed cover
    -- stands until a document it lists reaches the family after it.
    if not exists (select 1 from public.issued_documents i
                    where i.school_id = p_school and i.student_id = p_student and i.kind = 'progress_record'
                      and i.issued_on >= v_last and i.pdf_file_id is not null) then
      raise exception 'the cover page waits for the printed progress record'
        using errcode = 'check_violation', hint = 'transfer_not_due';
    end if;
    select w.wanted, w.replaces into v_wanted, v_replaces from public.transfer_cover_wanted(p_school, p_student) w;
    if not v_wanted then
      raise exception 'this child already has this document for this leaving'
        using errcode = 'check_violation', hint = 'transfer_already';
    end if;
  end if;
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.issued_documents i
   where i.school_id = p_school and i.kind = p_kind and i.session_id = v_session;
  v_number := v_prefix || '/' || case p_kind when 'progress_record' then 'PR' else 'TP' end || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
  insert into public.issued_documents (school_id, kind, session_id, seq, number, title, issued_on, issued_by, student_id, replaces_id, verification_hash)
  values (p_school, p_kind, v_session, v_seq, v_number, left(v_title, 200), v_today, null, p_student, v_replaces, p_code_hash)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, null, 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'by', 'rahat', 'replaces', v_replaces));
  return query select v_id, v_number, v_today;
end;
$$;
revoke execute on function public.transfer_issue_start(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.transfer_issue_start(uuid, uuid, text, text) to service_role;
comment on function public.transfer_issue_start(uuid, uuid, text, text) is
  'Numbers and dates a progress record or transfer package cover page Rahat makes itself for a child whose recorded last day has come (L8), as start_issue() numbers any issue, numbered PR and TP, with no person as issuer. A progress record is refused while one printed, or one started in the last hour, stands for this leaving; a cover page waits for the printed progress record and is refused unless transfer_cover_wanted() says it is due, replacing the printed cover it names. The clock then prints it and files it with record_server_file() and finish_issue(). Service role only.';

-- Shows one of Rahat's two printed documents to the family, at once.
create or replace function public.transfer_issue_shown(p_issue uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.issued_documents i set family_visible_from = now()
   where i.id = p_issue and i.kind in ('progress_record', 'transfer_cover')
     and i.pdf_file_id is not null and i.family_visible_from is null;
$$;
revoke execute on function public.transfer_issue_shown(uuid) from public, anon, authenticated;
grant execute on function public.transfer_issue_shown(uuid) to service_role;
comment on function public.transfer_issue_shown(uuid) is
  'Shows a printed progress record or transfer package cover page to the child''s family from now (L8). Does nothing for any other issue or one already shown. Service role only.';

-- ── 7. What the clock prints ─────────────────────────────────────────────
-- The progress record: this session up to the last day, his attendance
-- counted by status and the marks of each test shared with his family.
create or replace function public.transfer_progress_data(p_school uuid, p_student uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date;
  v_session uuid;
  v_out jsonb;
begin
  select d.last_day into v_last from public.transfer_last_day(p_school, p_student) d;
  if v_last is null then
    return null;
  end if;
  -- His session: the one his place on the last day belongs to, else his newest place's.
  select e.session_id into v_session from public.enrollments e
   where e.school_id = p_school and e.student_id = p_student and e.valid_from <= v_last
   order by (e.valid_to is null or e.valid_to >= v_last) desc, e.valid_from desc
   limit 1;
  select jsonb_build_object(
    'name', st.full_name,
    'admission_no', st.admission_no,
    'last_day', v_last,
    'session', ses.name,
    'from', ses.starts_on,
    'class_label', (
      select public.section_label(cl.name, cl.short_name, sec.name)
        from public.enrollments e
        join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
        join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
       where e.school_id = p_school and e.student_id = p_student and e.session_id = v_session and e.valid_from <= v_last
       order by e.valid_from desc limit 1),
    'attendance', coalesce((
      select jsonb_object_agg(x.status, x.n) from (
        select a.status, count(*) as n from public.attendance a
         where a.school_id = p_school and a.student_id = p_student and a.session_id = v_session and a.day <= v_last
         group by a.status) x), '{}'::jsonb),
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'subject', sub.name, 'test', a.name, 'component', a.component, 'on', a.conducted_on,
               'max', a.max_marks, 'obtained', mk.obtained_marks, 'status', mk.status)
             order by sub.name, a.conducted_on nulls last, a.name)
        from public.marks mk
        join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
        join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
        join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
       where mk.school_id = p_school and mk.student_id = p_student and a.session_id = v_session
         and a.published_at is not null and a.shared_with_parents_at is not null and a.archived_at is null
         and (a.conducted_on is null or a.conducted_on <= v_last)), '[]'::jsonb)
  ) into v_out
  from public.students st
  left join public.academic_sessions ses on ses.id = v_session and ses.school_id = st.school_id
  where st.id = p_student and st.school_id = p_school;
  return v_out;
end;
$$;
revoke execute on function public.transfer_progress_data(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_progress_data(uuid, uuid) to service_role;
comment on function public.transfer_progress_data(uuid, uuid) is
  'What a leaving child''s progress record prints (L8): his name, admission number, Class and Section, the session up to his last day, his attendance counted by status, and the marks of each test of the session shared with his family up to that day. Service role only.';

-- The cover page: who he is, the school, and the package's documents.
create or replace function public.transfer_cover_data(p_school uuid, p_student uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date;
begin
  select d.last_day into v_last from public.transfer_last_day(p_school, p_student) d;
  if v_last is null then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'name', st.full_name,
      'date_of_birth', st.date_of_birth,
      'admission_no', st.admission_no,
      'last_day', v_last,
      'class_label', (
        select public.section_label(cl.name, cl.short_name, sec.name)
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
          join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
         where e.school_id = p_school and e.student_id = p_student and e.valid_from <= v_last
         order by e.valid_from desc limit 1),
      'apaar_id', (select c.value from public.identity_claims c
                    where c.school_id = p_school and c.student_id = p_student and c.claim_type = 'apaar'
                    order by c.created_at desc limit 1),
      'pen', (select c.value from public.identity_claims c
               where c.school_id = p_school and c.student_id = p_student and c.claim_type = 'pen'
               order by c.created_at desc limit 1),
      'school', sch.name,
      'board', sch.board,
      'affiliation_no', sch.affiliation_no,
      'udise_code', sch.udise_code,
      'documents', coalesce((
        select jsonb_agg(jsonb_build_object('title', x.title, 'number', x.number, 'issued_on', x.issued_on)
                         order by x.issued_on, x.number)
          from public.transfer_cover_parts(p_school, p_student) x), '[]'::jsonb)
    )
    from public.students st
    join public.schools sch on sch.id = st.school_id
    where st.id = p_student and st.school_id = p_school
  );
end;
$$;
revoke execute on function public.transfer_cover_data(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_cover_data(uuid, uuid) to service_role;
comment on function public.transfer_cover_data(uuid, uuid) is
  'What a leaving child''s transfer package cover page prints (L8): his name, date of birth, admission number, Class and Section, APAAR ID and PEN, the school''s name, board, affiliation number and UDISE code, and the package''s documents his family has (transfer_cover_parts(): TC and character certificate from this stay, report cards, this leaving''s progress record) with their numbers. Service role only.';

-- ── 8. "Marked in UDISE+" ────────────────────────────────────────────────
create table public.transfer_udise_releases (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  admission_id uuid not null,
  marked_by_staff_id uuid,
  marked_at timestamptz not null default now(),
  unique (admission_id),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (admission_id, student_id, school_id) references public.student_admissions (id, student_id, school_id) on delete restrict,
  foreign key (marked_by_staff_id, school_id) references public.staff (id, school_id) on delete set null (marked_by_staff_id)
);
comment on table public.transfer_udise_releases is
  'The office marked a leaving child "Left School with TC" in UDISE+ (L8, Part 7): for which admission, by whom and when. One per admission. Written only by mark_udise_released(); read by the admin and whoever records a child leaving. Never updated or deleted.';
alter table public.transfer_udise_releases enable row level security;
grant select on public.transfer_udise_releases to authenticated;
create policy transfer_udise_releases_read on public.transfer_udise_releases for select to authenticated
  using (public.is_admin(school_id) or public.has_ability(school_id, 'pupils.admit'));
create index transfer_udise_releases_student_idx on public.transfer_udise_releases (school_id, student_id);

create or replace function public.mark_udise_released(p_school uuid, p_student uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_adm uuid;
  v_recorded boolean;
  v_id uuid;
  v_staff uuid;
begin
  if p_school is null or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin mark a child released in UDISE+'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  select d.admission_id, d.recorded into v_adm, v_recorded from public.transfer_last_day(p_school, p_student) d;
  if v_adm is null or not v_recorded then
    raise exception 'record the child''s leaving first'
      using errcode = 'check_violation', hint = 'transfer_not_recorded';
  end if;
  v_staff := public.my_staff_id(p_school);
  insert into public.transfer_udise_releases (school_id, student_id, admission_id, marked_by_staff_id)
  values (p_school, p_student, v_adm, v_staff)
  on conflict (admission_id) do nothing
  returning id into v_id;
  if v_id is null then
    select r.id into v_id from public.transfer_udise_releases r where r.admission_id = v_adm;
  else
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school, v_staff, 'student', p_student, 'student.udise_released', jsonb_build_object('admission_id', v_adm));
  end if;
  return v_id;
end;
$$;
revoke execute on function public.mark_udise_released(uuid, uuid) from public, anon;
grant execute on function public.mark_udise_released(uuid, uuid) to authenticated;
comment on function public.mark_udise_released(uuid, uuid) is
  'The office''s "Marked in UDISE+" for a child whose leaving is recorded (L8): records who and when, once for his admission; a second press returns the same row. For the admin and whoever records a child leaving (pupils.admit).';

-- The office's reminder, from each child's last day until someone marks him:
-- children whose leaving is recorded, with the last day come within 60 days
-- and no release marked for that admission, with the standing TC's number
-- and date when there is one.
create or replace function public.transfer_udise_waiting(p_school uuid)
returns table (student_id uuid, full_name text, last_day date, tc_number text, tc_issued_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin read who waits to be released in UDISE+'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return query
  select a.student_id, st.full_name, a.left_on, tc.number, tc.issued_on
    from public.student_admissions a
    join public.students st on st.id = a.student_id and st.school_id = a.school_id
    left join lateral (
      select i.number, i.issued_on from public.issued_documents i
       where i.school_id = a.school_id and i.student_id = a.student_id and i.kind = 'certificate'
         and i.pdf_file_id is not null and public.transfer_is_tc_title(i.title) and i.issued_on >= a.admitted_on
         and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
       order by i.issued_at desc limit 1
    ) tc on true
   where a.school_id = p_school and a.left_on is not null and a.entered_in_error_at is null
     and a.left_on <= v_today and a.left_on >= v_today - 60
     and not exists (select 1 from public.student_admissions o
                      where o.school_id = a.school_id and o.student_id = a.student_id
                        and o.left_on is null and o.entered_in_error_at is null)
     and not exists (select 1 from public.transfer_udise_releases r where r.admission_id = a.id)
   order by a.left_on, st.full_name;
end;
$$;
revoke execute on function public.transfer_udise_waiting(uuid) from public, anon;
grant execute on function public.transfer_udise_waiting(uuid) to authenticated;
comment on function public.transfer_udise_waiting(uuid) is
  'For the office''s Waiting for you (L8): each child whose recorded last day has come within 60 days and who is not yet marked released in UDISE+ for that admission, with the standing transfer certificate of that stay at the school (issued since his admission), its number and date, which UDISE+ asks for. For the admin and whoever records a child leaving (pupils.admit).';

-- ── 9. Each time the package went to the new school ──────────────────────
create table public.transfer_package_sends (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  to_email text not null check (to_email = btrim(to_email) and char_length(to_email) between 3 and 254 and to_email like '%_@_%'),
  issue_ids uuid[] not null check (cardinality(issue_ids) between 1 and 50),
  sent_by_staff_id uuid,
  sent_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (sent_by_staff_id, school_id) references public.staff (id, school_id) on delete set null (sent_by_staff_id)
);
comment on table public.transfer_package_sends is
  'Each time a leaving child''s transfer package was emailed to the new school (L8, written by L9''s "Send to the new school"): to which address, which issued documents, by whom and when. Written only by record_transfer_package_send(); read by the admin and whoever records a child leaving. Never updated or deleted.';
alter table public.transfer_package_sends enable row level security;
grant select on public.transfer_package_sends to authenticated;
create policy transfer_package_sends_read on public.transfer_package_sends for select to authenticated
  using (public.is_admin(school_id) or public.has_ability(school_id, 'pupils.admit'));
create index transfer_package_sends_student_idx on public.transfer_package_sends (school_id, student_id, sent_at desc);

create or replace function public.record_transfer_package_send(
  p_school uuid, p_student uuid, p_to_email text, p_issue_ids uuid[], p_sent_by uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_issue_ids is null or cardinality(p_issue_ids) = 0 or exists (
    select 1 from unnest(p_issue_ids) as x(id)
     where not exists (select 1 from public.issued_documents i
                        where i.id = x.id and i.school_id = p_school and i.student_id = p_student and i.pdf_file_id is not null)
  ) then
    raise exception 'every document sent is one of this child''s printed issues'
      using errcode = 'check_violation', hint = 'transfer_send_documents';
  end if;
  if p_sent_by is not null and not exists (select 1 from public.staff st where st.id = p_sent_by and st.school_id = p_school) then
    raise exception 'the sender is one of the school''s staff'
      using errcode = 'check_violation', hint = 'transfer_send_documents';
  end if;
  insert into public.transfer_package_sends (school_id, student_id, to_email, issue_ids, sent_by_staff_id)
  values (p_school, p_student, btrim(p_to_email), p_issue_ids, p_sent_by)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, p_sent_by, 'student', p_student, 'student.transfer_package_sent',
          jsonb_build_object('send_id', v_id, 'documents', cardinality(p_issue_ids)));
  return v_id;
end;
$$;
revoke execute on function public.record_transfer_package_send(uuid, uuid, text, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.record_transfer_package_send(uuid, uuid, text, uuid[], uuid) to service_role;
comment on function public.record_transfer_package_send(uuid, uuid, text, uuid[], uuid) is
  'Records that a leaving child''s transfer package was emailed to the new school (L9''s "Send to the new school", after the email went): the address, the child''s printed issues sent, and the member of staff who pressed it. Service role only, called by the server after it checked the sender may record a child leaving.';
