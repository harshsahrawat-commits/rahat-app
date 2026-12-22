-- Fees, part 9: the yearly fee certificate for income tax (the office and
-- Accounts plan, piece B7; planning/fees/fee-certificate-plan.md; docs/fees.md).
--
-- WHY THIS EXISTS. In April Sunita Mehta needs a certificate of the tuition
-- fees she paid for Kabir from April to March, for her income tax, and today
-- Mr Arun, NextGen's accountant, adds up her receipts and types it by hand.
-- Rahat already holds every receipt (20261222100000), so it can add them up
-- itself and number the certificate with a check code. The owner asked for it
-- on 22 December 2026.
--
-- THE RULE IT FOLLOWS (checked 22 December 2026). A parent may claim the
-- tuition fees paid to a school in India for a child's full-time education,
-- but no development fee, donation or payment like them: section 123 and
-- Schedule XV, paragraph 1(q), of the Income-tax Act, 2025, for payments from
-- 1 April 2026, and section 80C(2)(xvii) of the Income-tax Act, 1961, for
-- those before. What counts is what was paid between 1 April and 31 March,
-- whichever month the fee was for. Which law is named is the printed page's
-- wording, not kept here.
--
-- The owner decided:
--   30 Nov  (B7) The family downloads it, with a number and a check code.
--   2 Dec   Fee heads are the school's own settings, never assumed. So the
--           school says of each head whether it counts for income tax, and
--           Rahat makes no certificate while a head that was paid has no
--           answer.
--   2 Dec   A child's fees are seen by the family, Accounts, the admin, the
--           child's own Class teacher and the principal.
--
-- WHAT IT DOES.
--   §1 fee_heads.counts_for_tax: the school's answer for each head; empty
--      until it is given.
--   §2 A kind of issued document Rahat numbers itself, fee_tax_certificate
--      (FT, NGPS/FT/2026-27/0001), with fee_tax_certificates and
--      fee_tax_certificate_lines: the year, the day it counts to, and each
--      payment and head it counted, write-once.
--   §3 fees_tax_years(): a child's tax years, each with whether a certificate
--      can be made, is up to date, or waits for the school's answer.
--      fees_make_tax_certificate(): gives the certificate that is still right,
--      or numbers a new one, which replaces the earlier one.
--   §4 For Rahat's server: fees_tax_certificate_data() is what it prints;
--      fees_issue_shown() shows it to the family.
--   §5 A certificate that counted a payment since returned or cancelled no
--      longer stands: the check page answers "lapsed", never "valid", and the
--      family's documents say so (parent_child_documents(), "stands").
--   §6 It is read by whoever may see the child's fees, as a receipt is.
--
-- WHO MAKES ONE. The child's own family, and whoever keeps fees for a parent
-- at the window, with the module on. The principal and the Class teacher see
-- the child's fees but make no certificate and are given no list of years.
-- The two new tables are read and written only through the functions.
--
-- HINTS raised here, put into words by the screens: fees_not_yours,
-- fees_tax_heads, fees_tax_nothing, fees_tax_making, fees_print_not_due, and
-- the documents' documents_no_prefix.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new empty column on fee_heads, new
-- tables and functions that app never calls, and a new kind no row holds
-- yet; parent_child_documents() gains a last column, so its readers still
-- find theirs; the check page already answers "not found" to a state it has
-- no words for (lib/documents/check.ts), never "valid".
--
-- REVERSE: supabase/reverse/20261222230000_fee_certificate_for_income_tax.sql.

set lock_timeout = '10s';

-- ─── §1 which heads count ───────────────────────────────────────────────────

alter table public.fee_heads add column counts_for_tax boolean;
comment on column public.fee_heads.counts_for_tax is
  'Whether what is paid under this head counts on the fee certificate for income tax: the school''s own answer (tuition does; a development fee, a donation or the bus does not). Empty until the school says, and no certificate is made while a head that was paid is empty.';

-- ─── §2 the certificate ─────────────────────────────────────────────────────

alter table public.issued_documents drop constraint issued_documents_kind_check;
alter table public.issued_documents add constraint issued_documents_kind_check
  check (public.documents_kind_code(kind) is not null
         or kind in ('progress_record', 'transfer_cover', 'fee_receipt', 'fee_cancellation', 'fee_tax_certificate'));
