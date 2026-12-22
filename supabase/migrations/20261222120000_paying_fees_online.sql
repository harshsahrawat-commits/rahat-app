-- Fees, part 5: paying the school directly by UPI or bank transfer (the
-- office and Accounts plan, pieces B8 and B9; planning/fees/plan-21-dec.md,
-- F5 and checks 6 to 8; docs/fees.md).
--
-- WHY THIS EXISTS. Part 3 (20261222100000) lets Mr Arun, NextGen's
-- accountant, record a payment he took at the window. Most families would
-- rather pay from their phone: Sunita Mehta scans the school's UPI QR, pays
-- ₹7,000 for Kabir's December, and tells the school. The owner chose to build
-- this now, so he can test it with his own UPI QR and a school needs only its
-- QR on onboarding day (21 December 2026).
--
-- The owner decided:
--   30 Nov  Which ways a family can pay from Rahat (UPI QR, bank transfer,
--           both, or none so they pay at the window) is the school's choice,
--           set by Accounts. The money goes straight from the family's bank
--           to the school's own account: Rahat never holds it, and no payment
--           company is needed.
--   30 Nov  Rahat cannot see the school's bank, so a receipt is made only
--           when Accounts confirms the money arrived, never when a parent
--           says "I've paid"; a claim Accounts cannot find is "Not received",
--           the family is told, and the months are owed again.
--   5 Dec   (audit F-020 a) Families pay the school directly; the receipt
--           follows Accounts' confirmation.
--
-- HOW UPI WORKS HERE. The school's QR is a picture of a upi://pay link
-- holding its UPI ID (pa), its name (pn) and, for a bank's merchant QR, a
-- merchant code (mc) (NPCI UPI Linking Specification 1.6). Accounts uploads
-- the picture once; the screen reads it and this migration keeps those three
-- fields, never the picture. For each payment the family's screen makes a new
-- QR from the same fields, adding the amount (am) and the note
-- fees_pay_note() gives (tn), such as NG4127-DEC: Kabir's admission number
-- and the month. A merchant code of 0000 is a personal UPI ID's and is kept
-- as none, so "has a merchant code" is the one test for a merchant QR.
--
-- WHAT IT DOES.
--   §1 fee_pay_settings: the school's ways to pay from Rahat, each switched
--      on or off, with its UPI ID, name and merchant code and its bank
--      account (holder, number, IFSC, bank); kept when a way is switched off,
--      so switching it back needs no retyping. fees_set_pay_ways() for
--      whoever keeps fees; fees_pay_ways() for whoever may see a child's
--      fees.
--   §2 fee_pay_claims and fee_pay_claim_lines: a family's "I've paid", with
--      the way, the bank's reference (UTR), the day, and what it pays, head
--      by head and month by month. It waits until Accounts confirms it
--      (which records the payment and numbers its receipt through
--      fees_record_payment()) or marks it "Not received". Never deleted.
--   §3 fees_child_session() (the session a family pays), fees_pay_note(),
--      fees_claim_payment(), fees_confirm_claim(), fees_claim_not_received().
--   §4 fee_child_months() and fee_school_months() also say what is waiting
--      for the school to confirm.
--   §5 fee_family_links(): which children share a guardian, so "Fees not
--      paid" and the principal's tile count families, not children (fees
--      part 8; the plan's check 9). Brothers and sisters are one family
--      there, as they are when one parent pays for both.
--
-- WHO SEES WHAT. A claim and its lines are read by whoever may see the
-- child's fees (fee_child_readable()); only the child's own family claims,
-- and only whoever keeps fees confirms or marks one "Not received". The
-- school's ways to pay are read by whoever may see a child's fees (the
-- family needs the UPI ID and the account to pay) and by whoever keeps fees,
-- and written only by whoever keeps fees.
--
-- HINTS raised here, put into words by the screens: fees_not_yours,
-- fees_pay_off, fees_pay_way, fees_claim_reference, fees_claim_used,
-- fees_claim_standing, fees_claim_note, fees_pay_day, fees_pay_lines, fees_pay_too_much,
-- fees_upi_id, fees_upi_name, fees_upi_code, fees_bank_holder,
-- fees_bank_account, fees_bank_ifsc, fees_bank_name, and part 3's from
-- fees_record_payment() when a claim is confirmed.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions that app
-- never calls (fee_family_links() among them); fee_child_months() and fee_school_months() gain a column, so
-- every reader of the old ones still finds its own. fee_school_months() also
-- gives a month with two due days as two lines; the app before it only adds
-- its lines up (the Fees page by Class), which gives the same totals.
--
-- REVERSE: supabase/reverse/20261222120000_paying_fees_online.sql.

set lock_timeout = '10s';

-- ─── §1 the school's ways to pay ────────────────────────────────────────────

