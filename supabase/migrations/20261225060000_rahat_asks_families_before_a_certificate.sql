-- Rahat asks a child's family by itself to check his details before a
-- certificate about him, one the family asks the school for or one the
-- school starts itself (Harsh, 22 December 2026: "or any other important or
-- basically any form or any process ... Rahat should automatically send a
-- notification to the parents and basically have them look at the current
-- existing details").
--
-- WHY THIS EXISTS. 20261225040000 asks before CBSE and before a transfer
-- certificate. A bonafide or character certificate carries the same name,
-- date of birth and parents' names to a passport office or a bank, and
-- nobody asked the family whether they are right.
--
-- Mr Khan (father of Zoya in 3-A) asks for her bonafide certificate, for her
-- passport. "Check Zoya's details" is on his page at once, for "Bonafide
-- certificate", unless he confirmed them in the last 30 days. When the
-- certificate is issued, or he takes his request back with nothing on its way
-- to be issued, the check goes: it is no longer needed for that.
--
-- WHAT IT DOES.
--   §1 family_confirm_asks: a third form, "certificate", with the family's
--      request or the document it is for; and certificate_ask_counts(),
--      whether that certificate is still to come. An ask the family's
--      confirmation found no longer needed stays answered, though its
--      certificate comes back: family_confirmations.asks_set_aside.
--   §2 ask_family_before_certificate(): the ask itself. None after the
--      child's last day (the family can change nothing then) nor when the
--      family confirmed in the 30 days before, as for the other forms, nor
--      while an ask for the same certificate still counts.
--   §3 When it asks: as the family asks for the certificate; as somebody who
--      admits children or issues certificates starts one from the school's
--      own; and as anyone else sends one to be issued. A teacher trying one
--      in her own Workspace tells the family nothing. Never for the document
--      that answers a family's open request, asked for already, nor for a
--      transfer certificate, which its last day asks for. The family and the
--      child's teachers read what it is for, so it is named only as one of
--      the school's own certificates; one in the family's own words, or a page
--      a colleague wrote herself, reads "Certificate".
--   §4 family_confirm_state() again: such an ask counts only while its
--      certificate is still to come, as #1639 settled for the transfer
--      certificate; and it may leave one form's asks out, for §5.
--   §5 board_registration() again: a family that confirmed for CBSE stays
--      confirmed there when a certificate asks it to look once more.
-- An unconfirmed child blocks nothing: his certificate can still be issued.
--
-- Backward compatible: three new columns that fill themselves or may be empty,
-- one more value the form may take, new functions and triggers, and two functions that answer as
-- before until a certificate has asked somebody. A family sees the ask where
-- it sees every other, "Needed for: Bonafide certificate"; no screen changes.
-- Its reverse,
-- supabase/reverse/20261225060000_rahat_asks_families_before_a_certificate.sql,
-- takes them away and puts the two functions back.

set lock_timeout = '10s';

-- ─── §1 what a certificate's ask is for ──────────────────────────────────────
alter table public.family_confirm_asks
  drop constraint family_confirm_asks_form_check,
  add constraint family_confirm_asks_form_check
    check (form in ('board_registration', 'transfer_certificate', 'certificate')),
  add column request_id uuid,
  add column document_id uuid,
  -- A request goes only with its school; a document may be removed for good
  -- 30 days after it was deleted, and its ask stays on record.
  add constraint family_confirm_asks_request_fkey foreign key (request_id, school_id)
    references public.certificate_requests (id, school_id) on delete cascade,
  add constraint family_confirm_asks_document_fkey foreign key (document_id, school_id)
    references public.workspace_documents (id, school_id) on delete set null (document_id),
  add constraint family_confirm_asks_certificate_check
    check ((request_id is null and document_id is null) or (form is not distinct from 'certificate' and num_nonnulls(request_id, document_id) = 1));
comment on column public.family_confirm_asks.form is
  'The official form Rahat asked the family for by itself (ask_families_before_forms(), 20261225040000; ask_family_before_certificate(), 20261225060000); empty when somebody in the office asked.';
comment on column public.family_confirm_asks.request_id is
  'The family''s own request for the certificate this ask is for (20261225060000).';
comment on column public.family_confirm_asks.document_id is
  'The document this ask is for, a certificate the school started itself (20261225060000); empty once that document is removed for good.';
create index family_confirm_asks_request_idx on public.family_confirm_asks (request_id) where request_id is not null;
create index family_confirm_asks_document_idx on public.family_confirm_asks (document_id) where document_id is not null;

-- Mr Khan's certificate is issued, so its check goes; two days later he
-- confirms Zoya's details anyway, and the next day the office sends the same
-- certificate again. His page showed no ask then, so asks_seen_until does not
-- answer it: the confirmation keeps, by itself, which asks no longer counted.
alter table public.family_confirmations add column asks_set_aside uuid[] not null default '{}';
comment on column public.family_confirmations.asks_set_aside is
  'Rahat''s asks for a certificate that was no longer to come when the family confirmed: this answers them too, should the certificate come back (certificate_ask_counts(), 20261225060000).';

-- A request's certificate is to come while the request is open, and, taken
-- back or not, while a document made for it is on its way. A document's own is
-- until the document is deleted, issued, or sent for another child: the same
-- page may be. One on its way counts though its maker deleted the working copy.
create or replace function public.certificate_ask_counts(p_ask uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_confirm_asks k
    where k.id = p_ask and k.form = 'certificate' and case
      when k.request_id is not null then exists (
        select 1 from public.certificate_requests r
        where r.id = k.request_id
          and ((r.taken_back_at is null and r.closed_at is null)
               or public.certificate_request_document_state(r.document_id, r.replaced_document_ids) in ('waiting', 'signing'))
      )
      else public.certificate_request_document_state(k.document_id, '{}') <> 'none'
        and not exists (
          select 1 from public.issued_documents i
          where i.source_document_id = k.document_id and i.pdf_file_id is not null and i.issued_at >= k.asked_at
        )
        and not exists (
          select 1 from public.document_issue_requests q
          where q.document_id = k.document_id and q.student_id is distinct from k.student_id and q.sent_at >= k.asked_at
        )
    end
    and not exists (
      select 1 from public.family_confirmations c
      where c.student_id = k.student_id and k.id = any (c.asks_set_aside)
        and public.family_word_counts(k.student_id, c.confirmed_by_user)
    )
  );
$$;
revoke execute on function public.certificate_ask_counts(uuid) from public, anon, authenticated, service_role;
comment on function public.certificate_ask_counts(uuid) is
  'Whether the certificate one of Rahat''s asks is for is still to come: the family''s request open or its document on its way, or the school''s own document not deleted, issued or sent for another child since; never again once the family confirmed while it was not. Asks nothing of the caller, so for the functions of 20261225060000 only.';

create or replace function public.confirmation_sets_asks_aside() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.asks_set_aside := array(
    select k.id from public.family_confirm_asks k
    where k.student_id = new.student_id and k.form = 'certificate' and not public.certificate_ask_counts(k.id)
  );
  return new;
end;
$$;
revoke execute on function public.confirmation_sets_asks_aside() from public, anon, authenticated, service_role;
comment on function public.confirmation_sets_asks_aside() is
  'As a family confirms a child''s details, the confirmation keeps which of Rahat''s asks for a certificate no longer counted, so one whose certificate comes back is not asked again. 20261225060000.';
create trigger confirmation_sets_asks_aside
  before insert on public.family_confirmations
  for each row execute function public.confirmation_sets_asks_aside();

-- ─── §2 the ask ──────────────────────────────────────────────────────────────
create or replace function public.ask_family_before_certificate(
  p_school uuid, p_student uuid, p_certificate text, p_request uuid, p_document uuid
) returns void
language sql security definer set search_path = '' as $$
  insert into public.family_confirm_asks (school_id, student_id, reason, form, request_id, document_id, asked_by, asked_by_name)
  select s.school_id, s.id, p_certificate, 'certificate', p_request, p_document, null, 'Rahat'
  from public.students s
  where s.id = p_student and s.school_id = p_school and s.archived_at is null
    and public.child_still_at_school(s.school_id, s.id)
    -- The 30 days of family_forms_due().
    and not exists (
      select 1 from public.family_confirmations c
      where c.student_id = s.id
        and c.confirmed_at >= ((now() at time zone 'Asia/Kolkata')::date - 30)::timestamp at time zone 'Asia/Kolkata'
        and public.family_word_counts(s.id, c.confirmed_by_user)
    )
    -- A request is one child's, and one page's ask counts no longer once it is
    -- sent for another child, so neither can be another child's ask here.
    and not exists (
      select 1 from public.family_confirm_asks k
      where (k.request_id = p_request or k.document_id = p_document)
        and public.certificate_ask_counts(k.id)
    );
$$;
revoke execute on function public.ask_family_before_certificate(uuid, uuid, text, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.ask_family_before_certificate(uuid, uuid, text, uuid, uuid) is
  'Rahat asks a child''s family to check his details before a certificate, named as the family reads it, for the request or the document it is for: once while that certificate is to come, never after his last day, and not when the family confirmed in the last 30 days. For the triggers of 20261225060000 only.';

-- ─── §3 when it asks ─────────────────────────────────────────────────────────
-- Whether a document was started for a family's own request, still open, which
-- asked then. One sent after its request was taken back or answered is the
-- school's own. The document names the request's child, and is sent for no
-- other (send_document_to_be_issued()).
create or replace function public.certificate_belongs_to_request(p_document uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.certificate_requests r
    where r.taken_back_at is null and r.closed_at is null
      and p_document = any (r.replaced_document_ids || r.document_id)
  );
$$;
revoke execute on function public.certificate_belongs_to_request(uuid) from public, anon, authenticated, service_role;
comment on function public.certificate_belongs_to_request(uuid) is
  'Whether a document was started for a certificate the child''s family asked for and still waits for, one it replaced included. For the triggers of 20261225060000 only.';

create or replace function public.certificate_request_asks_family() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_spaces constant text := '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+';
  v_name text;
begin
  -- The request holds the family's own words, up to 100 letters, for whoever
  -- admits children alone; the child's teachers read an ask's reason. So it
  -- is one of the school's names, matched as the office's page matches them
  -- (certificateNamed() in lib/documents/certificate-requests.ts, whose
  -- spaces are those of transfer_is_tc_title()), or "Certificate".
  select l.name into v_name from public.document_layouts l
  where l.school_id = new.school_id and l.kind = 'certificate' and l.status = 'active'
    and lower(btrim(regexp_replace(l.name, v_spaces, ' ', 'g'))) = lower(btrim(regexp_replace(new.certificate, v_spaces, ' ', 'g')))
  limit 1;
  perform public.ask_family_before_certificate(new.school_id, new.student_id, coalesce(v_name, 'Certificate'), new.id, null);
  return null;
end;
$$;
revoke execute on function public.certificate_request_asks_family() from public, anon, authenticated, service_role;
comment on function public.certificate_request_asks_family() is
  'As a family asks for a certificate, Rahat asks it to check the child''s details, naming the certificate only when it is one of the school''s in use. 20261225060000.';
create trigger certificate_request_asks_family
  after insert on public.certificate_requests
  for each row execute function public.certificate_request_asks_family();

create or replace function public.certificate_started_asks_family() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select l.name into v_name from public.document_layouts l
  where l.id = new.layout_id and l.kind = 'certificate' and not public.transfer_is_tc_title(l.name);
  if v_name is null or public.certificate_belongs_to_request(new.id) then
    return null;
  end if;
  -- Anyone else's waits until it is sent to be issued.
  if new.student_id in (select public.children_in_scope('pupils.admit'))
     or public.documents_may_issue_kind(new.school_id, new.student_id, 'certificate', false) then
    perform public.ask_family_before_certificate(new.school_id, new.student_id, v_name, null, new.id);
  end if;
  return null;
end;
$$;
revoke execute on function public.certificate_started_asks_family() from public, anon, authenticated, service_role;
comment on function public.certificate_started_asks_family() is
  'As somebody who admits children or issues certificates starts one for a child from the school''s own, Rahat asks his family to check his details; not for a transfer certificate, nor for one that answers the family''s request. 20261225060000.';
-- Runs as the press ends: make_requested_certificate() makes the document
-- first and only then writes it on the family's request.
create constraint trigger certificate_started_asks_family
  after update of student_id on public.workspace_documents
  deferrable initially deferred
  for each row
  when (old.student_id is null and new.student_id is not null and new.layout_id is not null)
  execute function public.certificate_started_asks_family();

create or replace function public.certificate_sent_asks_family() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_space constant text := '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]';
  v_name text;
  v_child text;
begin
  select l.name into v_name
  from public.workspace_documents d
  join public.document_layouts l on l.id = d.layout_id and l.kind = 'certificate'
  where d.id = new.document_id;
  -- One of the school's own is what the school calls it. Its title ends with
  -- the child's name ("Sports certificate, Arun T.C."), and the title is all
  -- there is of a page somebody wrote herself; so his name is taken out of it
  -- first, or his initials would read as a transfer certificate's. It stays
  -- where only its first or last letter makes "T.C." with the one beside it:
  -- "T.C. Arun" is a transfer certificate of C. Arun's.
  if v_name is null then
    select '\m(?:(?!c\M)|(?<!\mt\.?' || v_space || '?))'
        || string_agg(w.word, '[^[:alnum:]]*' order by w.n)
        || '\M(?:(?<!\mt)|(?!\.?' || v_space || '?c\M))'
      into v_child
    from public.students s, regexp_split_to_table(s.full_name, '[^[:alnum:]]+') with ordinality w(word, n)
    where s.id = new.student_id and w.word <> '';
  end if;
  if public.transfer_is_tc_title(coalesce(v_name, regexp_replace(new.title, v_child, ' ', 'gi'), new.title))
     or public.certificate_belongs_to_request(new.document_id) then
    return null;
  end if;
  -- The title is the sender's own words, so her page is only a certificate.
  perform public.ask_family_before_certificate(new.school_id, new.student_id, coalesce(v_name, 'Certificate'), null, new.document_id);
  return null;
end;
$$;
revoke execute on function public.certificate_sent_asks_family() from public, anon, authenticated, service_role;
comment on function public.certificate_sent_asks_family() is
  'As a certificate about a child is sent to be issued, Rahat asks his family to check his details, unless its ask for that document still counts; not for a transfer certificate, by the school''s name for it or, on a page somebody wrote herself, by its title without the child''s name; nor for one that answers the family''s request. 20261225060000.';
create trigger certificate_sent_asks_family
  after insert on public.document_issue_requests
  for each row
  when (new.kind = 'certificate' and new.student_id is not null)
  execute function public.certificate_sent_asks_family();

-- ─── §4 an ask for a certificate no longer coming ────────────────────────────
-- family_confirm_state() of 20261225040000, with the certificate's own line
-- and, for §5, a form to leave out.
-- One function with a second value, not a new one it calls: the Students page
-- reads it for every child of the school, and calling another inside took
-- five seconds in place of two for 3,360 children.
drop function public.family_confirm_state(uuid);
create function public.family_confirm_state(p_student uuid, p_leave_out text default null)
returns table (
  needed_since timestamptz,
  reason text,
  confirmed_at timestamptz,
  confirmed_by_name text,
  confirmed_by_relation text
)
language sql stable security definer set search_path = '' as $$
  with ask as (
    select k.asked_at, k.reason
    from public.family_confirm_asks k
    where k.student_id = p_student
      and k.form is distinct from coalesce(p_leave_out, '')
      and case k.form
        when 'transfer_certificate' then exists (
          select 1 from public.transfer_last_day(k.school_id, k.student_id) l
          where (l.recorded or l.last_day >= (now() at time zone 'Asia/Kolkata')::date)
            and k.asked_at >= (l.last_day - 60)::timestamp at time zone 'Asia/Kolkata'
        )
        when 'certificate' then public.certificate_ask_counts(k.id)
        else true
      end
    order by k.asked_at desc
    limit 1
  ),
  since as (
    select greatest(public.family_session_since(s.school_id), (select ask.asked_at from ask)) as at
    from public.students s
    where s.id = p_student
  ),
  done as (
    select c.confirmed_at, c.confirmed_by_name, c.confirmed_by_relation
    from since
    join public.family_confirmations c on c.student_id = p_student and c.confirmed_at >= since.at
    left join ask on true
    where (ask.asked_at is null or c.asks_seen_until >= ask.asked_at)
      and public.family_word_counts(p_student, c.confirmed_by_user)
    order by c.confirmed_at desc
    limit 1
  )
  select nullif(since.at, '-infinity'::timestamptz),
         -- A new session after the ask starts a fresh round, with no reason.
         (select ask.reason from ask where ask.asked_at = since.at),
         done.confirmed_at, done.confirmed_by_name, done.confirmed_by_relation
  from since
  left join done on true;
$$;
revoke execute on function public.family_confirm_state(uuid, text) from public, anon, authenticated, service_role;
comment on function public.family_confirm_state(uuid, text) is
  'One child''s confirmation: from when it is due, the school''s reason when an ask made it due, and the family''s confirmation since, if any, Rahat''s asks for one form left out when it is named. Rahat''s own ask for a transfer certificate counts only while the last day it was for stands, and one for another certificate only while that certificate is still to come. Asks nothing of the caller, so for the functions of 20261222185000, 20261225040000 and 20261225060000 only.';

-- ─── §5 the office's page ────────────────────────────────────────────────────
-- 20261225040000's, whole, but for the line that reads the confirmation.
create or replace function public.board_registration(p_school uuid)
returns table (
  section_id uuid,
  standard_level integer,
  asks_from date,
  asks_until date,
  children jsonb
)
-- Without jit off, Postgres compiled this on every call: four seconds of the
-- five it took for 1,120 children in a school of 3,360.
language sql stable security definer set search_path = '' set jit = off as $$
  -- One row a Section, never one a child: an answer is cut at 1,000 rows on
  -- its way to the page. A date of birth and the parents' names only to
  -- whoever reads them on the child's record (child_record()).
  with today as (
    select (now() at time zone 'Asia/Kolkata')::date as day
  ),
  reach as materialized (
    select
      p_school in (select public.schools_i_admin()) as admin,
      array(select public.children_in_scope('pupils.details')) as details,
      array(select public.children_in_scope('pupils.family')) as family
  ),
  kids as materialized (
    select s.id, s.school_id, s.full_name, s.admission_no, s.date_of_birth, s.father_name, s.mother_name,
           place.section_id, place.standard_level,
           r.admin or s.id = any (r.details) as sees_details,
           r.admin or s.id = any (r.family) as sees_family
    from public.students s
    cross join reach r
    join public.schools sc on sc.id = s.school_id
    cross join today t
    cross join lateral (
      select e.section_id, cl.standard_level
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = e.school_id
      where e.student_id = s.id and e.school_id = s.school_id and e.session_id = sc.current_session_id
        and e.valid_from <= t.day and (e.valid_to is null or e.valid_to >= t.day)
      order by e.valid_from desc
      limit 1
    ) place
    where s.school_id = p_school and s.archived_at is null
      and public.school_board(sc.board) = 'cbse'
      and place.standard_level between 9 and 12
      and s.id in (select public.children_in_scope('pupils.admit'))
  ),
  forms as (
    -- What the family wrote when it applied, for a child who came by the
    -- admission form.
    select distinct on (a.student_id) a.student_id,
           concat_ws(' ', a.first_name, a.last_name) as name, a.date_of_birth, a.apaar_id, a.apaar_declined
    from public.admission_applications a
    where a.school_id = p_school and a.status = 'accepted'
      and a.student_id in (select kids.id from kids)
    order by a.student_id, a.updated_at desc
  )
  select kids.section_id, kids.standard_level, w.opens_on, w.closes_on,
         jsonb_agg(jsonb_build_object(
           'id', kids.id,
           'name', kids.full_name,
           'admission_no', kids.admission_no,
           'sees_details', kids.sees_details,
           'date_of_birth', case when kids.sees_details then kids.date_of_birth end,
           'sees_family', kids.sees_family,
           'father_name', case when kids.sees_family then kids.father_name end,
           'mother_name', case when kids.sees_family then kids.mother_name end,
           'apaar_id', (select i.value from public.identity_claims i
                        where i.school_id = kids.school_id and i.student_id = kids.id
                          and i.claim_type = 'apaar' and i.valid_to is null),
           'form', case when f.student_id is not null then jsonb_build_object(
             'name', f.name,
             'date_of_birth', case when kids.sees_details then f.date_of_birth end,
             'apaar_id', f.apaar_id,
             'apaar_declined', f.apaar_declined) end,
           -- Which of these details the office already asked the family to
           -- check, and when last, while it waits for them.
           'asked', coalesce((
             select jsonb_object_agg(k.field, k.at) from (
               select d.field, max(d.asked_at) as at from public.family_detail_checks d
               where d.student_id = kids.id
                 and d.field in ('full_name', 'date_of_birth', 'father_name', 'mother_name')
                 and public.family_detail_check_open(d.student_id, d.field, d.asked_at)
               group by d.field
             ) k), '{}'::jsonb),
           -- He leaves before the window ends, so Rahat does not ask for
           -- him (family_forms_due()).
           'leaves_on', case when l.last_day between t.day and w.closes_on then l.last_day end,
           -- A parent with a sign-in that is still the child's: without one
           -- an ask reaches nobody.
           'on_rahat', exists (
             select 1 from public.student_guardians sg
             join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
             where sg.student_id = kids.id and g.user_id is not null
               and public.family_word_counts(kids.id, g.user_id)),
           'needed_since', c.needed_since,
           'confirmed_at', c.confirmed_at,
           'confirmed_by_name', c.confirmed_by_name,
           'confirmed_by_relation', c.confirmed_by_relation
         ) order by kids.full_name, kids.id)
  from kids
  cross join today t
  -- This year's days, or next year's once they have passed.
  cross join lateral (
    select x.opens_on, x.closes_on
    from generate_series(extract(year from t.day)::integer, extract(year from t.day)::integer + 1) y
    cross join lateral public.board_form_window(p_school, y) x
    where x.closes_on >= t.day
    order by x.closes_on
    limit 1
  ) w
  -- A certificate's ask is not the board's (family_confirm_state()).
  cross join lateral public.family_confirm_state(kids.id, 'certificate') c
  left join lateral public.transfer_last_day(kids.school_id, kids.id) l on true
  left join forms f on f.student_id = kids.id
  where public.child_still_at_school(kids.school_id, kids.id)
  group by kids.section_id, kids.standard_level, w.opens_on, w.closes_on;
$$;
revoke execute on function public.board_registration(uuid) from public, anon, service_role;
grant execute on function public.board_registration(uuid) to authenticated;
comment on function public.board_registration(uuid) is
  'Board registration, for the office and the admin of a CBSE school: by today''s Section of Classes IX to XII, the children in the caller''s pupils.admit reach still at the school, each with what CBSE needs (names, date of birth, APAAR ID), what the admission form said, what the family was already asked to check, his last day when it comes before the window ends, whether a parent is on Rahat and whether the family has confirmed, an ask for a certificate left aside; and the days Rahat asks them (this year''s, or next year''s once passed). No row for anyone else or for a school of another board; 20261225040000, 20261225060000.';

reset lock_timeout;
