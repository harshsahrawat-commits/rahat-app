-- The office's UDISE+ reminder could not be cleared for a child who left
-- twice within 60 days (#1159). Aarav leaves, is admitted again, and leaves
-- again a month later: transfer_udise_waiting() listed both of his leavings,
-- but "Marked in UDISE+" (mark_udise_released()) marks only his newest one,
-- the admission transfer_last_day() names, so the first reminder stayed for
-- good. The reminder now lists only that same admission, so one press clears
-- it. Only this function changes; its grants and the mark stay as they were.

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
     -- Only the leaving the mark records: the admission transfer_last_day()
     -- names, his newest (#1159).
     and exists (select 1 from public.transfer_last_day(a.school_id, a.student_id) d where d.admission_id = a.id)
     and not exists (select 1 from public.transfer_udise_releases r where r.admission_id = a.id)
   order by a.left_on, st.full_name;
end;
$$;
revoke execute on function public.transfer_udise_waiting(uuid) from public, anon;
grant execute on function public.transfer_udise_waiting(uuid) to authenticated;
comment on function public.transfer_udise_waiting(uuid) is
  'For the office''s Waiting for you (L8): each child whose recorded last day has come within 60 days and who is not yet marked released in UDISE+ for that admission, only for his newest leaving, the one Marked in UDISE+ records (#1159), with the standing transfer certificate of that stay at the school (issued since his admission), its number and date, which UDISE+ asks for. For the admin and whoever records a child leaving (pupils.admit).';