create table public.fee_pay_settings (
  school_id uuid primary key references public.schools(id) on delete cascade,
  upi_on boolean not null default false,
  -- pa, pn and mc of the school's own UPI QR.
  upi_id text,
  upi_name text,
  upi_merchant_code text,
  bank_on boolean not null default false,
  bank_holder text,
  bank_account text,
  bank_ifsc text,
  bank_name text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint fee_pay_settings_upi_check check (
    (upi_id is null or upi_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,255}@[A-Za-z][A-Za-z0-9]{1,63}$')
    and (upi_name is null or (upi_name = btrim(upi_name) and char_length(upi_name) between 1 and 100))
    and (upi_merchant_code is null or upi_merchant_code ~ '^[0-9]{4}$' and upi_merchant_code <> '0000')
    and (not upi_on or (upi_id is not null and upi_name is not null))
  ),
  constraint fee_pay_settings_bank_check check (
    (bank_holder is null or (bank_holder = btrim(bank_holder) and char_length(bank_holder) between 1 and 100))
    and (bank_account is null or bank_account ~ '^[0-9]{9,18}$')
    and (bank_ifsc is null or bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
    and (bank_name is null or (bank_name = btrim(bank_name) and char_length(bank_name) between 1 and 100))
    and (not bank_on or (bank_holder is not null and bank_account is not null and bank_ifsc is not null))
  )
);
comment on table public.fee_pay_settings is
  'A school''s ways for families to pay fees from Rahat (docs/fees.md, part 5): UPI, with the UPI ID, name and merchant code read from the school''s own QR, and bank transfer, with the account; each switched on or off by whoever keeps fees. Neither on: families pay at the window. Written through fees_set_pay_ways(), read through fees_pay_ways().';
alter table public.fee_pay_settings enable row level security;
-- Nobody reads or writes it directly: through the two functions only.
revoke all on public.fee_pay_settings from anon, authenticated, service_role;

-- Whoever keeps fees sets the school's ways to pay. Fields of a way switched
-- off are kept as typed (or cleared, if left empty); a way switched on needs
-- its fields. The UPI ID, name and merchant code come from the school's QR,
-- which the screen reads; Accounts may correct them.
create or replace function public.fees_set_pay_ways(
  p_school uuid,
  p_upi_on boolean, p_upi_id text, p_upi_name text, p_upi_merchant_code text,
  p_bank_on boolean, p_bank_holder text, p_bank_account text, p_bank_ifsc text, p_bank_name text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_upi_id text := nullif(btrim(coalesce(p_upi_id, '')), '');
  v_upi_name text := nullif(regexp_replace(btrim(coalesce(p_upi_name, '')), '\s+', ' ', 'g'), '');
  v_mc text := nullif(btrim(coalesce(p_upi_merchant_code, '')), '');
  v_holder text := nullif(regexp_replace(btrim(coalesce(p_bank_holder, '')), '\s+', ' ', 'g'), '');
  v_account text := nullif(regexp_replace(coalesce(p_bank_account, ''), '\s+', '', 'g'), '');
  v_ifsc text := nullif(upper(regexp_replace(coalesce(p_bank_ifsc, ''), '\s+', '', 'g')), '');
  v_bank text := nullif(regexp_replace(btrim(coalesce(p_bank_name, '')), '\s+', ' ', 'g'), '');
begin
  if p_school is null or p_school not in (select public.schools_i_keep_fees()) then
    raise exception 'only whoever keeps fees sets the ways to pay'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  -- A personal UPI ID's QR carries 0000, or nothing.
  if v_mc = '0000' then
    v_mc := null;
  end if;
  if (coalesce(p_upi_on, false) and v_upi_id is null)
     or (v_upi_id is not null and v_upi_id !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,255}@[A-Za-z][A-Za-z0-9]{1,63}$') then
    raise exception 'a UPI ID reads like name@bank'
      using errcode = 'check_violation', hint = 'fees_upi_id';
  end if;
  if (coalesce(p_upi_on, false) and v_upi_name is null) or char_length(coalesce(v_upi_name, '')) > 100 then
    raise exception 'UPI needs the name the payment goes to'
      using errcode = 'check_violation', hint = 'fees_upi_name';
  end if;
  if v_mc is not null and v_mc !~ '^[0-9]{4}$' then
    raise exception 'a merchant code is four digits'
      using errcode = 'check_violation', hint = 'fees_upi_code';
  end if;
  if (coalesce(p_bank_on, false) and v_holder is null) or char_length(coalesce(v_holder, '')) > 100 then
    raise exception 'a bank transfer needs the account holder''s name'
      using errcode = 'check_violation', hint = 'fees_bank_holder';
  end if;
  if (coalesce(p_bank_on, false) and v_account is null) or (v_account is not null and v_account !~ '^[0-9]{9,18}$') then
    raise exception 'an account number is 9 to 18 digits'
      using errcode = 'check_violation', hint = 'fees_bank_account';
  end if;
  if (coalesce(p_bank_on, false) and v_ifsc is null) or (v_ifsc is not null and v_ifsc !~ '^[A-Z]{4}0[A-Z0-9]{6}$') then
    raise exception 'an IFSC is 11 characters, such as SBIN0001234'
      using errcode = 'check_violation', hint = 'fees_bank_ifsc';
  end if;
  if char_length(coalesce(v_bank, '')) > 100 then
    raise exception 'a bank''s name is up to 100 characters'
      using errcode = 'check_violation', hint = 'fees_bank_name';
  end if;
  insert into public.fee_pay_settings as f (
    school_id, upi_on, upi_id, upi_name, upi_merchant_code,
    bank_on, bank_holder, bank_account, bank_ifsc, bank_name, updated_by, updated_at
  ) values (
    p_school, coalesce(p_upi_on, false), v_upi_id, v_upi_name, v_mc,
    coalesce(p_bank_on, false), v_holder, v_account, v_ifsc, v_bank, (select auth.uid()), now()
  )
  on conflict (school_id) do update
     set upi_on = excluded.upi_on, upi_id = excluded.upi_id, upi_name = excluded.upi_name,
         upi_merchant_code = excluded.upi_merchant_code, bank_on = excluded.bank_on,
         bank_holder = excluded.bank_holder, bank_account = excluded.bank_account,
         bank_ifsc = excluded.bank_ifsc, bank_name = excluded.bank_name,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'fee_pay_settings', null, 'fees.pay_ways_set',
          jsonb_build_object('upi', coalesce(p_upi_on, false), 'bank', coalesce(p_bank_on, false)));
end;
$$;
revoke execute on function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text) from public, anon, service_role;
grant execute on function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text) to authenticated;
comment on function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text) is
  'Whoever keeps fees sets which ways families may pay from Rahat (docs/fees.md, part 5): UPI (the UPI ID, name and merchant code from the school''s QR; 0000 is kept as no merchant code) and bank transfer (holder, account number, IFSC, bank). A way switched on needs its fields. Hints: fees_not_yours, fees_upi_id, fees_upi_name, fees_upi_code, fees_bank_holder, fees_bank_account, fees_bank_ifsc, fees_bank_name.';

