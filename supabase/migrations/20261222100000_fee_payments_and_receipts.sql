-- Fees, part 3: payments and receipts (the office and Accounts plan, piece
-- B3; planning/fees/plan-21-dec.md, F3 and check 5; docs/fees.md).
--
-- WHY THIS EXISTS. Part 1 (20261222010000) knows what Kabir owes, month by
-- month and head by head, but Rahat cannot yet hear that he paid: on
-- 21 December Mr Arun, NextGen's accountant, takes Sunita Mehta's ₹21,000
-- cheque for Kabir's October to December and writes the receipt by hand. The
-- owner chose fees, with a payment and its receipt, as a must-have for a
-- school's first day (21 December 2026, option a).
--
-- The owner decided:
--   30 Nov  The fee book is broken down by head, as on a fee receipt.
--   2 Dec   A child's fees are seen by the family, Accounts, the admin, the
--           child's own Class teacher and the principal.
--   5 Dec   (audit F-020 a) Families pay the school directly; the receipt
--           follows Accounts' confirmation, so Rahat makes a receipt only for
--           a payment Accounts records (part 5 adds the family's "I've paid",
--           which Accounts confirms through the same recording).
--   Plan    (F3, check 5) A returned cheque replaces the receipt, never
--           erases it, and the months it paid are owed again.
--
-- WHAT IT DOES.
--   §1 Two kinds of issued document Rahat numbers itself: a fee receipt
--      (FR, NGPS/FR/2026-27/0001) and a cancellation of one (FC), which
--      replaces the receipt, so the receipt reads "Replaced by" it for staff,
--      for the family and on the check page, and is never erased.
--   §2 fee_payments (a payment, its way and reference, its receipt, and
--      whether it still stands) and fee_payment_lines (each head and month
--      it pays, with its own copy of the head's name), both write-once but
--      for a payment's one change of standing.
--   §3 fees_record_payment(): Accounts records a payment, head by head and
--      month by month, never more than is owed, and Rahat numbers its
--      receipt; fees_cancel_payment(): a cheque returned by the bank, or a
--      payment recorded in error, numbers a cancellation and the months are
--      owed again; fees_print_again(): a receipt or cancellation whose
--      printing failed gets a new number.
--   §4 For Rahat's server: fees_issue_shown() shows a printed receipt or
--      cancellation to the family at once, fees_receipt_data() is what it
--      prints.
--   §5 fee_child_months() and fee_school_months() also say what is paid.
--   §6 A receipt is read by whoever may see the child's fees, and by no
--      other member of staff, unlike a report card.
--
-- WHO SEES WHAT. A payment and its lines, and its receipt and cancellation,
-- are read by whoever may see the child's fees (fee_child_readable(): the
-- family, whoever keeps fees, the principal, the child's Class teacher today,
-- with the module on); the family reads the printed receipt in Documents
-- (parent_child_documents()) once it is shown, and keeps it there, as a
-- paper receipt stays the family's. Only whoever keeps fees records or
-- cancels a payment. The check page says valid or replaced, never the child.
--
-- HINTS raised here, put into words by the screens: fees_not_yours,
-- fees_pay_lines, fees_pay_too_much, fees_pay_way, fees_pay_day,
-- fees_pay_standing, fees_print_not_due, fees_head_paid, and the documents'
-- documents_no_prefix.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions that app
-- never calls; two new kinds that only these functions write;
-- fee_child_months() and fee_school_months() gain a column, so every reader
-- of the old ones still finds its own; the issued documents' read rule is
-- unchanged for every kind but the two new ones, which no row holds yet.
--
-- REVERSE: supabase/reverse/20261222100000_fee_payments_and_receipts.sql.

set lock_timeout = '10s';

-- ─── §1 two kinds Rahat numbers itself ──────────────────────────────────────
-- As with the transfer package's two (20261202120000), only issued_documents
-- learns them: documents_kind_code() stays the list of kinds staff issue
-- from the Workspace, so a layout, an issue request and start_issue() still
-- refuse a receipt, which only fees_record_payment() makes.
alter table public.issued_documents drop constraint issued_documents_kind_check;
alter table public.issued_documents add constraint issued_documents_kind_check
  check (public.documents_kind_code(kind) is not null
         or kind in ('progress_record', 'transfer_cover', 'fee_receipt', 'fee_cancellation'));