alter table public.issued_documents drop constraint issued_documents_fees_check;
alter table public.issued_documents add constraint issued_documents_fees_check
  check (kind not in ('fee_receipt', 'fee_cancellation', 'fee_tax_certificate')
         or (student_id is not null and source_document_id is null and staff_id is null and layout_id is null));

-- 20261222100000's, and the fee certificate for income tax (FT).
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
  v_number := v_prefix || '/'
    || case p_kind when 'fee_receipt' then 'FR' when 'fee_tax_certificate' then 'FT' else 'FC' end
    || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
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
  'Numbers and dates a fee receipt (FR), its cancellation (FC) or a fee certificate for income tax (FT) for a child, as start_issue() numbers any issue, with the signed-in person as issuer. Called only by fees_record_payment(), fees_cancel_payment(), fees_print_again() and fees_make_tax_certificate(), which check who is asking.';

-- A certificate: the tax year it is for and the day it counts to.
create table public.fee_tax_certificates (
  issue_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The year the tax year starts: 2026 for 1 April 2026 to 31 March 2027.
  tax_year integer not null,
  -- It counts what was received from 1 April to this day: 31 March once the
  -- year is over, the day it was made while the year runs.
  paid_to date not null,
  total numeric(12, 2) not null,
  -- The child's name as it prints it: a name put right since asks for a new one.
  name text not null,
  -- Heads paid in the year that the school says do not count, named on the page.
  left_out text[] not null default '{}',
  made_at timestamptz not null default clock_timestamp(),
  unique (issue_id, school_id),
  foreign key (issue_id, school_id) references public.issued_documents(id, school_id),
  constraint fee_tax_certificates_year_check check (
    tax_year between 2000 and 2100
    and paid_to between make_date(tax_year, 4, 1) and make_date(tax_year + 1, 3, 31)
  ),
  constraint fee_tax_certificates_total_check check (total > 0)
);
create index fee_tax_certificates_school_idx on public.fee_tax_certificates (school_id, tax_year);
comment on table public.fee_tax_certificates is
  'A child''s fee certificate for income tax (docs/fees.md, part 9): the tax year (the year it starts), the day it counts to, the total, the child''s name as printed and the heads paid but not counted. The child is the issued document''s. Write-once. Read and written only through the fee functions.';

-- What it counted, with its own copy of each head's name and amount, and the
-- receipt it names: a receipt whose printing failed is given a new number
-- (fees_print_again()), and a certificate that names the old one is then out
-- of date.
create table public.fee_tax_certificate_lines (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  issue_id uuid not null,
  payment_id uuid not null,
  receipt_id uuid not null,
  head_id uuid not null,
  head text not null,
  amount numeric(12, 2) not null,
  unique (issue_id, payment_id, head_id),
  foreign key (issue_id, school_id) references public.fee_tax_certificates(issue_id, school_id),
  foreign key (payment_id, school_id) references public.fee_payments(id, school_id),
  foreign key (receipt_id, school_id) references public.issued_documents(id, school_id),
  foreign key (head_id, school_id) references public.fee_heads(id, school_id),
  constraint fee_tax_certificate_lines_amount_check check (amount > 0)
);
create index fee_tax_certificate_lines_payment_idx on public.fee_tax_certificate_lines (payment_id);
create index fee_tax_certificate_lines_receipt_idx on public.fee_tax_certificate_lines (receipt_id);
create index fee_tax_certificate_lines_head_idx on public.fee_tax_certificate_lines (head_id);
create index fee_tax_certificate_lines_school_idx on public.fee_tax_certificate_lines (school_id);
comment on table public.fee_tax_certificate_lines is
  'What a fee certificate for income tax counted: one payment and head each, all its months together, with the receipt it names. Write-once. Read and written only through the fee functions.';

alter table public.fee_tax_certificates enable row level security;
alter table public.fee_tax_certificate_lines enable row level security;
-- Nobody reads or writes them directly: through the functions only.
revoke all on public.fee_tax_certificates, public.fee_tax_certificate_lines from anon, authenticated, service_role;

create or replace function public.fee_tax_certificates_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'a fee certificate and what it counted never change'
    using errcode = 'insufficient_privilege', hint = 'fees_tax_standing';
end;
$$;
revoke execute on function public.fee_tax_certificates_guard() from public, anon, authenticated, service_role;
create trigger fee_tax_certificates_guard before update or delete on public.fee_tax_certificates
  for each row execute function public.fee_tax_certificates_guard();
