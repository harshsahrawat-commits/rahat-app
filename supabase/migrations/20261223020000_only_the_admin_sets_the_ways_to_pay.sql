-- Only the admin sets or changes the school's ways to pay (docs/fees.md,
-- part 5), and every change keeps what it was and what it became.
--
-- WHY. Until now whoever keeps fees (Accounts) saved the school's UPI ID and
-- bank account through fees_set_pay_ways(), and the ledger kept only whether
-- UPI and the bank were on. So one person in Accounts could put their own UPI
-- ID in place of the school's, collect families' fees, and leave no trace of
-- what was there before. Harsh decided on 22 December 2026 that only the
-- admin sets up or changes the school's QR, and the bank details with it, and
-- that the change is kept and the principal told. Accounts still sees the
-- ways to pay and still confirms each family's payment.
--
--   §1 fee_pay_ways_changes: one row per change, with the ways before and
--      after; read by the admin and the principal only; never changed or
--      erased.
--   §2 fees_set_pay_ways(): the admin only (schools_i_admin()); a Save that
--      changes nothing records nothing (no row yet counts as both ways off); a change writes its row, and the
--      ledger names the fields that changed, never their values (every
--      member of staff reads the ledger).
--   §3 fees_pay_ways(): the principal reads the school's ways too, as whoever
--      keeps fees does, so the change they are told about can be checked.

set lock_timeout = '10s';

-- ─── §1 the changes, kept ───────────────────────────────────────────────────

create table public.fee_pay_ways_changes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Who changed them: their sign-in, and their staff row at the school.
  changed_by uuid references auth.users(id) on delete set null,
  changed_by_staff uuid references public.staff(id) on delete set null,
  -- The moment itself, not the transaction's start, so two changes in one
  -- transaction still keep their order.
  changed_at timestamptz not null default clock_timestamp(),
  -- The nine fields of fee_pay_settings, by their column names; before is
  -- null for the school's first ways to pay.
  before jsonb,
  after jsonb not null,
  constraint fee_pay_ways_changes_differ check (before is distinct from after)
);
create index fee_pay_ways_changes_school_idx on public.fee_pay_ways_changes (school_id, changed_at desc);
comment on table public.fee_pay_ways_changes is
  'Each change to a school''s ways to pay (docs/fees.md, part 5): who made it, when, and the UPI and bank details before and after. Written by fees_set_pay_ways() only; read by the admin and the principal, who is told of each one; never changed or erased (Harsh, 22 December 2026).';
alter table public.fee_pay_ways_changes enable row level security;
revoke all on public.fee_pay_ways_changes from anon, authenticated, service_role;
grant select on public.fee_pay_ways_changes to authenticated;
create policy fee_pay_ways_changes_admin_principal_read on public.fee_pay_ways_changes for select
  to authenticated
  using (
    (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_principal()))
    and public.fees_on(school_id)
  );

create or replace function public.fee_pay_ways_changes_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'a change to the ways to pay is kept as it was'
    using errcode = 'insufficient_privilege', hint = 'fees_ways_change_kept';
end;
$$;
revoke execute on function public.fee_pay_ways_changes_guard() from public, anon, authenticated, service_role;
create trigger fee_pay_ways_changes_guard before update or delete on public.fee_pay_ways_changes
  for each row execute function public.fee_pay_ways_changes_guard();

comment on table public.fee_pay_settings is
  'A school''s ways for families to pay fees from Rahat (docs/fees.md, part 5): UPI, with the UPI ID, name and merchant code read from the school''s own QR, and bank transfer, with the account; each switched on or off by the admin alone (Harsh, 22 December 2026). Neither on: families pay at the window. Written through fees_set_pay_ways(), which keeps each change in fee_pay_ways_changes; read through fees_pay_ways().';

-- ─── §2 the admin sets them ─────────────────────────────────────────────────

-- The admin sets the school's ways to pay. Fields of a way switched off are
-- kept as typed (or cleared, if left empty); a way switched on needs its
-- fields. The UPI ID, name and merchant code come from the school's QR,
-- which the screen reads; the admin may correct them.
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
  v_before jsonb;
  v_was jsonb;
  v_after jsonb;
  v_changed text[];