-- A receipt or its cancellation is about a child, made from no Workspace
-- document, and about no member of staff.
alter table public.issued_documents add constraint issued_documents_fees_check
  check (kind not in ('fee_receipt', 'fee_cancellation')
         or (student_id is not null and source_document_id is null and staff_id is null and layout_id is null));

-- Numbers and dates a receipt (FR) or a cancellation (FC) for a child, as
-- start_issue() numbers any issue: no gaps per school, kind and session.
-- Called only by the fee functions below, which check who is asking.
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
revoke execute on function public.fees_issue_start(uuid, uuid, text, text, uuid, text) from public, anon, authenticated, service_role;
comment on function public.fees_issue_start(uuid, uuid, text, text, uuid, text) is
  'Numbers and dates a fee receipt (FR) or its cancellation (FC) for a child, as start_issue() numbers any issue, with the signed-in keeper of fees as issuer. Called only by fees_record_payment(), fees_cancel_payment() and fees_print_again().';

-- ─── §2 payments and what each pays ─────────────────────────────────────────

-- A payment Accounts recorded: who paid for which child, how, and its
-- receipt. It stands ("received") until the bank returns the cheque
-- ("returned") or Accounts finds it was recorded in error ("cancelled"):
-- either numbers a cancellation that replaces the receipt, and the months it
-- paid are owed again. Never deleted.
create table public.fee_payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The session whose fees it pays (its heads are that session's plan's).
  session_id uuid not null,
  received_on date not null,
  way text not null,
  -- The cheque or demand draft's number, or the UPI or bank transfer's
  -- reference (UTR); as Accounts types it.
  reference text,
  -- "Received from": the name on the receipt, when Accounts types one.
  payer text,
  amount numeric(10, 2) not null,
  receipt_id uuid not null,
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  status text not null default 'received',
  status_on date,
  status_note text,
  status_by uuid references auth.users(id) on delete set null,
  status_at timestamptz,
  cancellation_id uuid,
  unique (id, school_id),
  unique (receipt_id),
  unique (cancellation_id),
  -- A payment holds the child's record, as their issued documents do.
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id),
  foreign key (receipt_id, school_id) references public.issued_documents(id, school_id),
  foreign key (cancellation_id, school_id) references public.issued_documents(id, school_id),
  constraint fee_payments_way_check check (way in ('cash', 'cheque', 'demand_draft', 'upi', 'bank_transfer', 'card')),
  constraint fee_payments_reference_check check (
    (reference is null or (reference = btrim(reference) and char_length(reference) between 1 and 100))
    and (reference is not null or way in ('cash', 'card'))
  ),
  constraint fee_payments_payer_check check (payer is null or (payer = btrim(payer) and char_length(payer) between 1 and 100)),
  constraint fee_payments_amount_check check (amount > 0 and amount < 100000000),
  constraint fee_payments_status_check check (status in ('received', 'returned', 'cancelled')),
  constraint fee_payments_standing_check check (
    (status = 'received') = (status_at is null)
    and (status_at is null) = (status_on is null)
    and (status_at is null) = (cancellation_id is null)
    and (status <> 'returned' or way <> 'cash')
    and (status_note is null or (status_note = btrim(status_note) and char_length(status_note) between 1 and 300))
    and (status <> 'cancelled' or status_note is not null)
  )
);
create index fee_payments_child_idx on public.fee_payments (school_id, student_id, received_on desc);
create index fee_payments_school_idx on public.fee_payments (school_id, recorded_at desc);
comment on table public.fee_payments is
  'A fee payment Accounts recorded for a child (docs/fees.md, part 3): the day, the way (cash, cheque, demand draft, UPI, bank transfer, card), its reference, who paid, the amount and its receipt. It stands until returned by the bank or cancelled as recorded in error, which numbers a cancellation replacing the receipt; never deleted. Written only through fees_record_payment() and fees_cancel_payment().';

