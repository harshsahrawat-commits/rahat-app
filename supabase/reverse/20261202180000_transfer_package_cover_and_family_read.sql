-- Reverse of migration 20261202180000_transfer_package_cover_and_family_read.sql:
-- the family's page reads the package through transfer_package() again (#1166),
-- and the cover page lists every shown certificate of this stay with a TC or
-- character title (#1163), as 20261202120000 left them.

set lock_timeout = '10s';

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

drop function public.transfer_package_for_family(uuid, uuid);
drop function public.transfer_package_rows(uuid, uuid, boolean);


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