create trigger fee_tax_certificate_lines_guard before update or delete on public.fee_tax_certificate_lines
  for each row execute function public.fee_tax_certificates_guard();

-- 20261222100000's, and a certificate: filed only while it is the newest of
-- its child and year and every payment it counted still stands, so a slow
-- printing never leaves the family with two, nor puts one that counts a
-- cheque returned meanwhile in place of a good one. The lock is the one every
-- fee function takes for the child, so filing waits for a new number being
-- given or a payment being cancelled.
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
  if new.kind = 'fee_tax_certificate' and old.pdf_file_id is null and new.pdf_file_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('fees.child:' || new.school_id::text || ':' || new.student_id::text, 0));
    if not exists (select 1 from public.fee_tax_certificates c where c.issue_id = new.id)
       or exists (
         select 1
           from public.fee_tax_certificates mine
           join public.fee_tax_certificates newer
             on newer.school_id = mine.school_id and newer.tax_year = mine.tax_year and newer.made_at > mine.made_at
           join public.issued_documents i on i.id = newer.issue_id and i.student_id = new.student_id
          where mine.issue_id = new.id
       )
       or not public.fees_tax_stands(new.id) then
      raise exception 'this certificate was given a new number, or a payment it counted was returned; it is never printed'
        using errcode = 'check_violation', hint = 'fees_print_not_due';
    end if;
  end if;
  return new;
end;
$$;

-- ─── §3 a child's tax years, and making a certificate ───────────────────────

-- The tax year a day falls in, as the year it starts: 31 March 2027 is 2026,
-- 1 April 2027 is 2027.
create or replace function public.fees_tax_year_of(d date) returns integer
language sql immutable set search_path = '' as $$
  select extract(year from d)::integer - case when extract(month from d) < 4 then 1 else 0 end;
$$;
revoke execute on function public.fees_tax_year_of(date) from public, anon, authenticated, service_role;