-- What a payment pays, head by head and month by month, with its own copy of
-- the head's name and the amount, so a later change to the plan never
-- changes a receipt.
create table public.fee_payment_lines (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  payment_id uuid not null,
  head_id uuid not null,
  month date not null,
  head text not null,
  amount numeric(10, 2) not null,
  unique (payment_id, head_id, month),
  foreign key (payment_id, school_id) references public.fee_payments(id, school_id),
  foreign key (head_id, school_id) references public.fee_heads(id, school_id),
  constraint fee_payment_lines_month_check check (month = date_trunc('month', month)::date),
  constraint fee_payment_lines_head_check check (head = btrim(head) and char_length(head) between 1 and 60),
  constraint fee_payment_lines_amount_check check (amount > 0 and amount < 10000000)
);
create index fee_payment_lines_head_idx on public.fee_payment_lines (head_id, month);
create index fee_payment_lines_school_idx on public.fee_payment_lines (school_id);
comment on table public.fee_payment_lines is
  'What a fee payment pays: one head for one month, with its own copy of the head''s name and the amount. Write-once.';

-- A payment changes once, from standing to returned or cancelled; its
-- receipt or cancellation is swapped only for a new number when its printing
-- failed (fees_print_again()); nothing else ever changes, and nothing is
-- deleted.
create or replace function public.fee_payments_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a fee payment is never deleted'
      using errcode = 'insufficient_privilege', hint = 'fees_pay_standing';
  end if;
  if (to_jsonb(new) - 'status' - 'status_on' - 'status_note' - 'status_by' - 'status_at' - 'cancellation_id' - 'receipt_id')
       is distinct from (to_jsonb(old) - 'status' - 'status_on' - 'status_note' - 'status_by' - 'status_at' - 'cancellation_id' - 'receipt_id')
     or (old.status <> 'received' and (new.status, new.status_on, new.status_note, new.status_by, new.status_at)
                                      is distinct from (old.status, old.status_on, old.status_note, old.status_by, old.status_at))
     or (new.receipt_id is distinct from old.receipt_id
         and exists (select 1 from public.issued_documents i where i.id = old.receipt_id and i.pdf_file_id is not null))
     or (old.cancellation_id is not null and new.cancellation_id is distinct from old.cancellation_id
         and exists (select 1 from public.issued_documents i where i.id = old.cancellation_id and i.pdf_file_id is not null)) then
    raise exception 'a fee payment changes only from standing to returned or cancelled'
      using errcode = 'insufficient_privilege', hint = 'fees_pay_standing';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_payments_guard() from public, anon, authenticated, service_role;
create trigger fee_payments_guard before update or delete on public.fee_payments
  for each row execute function public.fee_payments_guard();

create or replace function public.fee_payment_lines_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'what a fee payment pays never changes'
    using errcode = 'insufficient_privilege', hint = 'fees_pay_standing';
end;
$$;
revoke execute on function public.fee_payment_lines_guard() from public, anon, authenticated, service_role;
create trigger fee_payment_lines_guard before update or delete on public.fee_payment_lines
  for each row execute function public.fee_payment_lines_guard();

-- A head something was paid against stays in the plan, and so does its plan:
-- removing it would leave a receipt pointing at nothing.
create or replace function public.fee_heads_paid_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.fee_payment_lines l where l.head_id = old.id) then
    raise exception 'a head with payments stays in the plan'
      using errcode = 'check_violation', hint = 'fees_head_paid';
  end if;
  return old;
end;
$$;
revoke execute on function public.fee_heads_paid_guard() from public, anon, authenticated, service_role;
create trigger fee_heads_paid_guard before delete on public.fee_heads
  for each row execute function public.fee_heads_paid_guard();

-- A receipt or cancellation is filed only while it is its payment's own: one
-- that fees_print_again() has given a new number is never printed late, so a
-- family never holds two valid receipts for one payment. The payment's row
-- is locked, so filing waits for a new number being given, and the other
-- way round.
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
revoke execute on function public.issued_documents_fees_current() from public, anon, authenticated, service_role;
create trigger issued_documents_fees_current before update of pdf_file_id on public.issued_documents
  for each row execute function public.issued_documents_fees_current();