begin
  -- The admin alone, and only while the school has fees on: while off,
  -- nobody reads or writes a fee (docs/fees.md).
  if p_school is null or p_school not in (select public.schools_i_admin()) or not public.fees_on(p_school) then
    raise exception 'only the admin sets the ways to pay'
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

  v_after := jsonb_build_object(
    'upi_on', coalesce(p_upi_on, false), 'upi_id', v_upi_id, 'upi_name', v_upi_name, 'upi_merchant_code', v_mc,
    'bank_on', coalesce(p_bank_on, false), 'bank_holder', v_holder, 'bank_account', v_account,
    'bank_ifsc', v_ifsc, 'bank_name', v_bank);
  -- Two Saves at once take turns, so each sees what the other left. The lock
  -- is the school's own, not the settings row's: before a school's first
  -- Save there is no row to lock, and two first Saves would each read
  -- nothing before.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fees_set_pay_ways ' || p_school::text, 0));
  select jsonb_build_object(
           'upi_on', f.upi_on, 'upi_id', f.upi_id, 'upi_name', f.upi_name, 'upi_merchant_code', f.upi_merchant_code,
           'bank_on', f.bank_on, 'bank_holder', f.bank_holder, 'bank_account', f.bank_account,
           'bank_ifsc', f.bank_ifsc, 'bank_name', f.bank_name)
    into v_before
    from public.fee_pay_settings f where f.school_id = p_school
    for update;
  -- A Save that changes nothing records nothing, and nobody is told. With no
  -- row yet, both ways are off and empty.
  v_was := coalesce(v_before, jsonb_build_object(
    'upi_on', false, 'upi_id', null, 'upi_name', null, 'upi_merchant_code', null,
    'bank_on', false, 'bank_holder', null, 'bank_account', null, 'bank_ifsc', null, 'bank_name', null));
  if v_was = v_after then
    return;
  end if;
  select array_agg(k order by k) into v_changed
    from jsonb_object_keys(v_after) k
   where v_was -> k is distinct from v_after -> k;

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
  insert into public.fee_pay_ways_changes (school_id, changed_by, changed_by_staff, before, after)
  values (p_school, (select auth.uid()), public.my_staff_id(p_school), v_before, v_after);
  -- Every member of staff reads the ledger, so it names the fields, never the account or the UPI ID.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'fee_pay_settings', null, 'fees.pay_ways_set',
          jsonb_build_object('upi', coalesce(p_upi_on, false), 'bank', coalesce(p_bank_on, false), 'changed', to_jsonb(v_changed)));
end;
$$;
revoke execute on function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text) from public, anon, service_role;
grant execute on function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text) to authenticated;
comment on function public.fees_set_pay_ways(uuid, boolean, text, text, text, boolean, text, text, text, text) is
  'The admin alone sets which ways families may pay from Rahat (docs/fees.md, part 5; Harsh, 22 December 2026): UPI (the UPI ID, name and merchant code from the school''s QR; 0000 is kept as no merchant code) and bank transfer (holder, account number, IFSC, bank). A way switched on needs its fields. Each change is kept in fee_pay_ways_changes, before and after; a Save that changes nothing records nothing. Hints: fees_not_yours, fees_upi_id, fees_upi_name, fees_upi_code, fees_bank_holder, fees_bank_account, fees_bank_ifsc, fees_bank_name.';

-- ─── §3 the principal reads them ────────────────────────────────────────────

-- The school's ways to pay, for whoever keeps fees and the principal
-- (p_student null, everything typed) and for whoever may see a child's fees
-- (that child given): the family needs the UPI ID or the account to pay. A
-- way switched off shows off, with nothing of it. No row: both off.
create or replace function public.fees_pay_ways(s uuid, p_student uuid default null)
returns table (
  upi_on boolean, upi_id text, upi_name text, upi_merchant_code text,
  bank_on boolean, bank_holder text, bank_account text, bank_ifsc text, bank_name text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_keeper boolean := s in (select public.schools_i_keep_fees())
    or (s in (select public.schools_i_principal()) and public.fees_on(s));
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
  'A school''s ways to pay fees from Rahat (docs/fees.md, part 5), always one row: for whoever keeps fees and the principal, everything typed; for whoever may see the given child''s fees, each way switched on with its details, and a way switched off with none. Hint fees_not_yours otherwise.';