-- The school's ways to pay, for whoever keeps fees (p_student null, for the
-- settings) and for whoever may see a child's fees (that child given): the
-- family needs the UPI ID or the account to pay. A way switched off shows
-- off, with nothing of it. No row: both off.
create or replace function public.fees_pay_ways(s uuid, p_student uuid default null)
returns table (
  upi_on boolean, upi_id text, upi_name text, upi_merchant_code text,
  bank_on boolean, bank_holder text, bank_account text, bank_ifsc text, bank_name text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_keeper boolean := s in (select public.schools_i_keep_fees());
begin
  if not (v_keeper or (p_student is not null and public.fee_child_readable(s, p_student))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select coalesce(f.upi_on, false),
           case when v_keeper or f.upi_on then f.upi_id end,
           case when v_keeper or f.upi_on then f.upi_name end,
           case when v_keeper or f.upi_on then f.upi_merchant_code end,
           coalesce(f.bank_on, false),
           case when v_keeper or f.bank_on then f.bank_holder end,
           case when v_keeper or f.bank_on then f.bank_account end,
           case when v_keeper or f.bank_on then f.bank_ifsc end,
           case when v_keeper or f.bank_on then f.bank_name end
      from (select 1) one
      left join public.fee_pay_settings f on f.school_id = s;
end;
$$;
revoke execute on function public.fees_pay_ways(uuid, uuid) from public, anon, service_role;
grant execute on function public.fees_pay_ways(uuid, uuid) to authenticated;
comment on function public.fees_pay_ways(uuid, uuid) is
  'A school''s ways to pay fees from Rahat (docs/fees.md, part 5), always one row: for whoever keeps fees, everything typed; for whoever may see the given child''s fees, each way switched on with its details, and a way switched off with none. Hint fees_not_yours otherwise.';

-- ─── §2 a family's "I've paid" ──────────────────────────────────────────────

-- A family says it paid the school directly: by UPI or bank transfer, with
-- the bank's reference (UTR), the day, and what it pays. It waits until
-- whoever keeps fees confirms it, which records the payment and its receipt,
-- or marks it "Not received", and the months are owed again. Never deleted.
create table public.fee_pay_claims (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  session_id uuid not null,
  way text not null,
  -- The bank's reference the family's app shows (the UTR), without spaces,
  -- in capitals.
  reference text not null,
  -- The note the family's QR or transfer carried (fees_pay_note()), such as
  -- NG4127-DEC, so Accounts can find it in the bank's statement.
  note text not null,
  paid_on date not null,
  amount numeric(10, 2) not null,
  -- The family member who said so, and their name as the school has it.
  claimed_by uuid references auth.users(id) on delete set null,
  payer text,
  claimed_at timestamptz not null default now(),
  status text not null default 'waiting',
  status_by uuid references auth.users(id) on delete set null,
  status_at timestamptz,
  status_note text,
  payment_id uuid,
  unique (id, school_id),
  unique (payment_id),
  -- A claim holds the child's record, as their payments do.
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id),
  foreign key (payment_id, school_id) references public.fee_payments(id, school_id),
  constraint fee_pay_claims_way_check check (way in ('upi', 'bank_transfer')),
  constraint fee_pay_claims_reference_check check (reference ~ '^[A-Z0-9]{6,30}$'),
  constraint fee_pay_claims_note_check check (char_length(note) between 1 and 50),
  constraint fee_pay_claims_payer_check check (payer is null or char_length(payer) between 1 and 100),
  constraint fee_pay_claims_amount_check check (amount > 0 and amount < 100000000),
  constraint fee_pay_claims_status_check check (status in ('waiting', 'confirmed', 'not_received')),
  constraint fee_pay_claims_standing_check check (
    (status = 'waiting') = (status_at is null)
    and (status = 'confirmed') = (payment_id is not null)
    and (status_note is null or (status = 'not_received' and status_note = btrim(status_note) and char_length(status_note) between 1 and 300))
  )
);
create index fee_pay_claims_child_idx on public.fee_pay_claims (school_id, student_id, claimed_at desc);
create index fee_pay_claims_waiting_idx on public.fee_pay_claims (school_id, claimed_at) where status = 'waiting';
-- Looking a bank reference up, for the rule that one UTR is one payment
-- (fees_claim_payment()).
create index fee_pay_claims_reference_idx on public.fee_pay_claims (school_id, reference);
comment on table public.fee_pay_claims is
  'A family''s "I''ve paid" (docs/fees.md, part 5): paid to the school directly by UPI or bank transfer, with the bank''s reference (UTR), the note it carried, the day and the amount. Waits until whoever keeps fees confirms it (its payment and receipt are then in fee_payments) or marks it not received. Never deleted; written only through fees_claim_payment(), fees_confirm_claim() and fees_claim_not_received().';

-- What a claim pays, head by head and month by month, with its own copy of
-- the head's name.
create table public.fee_pay_claim_lines (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  claim_id uuid not null,
  head_id uuid not null,
  month date not null,
  head text not null,
  amount numeric(10, 2) not null,
  unique (claim_id, head_id, month),
  foreign key (claim_id, school_id) references public.fee_pay_claims(id, school_id),
  foreign key (head_id, school_id) references public.fee_heads(id, school_id),
  constraint fee_pay_claim_lines_month_check check (month = date_trunc('month', month)::date),
  constraint fee_pay_claim_lines_head_check check (head = btrim(head) and char_length(head) between 1 and 60),
  constraint fee_pay_claim_lines_amount_check check (amount > 0 and amount < 10000000)
);
create index fee_pay_claim_lines_head_idx on public.fee_pay_claim_lines (head_id, month);
create index fee_pay_claim_lines_school_idx on public.fee_pay_claim_lines (school_id);
comment on table public.fee_pay_claim_lines is
  'What a family''s "I''ve paid" pays: one head for one month, with its own copy of the head''s name and the amount. Write-once.';

-- A claim changes once, from waiting to confirmed or not received; nothing
-- else ever changes, and nothing is deleted.
create or replace function public.fee_pay_claims_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a family''s "I''ve paid" is never deleted'
      using errcode = 'insufficient_privilege', hint = 'fees_claim_standing';
  end if;
  if old.status <> 'waiting'
     or (to_jsonb(new) - 'status' - 'status_by' - 'status_at' - 'status_note' - 'payment_id')
          is distinct from (to_jsonb(old) - 'status' - 'status_by' - 'status_at' - 'status_note' - 'payment_id') then
    raise exception 'a family''s "I''ve paid" changes only from waiting to confirmed or not received'
      using errcode = 'insufficient_privilege', hint = 'fees_claim_standing';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_pay_claims_guard() from public, anon, authenticated, service_role;
create trigger fee_pay_claims_guard before update or delete on public.fee_pay_claims
  for each row execute function public.fee_pay_claims_guard();

create or replace function public.fee_pay_claim_lines_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'what a family''s "I''ve paid" pays never changes'
    using errcode = 'insufficient_privilege', hint = 'fees_claim_standing';
end;
$$;
revoke execute on function public.fee_pay_claim_lines_guard() from public, anon, authenticated, service_role;
create trigger fee_pay_claim_lines_guard before update or delete on public.fee_pay_claim_lines
  for each row execute function public.fee_pay_claim_lines_guard();

-- A head a family claimed against stays in the plan, as one paid against
-- does (part 3's fee_heads_paid_guard()).
create or replace function public.fee_heads_claimed_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.fee_pay_claim_lines l where l.head_id = old.id) then
    raise exception 'a head with payments stays in the plan'
      using errcode = 'check_violation', hint = 'fees_head_paid';
  end if;
  return old;
end;
$$;
revoke execute on function public.fee_heads_claimed_guard() from public, anon, authenticated, service_role;
create trigger fee_heads_claimed_guard before delete on public.fee_heads
  for each row execute function public.fee_heads_claimed_guard();

alter table public.fee_pay_claims enable row level security;
alter table public.fee_pay_claim_lines enable row level security;
revoke all on public.fee_pay_claims, public.fee_pay_claim_lines from anon, authenticated, service_role;
-- Written only through the functions below; read by whoever may see the
-- child's fees.
grant select on public.fee_pay_claims, public.fee_pay_claim_lines to authenticated;
create policy fee_pay_claims_read on public.fee_pay_claims for select to authenticated
  using (public.fee_child_readable(school_id, student_id));
create policy fee_pay_claim_lines_read on public.fee_pay_claim_lines for select to authenticated
  using (exists (select 1 from public.fee_pay_claims c
                  where c.id = fee_pay_claim_lines.claim_id and c.school_id = fee_pay_claim_lines.school_id
                    and public.fee_child_readable(c.school_id, c.student_id)));

-- What is waiting for the school to confirm, of each head and month of a
-- child's session. Called only by the fee functions.
create or replace function public.fees_waiting_of(s uuid, stu uuid, p_session uuid)
returns table (head_id uuid, month date, waiting numeric)
language sql stable security definer set search_path = '' as $$
  select l.head_id, l.month, sum(l.amount)
    from public.fee_pay_claims c
    join public.fee_pay_claim_lines l on l.claim_id = c.id and l.school_id = c.school_id
   where c.school_id = s and c.student_id = stu and c.session_id = p_session and c.status = 'waiting'
   group by l.head_id, l.month;
$$;
revoke execute on function public.fees_waiting_of(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- The school's current session, whose fees a family sees and pays, for
-- whoever may see the child's fees: a family cannot read the schools table.
create or replace function public.fees_child_session(s uuid, stu uuid)
returns table (session_id uuid, name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select se.id, se.name
      from public.schools sch
      join public.academic_sessions se on se.id = sch.current_session_id and se.school_id = sch.id
     where sch.id = s;
end;
$$;
revoke execute on function public.fees_child_session(uuid, uuid) from public, anon, service_role;
grant execute on function public.fees_child_session(uuid, uuid) to authenticated;
comment on function public.fees_child_session(uuid, uuid) is
  'The school''s current session, whose fees the family sees and pays (docs/fees.md, part 5), for whoever may see the child''s fees (hint fees_not_yours otherwise): a family cannot read the schools table.';

-- ─── §3 paying, confirming, not received ────────────────────────────────────

-- The note a family's payment carries, so Accounts finds it in the bank's
-- statement: the child's admission number, without spaces, and the months it
-- pays, each unbroken run of months as its first and last: NG4127-DEC,
-- NG4127-OCT-DEC for October to December, NG4127-OCT+DEC for October and
-- December without November. A child with no admission number yet is named
-- by the start of their record's id. Called only by the fee functions.
create or replace function public.fees_note_of(s uuid, stu uuid, p_months date[])
returns text
language sql stable security definer set search_path = '' as $$
  with m as (
    select distinct x as month from unnest(p_months) x where x is not null
  ),
  runs as (
    -- Months in a run share month minus its place in the order.
    select month, month - make_interval(months => (row_number() over (order by month))::int) as run
      from m
  ),
  spans as (
    select min(month) as first, max(month) as last from runs group by run
  )
  select left(
           coalesce(nullif(regexp_replace(upper(coalesce(st.admission_no, '')), '\s+', '', 'g'), ''),
                    'R' || upper(left(replace(st.id::text, '-', ''), 8)))
           || '-' || string_agg(to_char(sp.first, 'MON')
                                || case when sp.last > sp.first then '-' || to_char(sp.last, 'MON') else '' end,
                                '+' order by sp.first),
           50)
    from public.students st
    cross join spans sp
   where st.id = stu and st.school_id = s
   group by st.id, st.admission_no;
$$;
revoke execute on function public.fees_note_of(uuid, uuid, date[]) from public, anon, authenticated, service_role;

-- The note for the months a family is about to pay, for its QR or transfer,
-- for whoever may see the child's fees.
create or replace function public.fees_pay_note(s uuid, stu uuid, p_months date[])
returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return public.fees_note_of(s, stu, p_months);
end;
$$;
revoke execute on function public.fees_pay_note(uuid, uuid, date[]) from public, anon, service_role;
grant execute on function public.fees_pay_note(uuid, uuid, date[]) to authenticated;
comment on function public.fees_pay_note(uuid, uuid, date[]) is
  'The note a family''s UPI QR or bank transfer carries for the months it pays (docs/fees.md, part 5): the child''s admission number and the months, as NG4127-DEC, NG4127-OCT-DEC (October to December) or NG4127-OCT+DEC (October and December). For whoever may see the child''s fees (hint fees_not_yours otherwise); null for no months.';

-- A family says it paid the school directly. p_lines is a list of
-- {"head_id", "month" (its first day), "amount"}, one to 60, each for a head
-- and month the child owes and never more than is still owed after the
-- payments that stand and the claims still waiting. The way must be switched
-- on at the school; the reference is the bank's (6 to 30 letters and digits,
-- spaces dropped), never one already waiting or confirmed in the school; the
-- day is today or in the 30 days before.
create or replace function public.fees_claim_payment(
  p_school uuid, p_student uuid, p_session uuid, p_way text, p_reference text, p_paid_on date, p_lines jsonb
) returns table (claim_id uuid, note text)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reference text := upper(regexp_replace(coalesce(p_reference, ''), '\s+', '', 'g'));
  v_ways public.fee_pay_settings%rowtype;
  v_payer text;
  v_note text;
  v_total numeric;
  v_count integer;
  v_distinct integer;
  v_claim uuid;
begin
  if p_school is null or p_student is null or not public.is_guardian_of(p_school, p_student) or not public.fees_on(p_school) then
    raise exception 'only the child''s family says it paid'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  if not exists (select 1 from public.fee_plans fp where fp.school_id = p_school and fp.session_id = p_session) then
    raise exception 'a payment is for a session with a fee plan'
      using errcode = 'check_violation', hint = 'fees_pay_lines';
  end if;
  select f.* into v_ways from public.fee_pay_settings f where f.school_id = p_school;
  if not (coalesce(v_ways.upi_on, false) or coalesce(v_ways.bank_on, false)) then
    raise exception 'this school takes fees at the window'
      using errcode = 'check_violation', hint = 'fees_pay_off';
  end if;
  if p_way is null or p_way not in ('upi', 'bank_transfer')
     or (p_way = 'upi' and not v_ways.upi_on) or (p_way = 'bank_transfer' and not v_ways.bank_on) then
    raise exception 'the school takes this way of paying only when it is switched on'
      using errcode = 'check_violation', hint = 'fees_pay_way';
  end if;
  if v_reference !~ '^[A-Z0-9]{6,30}$' then
    raise exception 'the bank''s reference is 6 to 30 letters and digits'
      using errcode = 'check_violation', hint = 'fees_claim_reference';
  end if;
  if p_paid_on is null or p_paid_on > v_today or p_paid_on < v_today - 30 then
    raise exception 'a payment was made today or in the 30 days before'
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
  -- One payment for a child at a time, the school's recording included, and
  -- one look at a bank reference at a time across the school.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || p_school::text || ':' || p_student::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('fees.utr:' || p_school::text || ':' || v_reference, 0));
  -- One bank reference is one payment. It is refused while a claim with it
  -- waits, or a payment with it stands (recorded at the window or confirmed,
  -- its reference compared on its letters and digits alone, as Mr Arun may
  -- have typed 4123-4567-8901 or 4123 4567 8901),
  -- unless both are this same person's, for another of their children: one
  -- transfer for Kabir and his sister is two claims with one UTR. A claim
  -- marked not received, or a payment since returned or cancelled, frees it.
  if exists (select 1 from public.fee_pay_claims c
              where c.school_id = p_school and c.reference = v_reference and c.status = 'waiting'
                and (c.claimed_by is distinct from (select auth.uid()) or c.student_id = p_student))
     or exists (select 1 from public.fee_payments p
                 where p.school_id = p_school and p.status = 'received'
                   and upper(regexp_replace(coalesce(p.reference, ''), '[^A-Za-z0-9]', '', 'g')) = v_reference
                   and not exists (select 1 from public.fee_pay_claims c
                                    where c.payment_id = p.id and c.school_id = p.school_id
                                      and c.claimed_by = (select auth.uid()) and c.student_id <> p_student)) then
    raise exception 'this bank reference was already given for a payment'
      using errcode = 'check_violation', hint = 'fees_claim_used';
  end if;
  select g.full_name into v_payer
    from public.guardians g
    join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id
   where g.school_id = p_school and sg.student_id = p_student and g.user_id = (select auth.uid())
     and sg.confirmed_at is not null
   order by g.full_name
   limit 1;
  v_note := public.fees_note_of(p_school, p_student,
                                array(select (x->>'month')::date from jsonb_array_elements(p_lines) x));
  insert into public.fee_pay_claims (school_id, student_id, session_id, way, reference, note, paid_on, amount, claimed_by, payer)
  values (p_school, p_student, p_session, p_way, v_reference, v_note, p_paid_on, v_total, (select auth.uid()),
          nullif(left(btrim(coalesce(v_payer, '')), 100), ''))
  returning id into v_claim;
  insert into public.fee_pay_claim_lines (school_id, claim_id, head_id, month, head, amount)
  select p_school, v_claim, h.id, (x->>'month')::date, h.name, (x->>'amount')::numeric
    from jsonb_array_elements(p_lines) x
    join public.fee_heads h on h.id = (x->>'head_id')::uuid and h.school_id = p_school
    join public.fee_plans fp on fp.id = h.plan_id and fp.school_id = h.school_id and fp.session_id = p_session;
  -- Every line is a head and month the child owes, and what stands paid of
  -- it with what is waiting (this claim included) is no more than is due.
  if (select count(*) from public.fee_pay_claim_lines l where l.claim_id = v_claim) <> v_count
     or exists (
       select 1
         from public.fee_pay_claim_lines l
         left join public.fee_months_of(p_school, p_student, p_session) o on o.head_id = l.head_id and o.month = l.month
         left join public.fees_paid_of(p_school, p_student, p_session) pd on pd.head_id = l.head_id and pd.month = l.month
         left join public.fees_waiting_of(p_school, p_student, p_session) w on w.head_id = l.head_id and w.month = l.month
        where l.claim_id = v_claim and (o.due is null or coalesce(pd.paid, 0) + w.waiting > o.due)
     ) then
    raise exception 'a payment pays no more than is owed for each head and month'
      using errcode = 'check_violation', hint = 'fees_pay_too_much';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, null, 'fee_pay_claim', v_claim, 'fees.claim_made',
          jsonb_build_object('way', p_way, 'note', v_note));
  return query select v_claim, v_note;
