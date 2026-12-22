-- Reverse of migration 20261222170000_office_types_a_childs_apaar_id_and_pen.sql:
-- the office can no longer type a child's APAAR ID or PEN, nobody reads them
-- but the transfer package, and one number belongs to one child among every
-- claim ever made again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing is deleted: every APAAR ID and PEN the office typed
-- stays in identity_claims, corrected and taken-off ones closed (valid_to).
-- The cover page prints a child's newest claim again, closed or not, which is
-- the number the office typed last, even one it took off, and a number typed
-- after the cover page was printed no longer makes Rahat print it again. It
-- STOPS, changing nothing, while one number sits on two
-- claims (a mistyped number corrected off one child and typed on the one it
-- belongs to): the old unique rule cannot come back over them, and which claim
-- to keep is a choice for a person, not this file.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop function public.set_child_id(uuid, uuid, text, text);
drop function public.child_ids(uuid);

drop index public.identity_claims_one_standing_id_key;
drop index public.identity_claims_standing_value_key;
alter table public.identity_claims
  add constraint identity_claims_school_id_claim_type_value_key unique (school_id, claim_type, value);

-- The transfer package's two readers as 20261202120000 left them.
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

-- transfer_cover_wanted() as 20261202120000 left it.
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
