-- Reverse of migration 20261222230000_fee_certificate_for_income_tax.sql: the
-- yearly fee certificate for income tax (fees, part 9) comes out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- It refuses while any certificate has been numbered, because an issued
-- document is never deleted. The school's answer of which fee heads count for
-- income tax is dropped with it: it is ticked again if the certificate comes
-- back. Everything it extended goes back to what 20261222100000,
-- 20261111060000 and 20261103200000 made it.
--
-- HOW TO USE IT: deploy application code that no longer offers the
-- certificate first; then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

do $$
begin
  if exists (select 1 from public.issued_documents where kind = 'fee_tax_certificate')
     or exists (select 1 from public.fee_tax_certificates) then
    raise exception 'fee certificates for income tax exist; this reverse would orphan them';
  end if;
end;
$$;

-- As 20261222100000 made them.
create or replace function public.issued_document_readable(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issued_documents i
     where i.id = p_issue
       and ((public.is_school_staff(i.school_id)
             and case when i.kind in ('fee_receipt', 'fee_cancellation')
                      then public.fee_child_readable(i.school_id, i.student_id)
                      else ((i.student_id is null and i.staff_id is null)
                            or i.issued_by = (select auth.uid())
                            or public.is_admin(i.school_id)
                            or i.student_id in (select public.children_in_scope('pupils.details'))
                            or (i.pdf_file_id is not null and i.staff_id in (select public.my_staff_ids()))
                            or (i.staff_id is not null and public.documents_may_issue_kind(i.school_id, null, 'letter', true)))
                 end)
            or (i.pdf_file_id is not null
                and i.staff_id in (select l.staff_id from public.my_leaving_days() l)))
  );
$$;
comment on function public.issued_document_readable(uuid) is
  'Whether the signed-in person may read an issued document. Current staff: a fee receipt or its cancellation as the child''s fees (fee_child_readable()); any other by the child''s details rule, as its issuer, as the admin, any of them for a document about nobody, the person a printed letter is about, and whoever issues relieving letters for a letter about a member of staff (20261221230000). In their last days after leaving (my_leaving_days()): a printed letter about them, such as their relieving letter.';

drop policy issued_documents_read on public.issued_documents;
-- The same rule as issued_document_readable(), written out so the child
-- scope is worked out once per read rather than once per row.
create policy issued_documents_read on public.issued_documents for select to authenticated
  using (
    (public.is_school_staff(school_id)
     and case when kind in ('fee_receipt', 'fee_cancellation')
              then public.fee_child_readable(school_id, student_id)
              else ((student_id is null and staff_id is null)
                    or issued_by = (select auth.uid())
                    or public.is_admin(school_id)
                    or student_id in (select public.children_in_scope('pupils.details'))
                    or (pdf_file_id is not null and staff_id in (select public.my_staff_ids()))
                    or (staff_id is not null and public.documents_may_issue_kind(school_id, null, 'letter', true)))
         end)
    or (staff_id is not null and pdf_file_id is not null
        and staff_id in (select l.staff_id from public.my_leaving_days() l))
  );

create or replace function public.fees_issue_shown(p_issue uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.issued_documents i set family_visible_from = now()
   where i.id = p_issue and i.kind in ('fee_receipt', 'fee_cancellation')
     and i.pdf_file_id is not null and i.family_visible_from is null;
$$;
comment on function public.fees_issue_shown(uuid) is
  'Shows a printed fee receipt or cancellation to the child''s family from now. Does nothing for any other issue or one already shown. Service role only.';

create or replace function public.fees_issue_start(
  p_school uuid, p_student uuid, p_kind text, p_title text, p_replaces uuid, p_code_hash text
) returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_session_name text;
  v_prefix text;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'the verification code''s hash is 64 hex characters'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  select ds.number_prefix into v_prefix from public.document_settings ds where ds.school_id = p_school;
  select sch.current_session_id, ses.name into v_session, v_session_name
    from public.schools sch join public.academic_sessions ses on ses.id = sch.current_session_id
   where sch.id = p_school;
  if v_prefix is null or v_session is null then
    raise exception 'set the school''s number prefix in School set-up first'
      using errcode = 'check_violation', hint = 'documents_no_prefix';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('documents.numbers:' || p_school::text || ':' || p_kind || ':' || v_session::text, 0));
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.issued_documents i
   where i.school_id = p_school and i.kind = p_kind and i.session_id = v_session;
  v_number := v_prefix || '/' || case p_kind when 'fee_receipt' then 'FR' else 'FC' end || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
  insert into public.issued_documents (school_id, kind, session_id, seq, number, title, issued_on, issued_by, student_id, replaces_id, verification_hash)
  values (p_school, p_kind, v_session, v_seq, v_number, left(btrim(p_title), 200), v_today, (select auth.uid()), p_student, p_replaces, p_code_hash)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'replaces', p_replaces));
  return query select v_id, v_number, v_today;
