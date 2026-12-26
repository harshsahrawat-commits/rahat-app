-- Reverse of migration 20261223020000_only_the_admin_sets_the_ways_to_pay.sql:
-- whoever keeps fees sets the school's ways to pay again, as 20261222120000
-- made it, and the kept changes come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- It drops fee_pay_ways_changes, the record of who changed the school's UPI
-- and bank details, which the earlier function never kept. The ways to pay
-- themselves (fee_pay_settings) stay as they are.
--
-- HOW TO USE IT: deploy application code that shows Online payments to
-- whoever keeps fees and no Changes first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop table public.fee_pay_ways_changes;
drop function public.fee_pay_ways_changes_guard();

-- As 20261222120000 made them.
comment on table public.fee_pay_settings is
  'A school''s ways for families to pay fees from Rahat (docs/fees.md, part 5): UPI, with the UPI ID, name and merchant code read from the school''s own QR, and bank transfer, with the account; each switched on or off by whoever keeps fees. Neither on: families pay at the window. Written through fees_set_pay_ways(), read through fees_pay_ways().';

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