end;
$$;
revoke execute on function public.fees_claim_payment(uuid, uuid, uuid, text, text, date, jsonb) from public, anon, service_role;
grant execute on function public.fees_claim_payment(uuid, uuid, uuid, text, text, date, jsonb) to authenticated;
comment on function public.fees_claim_payment(uuid, uuid, uuid, text, text, date, jsonb) is
  'The child''s family says it paid the school directly (docs/fees.md, part 5): by UPI or bank transfer, each only while the school has it switched on, with the bank''s reference (UTR), the day (today or the 30 days before) and what it pays, head by head and month by month, never more than is still owed after payments and claims waiting. It waits for whoever keeps fees; no receipt until then. Returns the claim and the note it carried. Hints: fees_not_yours, fees_pay_off, fees_pay_way, fees_claim_reference, fees_claim_used, fees_pay_day, fees_pay_lines, fees_pay_too_much.';

-- Whoever keeps fees found the money in the school's bank: the payment is
-- recorded as part 3 records one (fees_record_payment(), with the claim's
-- way, reference, payer and lines), its receipt numbered for Rahat's server
-- to print, and the claim is confirmed. The day received is the day the
-- money reached the school, the family's day if none is given.
create or replace function public.fees_confirm_claim(p_claim uuid, p_received_on date, p_code_hash text)
returns table (payment_id uuid, receipt_id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_claim public.fee_pay_claims%rowtype;
  v_lines jsonb;
  v_pay record;
begin
  select c.* into v_claim from public.fee_pay_claims c where c.id = p_claim;
  if v_claim.id is null or v_claim.school_id not in (select public.schools_i_keep_fees()) then
    raise exception 'only whoever keeps fees confirms a payment'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_claim.school_id::text || ':' || v_claim.student_id::text, 0));
  select c.* into v_claim from public.fee_pay_claims c where c.id = p_claim for update;
  if v_claim.status <> 'waiting' then
    raise exception 'this payment is already confirmed or marked not received'
      using errcode = 'check_violation', hint = 'fees_claim_standing';
  end if;
  if p_received_on is not null and p_received_on < v_claim.paid_on then
    raise exception 'the money reached the school on or after the day it was paid'
      using errcode = 'check_violation', hint = 'fees_pay_day';
  end if;
  select jsonb_agg(jsonb_build_object('head_id', l.head_id, 'month', l.month::text, 'amount', l.amount::text) order by l.month, l.head)
    into v_lines
    from public.fee_pay_claim_lines l where l.claim_id = p_claim;
  select * into v_pay
    from public.fees_record_payment(v_claim.school_id, v_claim.student_id, v_claim.session_id,
                                    coalesce(p_received_on, v_claim.paid_on), v_claim.way, v_claim.reference,
                                    v_claim.payer, v_lines, p_code_hash);
  update public.fee_pay_claims c
     set status = 'confirmed', status_by = (select auth.uid()), status_at = now(), payment_id = v_pay.payment_id
   where c.id = p_claim;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_claim.school_id, public.my_staff_id(v_claim.school_id), 'fee_pay_claim', p_claim, 'fees.claim_confirmed',
          jsonb_build_object('receipt', v_pay.number));
  return query select v_pay.payment_id, v_pay.receipt_id, v_pay.number, v_pay.issued_on;
