-- The cover page lists only the TC and the character certificate the package
-- names (#1163). transfer_cover_parts() (20261202120000) listed every shown
-- certificate of this stay with a TC or character title, so a character
-- certificate given in August for a scholarship was listed beside the one for
-- leaving, while transfer_package() and the family's one-file download carry
-- only the newest of each. Now the cover names the newest standing TC and the
-- newest standing character certificate the family has been shown, as
-- transfer_package() does for the family; a combined "Transfer Certificate cum
-- Character Certificate" is listed once. Report cards and the progress record
-- are listed as before.
--
-- Second, in the same database slot: a parent reads the transfer package as
-- their family sees it, even one who works in the office (#1166).
--
-- transfer_package() (20261202120000) decides from the caller whether to count
-- only what the family has been shown: the admin and whoever records a child
-- leaving (pupils.admit) get the office's view. So a mother who works in the
-- office was given the office's view on her own family page, which names a
-- certificate printed but not yet shown to families. #1162 patched the common
-- case in the page; three rarer ones stayed wrong (two hidden corrections in a
-- row, a hidden fresh character certificate beside a shown combined one, and a
-- hidden correction of a TC from an earlier stay of a child admitted again).
--
-- Now the package's parts are worked out by transfer_package_rows(), told
-- whether to read as the family, and called only by the two readers:
-- transfer_package(), unchanged for the office, the admin and the family, and
-- transfer_package_for_family(), which the family's page and download use and
-- which always reads as the family, for the child's own family only.
--
-- Both pick the newest TC and character certificate with the same order,
-- broken by id when two were issued in the same moment, so the cover and the
-- package never name different ones.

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
  ),
  character_cert as (
    select s.id from shown s, d
     where s.kind = 'certificate' and s.title ~* '\mcharacter\M' and s.issued_on >= d.since
     order by s.issued_at desc, s.id desc limit 1
  )
  select s.id, s.kind, s.title, s.number, s.issued_on, s.family_visible_from
    from shown s cross join d
   where s.kind = 'report_card'
      or (s.kind = 'progress_record' and s.issued_on >= d.last_day)
      or s.id in (select id from tc union select id from character_cert);
$$;
revoke execute on function public.transfer_cover_parts(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.transfer_cover_parts(uuid, uuid) is
  'The documents a leaving child''s transfer package cover page lists (L8, #1163): the TC and the character certificate the package names (the newest of each from this stay, shown to his family and not replaced by a correction shown to it), his report cards and this leaving''s progress record, each printed, with when it was shown. Called only by the transfer package functions.';

-- ── 1. The parts, read as the office or as the family ───────────────────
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
     where s.kind = 'certificate' and s.title ~* '\mcharacter\M' and s.issued_on >= v_since order by s.issued_at desc, s.id desc limit 1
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
revoke execute on function public.transfer_package_rows(uuid, uuid, boolean) from public, anon, authenticated, service_role;
comment on function public.transfer_package_rows(uuid, uuid, boolean) is
  'A leaving child''s transfer package, part by part (L8, #1166), read as the office (every printed, standing issue) or as his family (only what it has been shown). Called only by transfer_package() and transfer_package_for_family(), which decide who may read it.';

-- ── 2. The package for the office, the admin and the family, as before ──
create or replace function public.transfer_package(p_school uuid, p_student uuid)
returns table (part text, applies boolean, ready boolean, issue_id uuid, number text, issued_on date, last_day date, recorded boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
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
  return query select * from public.transfer_package_rows(p_school, p_student, v_family);
end;
$$;

-- ── 3. The package as the child's family sees it ─────────────────────────
create or replace function public.transfer_package_for_family(p_school uuid, p_student uuid)
returns table (part text, applies boolean, ready boolean, issue_id uuid, number text, issued_on date, last_day date, recorded boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not public.is_guardian_of(p_school, p_student) then
    raise exception 'only the child''s family reads its transfer package'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return query select * from public.transfer_package_rows(p_school, p_student, true);
end;
$$;
revoke execute on function public.transfer_package_for_family(uuid, uuid) from public, anon;
grant execute on function public.transfer_package_for_family(uuid, uuid) to authenticated;
comment on function public.transfer_package_for_family(uuid, uuid) is
  'A leaving child''s transfer package as his family sees it (#1166): the same parts as transfer_package(), counting only what the family has been shown, even when the parent also works in the office or is the admin. Read only by the child''s own family; the family''s page and one-file download use it.';
