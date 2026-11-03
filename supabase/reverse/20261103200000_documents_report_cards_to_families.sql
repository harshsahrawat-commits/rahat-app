-- Reverse of migration 20261103200000_documents_report_cards_to_families.sql:
-- removes the Class teacher's tap that shows a Section's report cards to the
-- families (share_with_families() and report_card_releases), puts
-- finish_issue() back as 20261103180000_documents_section_report_cards.sql
-- made it, parent_child_documents() as
-- 20261103160000_documents_child_documents.sql made it, and
-- release_section_report_cards() as 20261101200000_documents_core.sql made
-- it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The record of which Sections' cards were shown for which
-- term, so a card printed later for such a term no longer shows at once.
-- Cards already shown stay shown: the moment a family first saw a card is
-- frozen with the rest of the issued document (issued_documents_guard()).
-- Remarks already shared stay shared, as share_section_remarks() always
-- kept them.

set lock_timeout = '10s';

-- The functions first, so nothing still names the table.

create or replace function public.finish_issue(p_issue uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.issued_documents i set pdf_file_id = p_file, printed_at = now()
   where i.id = p_issue and i.pdf_file_id is null
     and exists (select 1 from public.files f where f.id = p_file and f.school_id = i.school_id
                  and f.content_type = 'application/pdf');
  if not found then
    raise exception 'this issue is already printed, or the file is not this school''s PDF'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  update public.document_issue_requests r
     set closed_at = now(), closed_by = i.issued_by, outcome = 'issued', issued_document_id = i.id
    from public.issued_documents i
   where i.id = p_issue and i.source_document_id is not null
     and r.document_id = i.source_document_id and r.school_id = i.school_id and r.closed_at is null;
  update public.report_card_requests q
     set status = 'issued', issued_document_id = i.id, reply = null, replied_by = null, replied_at = null
    from public.issued_documents i
   where i.id = p_issue and i.kind = 'report_card' and i.term_id is not null
     and q.student_id = i.student_id and q.term_id = i.term_id and q.school_id = i.school_id;
end;
$$;
revoke execute on function public.finish_issue(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_issue(uuid, uuid) to service_role;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. A request to issue its document closes as issued, and a report card''s row for its child and term reads issued. The service role only.';

drop function public.parent_child_documents(uuid);

create function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  left join public.issued_documents prev
         on prev.id = i.replaces_id and prev.family_visible_from is not null and prev.family_visible_from <= now()
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_at desc, i.number desc;
$$;
revoke execute on function public.parent_child_documents(uuid) from public, anon;
grant execute on function public.parent_child_documents(uuid) to authenticated;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too) and the number of the printed correction that replaced it.';

create or replace function public.release_section_report_cards(p_section uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_count integer;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.my_responsibilities() r
     where r.school_id = v_school and r.code = 'class_teacher' and r.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section releases its report cards'
      using errcode = 'insufficient_privilege', hint = 'documents_not_class_teacher';
  end if;
  update public.issued_documents i set family_visible_from = now()
   where i.school_id = v_school and i.kind = 'report_card'
     and i.session_id = (select sch.current_session_id from public.schools sch where sch.id = v_school)
     and i.pdf_file_id is not null and i.family_visible_from is null
     and i.student_id in (
       select e.student_id from public.enrollments e
        where e.school_id = v_school and e.section_id = p_section
          and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)
     );
  get diagnostics v_count = row_count;
  if v_count > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, public.my_staff_id(v_school), 'section', p_section, 'report_cards.released',
            jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.release_section_report_cards(uuid) from public, anon;
grant execute on function public.release_section_report_cards(uuid) to authenticated;
comment on function public.release_section_report_cards(uuid) is
  'The Class teacher of a Section, after the parent-teacher meeting and in the same tap as share_section_remarks(), releases this session''s printed report cards of the children placed in it today to their families. Returns how many.';

drop function public.report_cards_to_show(uuid);
drop function public.share_with_families(uuid, uuid);

drop table public.report_card_releases;

reset lock_timeout;