end;
$$;
revoke execute on function public.fees_confirm_claim(uuid, date, text) from public, anon, service_role;
grant execute on function public.fees_confirm_claim(uuid, date, text) to authenticated;
comment on function public.fees_confirm_claim(uuid, date, text) is
  'Whoever keeps fees confirms a family''s "I''ve paid" (docs/fees.md, part 5): the payment is recorded with the claim''s way, reference, payer and lines (fees_record_payment()) on the day the money reached the school (the family''s day if none is given), its receipt numbered for Rahat''s server to print, and the claim confirmed. Hints: fees_not_yours, fees_claim_standing, fees_pay_day, and fees_record_payment()''s (fees_pay_too_much when the months were paid another way meanwhile; documents_no_prefix).';

-- Whoever keeps fees cannot find the money: the claim is "Not received",
-- with a note for the family if Accounts gives one; no receipt is ever made
-- for it, and the months are owed again.
create or replace function public.fees_claim_not_received(p_claim uuid, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_claim public.fee_pay_claims%rowtype;
begin
  select c.* into v_claim from public.fee_pay_claims c where c.id = p_claim;
  if v_claim.id is null or v_claim.school_id not in (select public.schools_i_keep_fees()) then
    raise exception 'only whoever keeps fees marks a payment not received'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_claim.school_id::text || ':' || v_claim.student_id::text, 0));
  select c.* into v_claim from public.fee_pay_claims c where c.id = p_claim for update;
  if v_claim.status <> 'waiting' then
    raise exception 'this payment is already confirmed or marked not received'
      using errcode = 'check_violation', hint = 'fees_claim_standing';
  end if;
  if char_length(coalesce(v_note, '')) > 300 then
    raise exception 'a note is up to 300 characters'
      using errcode = 'check_violation', hint = 'fees_claim_note';
  end if;
  update public.fee_pay_claims c
     set status = 'not_received', status_by = (select auth.uid()), status_at = now(), status_note = v_note
   where c.id = p_claim;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_claim.school_id, public.my_staff_id(v_claim.school_id), 'fee_pay_claim', p_claim, 'fees.claim_not_received', '{}'::jsonb);
