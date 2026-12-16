-- A leaving child's progress record or cover page that was filed but never
-- shown to his family is shown on a later hour (#1160). The hourly clock
-- prints and files each document, then shows it (transfer_issue_shown()),
-- trying three times at once. Once filed a document is no longer due
-- (transfer_packages_due()), so if all three tries failed (the connection
-- dropped, say) it stayed filed but hidden from Aarav's family for good, and
-- his package read one short for them. transfer_issues_unshown() lists those
-- documents, for children the clock still looks after (left within 60 days,
-- as transfer_packages_due() counts them), oldest first, and the clock shows
-- each again without printing it again. Nothing changes for any other issue.

create or replace function public.transfer_issues_unshown(p_limit integer)
returns table (issue_id uuid)
language sql stable security definer set search_path = '' as $$
  select i.id
    from public.issued_documents i
   where i.kind in ('progress_record', 'transfer_cover')
     and i.pdf_file_id is not null and i.family_visible_from is null
     and i.student_id is not null
     -- A cover page a later printed one has replaced stays as it is; a later
     -- try whose printing failed has not taken its place.
     and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
     and exists (
       select 1 from public.student_admissions a
        where a.school_id = i.school_id and a.student_id = i.student_id
          and a.left_on is not null and a.entered_in_error_at is null
          and a.left_on >= (now() at time zone 'Asia/Kolkata')::date - 60
          and i.issued_on >= a.left_on
     )
     and not exists (
       select 1 from public.student_admissions o
        where o.school_id = i.school_id and o.student_id = i.student_id
          and o.left_on is null and o.entered_in_error_at is null
     )
   order by i.issued_at, i.id
   limit greatest(coalesce(p_limit, 0), 0);
$$;
revoke execute on function public.transfer_issues_unshown(integer) from public, anon, authenticated;
grant execute on function public.transfer_issues_unshown(integer) to service_role;
comment on function public.transfer_issues_unshown(integer) is
  'For the hourly clock (#1160): a leaving child''s printed and filed progress record or transfer package cover page that his family has not been shown, for children left within 60 days and not back, and not replaced by a later printed cover page, oldest first, so the clock shows each again (transfer_issue_shown()) when every try at the time failed. Service role only.';