alter table public.fee_payments enable row level security;
alter table public.fee_payment_lines enable row level security;
revoke all on public.fee_payments, public.fee_payment_lines from anon, authenticated, service_role;
-- Written only through the functions below; read by whoever may see the
-- child's fees.
grant select on public.fee_payments, public.fee_payment_lines to authenticated;
create policy fee_payments_read on public.fee_payments for select to authenticated
  using (public.fee_child_readable(school_id, student_id));
create policy fee_payment_lines_read on public.fee_payment_lines for select to authenticated
  using (exists (select 1 from public.fee_payments p
                  where p.id = fee_payment_lines.payment_id and p.school_id = fee_payment_lines.school_id
                    and public.fee_child_readable(p.school_id, p.student_id)));

-- What stands paid of each head and month of a child's session: the lines of
-- payments not returned or cancelled. Called only by the fee functions.
create or replace function public.fees_paid_of(s uuid, stu uuid, p_session uuid)
returns table (head_id uuid, month date, paid numeric)
language sql stable security definer set search_path = '' as $$
  select l.head_id, l.month, sum(l.amount)
    from public.fee_payments p
    join public.fee_payment_lines l on l.payment_id = p.id and l.school_id = p.school_id
   where p.school_id = s and p.student_id = stu and p.session_id = p_session and p.status = 'received'
   group by l.head_id, l.month;
$$;
revoke execute on function public.fees_paid_of(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- ─── §3 recording, cancelling and printing again ────────────────────────────

-- Accounts records a payment for a child and Rahat numbers its receipt.
-- p_lines is a list of {"head_id", "month" (its first day), "amount"}, one to
-- 60, each for a head and month the child owes in the session and never more
-- than is still owed after the payments that stand. The way says whether a
-- reference is needed: a cheque or demand draft's number, or the UPI or bank
-- transfer's reference. The day it was received is today or up to a year
-- before. Rahat's server then prints the receipt with the code whose hash is
-- given and files it (finish_issue()).
create or replace function public.fees_record_payment(
  p_school uuid, p_student uuid, p_session uuid, p_received_on date, p_way text,
  p_reference text, p_payer text, p_lines jsonb, p_code_hash text
) returns table (payment_id uuid, receipt_id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_payer text := nullif(btrim(coalesce(p_payer, '')), '');
  v_name text;
  v_total numeric;
  v_count integer;
  v_distinct integer;
  v_receipt record;
  v_payment uuid;
begin
  if p_school is null or p_school not in (select public.schools_i_keep_fees()) then
    raise exception 'only whoever keeps fees records a payment'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  select st.full_name into v_name from public.students st where st.id = p_student and st.school_id = p_school;
  if v_name is null or not exists (select 1 from public.fee_plans fp where fp.school_id = p_school and fp.session_id = p_session) then
    raise exception 'a payment is for a child of this school and a session with a fee plan'
      using errcode = 'check_violation', hint = 'fees_pay_lines';
  end if;
  if p_way is null or p_way not in ('cash', 'cheque', 'demand_draft', 'upi', 'bank_transfer', 'card')
     or (v_reference is null and p_way not in ('cash', 'card'))
     or char_length(coalesce(v_reference, '')) > 100 or char_length(coalesce(v_payer, '')) > 100 then
    raise exception 'a cheque, demand draft, UPI or bank transfer payment needs its reference'
      using errcode = 'check_violation', hint = 'fees_pay_way';
  end if;
  if p_received_on is null or p_received_on > v_today or p_received_on < v_today - 365 then
    raise exception 'a payment is received today or in the year before'
      using errcode = 'check_violation', hint = 'fees_pay_day';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) not between 1 and 60
     or exists (select 1 from jsonb_array_elements(p_lines) x
                 where jsonb_typeof(x) <> 'object'
                    or coalesce(x->>'head_id', '') !~ '^[0-9a-fA-F-]{36}$'
                    or coalesce(x->>'month', '') !~ '^\d{4}-\d{2}-01$'
                    or coalesce(x->>'amount', '') !~ '^\d{1,7}(\.\d{1,2})?$'
                    or (x->>'amount')::numeric <= 0) then
    raise exception 'a payment pays one to 60 heads and months, each a positive amount in rupees and paise'
      using errcode = 'check_violation', hint = 'fees_pay_lines';
  end if;
  select count(*), count(distinct ((x->>'head_id')::uuid, (x->>'month')::date)), sum((x->>'amount')::numeric)
    into v_count, v_distinct, v_total
    from jsonb_array_elements(p_lines) x;
  if v_distinct <> v_count then
    raise exception 'each head and month is paid once in a payment'
      using errcode = 'check_violation', hint = 'fees_pay_lines';
  end if;
  -- One payment for a child at a time, so two keepers cannot both take the
  -- last ₹2,000 of December.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || p_school::text || ':' || p_student::text, 0));
  select * into v_receipt
    from public.fees_issue_start(p_school, p_student, 'fee_receipt', 'Fee receipt for ' || v_name, null, p_code_hash);
  insert into public.fee_payments (school_id, student_id, session_id, received_on, way, reference, payer, amount, receipt_id, recorded_by)
  values (p_school, p_student, p_session, p_received_on, p_way, v_reference, v_payer, v_total, v_receipt.id, (select auth.uid()))
  returning id into v_payment;
  insert into public.fee_payment_lines (school_id, payment_id, head_id, month, head, amount)
  select p_school, v_payment, h.id, (x->>'month')::date, h.name, (x->>'amount')::numeric
    from jsonb_array_elements(p_lines) x
    join public.fee_heads h on h.id = (x->>'head_id')::uuid and h.school_id = p_school;
  -- Every line is a head and month the child owes, and what stands paid of it
  -- (this payment included) is no more than is due.
  if (select count(*) from public.fee_payment_lines l where l.payment_id = v_payment) <> v_count
     or exists (
       select 1
         from public.fee_payment_lines l
         left join public.fee_months_of(p_school, p_student, p_session) o on o.head_id = l.head_id and o.month = l.month
         left join public.fees_paid_of(p_school, p_student, p_session) pd on pd.head_id = l.head_id and pd.month = l.month
        where l.payment_id = v_payment and (o.due is null or pd.paid > o.due)
     ) then
    raise exception 'a payment pays no more than is owed for each head and month'
      using errcode = 'check_violation', hint = 'fees_pay_too_much';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'fee_payment', v_payment, 'fees.payment_recorded',
          jsonb_build_object('receipt', v_receipt.number, 'way', p_way));
  return query select v_payment, v_receipt.id, v_receipt.number, v_receipt.issued_on;
