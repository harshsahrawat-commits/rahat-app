-- A leaving child's school transfer package has four parts: the cover page,
-- the transfer certificate, his report cards and the progress record. A
-- character certificate is given separately (Harsh, 5 December 2026, audit
-- F-097, pick (a): "Four parts: cover, TC, report cards, progress record";
-- "Aarav's family sees '4 of 4'; a character certificate is given
-- separately"; his note: "Can be specific to each school, hence a good
-- question to ask the school during onboarding week").
--
-- Until now transfer_package_rows() (20261202180000) counted a character
-- certificate as a fifth part whenever the school had an active certificate
-- format named "character" or one was printed for the child in this stay, so
-- Aarav's family read "4 of 5 ready", and transfer_cover_parts() listed the
-- newest one on his cover page, in his family's one-file download and in the
-- package emailed to his new school. Now neither function names it: the
-- package is four parts for every school, and the cover page lists his TC,
-- report cards and this leaving's progress record. A combined "Transfer
-- Certificate cum Character Certificate" still counts as his TC, by its title,
-- as before. transfer_cover_wanted(), transfer_packages_due() and
-- transfer_cover_data() read the list through transfer_cover_parts(), so a
-- character certificate shown to his family after his cover page was printed
-- no longer makes Rahat print a new one. Nothing else changes: who reads the
-- package, when a part is ready, and the TC's tie-break.
--
-- A cover page already printed that listed a character certificate is not
-- reprinted by this change: transfer_cover_wanted() reprints a cover only when
-- a document it lists reaches the family after it, or his APAAR ID or PEN
-- changes. None exists where it matters: production has held no school since
-- the wipe of 30 September 2026 (CLAUDE.md, "Production holds no accounts"),
-- so every cover a real school gets is printed after this migration, without
-- one. A made-up one on a local stack keeps its old list until it is reprinted.
--
-- Safe for the deployed app: it reads the parts by name and skips a part the
-- database does not return (packageParts() and familyPackage() in
-- lib/leaving/transfer-package.ts), so the office and the family read
-- "N of 4" at once. The comments of transfer_package() and
-- transfer_cover_data() named the character certificate and are rewritten.

set lock_timeout = '10s';

create or replace function public.transfer_cover_parts(p_school uuid, p_student uuid)
returns table (id uuid, kind text, title text, number text, issued_on date, shown_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with d as (
    select * from public.transfer_last_day(p_school, p_student)
  ),
  shown as (
    select i.* from public.issued_documents i
     where i.school_id = p_school and i.student_id = p_student and i.pdf_file_id is not null
       and i.family_visible_from is not null and i.family_visible_from <= now()
       and not exists (select 1 from public.issued_documents n
                        where n.replaces_id = i.id and n.pdf_file_id is not null
                          and n.family_visible_from is not null and n.family_visible_from <= now())
  ),
  tc as (
    select s.id from shown s, d
     where s.kind = 'certificate' and public.transfer_is_tc_title(s.title) and s.issued_on >= d.since
     order by s.issued_at desc, s.id desc limit 1
  )
  select s.id, s.kind, s.title, s.number, s.issued_on, s.family_visible_from
    from shown s cross join d
   where s.kind = 'report_card'
      or (s.kind = 'progress_record' and s.issued_on >= d.last_day)
      or s.id in (select id from tc);
$$;
revoke execute on function public.transfer_cover_parts(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.transfer_cover_parts(uuid, uuid) is
  'The documents a leaving child''s transfer package cover page lists (L8, #1163): the TC the package names (the newest from this stay, shown to his family and not replaced by a correction shown to it), his report cards and this leaving''s progress record, each printed, with when it was shown. A character certificate is given separately and is not listed (audit F-097, 20261223170000). Called only by the transfer package functions.';

create or replace function public.transfer_package_rows(p_school uuid, p_student uuid, p_family boolean)
returns table (part text, applies boolean, ready boolean, issue_id uuid, number text, issued_on date, last_day date, recorded boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date;
  v_recorded boolean;
  v_since date;
begin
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
       and (not p_family or (i.family_visible_from is not null and i.family_visible_from <= now()))
       and not exists (select 1 from public.issued_documents n
                        where n.replaces_id = i.id and n.pdf_file_id is not null
                          and (not p_family or (n.family_visible_from is not null and n.family_visible_from <= now())))
  ),
  tc as (
    select s.id, s.number, s.issued_on from standing s
     where s.kind = 'certificate' and public.transfer_is_tc_title(s.title) and s.issued_on >= v_since
     order by s.issued_at desc, s.id desc limit 1
  ),
  cards as (
    select count(*) as n, max(s.issued_on) as last_on from standing s where s.kind = 'report_card'
  ),
  -- Whether a part applies does not depend on who reads: a report card
  -- printed for him applies for his family too, ready for them only once
  -- shown, so the office and the family count alike.
  applying as (
    select exists (select 1 from public.issued_documents i
                    where i.school_id = p_school and i.student_id = p_student and i.kind = 'report_card'
                      and i.pdf_file_id is not null
                      and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)) as has_cards
  ),
  progress as (
    select s.id, s.number, s.issued_on from standing s
     where s.kind = 'progress_record' and s.issued_on >= v_last order by s.issued_at desc limit 1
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
  select 'cover_page', true, cover.id is not null, cover.id, cover.number, cover.issued_on, v_last, v_recorded
    from (select 1) one left join cover on true;
end;
$$;
revoke execute on function public.transfer_package_rows(uuid, uuid, boolean) from public, anon, authenticated, service_role;
comment on function public.transfer_package_rows(uuid, uuid, boolean) is
  'A leaving child''s transfer package, part by part (L8, #1166): the transfer certificate, the report cards, the progress record and the cover page (four parts; a character certificate is given separately, audit F-097, 20261223170000), read as the office (every printed, standing issue) or as his family (only what it has been shown). Called only by transfer_package() and transfer_package_for_family(), which decide who may read it.';

comment on function public.transfer_package(uuid, uuid) is
  'A leaving child''s school transfer package (L8, docs/leaving-plan.md Part 7): one row for each of the transfer certificate, the report cards, the progress record and the cover page (four parts; a character certificate is given separately, audit F-097, 20261223170000), with whether it applies (report cards when he has any), whether it is ready (printed and standing; for the family, shown to it), the standing issue (a TC from this stay at the school), his last day and whether the office recorded it. Empty when he is not leaving. Read by the admin, whoever records a child leaving (pupils.admit) and his family.';

comment on function public.transfer_cover_data(uuid, uuid) is
  'What a leaving child''s transfer package cover page prints (L8): his name, date of birth, admission number, Class and Section, his standing APAAR ID and PEN (standing since 20261222170000), the school''s name, board, affiliation number and UDISE code, and the package''s documents his family has (transfer_cover_parts(): his TC from this stay, report cards, this leaving''s progress record; a character certificate is given separately, 20261223170000) with their numbers. Service role only.';
