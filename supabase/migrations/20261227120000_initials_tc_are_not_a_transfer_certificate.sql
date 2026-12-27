-- A child whose initials are T.C. seemed to have a transfer certificate
-- already (#1970). Rahat knew an issued certificate as the TC by its title,
-- and a title ends with the child's name ("Sports certificate, Arun T.C."), so
-- every certificate of his read as one: his package showed the wrong document
-- and the UDISE+ reminder gave its number.
--
-- Now an issued certificate is the TC when the school's certificate it was
-- made from is named as one, or its title says so once the child's name is
-- taken out. So a TC made from a format the school calls something else, and
-- titled "Transfer Certificate" at issue, still counts.
-- transfer_is_tc_title(text) stays as it is: the other places give it a name.
--
-- A cover page already printed with the wrong certificate is not reprinted by
-- this: production has held no school since the wipe of 30 September 2026.
--
-- Safe for the deployed app: the functions keep their arguments and columns.

set lock_timeout = '10s';

create function public.transfer_issue_is_tc(p_title text, p_layout uuid, p_student uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(
      (select public.transfer_is_tc_title(l.name) from public.document_layouts l where l.id = p_layout and l.kind = 'certificate'),
      false)
    or public.transfer_is_tc_title(coalesce(
      regexp_replace(p_title, (
        -- The name stays where only its first or last letter makes "T.C."
        -- with the letter beside it: "T.C. Arun" for C. Arun, "Arun T.C." for
        -- Arun T. The same pattern as certificate_sent_asks_family() (#1943).
        select '\m(?:(?!c\M)|(?<!\mt\.?' || sp.one || '))'
            || string_agg(w.word, '[^[:alnum:]]*' order by w.n)
            || '\M(?:(?<!\mt)|(?!\.?' || sp.one || 'c\M))'
          from public.students s,
               regexp_split_to_table(s.full_name, '[^[:alnum:]]+') with ordinality w(word, n),
               (values ('[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]?')) sp(one)
         where s.id = p_student and w.word <> ''
         group by sp.one
      ), ' ', 'gi'),
      p_title));
$$;
revoke execute on function public.transfer_issue_is_tc(text, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.transfer_issue_is_tc(text, uuid, uuid) is
  'Whether an issued certificate is a transfer certificate: the school''s certificate it was made from is named as one, or its title says so without the child''s name, so that initials such as T.C. are not read as one (#1970, 20261227120000).';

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
     where s.kind = 'certificate' and public.transfer_issue_is_tc(s.title, s.layout_id, s.student_id) and s.issued_on >= d.since
     order by s.issued_at desc, s.id desc limit 1
  )
  select s.id, s.kind, s.title, s.number, s.issued_on, s.family_visible_from
    from shown s cross join d
   where s.kind = 'report_card'
      or (s.kind = 'progress_record' and s.issued_on >= d.last_day)
      or s.id in (select id from tc);
$$;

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
     where s.kind = 'certificate' and public.transfer_issue_is_tc(s.title, s.layout_id, s.student_id) and s.issued_on >= v_since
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
         and i.pdf_file_id is not null and public.transfer_issue_is_tc(i.title, i.layout_id, i.student_id) and i.issued_on >= a.admitted_on
         and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
       order by i.issued_at desc limit 1
    ) tc on true
   where a.school_id = p_school and a.left_on is not null and a.entered_in_error_at is null
     and a.left_on <= v_today and a.left_on >= v_today - 60
     and not exists (select 1 from public.student_admissions o
                      where o.school_id = a.school_id and o.student_id = a.student_id
                        and o.left_on is null and o.entered_in_error_at is null)
     -- Only the leaving the mark records: the admission transfer_last_day()
     -- names, his newest (#1159).
     and exists (select 1 from public.transfer_last_day(a.school_id, a.student_id) d where d.admission_id = a.id)
     and not exists (select 1 from public.transfer_udise_releases r where r.admission_id = a.id)
     -- Only the children the person admits (#1814).
     and a.student_id in (select public.children_i_admit())
   order by a.left_on, st.full_name;
end;
$$;