end;
$$;
revoke execute on function public.fees_record_payment(uuid, uuid, uuid, date, text, text, text, jsonb, text) from public, anon, service_role;
grant execute on function public.fees_record_payment(uuid, uuid, uuid, date, text, text, text, jsonb, text) to authenticated;
comment on function public.fees_record_payment(uuid, uuid, uuid, date, text, text, text, jsonb, text) is
  'Whoever keeps fees records a payment for a child (docs/fees.md, part 3): the day (today or up to a year before), the way, its reference (needed but for cash and card), who paid, and what it pays, head by head and month by month, never more than is still owed. Numbers its receipt (PREFIX/FR/session/0001) for Rahat''s server to print and file. Hints: fees_not_yours, fees_pay_lines, fees_pay_way, fees_pay_day, fees_pay_too_much, documents_no_prefix.';

-- A payment that stands is returned (the bank returned the cheque) or
-- cancelled (recorded in error, with the reason): Rahat numbers a
-- cancellation that replaces its receipt, and the months it paid are owed
-- again. The receipt stays, reading "Replaced by" the cancellation.
create or replace function public.fees_cancel_payment(
  p_payment uuid, p_status text, p_on date, p_note text, p_code_hash text
) returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_pay public.fee_payments%rowtype;
  v_receipt text;
  v_doc record;