end;
$$;
comment on function public.fees_issue_start(uuid, uuid, text, text, uuid, text) is
  'Numbers and dates a fee receipt (FR) or its cancellation (FC) for a child, as start_issue() numbers any issue, with the signed-in keeper of fees as issuer. Called only by fees_record_payment(), fees_cancel_payment() and fees_print_again().';

create or replace function public.issued_documents_fees_current() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind in ('fee_receipt', 'fee_cancellation') and old.pdf_file_id is null and new.pdf_file_id is not null
     and not exists (
       select 1 from public.fee_payments p
        where p.school_id = new.school_id
          and ((new.kind = 'fee_receipt' and p.receipt_id = new.id)
               or (new.kind = 'fee_cancellation' and p.cancellation_id = new.id))
        for share
     ) then
    raise exception 'this receipt was given a new number; it is never printed'
      using errcode = 'check_violation', hint = 'fees_print_not_due';
  end if;
  return new;
end;
$$;

-- As 20261111060000 made it.
create or replace function public.verify_document(p_code text)
returns table (school_name text, kind text, number text, issued_on date, status text, replaced_by text, signed_copies jsonb)
language sql stable security definer set search_path = '' as $$
  select sch.name, i.kind, i.number, i.issued_on,
         case when i.pdf_file_id is null and g.withdrawn_at is not null then 'withdrawn'
              when i.pdf_file_id is null then 'waiting'
              when nxt.id is null then 'valid'
              else 'replaced' end,
         nxt.number,
         (select coalesce(jsonb_agg(jsonb_build_object(
                    'completed_on', (c.completed_at at time zone 'Asia/Kolkata')::date, 'sha256', f.sha256)
                  order by c.completed_at), '[]'::jsonb)
            from public.signed_copies c join public.files f on f.id = c.latest_file_id
           where c.issue_id = i.id and c.completed_at is not null)
  from public.issued_documents i
  join public.schools sch on sch.id = i.school_id
  left join public.document_signings g on g.issue_id = i.id and g.printed_at is not null
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  where p_code is not null and char_length(p_code) between 8 and 64
    and i.verification_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
    and (i.pdf_file_id is not null or g.id is not null);
$$;
comment on function public.verify_document(text) is
  'The public verification page: for a code from an issued document''s QR, the school''s name, the kind, the number, the date, and valid or replaced (with the number that replaced it), or waiting (collecting signatures) or withdrawn for an issue sent for signing; and the family''s signed copies of it, each with the day it completed and its fingerprint. Nothing about a child. Answers nothing for an issue neither printed nor sent for signing. For Rahat''s server (the service role) alone, which serves the public page.';

-- As 20261103200000 made it.
drop function public.child_certificates_lapsed(uuid);
drop function public.parent_child_documents(uuid);
create function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text, term text
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number, t.name
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  left join public.issued_documents prev
         on prev.id = i.replaces_id and prev.family_visible_from is not null and prev.family_visible_from <= now()
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  left join public.session_terms t on t.id = i.term_id and t.school_id = i.school_id
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_at desc, i.number desc;
$$;
revoke execute on function public.parent_child_documents(uuid) from public, anon;
grant execute on function public.parent_child_documents(uuid) to authenticated;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too), the number of the printed correction that replaced it, and a report card''s term.';

drop function public.fees_tax_certificate_data(uuid);
drop function public.fees_make_tax_certificate(uuid, uuid, integer, text);
drop function public.fees_tax_years(uuid, uuid);
drop function public.fees_tax_state_of(uuid, uuid, integer);
drop function public.fees_tax_right(uuid);
drop function public.fees_tax_stands(uuid);
drop function public.fees_tax_lines_of(uuid, uuid, integer);
drop function public.fees_tax_mine(uuid, uuid);
drop function public.fees_tax_year_of(date);

drop table public.fee_tax_certificate_lines;
drop table public.fee_tax_certificates;
drop function public.fee_tax_certificates_guard();

alter table public.issued_documents drop constraint issued_documents_kind_check;
alter table public.issued_documents add constraint issued_documents_kind_check
  check (public.documents_kind_code(kind) is not null
         or kind in ('progress_record', 'transfer_cover', 'fee_receipt', 'fee_cancellation'));
alter table public.issued_documents drop constraint issued_documents_fees_check;
alter table public.issued_documents add constraint issued_documents_fees_check
  check (kind not in ('fee_receipt', 'fee_cancellation')
         or (student_id is not null and source_document_id is null and staff_id is null and layout_id is null));

alter table public.fee_heads drop column counts_for_tax;

reset lock_timeout;