-- Whether the signed-in person makes this child's certificates: the child's
-- own family, or whoever keeps fees, with the module on.
create or replace function public.fees_tax_mine(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.fees_on(s)
     and (public.is_guardian_of(s, stu) or s in (select public.schools_i_keep_fees()));
$$;
revoke execute on function public.fees_tax_mine(uuid, uuid) from public, anon, authenticated, service_role;

-- What stands paid for a child in a tax year, by the day it was received:
-- each payment and head, all its months together, with the payment's receipt
-- and whether the head counts (empty while the school has not said).
create or replace function public.fees_tax_lines_of(s uuid, stu uuid, p_year integer)
returns table (payment_id uuid, receipt_id uuid, head_id uuid, head text, amount numeric, counts boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.receipt_id, l.head_id, l.head, sum(l.amount), h.counts_for_tax
    from public.fee_payments p
    join public.fee_payment_lines l on l.payment_id = p.id and l.school_id = p.school_id
    join public.fee_heads h on h.id = l.head_id and h.school_id = l.school_id
   where p.school_id = s and p.student_id = stu and p.status = 'received'
     and public.fees_tax_year_of(p.received_on) = p_year
   group by p.id, l.head_id, l.head, h.counts_for_tax;
$$;
revoke execute on function public.fees_tax_lines_of(uuid, uuid, integer) from public, anon, authenticated, service_role;

-- Whether every payment a certificate counted still stands. A cheque it
-- counted that the bank returned, or a payment recorded in error, ends it.
create or replace function public.fees_tax_stands(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.fee_tax_certificate_lines l
      join public.fee_payments p on p.id = l.payment_id and p.school_id = l.school_id
     where l.issue_id = p_issue and p.status <> 'received'
  );
$$;
revoke execute on function public.fees_tax_stands(uuid) from public, anon, authenticated, service_role;

-- Whether a certificate is still right for its child and year: it counts to 31
-- March if the year is over, carries the child's name as it is now, and
-- counted exactly what counts now, under the receipts those payments have now.
-- A payment since recorded, returned or cancelled, a head whose answer changed,
-- or a receipt given a new number because its printing failed, makes it out of
-- date.
create or replace function public.fees_tax_right(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.fee_tax_certificates c
      join public.issued_documents i on i.id = c.issue_id and i.school_id = c.school_id
      join public.students st on st.id = i.student_id and st.school_id = i.school_id
     where c.issue_id = p_issue
       and (c.paid_to = make_date(c.tax_year + 1, 3, 31)
            or public.fees_tax_year_of((now() at time zone 'Asia/Kolkata')::date) <= c.tax_year)
       and st.full_name = c.name
       and not exists (
         select 1
           from (select t.payment_id, t.head_id, t.receipt_id, t.amount
                   from public.fees_tax_lines_of(c.school_id, i.student_id, c.tax_year) t where t.counts) now_counts
           full join (select l.payment_id, l.head_id, l.receipt_id, l.amount
                        from public.fee_tax_certificate_lines l where l.issue_id = c.issue_id) counted
             using (payment_id, head_id)
          where (now_counts.amount, now_counts.receipt_id) is distinct from (counted.amount, counted.receipt_id))
  );
$$;
revoke execute on function public.fees_tax_right(uuid) from public, anon, authenticated, service_role;

-- Where a child's certificate for a year stands, in one word, so the screens
-- and fees_make_tax_certificate() never disagree:
--   heads    a head that was paid has no answer yet from the school
--   none     nothing that was paid counts
--   current  the last printed one is still right, and the family has it
--   hidden   it is still right, but showing it to the family failed: asked
--            for again, Rahat's server shows it
--   making   one was numbered in the last two minutes and is being printed
--   due      a certificate can be made, the first or one that replaces it
-- "printed" is the last printed one, right or not.
create or replace function public.fees_tax_state_of(
  s uuid, stu uuid, p_year integer,
  out state text, out counted numeric, out unsaid text[], out printed uuid
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_shown boolean;
  v_newest uuid;
  v_numbered timestamptz;
begin
  select coalesce(sum(t.amount) filter (where t.counts), 0),
         coalesce(array_agg(distinct t.head) filter (where t.counts is null), '{}')
    into counted, unsaid
    from public.fees_tax_lines_of(s, stu, p_year) t;
  select c.issue_id, i.family_visible_from is not null into printed, v_shown
    from public.fee_tax_certificates c
    join public.issued_documents i on i.id = c.issue_id and i.school_id = c.school_id
   where c.school_id = s and c.tax_year = p_year and i.student_id = stu and i.pdf_file_id is not null
   order by c.made_at desc
   limit 1;
  select c.issue_id, i.issued_at into v_newest, v_numbered
    from public.fee_tax_certificates c
    join public.issued_documents i on i.id = c.issue_id and i.school_id = c.school_id
   where c.school_id = s and c.tax_year = p_year and i.student_id = stu
   order by c.made_at desc
   limit 1;
  state := case
    when cardinality(unsaid) > 0 then 'heads'
    when counted = 0 then 'none'
    when public.fees_tax_right(printed) then case when v_shown then 'current' else 'hidden' end
    when v_newest is distinct from printed and v_numbered > now() - interval '2 minutes'
         and public.fees_tax_right(v_newest) then 'making'
    else 'due'
  end;
end;
$$;
revoke execute on function public.fees_tax_state_of(uuid, uuid, integer) from public, anon, authenticated, service_role;

-- A child's tax years, the newest first: every year something stands paid in
-- or that the family has a certificate for, with where it stands and the
-- newest certificate the family has.
create or replace function public.fees_tax_years(s uuid, stu uuid)
returns table (
  tax_year integer, state text, counted numeric, unsaid text[],
  issue_id uuid, number text, issued_on date, paid_to date, total numeric, stands boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fees_tax_mine(s, stu) then
    raise exception 'a child''s fee certificates are their family''s and whoever keeps fees'''
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    with given as (
      select distinct on (c.tax_year) c.tax_year, c.issue_id, i.number, i.issued_on, c.paid_to, c.total
        from public.fee_tax_certificates c
        join public.issued_documents i on i.id = c.issue_id and i.school_id = c.school_id
       where c.school_id = s and i.student_id = stu
         and i.pdf_file_id is not null and i.family_visible_from is not null
       order by c.tax_year, c.made_at desc
    ),
    years as (
      select public.fees_tax_year_of(p.received_on) as y
        from public.fee_payments p
       where p.school_id = s and p.student_id = stu and p.status = 'received'
      union
      select given.tax_year from given
    )
    select years.y, st.state, st.counted, st.unsaid,
           given.issue_id, given.number, given.issued_on, given.paid_to, given.total,
           case when given.issue_id is null then null else public.fees_tax_stands(given.issue_id) end
      from years
      cross join lateral public.fees_tax_state_of(s, stu, years.y) st
      left join given on given.tax_year = years.y
     order by years.y desc;
end;
$$;
revoke execute on function public.fees_tax_years(uuid, uuid) from public, anon, service_role;
grant execute on function public.fees_tax_years(uuid, uuid) to authenticated;
comment on function public.fees_tax_years(uuid, uuid) is
  'A child''s tax years for the fee certificate for income tax (docs/fees.md, part 9), for the child''s family and whoever keeps fees (hint fees_not_yours otherwise), the newest first: the year it starts, where it stands (heads: a head that was paid has no answer yet, named in unsaid; none: nothing paid counts; due: a certificate can be made; making: one is being printed; current: the family has one that is still right; hidden: one that is right was printed but not shown to the family yet, and asking again shows it), what counts, and the newest certificate the family has with whether every payment it counted still stands.';

-- Gives a child's certificate for a tax year. The printed one that is still
-- right comes back as it is (is_new false), so asking twice never makes two;
-- otherwise a new one is numbered for Rahat's server to print, and replaces
-- the last printed one. It counts what stands paid from 1 April to 31 March,
-- or to today while the year runs.
create or replace function public.fees_make_tax_certificate(p_school uuid, p_student uuid, p_year integer, p_code_hash text)
returns table (id uuid, number text, issued_on date, is_new boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_name text;
  v_now record;
  v_doc record;
begin
  if p_school is null or p_student is null or not public.fees_tax_mine(p_school, p_student) then
    raise exception 'a child''s fee certificate is made by their family or whoever keeps fees'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  select st.full_name into v_name from public.students st where st.id = p_student and st.school_id = p_school;
  if v_name is null or p_year is null or p_year not between 2000 and 2100 then
    raise exception 'nothing was paid in that year'
      using errcode = 'check_violation', hint = 'fees_tax_nothing';
  end if;
  -- One at a time for a child, and never while a payment is being recorded or
  -- cancelled.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || p_school::text || ':' || p_student::text, 0));
  select * into v_now from public.fees_tax_state_of(p_school, p_student, p_year);
  if v_now.state = 'heads' then
    raise exception 'the school has not said whether every fee that was paid counts for income tax'
      using errcode = 'check_violation', hint = 'fees_tax_heads';
  elsif v_now.state = 'none' then
    raise exception 'nothing paid in that year counts for income tax'
      using errcode = 'check_violation', hint = 'fees_tax_nothing';
  elsif v_now.state = 'making' then
    raise exception 'this certificate is being printed'
      using errcode = 'check_violation', hint = 'fees_tax_making';
  elsif v_now.state in ('current', 'hidden') then
    return query select i.id, i.number, i.issued_on, false from public.issued_documents i where i.id = v_now.printed;
    return;
  end if;
  select * into v_doc
    from public.fees_issue_start(
      p_school, p_student, 'fee_tax_certificate',
      'Fee certificate for income tax ' || p_year || '-' || lpad(((p_year + 1) % 100)::text, 2, '0') || ' for ' || v_name,
      v_now.printed, p_code_hash);
  -- Read once, so the total is always what its lines add up to, even if a
  -- head's answer changes meanwhile.
  with paid as materialized (
    select * from public.fees_tax_lines_of(p_school, p_student, p_year)
  ), made as (
    insert into public.fee_tax_certificates (issue_id, school_id, tax_year, paid_to, total, name, left_out)
    select v_doc.id, p_school, p_year, least(v_today, make_date(p_year + 1, 3, 31)),
           sum(paid.amount) filter (where paid.counts), v_name,
           coalesce(array_agg(distinct paid.head) filter (where paid.counts is not true), '{}')
      from paid
    having sum(paid.amount) filter (where paid.counts) > 0
    returning issue_id
  )
  insert into public.fee_tax_certificate_lines (school_id, issue_id, payment_id, receipt_id, head_id, head, amount)
  select p_school, made.issue_id, paid.payment_id, paid.receipt_id, paid.head_id, paid.head, paid.amount
    from paid cross join made
   where paid.counts;
  if not found then
    raise exception 'nothing paid in that year counts for income tax'
      using errcode = 'check_violation', hint = 'fees_tax_nothing';
  end if;
  return query select v_doc.id, v_doc.number, v_doc.issued_on, true;
end;
$$;
revoke execute on function public.fees_make_tax_certificate(uuid, uuid, integer, text) from public, anon, service_role;
grant execute on function public.fees_make_tax_certificate(uuid, uuid, integer, text) to authenticated;
comment on function public.fees_make_tax_certificate(uuid, uuid, integer, text) is
  'The child''s family, or whoever keeps fees, gets the fee certificate for income tax for a tax year (docs/fees.md, part 9): the printed one that is still right (is_new false), or a new one numbered PREFIX/FT/session/0001 for Rahat''s server to print, which replaces the last printed one. The server calls fees_issue_shown() after either, so one whose showing failed reaches the family when it is asked for again. It counts every payment that stands, by the day it was received, under the heads the school says count. Hints: fees_not_yours, fees_tax_heads, fees_tax_nothing, fees_tax_making, documents_no_prefix.';

-- ─── §4 for Rahat's server ──────────────────────────────────────────────────

-- 20261222100000's, and a fee certificate for income tax.
create or replace function public.fees_issue_shown(p_issue uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.issued_documents i set family_visible_from = now()
   where i.id = p_issue and i.kind in ('fee_receipt', 'fee_cancellation', 'fee_tax_certificate')
     and i.pdf_file_id is not null and i.family_visible_from is null;
$$;
comment on function public.fees_issue_shown(uuid) is
  'Shows a printed fee receipt, cancellation or fee certificate for income tax to the child''s family from now. Does nothing for any other issue or one already shown. Service role only.';

-- What a certificate prints: the school, the child (name, admission number,
-- Class and Section on the last day it counts, with that session), the year
-- and the day it counts to, the total, each receipt it counted with the day,
-- who paid and how much of it counts, the total under each head, the heads
-- left out, and the number of the certificate it replaces. Null for any other
-- issue.
create or replace function public.fees_tax_certificate_data(p_issue uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', i.number,
    'issued_on', i.issued_on,
    'school', sch.name,
    'name', c.name,
    'admission_no', st.admission_no,
    'class_label', place.label,
    'session', place.session,
    'tax_year', c.tax_year,
    'paid_to', c.paid_to,
    'total', c.total,
    'left_out', to_jsonb(c.left_out),
    'replaces', prev.number,
    'receipts', (
      select coalesce(jsonb_agg(jsonb_build_object('number', r.number, 'received_on', p.received_on, 'payer', p.payer, 'amount', t.amount)
                                order by p.received_on, r.issued_at, r.number), '[]'::jsonb)
        from (select l.payment_id, l.receipt_id, sum(l.amount) as amount from public.fee_tax_certificate_lines l
               where l.issue_id = c.issue_id group by l.payment_id, l.receipt_id) t
        join public.fee_payments p on p.id = t.payment_id and p.school_id = c.school_id
        join public.issued_documents r on r.id = t.receipt_id and r.school_id = c.school_id),
    'heads', (
      select coalesce(jsonb_agg(jsonb_build_object('head', t.head, 'amount', t.amount) order by t.sort_order, t.head), '[]'::jsonb)
        from (select l.head, sum(l.amount) as amount, min(h.sort_order) as sort_order
                from public.fee_tax_certificate_lines l
                join public.fee_heads h on h.id = l.head_id and h.school_id = l.school_id
               where l.issue_id = c.issue_id group by l.head) t)
  )
  from public.fee_tax_certificates c
  join public.issued_documents i on i.id = c.issue_id and i.school_id = c.school_id
  join public.students st on st.id = i.student_id and st.school_id = i.school_id
  join public.schools sch on sch.id = i.school_id
  left join public.issued_documents prev on prev.id = i.replaces_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label, ses.name as session
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
      join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
     where e.school_id = i.school_id and e.student_id = i.student_id and e.status <> 'entered_in_error'
     -- A child whose first fees were paid before they joined has their first Class.
     order by e.valid_from <= c.paid_to desc, abs(e.valid_from - c.paid_to) limit 1
  ) place on true
  where c.issue_id = p_issue;
$$;
revoke execute on function public.fees_tax_certificate_data(uuid) from public, anon, authenticated;
grant execute on function public.fees_tax_certificate_data(uuid) to service_role;
comment on function public.fees_tax_certificate_data(uuid) is
  'What a fee certificate for income tax prints (docs/fees.md, part 9): the school, the child''s name, admission number and Class and Section, the tax year and the day it counts to, the total, each receipt counted, the total under each head, the heads left out and the certificate it replaces. Null for any other issue. Service role only.';

-- ─── §5 one that no longer stands ───────────────────────────────────────────

-- 20261111060000's, and "lapsed" for a fee certificate that counted a payment
-- since returned or cancelled and was not replaced yet. The answer never says
-- why: whoever types the code learns nothing about the family's payments.
create or replace function public.verify_document(p_code text)
returns table (school_name text, kind text, number text, issued_on date, status text, replaced_by text, signed_copies jsonb)
language sql stable security definer set search_path = '' as $$
  select sch.name, i.kind, i.number, i.issued_on,
         case when i.pdf_file_id is null and g.withdrawn_at is not null then 'withdrawn'
              when i.pdf_file_id is null then 'waiting'
              when nxt.id is not null then 'replaced'
              when i.kind = 'fee_tax_certificate' and not public.fees_tax_stands(i.id) then 'lapsed'
              else 'valid' end,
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
  'The public verification page: for a code from an issued document''s QR, the school''s name, the kind, the number, the date, and valid or replaced (with the number that replaced it), or waiting (collecting signatures) or withdrawn for an issue sent for signing, or lapsed for a fee certificate for income tax that counted a payment since returned or cancelled; and the family''s signed copies of it, each with the day it completed and its fingerprint. Nothing about a child. Answers nothing for an issue neither printed nor sent for signing. For Rahat''s server (the service role) alone, which serves the public page.';

-- 20261103200000's, and "stands", last: false only for a fee certificate for
-- income tax that counted a payment since returned or cancelled.
drop function public.parent_child_documents(uuid);
create function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text, term text, stands boolean
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number, t.name,
         i.kind <> 'fee_tax_certificate' or public.fees_tax_stands(i.id)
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
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too), the number of the printed correction that replaced it, a report card''s term, and whether it still stands (false only for a fee certificate for income tax that counted a payment since returned or cancelled).';

-- The same for the staff's list of a child's documents, which is a read of
-- issued_documents under row-level security and so has no "stands" of its own:
-- only certificates the person may read, so nobody else learns that a payment
-- was returned.
create or replace function public.child_certificates_lapsed(p_student uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select i.id
    from public.issued_documents i
   where i.student_id = p_student and i.kind = 'fee_tax_certificate'
     and not public.fees_tax_stands(i.id)
     and public.issued_document_readable(i.id);
$$;
revoke execute on function public.child_certificates_lapsed(uuid) from public, anon, service_role;
grant execute on function public.child_certificates_lapsed(uuid) to authenticated;
comment on function public.child_certificates_lapsed(uuid) is
  'For the staff''s list of a child''s documents: which of the fee certificates for income tax the signed-in person may read (issued_document_readable()) no longer stand, because a payment they counted was returned or cancelled since. Nothing for anyone else.';

-- ─── §6 who reads a certificate ─────────────────────────────────────────────

-- 20261222100000's, with the fee certificate for income tax read as a
-- receipt is: by whoever may see the child's fees, and by no other member of
-- staff.
create or replace function public.issued_document_readable(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issued_documents i
     where i.id = p_issue
       and ((public.is_school_staff(i.school_id)
             and case when i.kind in ('fee_receipt', 'fee_cancellation', 'fee_tax_certificate')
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
  'Whether the signed-in person may read an issued document. Current staff: a fee receipt, its cancellation or a fee certificate for income tax as the child''s fees (fee_child_readable()); any other by the child''s details rule, as its issuer, as the admin, any of them for a document about nobody, the person a printed letter is about, and whoever issues relieving letters for a letter about a member of staff (20261221230000). In their last days after leaving (my_leaving_days()): a printed letter about them, such as their relieving letter.';

drop policy issued_documents_read on public.issued_documents;
-- The same rule as issued_document_readable(), written out so the child
-- scope is worked out once per read rather than once per row, as
-- 20261222100000 wrote it.
create policy issued_documents_read on public.issued_documents for select to authenticated
  using (
    (public.is_school_staff(school_id)
     and case when kind in ('fee_receipt', 'fee_cancellation', 'fee_tax_certificate')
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

reset lock_timeout;