begin
  select p.* into v_pay from public.fee_payments p where p.id = p_payment;
  if v_pay.id is null or v_pay.school_id not in (select public.schools_i_keep_fees()) then
    raise exception 'only whoever keeps fees cancels a payment'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_pay.school_id::text || ':' || v_pay.student_id::text, 0));
  select p.* into v_pay from public.fee_payments p where p.id = p_payment for update;
  if v_pay.status <> 'received' then
    raise exception 'this payment is already returned or cancelled'
      using errcode = 'check_violation', hint = 'fees_pay_standing';
  end if;
  if p_status is null or p_status not in ('returned', 'cancelled')
     or (p_status = 'returned' and v_pay.way = 'cash')
     or (p_status = 'cancelled' and v_note is null)
     or char_length(coalesce(v_note, '')) > 300 then
    raise exception 'a payment is returned by the bank (not cash), or cancelled with the reason'
      using errcode = 'check_violation', hint = 'fees_pay_way';
  end if;
  if p_on is null or p_on > v_today or p_on < v_pay.received_on then
    raise exception 'it is returned or cancelled today or since it was received'
      using errcode = 'check_violation', hint = 'fees_pay_day';
  end if;
  select i.number into v_receipt from public.issued_documents i where i.id = v_pay.receipt_id;
  select * into v_doc
    from public.fees_issue_start(v_pay.school_id, v_pay.student_id, 'fee_cancellation',
                                 'Cancelled: fee receipt ' || v_receipt, v_pay.receipt_id, p_code_hash);
  update public.fee_payments p
     set status = p_status, status_on = p_on, status_note = v_note, status_by = (select auth.uid()),
         status_at = now(), cancellation_id = v_doc.id
   where p.id = p_payment;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_pay.school_id, public.my_staff_id(v_pay.school_id), 'fee_payment', p_payment, 'fees.payment_' || p_status,
          jsonb_build_object('receipt', v_receipt, 'cancellation', v_doc.number));
  return query select v_doc.id, v_doc.number, v_doc.issued_on;
end;
$$;
revoke execute on function public.fees_cancel_payment(uuid, text, date, text, text) from public, anon, service_role;
grant execute on function public.fees_cancel_payment(uuid, text, date, text, text) to authenticated;
comment on function public.fees_cancel_payment(uuid, text, date, text, text) is
  'Whoever keeps fees marks a standing payment returned (the bank returned it; never cash) or cancelled (recorded in error, with the reason), on a day since it was received: numbers a cancellation (PREFIX/FC/session/0001) that replaces its receipt, for Rahat''s server to print, and the months it paid are owed again. The receipt is never erased. Hints: fees_not_yours, fees_pay_standing, fees_pay_way, fees_pay_day, documents_no_prefix.';

-- A receipt, or a cancellation, whose printing failed: once ten minutes have
-- passed (no printing takes that long), whoever keeps fees asks again and it
-- gets a new number, as an issue whose printing failed is issued again. The
-- failed number stays spent and never checks as valid.
create or replace function public.fees_print_again(p_payment uuid, p_code_hash text)
returns table (id uuid, kind text, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.fee_payments%rowtype;
  v_name text;
  v_receipt text;
  v_doc record;
begin
  select p.* into v_pay from public.fee_payments p where p.id = p_payment;
  if v_pay.id is null or v_pay.school_id not in (select public.schools_i_keep_fees()) then
    raise exception 'only whoever keeps fees prints a receipt'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_pay.school_id::text || ':' || v_pay.student_id::text, 0));
  select p.* into v_pay from public.fee_payments p where p.id = p_payment for update;
  if v_pay.status = 'received' and exists (
       select 1 from public.issued_documents i
        where i.id = v_pay.receipt_id and i.pdf_file_id is null and i.issued_at < now() - interval '10 minutes') then
    select st.full_name into v_name from public.students st where st.id = v_pay.student_id and st.school_id = v_pay.school_id;
    select * into v_doc
      from public.fees_issue_start(v_pay.school_id, v_pay.student_id, 'fee_receipt', 'Fee receipt for ' || v_name, null, p_code_hash);
    update public.fee_payments p set receipt_id = v_doc.id where p.id = p_payment;
    return query select v_doc.id, 'fee_receipt'::text, v_doc.number, v_doc.issued_on;
  elsif v_pay.status <> 'received' and exists (
       select 1 from public.issued_documents i
        where i.id = v_pay.cancellation_id and i.pdf_file_id is null and i.issued_at < now() - interval '10 minutes') then
    select i.number into v_receipt from public.issued_documents i where i.id = v_pay.receipt_id;
    select * into v_doc
      from public.fees_issue_start(v_pay.school_id, v_pay.student_id, 'fee_cancellation',
                                   'Cancelled: fee receipt ' || v_receipt, v_pay.receipt_id, p_code_hash);
    update public.fee_payments p set cancellation_id = v_doc.id where p.id = p_payment;
    return query select v_doc.id, 'fee_cancellation'::text, v_doc.number, v_doc.issued_on;
  else
    raise exception 'nothing of this payment is waiting to be printed again'
      using errcode = 'check_violation', hint = 'fees_print_not_due';
  end if;