end;
$$;
revoke execute on function public.fees_claim_not_received(uuid, text) from public, anon, service_role;
grant execute on function public.fees_claim_not_received(uuid, text) to authenticated;
comment on function public.fees_claim_not_received(uuid, text) is
  'Whoever keeps fees marks a family''s "I''ve paid" not received (docs/fees.md, part 5), with a note for the family if given: no receipt is made, and the months are owed again. Hints: fees_not_yours, fees_claim_standing, fees_claim_note.';

-- ─── §4 what is waiting, beside what is due and paid ────────────────────────

drop function public.fee_child_months(uuid, uuid, uuid);
-- 20261222100000's, and "waiting": what a family said it paid that waits for
-- the school to confirm.
create function public.fee_child_months(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date, paid numeric, waiting numeric
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  -- A line paid or waiting but no longer owed (his bus band ended after he
  -- paid for December) stays, with nothing due, so it never drops out.
  return query
    with extra as (
      select coalesce(pd.head_id, w.head_id) as head_id, coalesce(pd.month, w.month) as month,
             coalesce(pd.paid, 0) as paid, coalesce(w.waiting, 0) as waiting
        from public.fees_paid_of(s, stu, p_session) pd
        full join public.fees_waiting_of(s, stu, p_session) w on w.head_id = pd.head_id and w.month = pd.month
    )
    select coalesce(f.month, x.month), coalesce(f.head_id, x.head_id), coalesce(f.head, h.name), f.choice,
           coalesce(f.amount, 0), coalesce(f.concession, 0), coalesce(f.due, 0),
           coalesce(f.due_on, make_date(extract(year from x.month)::int, extract(month from x.month)::int, h.due_day)),
           coalesce(x.paid, 0), coalesce(x.waiting, 0)
      from public.fee_months_of(s, stu, p_session) f
      full join extra x on x.head_id = f.head_id and x.month = f.month
      left join public.fee_heads h on h.id = x.head_id and h.school_id = s
     order by 1, coalesce(f.sort_order, h.sort_order), 3;
end;
$$;
revoke execute on function public.fee_child_months(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_child_months(uuid, uuid, uuid) to authenticated;
comment on function public.fee_child_months(uuid, uuid, uuid) is
  'What a child owes in a session, month by month and head by head, what stands paid of each, and what the family said it paid that waits for the school to confirm (docs/fees.md), for the child''s family, whoever keeps fees, the principal and the child''s Class teacher today (hint fees_not_yours otherwise).';

drop function public.fee_school_months(uuid, uuid);
-- 20261222100000's, with "waiting" for each child's month, and one line for
-- each due day of a month rather than one for the month: Tuition due on the
-- 10th and Transport on the 20th are two lines, so "Fees not paid" and the
-- principal's tile never count Transport as fallen due on the 10th (fees
-- part 8). What stands paid and what waits is put on the line of its head's
-- due day.
create function public.fee_school_months(s uuid, p_session uuid)
returns table (student_id uuid, month date, due numeric, due_on date, paid numeric, waiting numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    with owed as (
      select st.id as student_id, f.month, f.head_id, f.due, f.due_on
        from public.students st
        cross join lateral public.fee_months_of(s, st.id, p_session) f
       where st.school_id = s
         and exists (select 1 from public.enrollments e
                      where e.school_id = s and e.student_id = st.id and e.session_id = p_session
                        and e.status <> 'entered_in_error')
    ),
    paid as (
      select p.student_id, l.head_id, l.month, sum(l.amount) as paid
        from public.fee_payments p
        join public.fee_payment_lines l on l.payment_id = p.id and l.school_id = p.school_id
       where p.school_id = s and p.session_id = p_session and p.status = 'received'
       group by p.student_id, l.head_id, l.month
    ),
    waiting as (
      select c.student_id, l.head_id, l.month, sum(l.amount) as waiting
        from public.fee_pay_claims c
        join public.fee_pay_claim_lines l on l.claim_id = c.id and l.school_id = c.school_id
       where c.school_id = s and c.session_id = p_session and c.status = 'waiting'
       group by c.student_id, l.head_id, l.month
    ),
    extra as (
      select coalesce(pd.student_id, w.student_id) as student_id, coalesce(pd.head_id, w.head_id) as head_id,
             coalesce(pd.month, w.month) as month, coalesce(pd.paid, 0) as paid, coalesce(w.waiting, 0) as waiting
        from paid pd
        full join waiting w on w.student_id = pd.student_id and w.head_id = pd.head_id and w.month = pd.month
    ),
    -- One line a head and month, as fee_child_months() gives them; a head
    -- paid but no longer owed keeps its own due day.
    lines as (
      select coalesce(o.student_id, x.student_id) as student_id, coalesce(o.month, x.month) as month,
             coalesce(o.due, 0) as due,
             coalesce(o.due_on,
                      make_date(extract(year from x.month)::int, extract(month from x.month)::int, h.due_day),
                      x.month) as due_on,
             coalesce(x.paid, 0) as paid, coalesce(x.waiting, 0) as waiting
        from owed o
        full join extra x on x.student_id = o.student_id and x.head_id = o.head_id and x.month = o.month
        left join public.fee_heads h on h.id = x.head_id and h.school_id = s
    )
    select ln.student_id, ln.month, sum(ln.due), ln.due_on, sum(ln.paid), sum(ln.waiting)
      from lines ln
     group by ln.student_id, ln.month, ln.due_on
     order by 1, 2, 4;
end;
$$;
revoke execute on function public.fee_school_months(uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_school_months(uuid, uuid) to authenticated;
comment on function public.fee_school_months(uuid, uuid) is
  'What every child of the school owes in a session, what stands paid, and what waits for the school to confirm, one line a child, a month and a due day, for whoever keeps fees and the principal (hint fees_not_yours otherwise).';


-- ─── §5 which children are one family, for "Fees not paid" ──────────────────

-- Accounts and the principal count late families, not children: Kabir and
-- his sister owe for December under one family (the office and Accounts
-- plan, B5; the plan's check 9). Neither reads the links themselves (only
-- the admin and the admissions office do, 20261120210000), so this answers
-- only which child shares a guardian with which, as two ids, and only to
-- whoever may see the whole school's fees (fee_school_months()'s rule). A
-- link the parent denied ("not my child") joins nobody.
create function public.fee_family_links(s uuid)
returns table (student_id uuid, guardian_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select sg.student_id, sg.guardian_id
      from public.student_guardians sg
     where sg.school_id = s and sg.denied_at is null
     order by 1, 2;
end;
$$;
revoke execute on function public.fee_family_links(uuid) from public, anon, service_role;
grant execute on function public.fee_family_links(uuid) to authenticated;
comment on function public.fee_family_links(uuid) is
  'Which child of the school shares a guardian with which (a link the parent denied left out), so Fees not paid counts families, for whoever keeps fees and the principal (hint fees_not_yours otherwise).';

reset lock_timeout;