end;
$$;
revoke execute on function public.fees_print_again(uuid, text) from public, anon, service_role;
grant execute on function public.fees_print_again(uuid, text) to authenticated;
comment on function public.fees_print_again(uuid, text) is
  'Whoever keeps fees: a new number for a payment''s receipt (while it stands) or its cancellation (once returned or cancelled) whose printing failed, at least ten minutes after it was numbered; the failed number stays spent. Hints: fees_not_yours, fees_print_not_due.';

-- ─── §4 for Rahat's server ──────────────────────────────────────────────────

-- Shows a printed receipt or cancellation to the child's family at once: a
-- receipt is the family's as soon as it is printed.
create or replace function public.fees_issue_shown(p_issue uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.issued_documents i set family_visible_from = now()
   where i.id = p_issue and i.kind in ('fee_receipt', 'fee_cancellation')
     and i.pdf_file_id is not null and i.family_visible_from is null;
$$;
revoke execute on function public.fees_issue_shown(uuid) from public, anon, authenticated;
grant execute on function public.fees_issue_shown(uuid) to service_role;
comment on function public.fees_issue_shown(uuid) is
  'Shows a printed fee receipt or cancellation to the child''s family from now. Does nothing for any other issue or one already shown. Service role only.';

-- What a receipt or a cancellation prints: the school, the child (name,
-- admission number, Class and Section on the day it was received), the
-- payment (day, way, reference, who paid, who recorded it) and its lines,
-- month by month and head by head; for a cancellation also whether it was
-- returned or recorded in error, the day, the reason and the receipt's
-- number and date. Null for any other issue.
create or replace function public.fees_receipt_data(p_issue uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'kind', i.kind,
    'number', i.number,
    'issued_on', i.issued_on,
    'school', sch.name,
    'name', st.full_name,
    'admission_no', st.admission_no,
    'class_label', (
      select public.section_label(cl.name, cl.short_name, sec.name)
        from public.enrollments e
        join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
        join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
       where e.school_id = p.school_id and e.student_id = p.student_id and e.status <> 'entered_in_error'
         and e.valid_from <= p.received_on
       order by e.valid_from desc limit 1),
    'session', ses.name,
    'received_on', p.received_on,
    'way', p.way,
    'reference', p.reference,
    'payer', p.payer,
    'amount', p.amount,
    'recorded_by', (select s2.full_name from public.staff s2 where s2.user_id = p.recorded_by and s2.school_id = p.school_id
                     order by s2.created_at desc limit 1),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('month', l.month, 'head', l.head, 'amount', l.amount)
                                        order by l.month, h.sort_order, l.head), '[]'::jsonb)
                from public.fee_payment_lines l
                join public.fee_heads h on h.id = l.head_id and h.school_id = l.school_id
               where l.payment_id = p.id),
    'status', p.status,
    'status_on', p.status_on,
    'status_note', p.status_note,
    'receipt_number', r.number,
    'receipt_issued_on', r.issued_on
  )
  from public.issued_documents i
  join public.fee_payments p
    on p.school_id = i.school_id and ((i.kind = 'fee_receipt' and p.receipt_id = i.id) or (i.kind = 'fee_cancellation' and p.cancellation_id = i.id))
  join public.issued_documents r on r.id = p.receipt_id
  join public.students st on st.id = p.student_id and st.school_id = p.school_id
  join public.schools sch on sch.id = p.school_id
  join public.academic_sessions ses on ses.id = p.session_id and ses.school_id = p.school_id
  where i.id = p_issue;
$$;
revoke execute on function public.fees_receipt_data(uuid) from public, anon, authenticated;
grant execute on function public.fees_receipt_data(uuid) to service_role;
comment on function public.fees_receipt_data(uuid) is
  'What a fee receipt or its cancellation prints (docs/fees.md, part 3): the school, the child''s name, admission number and Class and Section, the fees'' session, the payment''s day, way, reference, payer, amount and recorder, its lines month by month and head by head, and for a cancellation whether it was returned or cancelled, when, why, and the receipt''s number and date. Null for any other issue. Service role only.';

-- ─── §5 what is paid, beside what is due ────────────────────────────────────

drop function public.fee_child_months(uuid, uuid, uuid);
-- 20261222010000's, and "paid": what stands paid of each line, from the
-- payments not returned or cancelled, with a line paid but no longer owed.
create function public.fee_child_months(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date, paid numeric
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  -- A line paid but no longer owed (his bus band ended after he paid for
  -- December) stays, with nothing due, so what was paid never drops out.
  return query
    select coalesce(f.month, pd.month), coalesce(f.head_id, pd.head_id), coalesce(f.head, h.name), f.choice,
           coalesce(f.amount, 0), coalesce(f.concession, 0), coalesce(f.due, 0),
           coalesce(f.due_on, make_date(extract(year from pd.month)::int, extract(month from pd.month)::int, h.due_day)),
           coalesce(pd.paid, 0)
      from public.fee_months_of(s, stu, p_session) f
      full join public.fees_paid_of(s, stu, p_session) pd on pd.head_id = f.head_id and pd.month = f.month
      left join public.fee_heads h on h.id = pd.head_id and h.school_id = s
     order by 1, coalesce(f.sort_order, h.sort_order), 3;
end;
$$;
revoke execute on function public.fee_child_months(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_child_months(uuid, uuid, uuid) to authenticated;
comment on function public.fee_child_months(uuid, uuid, uuid) is
  'What a child owes in a session, month by month and head by head, and what stands paid of each (docs/fees.md), for the child''s family, whoever keeps fees, the principal and the child''s Class teacher today (hint fees_not_yours otherwise).';

drop function public.fee_school_months(uuid, uuid);
-- 20261222010000's, and "paid" for each child's month, with a month paid but
-- no longer owed.
create function public.fee_school_months(s uuid, p_session uuid)
returns table (student_id uuid, month date, due numeric, due_on date, paid numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    with owed as (
      select st.id as student_id, f.month, sum(f.due) as due, min(f.due_on) as due_on
        from public.students st
        cross join lateral public.fee_months_of(s, st.id, p_session) f
       where st.school_id = s
         and exists (select 1 from public.enrollments e
                      where e.school_id = s and e.student_id = st.id and e.session_id = p_session
                        and e.status <> 'entered_in_error')
       group by st.id, f.month
    ),
    paid as (
      select p.student_id, l.month, sum(l.amount) as paid
        from public.fee_payments p
        join public.fee_payment_lines l on l.payment_id = p.id and l.school_id = p.school_id
       where p.school_id = s and p.session_id = p_session and p.status = 'received'
       group by p.student_id, l.month
    )
    select coalesce(o.student_id, pd.student_id), coalesce(o.month, pd.month), coalesce(o.due, 0),
           coalesce(o.due_on, pd.month), coalesce(pd.paid, 0)
      from owed o
      full join paid pd on pd.student_id = o.student_id and pd.month = o.month
     order by 1, 2;
end;
$$;
revoke execute on function public.fee_school_months(uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_school_months(uuid, uuid) to authenticated;
comment on function public.fee_school_months(uuid, uuid) is
  'What every child of the school owes in a session, and what stands paid, one line a child and a month, for whoever keeps fees and the principal (hint fees_not_yours otherwise).';

-- ─── §6 who reads a receipt ─────────────────────────────────────────────────

-- 20261221230000's, and a fee receipt or cancellation: read by whoever may
-- see the child's fees (fee_child_readable()), and by no other member of
-- staff, as the owner decided for a child's fees on 2 December 2026, though
-- a report card is read by everyone who sees the child's details.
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
-- scope is worked out once per read rather than once per row (a school holds
-- tens of thousands of report cards); the case keeps the fee rule to the two
-- fee kinds, and the tick is asked only of a letter about a member of staff.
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

reset lock_timeout;
