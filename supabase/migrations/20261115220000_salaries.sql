-- Salaries: every employee sees whether each month's pay has come, with its
-- payslip, and the accounts office records each month (group 2's salary
-- flow; the owner's answers of 15 November 2026; docs/pay.md).
--
-- WHY THIS EXISTS. On the 3rd of the month Mrs Sharma wants to know whether
-- October's salary has come. Today she checks her bank app and, if it is
-- missing, walks to the accounts office. With Rahat she opens My pay and
-- reads "October: paid on 1 November, ₹42,000", with the payslip to
-- download, because the accounts office uploaded October's sheet or ticked
-- her paid. Rahat held staff and their kinds, but nothing about pay.
--
-- The owner decided (15 November 2026, "1. b 2. a 3. a 4. a 5. a"):
--   1b  One line per month ("paid on 1 November, ₹42,000" or "not paid yet")
--       and a full payslip (basic, PF, tax lines) to download.
--   2a  The accounts office uploads one sheet a month from what it already
--       uses, or ticks staff as paid. Rahat calculates no pay and sends no
--       money: every amount here is the sheet's own, and Rahat only checks
--       that a payslip's lines agree with its net (adds_up).
--   3a  Each employee sees only their own pay; Accounts sees everyone's; the
--       principal sees one count, "58 of 60 staff paid", with no amounts.
--   4a  "I have not received it" reaches Accounts as a request: the app sends
--       it with send_request() to the person pay_contact() names.
--
-- WHAT IT DOES.
--   §1 The tick "Look after salaries" (pay.manage): known to the database,
--      listed by my_codes(), held by the Accounts kind in Rahat's defaults
--      and in every school's copy (whose description now says so), and given
--      to one person or taken from one for the whole school only.
--      schools_i_pay() and my_staff_ids() for the read rules;
--      pay_office_today() for pay_contact().
--   §2 pay_batches (one save: an uploaded sheet, or a set of ticks) and
--      payslips (one version of one person's month). Both write-once: a
--      correction is the next version, and every earlier one stays.
--   §3 record_pay_sheet() and mark_pay(), the only ways in.
--   §4 pay_month_counts() (counts only) and pay_contact().
--
-- WHO SEES WHAT. A payslip is read by the person it belongs to, while they
-- are on the staff, and by whoever holds "Look after salaries" in that
-- school. pay_batches only by the latter. The principal reads counts through
-- pay_month_counts(), never a row. The admin, a parent and every other
-- member of staff read nothing (the owner's 3a; docs/pay.md).
--
-- HINTS raised here, put into words by the screens: pay_not_yours,
-- pay_not_staff, pay_key, pay_key_taken, pay_month, pay_file, pay_layout,
-- pay_rows, pay_row, pay_staff_twice, pay_staff_unknown, pay_paid_on,
-- pay_paid_later, pay_amount, pay_lines, pay_sheet_words.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables that app never reads;
-- new functions it never calls; permission_code_is_known() and my_codes()
-- knowing one more code. The Accounts kind gaining that code would stop that
-- app's Kinds screen saving the Accounts kind (its catalogue lacks the code;
-- 20261030130000 split remarks into two migrations for this), but production
-- holds no school, so no kind, until the owner sets up the first one
-- (CLAUDE.md, "Working with the owner", checked read-only on 10 November
-- 2026 and again before this promotion), and the app of this pull request,
-- which knows the code, is deployed minutes after the push. The one new
-- check on an existing table, staff_abilities_pay_whole_school, can refuse
-- no row there: until now staff_abilities_code_known refused pay.manage.
-- Nothing existing is taken away.
--
-- REVERSE: supabase/reverse/20261115220000_salaries.sql.

set lock_timeout = '10s';

-- ─── §1 the tick "Look after salaries" ──────────────────────────────────────
-- The same list, in the same order, as lib/permissions/catalogue.ts; a test
-- keeps the two equal.

create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'pay.manage', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

create or replace function public.my_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'pay.manage', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal). Only the Accounts kind changes: it gains pay.manage, and its
-- description says so. Callable by no one: it runs from the schools trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up and manages staff. Sees every record, and changes no child''s.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'notices.send', 'documents.capture', 'tasks.review'],
     'school', false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.',
     array['pay.manage', 'fees.manage'],
     'school', false),
    (s, 'medical', 'custom', 'Medical',
     'Nurse and doctor: finds any child, and sees and records every child''s health information.',
     array['health.manage'],
     'school', false),
    (s, 'library_lab', 'custom', 'Library and laboratory',
     'Librarian and laboratory staff: finds any child and, when built, keeps the library.',
     array['library.manage'],
     'school', false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

-- Every school's copy of the Accounts kind gains the tick, whatever else its
-- admin changed, as remarks.write reached its kinds (20261030150000); the
-- admin can take it off on the Kinds screen.
update public.staff_kinds k
   set codes = k.codes || array['pay.manage']
 where k.built_in_key = 'accounts'
   and not ('pay.manage' = any(k.codes));

-- And its description says so, where the school kept Rahat's words, so an
-- admin placing a fee clerk on the kind reads that the clerk sees every
-- employee's pay.
update public.staff_kinds k
   set description = 'Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.'
 where k.built_in_key = 'accounts'
   and k.description = 'Accountant and fee clerk: finds any child and, when fees are built, keeps the fee ledger.';

-- "Look after salaries" given to one person, or taken from one, is for the
-- whole school only: has_ability() reads a given ability as the whole
-- school's, so one given "for 4-A" would show that person every payslip, and
-- one taken "for Class 8" would take nothing. The admin's form offers only
-- the whole school for it (Permission.wholeSchool in
-- lib/permissions/catalogue.ts).
alter table public.staff_abilities
  add constraint staff_abilities_pay_whole_school check (code <> 'pay.manage' or scope = 'school');

-- The schools where the signed-in person looks after salaries today: by
-- their kind or an ability the admin gave them, and not taken away, the rule
-- has_ability() keeps; and from their joining day, not before, so someone
-- added ahead of joining reads no one's pay (my_staffing() looks only at the
-- last day). A helper, so a table's rule asks once per request.
create or replace function public.schools_i_pay() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  where (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and public.has_ability(me.school_id, 'pay.manage');
$$;
revoke execute on function public.schools_i_pay() from public, anon;
grant execute on function public.schools_i_pay() to authenticated;
comment on function public.schools_i_pay() is
  'The schools where the signed-in person holds "Look after salaries" (pay.manage) today: they read every payslip of the school and record each month (the owner, 15 November 2026, decision 3a).';

-- The signed-in person's staff rows today, one per school: a payslip's own
-- reader. A helper, so the rule asks once per request rather than per row.
create or replace function public.my_staff_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.staff_id from public.my_staffing() me;
$$;
revoke execute on function public.my_staff_ids() from public, anon;
grant execute on function public.my_staff_ids() to authenticated;
comment on function public.my_staff_ids() is
  'The signed-in person''s staff rows today (not past their last day), one per school.';

-- Who looks after salaries in a school today: staff on Rahat holding
-- pay.manage by their kind or an ability given to them, and not taken away
-- for the whole school, the rule has_ability() keeps (as
-- request_office_today() does for pupils.admit). Called only by
-- pay_contact().
create or replace function public.pay_office_today(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select t.staff_id
  from public.request_staff_today(s) t
  join public.staff st on st.id = t.staff_id and st.school_id = s
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  cross join today
  where not exists (
      select 1 from public.staff_abilities a
       where a.school_id = s and a.staff_id = st.id and a.code = 'pay.manage'
         and not a.given and a.scope = 'school'
         and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
    )
    and (
      'pay.manage' = any(coalesce(k.codes, '{}'))
      or exists (
        select 1 from public.staff_abilities a
         where a.school_id = s and a.staff_id = st.id and a.code = 'pay.manage' and a.given
           and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
      )
    );
$$;
revoke execute on function public.pay_office_today(uuid) from public, anon, authenticated, service_role;

-- ─── §2 the month's records and the payslips ────────────────────────────────

-- Whether a payslip's lines are well formed: at most 40, each exactly a
-- label (1 to 60 characters, no control characters, no spaces at its ends),
-- an amount in rupees (0 up to, not including, one crore, at most two
-- decimals) and a side (earning or deduction). Used by the table's check;
-- callable by no one.
create or replace function public.pay_lines_are_valid(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) > 40 then false
    else not exists (
      select 1 from jsonb_array_elements(p) as e(v)
      where case
        when jsonb_typeof(e.v) <> 'object' then true
        when not (e.v ?& array['label', 'amount', 'side']) then true
        when (select count(*) from jsonb_object_keys(e.v)) <> 3 then true
        when jsonb_typeof(e.v -> 'label') <> 'string'
          or jsonb_typeof(e.v -> 'amount') <> 'number'
          or jsonb_typeof(e.v -> 'side') <> 'string' then true
        else not (
          char_length(e.v ->> 'label') between 1 and 60
          and e.v ->> 'label' = btrim(e.v ->> 'label')
          and e.v ->> 'label' !~ '[[:cntrl:]]'
          and (e.v ->> 'amount')::numeric >= 0
          and (e.v ->> 'amount')::numeric < 10000000
          and (e.v ->> 'amount')::numeric = round((e.v ->> 'amount')::numeric, 2)
          and e.v ->> 'side' in ('earning', 'deduction')
        )
      end
    )
  end;
$$;
revoke execute on function public.pay_lines_are_valid(jsonb) from public, anon, authenticated, service_role;

-- Whether a payslip adds up, to the rupee: its earnings less its deductions
-- are its net, and its gross and total deductions, where the sheet gave
-- them, are its lines' sums. Null when there is nothing to check (no net, or
-- no earning lines). Rahat never fills in a figure the sheet did not give:
-- a row that does not add up is saved as it was, and the screens say so.
-- The stored column adds_up; callable by no one.
create or replace function public.pay_adds_up(p_lines jsonb, p_gross numeric, p_deductions numeric, p_net numeric)
returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_net is null or not public.pay_lines_are_valid(p_lines) then null
    when not exists (select 1 from jsonb_array_elements(p_lines) e where e ->> 'side' = 'earning') then null
    else (
      select abs(t.earned - t.deducted - p_net) <= 1
         and (p_gross is null or abs(p_gross - t.earned) <= 1)
         and (p_deductions is null or abs(p_deductions - t.deducted) <= 1)
      from (
        select coalesce(sum((e ->> 'amount')::numeric) filter (where e ->> 'side' = 'earning'), 0) as earned,
               coalesce(sum((e ->> 'amount')::numeric) filter (where e ->> 'side' = 'deduction'), 0) as deducted
        from jsonb_array_elements(p_lines) e
      ) t
    )
  end;
$$;
revoke execute on function public.pay_adds_up(jsonb, numeric, numeric, numeric) from public, anon, authenticated, service_role;

create table public.pay_batches (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The month the pay is for, as its first day: 2026-10-01 is October.
  month date not null,
  -- An uploaded sheet, or Accounts ticking people paid (or not yet).
  source text not null,
  -- For a sheet: its file's name and SHA-256, never the file itself, so a
  -- whole school's pay never sits in storage.
  file_name text,
  file_sha256 text,
  -- For a sheet: its columns as Accounts confirmed them, offered again the
  -- next month.
  layout jsonb,
  recorded_by uuid not null,
  recorded_at timestamptz not null default now(),
  -- What the save did: how many people's months it changed, and how many it
  -- found already so. A second press of the same Save returns these.
  saved integer not null,
  unchanged integer not null,
  unique (id, school_id),
  unique (id, school_id, month),
  foreign key (recorded_by, school_id) references public.staff (id, school_id),
  constraint pay_batches_month_check check (extract(day from month) = 1 and month >= date '2000-01-01'),
  constraint pay_batches_source_check check (source in ('sheet', 'ticks')),
  constraint pay_batches_file_check check (
    (source = 'sheet') = (file_name is not null)
    and (source = 'sheet') = (file_sha256 is not null)
    and (source = 'sheet' or layout is null)
  ),
  constraint pay_batches_file_name_check check (file_name is null or char_length(file_name) between 1 and 200),
  constraint pay_batches_file_sha256_check check (file_sha256 is null or file_sha256 ~ '^[0-9a-f]{64}$'),
  constraint pay_batches_layout_check
    check (layout is null or (jsonb_typeof(layout) = 'object' and octet_length(layout::text) <= 8000)),
  constraint pay_batches_counts_check
    check (saved between 0 and 2000 and unchanged between 0 and 2000 and saved + unchanged between 1 and 2000)
);
comment on table public.pay_batches is
  'One save of a month''s pay by whoever looks after salaries: an uploaded sheet (its file''s name, fingerprint and columns, not the file) or a set of ticks (docs/pay.md; the owner, 15 November 2026). Read only by pay.manage holders; written only by record_pay_sheet() and mark_pay(); never changed.';

alter table public.pay_batches enable row level security;
create index pay_batches_school_month_idx on public.pay_batches (school_id, month, recorded_at);
create index pay_batches_recorded_by_idx on public.pay_batches (recorded_by, school_id);

create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  batch_id uuid not null,
  staff_id uuid not null,
  month date not null,
  -- 1 for the first record of this person's month; each correction or tick
  -- adds the next, and the highest is the one in force.
  version integer not null,
  -- The day the money went, or null for not paid yet.
  paid_on date,
  -- In rupees, as the sheet gave them; null where it gave none.
  net numeric(12, 2),
  gross numeric(12, 2),
  deductions numeric(12, 2),
  -- The payslip's lines, in the sheet's order:
  -- [{"label": "Basic pay", "amount": 30000, "side": "earning"}, ...].
  lines jsonb not null default '[]'::jsonb,
  -- Whether the lines agree with the net and the totals, to the rupee.
  adds_up boolean generated always as (public.pay_adds_up(lines, gross, deductions, net)) stored,
  -- The person's name and employee code as the sheet wrote them, so
  -- Accounts sees what each row was matched from.
  sheet_name text,
  sheet_code text,
  created_at timestamptz not null default now(),
  unique (school_id, staff_id, month, version),
  -- Checked when the save commits: a save writes its payslips first and its
  -- own row last, once it knows what it changed (record_pay_sheet()).
  foreign key (batch_id, school_id, month) references public.pay_batches (id, school_id, month)
    deferrable initially deferred,
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  constraint payslips_month_check check (extract(day from month) = 1 and month >= date '2000-01-01'),
  constraint payslips_version_check check (version between 1 and 1000),
  -- Paid at most a month before the month starts, and within about a year
  -- of it (arrears).
  constraint payslips_paid_on_check check (paid_on is null or (paid_on >= month - 31 and paid_on <= month + 400)),
  constraint payslips_amounts_check check (
    (net is null or (net >= 0 and net < 10000000))
    and (gross is null or (gross >= 0 and gross < 10000000))
    and (deductions is null or (deductions >= 0 and deductions < 10000000))
  ),
  constraint payslips_lines_check check (public.pay_lines_are_valid(lines)),
  constraint payslips_sheet_words_check check (
    (sheet_name is null or (char_length(sheet_name) between 1 and 120 and sheet_name !~ '[[:cntrl:]]'))
    and (sheet_code is null or (char_length(sheet_code) between 1 and 40 and sheet_code !~ '[[:cntrl:]]'))
  )
);
comment on table public.payslips is
  'One version of one employee''s pay for one month: paid on (or not yet), the net, gross and deductions and the lines as the accounts office''s sheet gave them, and whether they add up (docs/pay.md; the owner, 15 November 2026, decisions 1b, 2a and 3a). Read by the employee while on the staff and by pay.manage holders; written only by record_pay_sheet() and mark_pay(); never changed: a correction is the next version.';

alter table public.payslips enable row level security;
create index payslips_school_month_idx on public.payslips (school_id, month, staff_id, version);
create index payslips_staff_idx on public.payslips (staff_id, school_id, month);
create index payslips_batch_idx on public.payslips (batch_id, school_id, month);

revoke all on public.pay_batches, public.payslips from anon, authenticated, service_role;
grant select on public.pay_batches, public.payslips to authenticated;

create policy pay_batches_accounts_read on public.pay_batches for select to authenticated
  using (school_id in (select public.schools_i_pay()));
create policy payslips_own_or_accounts_read on public.payslips for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or school_id in (select public.schools_i_pay())
  );

-- ─── §3 recording a month: a sheet, or ticks ────────────────────────────────

-- Whether a member of staff is on a school's staff on some day of a month.
-- Called only by the functions below.
create or replace function public.pay_on_staff(p_school uuid, p_staff uuid, p_month date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.id = p_staff and st.school_id = p_school
      and (st.joined_on is null or st.joined_on <= (p_month + interval '1 month' - interval '1 day')::date)
      and (st.left_on is null or st.left_on >= p_month)
  );
$$;
revoke execute on function public.pay_on_staff(uuid, uuid, date) from public, anon, authenticated, service_role;

-- The checks every recording makes before it writes. Called only by the
-- functions below; returns the caller's staff id.
create or replace function public.pay_recorder(p_school uuid, p_month date, p_key uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_me is null or not (p_school in (select public.schools_i_pay())) then
    raise exception 'only those who look after salaries record them'
      using errcode = 'insufficient_privilege', hint = 'pay_not_yours';
  end if;
  if p_key is null then
    raise exception 'a save needs the form''s key' using errcode = 'check_violation', hint = 'pay_key';
  end if;
  if p_month is null or extract(day from p_month) <> 1 or p_month < date '2000-01-01'
     or p_month > (v_today - extract(day from v_today)::int + 1) then
    raise exception 'a month is its first day, up to this month' using errcode = 'check_violation', hint = 'pay_month';
  end if;
  return v_me;
end;
$$;
revoke execute on function public.pay_recorder(uuid, date, uuid) from public, anon, authenticated, service_role;

-- A month's sheet, as Accounts confirmed it on the Salaries page: one row
-- per person, each already matched to a member of staff. Rows the same as
-- the version in force are left alone; every other row becomes that
-- person's next version. All or nothing. Every save is recorded, one that
-- changed nothing too, so a second press of the same Save (the same key)
-- returns what the first did and never saves again.
--   p_rows: [{"staff_id": "…", "paid_on": "2026-11-01" | null,
--             "net": 42000 | null, "gross": … | null, "deductions": … | null,
--             "lines": [{"label", "amount", "side"}, …],
--             "sheet_name": "…" | null, "sheet_code": "…" | null}, …]
create or replace function public.record_pay_sheet(
  p_school uuid,
  p_month date,
  p_key uuid,
  p_file_name text,
  p_file_sha256 text,
  p_layout jsonb,
  p_rows jsonb
) returns table (batch_id uuid, saved integer, unchanged integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_row jsonb;
  v_at bigint;
  v_staff uuid;
  v_seen uuid[] := '{}';
  v_paid date;
  v_net numeric;
  v_gross numeric;
  v_deductions numeric;
  v_lines jsonb;
  v_name text;
  v_code text;
  v_cur public.payslips%rowtype;
  v_saved integer := 0;
  v_same integer := 0;
  v_file text := btrim(coalesce(p_file_name, ''));
begin
  v_me := public.pay_recorder(p_school, p_month, p_key);

  -- One press of a Save at a time: a second press waits for the first and
  -- then finds it. Always this lock before the month's, so two saves never
  -- wait on each other.
  perform pg_advisory_xact_lock(hashtextextended('pay-key:' || p_key::text, 0));
  if exists (select 1 from public.pay_batches b where b.id = p_key) then
    return query
      select b.id, b.saved, b.unchanged from public.pay_batches b
      where b.id = p_key and b.school_id = p_school and b.month = p_month and b.source = 'sheet';
    if not found then
      raise exception 'that key belongs to another save' using errcode = 'check_violation', hint = 'pay_key_taken';
    end if;
    return;
  end if;

  if char_length(v_file) not between 1 and 200 or v_file ~ '[[:cntrl:]]'
     or p_file_sha256 is null or p_file_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'a sheet needs its file''s name and fingerprint' using errcode = 'check_violation', hint = 'pay_file';
  end if;
  if p_layout is null or jsonb_typeof(p_layout) <> 'object' or octet_length(p_layout::text) > 8000 then
    raise exception 'a sheet needs its columns' using errcode = 'check_violation', hint = 'pay_layout';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then
    raise exception 'a sheet holds 1 to 2000 people' using errcode = 'check_violation', hint = 'pay_rows';
  end if;

  -- One save of a school's month at a time, so two versions never share a number.
  perform pg_advisory_xact_lock(hashtextextended('pay:' || p_school::text || ':' || p_month::text, 0));

  for v_row, v_at in select e.v, e.n from jsonb_array_elements(p_rows) with ordinality as e(v, n) loop
    if jsonb_typeof(v_row) <> 'object'
       or jsonb_typeof(v_row -> 'staff_id') is distinct from 'string'
       or (v_row ->> 'staff_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or exists (
         select 1 from jsonb_object_keys(v_row) k
         where k not in ('staff_id', 'paid_on', 'net', 'gross', 'deductions', 'lines', 'sheet_name', 'sheet_code')
       ) then
      raise exception 'row % is not a payslip', v_at using errcode = 'check_violation', hint = 'pay_row';
    end if;
    v_staff := (v_row ->> 'staff_id')::uuid;
    if v_staff = any (v_seen) then
      raise exception 'row % names someone already on the sheet', v_at
        using errcode = 'check_violation', hint = 'pay_staff_twice';
    end if;
    v_seen := v_seen || v_staff;
    if not public.pay_on_staff(p_school, v_staff, p_month) then
      raise exception 'row % is not someone on the staff that month', v_at
        using errcode = 'check_violation', hint = 'pay_staff_unknown';
    end if;

    -- Paid on: a day, not after today, near the month.
    if coalesce(jsonb_typeof(v_row -> 'paid_on'), 'null') = 'null' then
      v_paid := null;
    elsif jsonb_typeof(v_row -> 'paid_on') <> 'string' or (v_row ->> 'paid_on') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'row %: paid on is a day', v_at using errcode = 'check_violation', hint = 'pay_paid_on';
    else
      begin
        v_paid := (v_row ->> 'paid_on')::date;
      exception when others then
        raise exception 'row %: paid on is a day', v_at using errcode = 'check_violation', hint = 'pay_paid_on';
      end;
      if v_paid > v_today then
        raise exception 'row %: paid on is after today', v_at using errcode = 'check_violation', hint = 'pay_paid_later';
      end if;
      if v_paid < p_month - 31 or v_paid > p_month + 400 then
        raise exception 'row %: paid on is far from the month', v_at using errcode = 'check_violation', hint = 'pay_paid_on';
      end if;
    end if;

    -- The three totals: rupees, as the sheet gave them, or none.
    if exists (
      select 1 from (values (v_row -> 'net'), (v_row -> 'gross'), (v_row -> 'deductions')) as t(a)
      where coalesce(jsonb_typeof(t.a), 'null') not in ('null', 'number')
         or (jsonb_typeof(t.a) = 'number'
             and ((t.a #>> '{}')::numeric < 0 or (t.a #>> '{}')::numeric >= 10000000
                  or (t.a #>> '{}')::numeric <> round((t.a #>> '{}')::numeric, 2)))
    ) then
      raise exception 'row %: an amount is not rupees', v_at using errcode = 'check_violation', hint = 'pay_amount';
    end if;
    v_net := case when jsonb_typeof(v_row -> 'net') = 'number' then (v_row ->> 'net')::numeric end;
    v_gross := case when jsonb_typeof(v_row -> 'gross') = 'number' then (v_row ->> 'gross')::numeric end;
    v_deductions := case when jsonb_typeof(v_row -> 'deductions') = 'number' then (v_row ->> 'deductions')::numeric end;

    v_lines := coalesce(v_row -> 'lines', '[]'::jsonb);
    if not public.pay_lines_are_valid(v_lines) then
      raise exception 'row %: the lines are not a payslip''s', v_at using errcode = 'check_violation', hint = 'pay_lines';
    end if;

    if coalesce(jsonb_typeof(v_row -> 'sheet_name'), 'null') not in ('null', 'string')
       or coalesce(jsonb_typeof(v_row -> 'sheet_code'), 'null') not in ('null', 'string') then
      raise exception 'row %: the sheet''s words are text', v_at using errcode = 'check_violation', hint = 'pay_sheet_words';
    end if;
    v_name := nullif(btrim(coalesce(v_row ->> 'sheet_name', '')), '');
    v_code := nullif(btrim(coalesce(v_row ->> 'sheet_code', '')), '');
    if (v_name is not null and (char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]'))
       or (v_code is not null and (char_length(v_code) > 40 or v_code ~ '[[:cntrl:]]')) then
      raise exception 'row %: the sheet''s words are too long', v_at using errcode = 'check_violation', hint = 'pay_sheet_words';
    end if;

    -- The version in force; a row the same as it is left alone.
    select * into v_cur from public.payslips p
     where p.school_id = p_school and p.staff_id = v_staff and p.month = p_month
     order by p.version desc limit 1;
    if found
       and v_cur.paid_on is not distinct from v_paid
       and v_cur.net is not distinct from v_net
       and v_cur.gross is not distinct from v_gross
       and v_cur.deductions is not distinct from v_deductions
       and v_cur.lines = v_lines then
      v_same := v_same + 1;
      continue;
    end if;

    insert into public.payslips
      (school_id, batch_id, staff_id, month, version, paid_on, net, gross, deductions, lines, sheet_name, sheet_code)
    values
      (p_school, p_key, v_staff, p_month, coalesce(v_cur.version, 0) + 1, v_paid, v_net, v_gross, v_deductions,
       v_lines, v_name, v_code);
    v_saved := v_saved + 1;
    v_cur := null;
  end loop;

  insert into public.pay_batches
    (id, school_id, month, source, file_name, file_sha256, layout, recorded_by, saved, unchanged)
  values (p_key, p_school, p_month, 'sheet', v_file, p_file_sha256, p_layout, v_me, v_saved, v_same);
  return query select p_key, v_saved, v_same;
end;
$$;
revoke execute on function public.record_pay_sheet(uuid, date, uuid, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.record_pay_sheet(uuid, date, uuid, text, text, jsonb, jsonb) to authenticated;
comment on function public.record_pay_sheet(uuid, date, uuid, text, text, jsonb, jsonb) is
  'Whoever looks after salaries saves a month''s sheet, each row matched to a member of staff on the staff that month: a changed row becomes that person''s next payslip version, an unchanged one is left alone, all or nothing. Keeps the file''s name, fingerprint and columns, never the file. Returns the save, how many changed and how many were already so.';

-- Accounts ticks people paid on a day, or back to not paid yet, for a month.
-- Each tick becomes the person's next version, keeping the amounts and lines
-- of the one in force. A tick that changes nothing is left alone.
--   p_items: [{"staff_id": "…", "paid_on": "2026-11-01" | null}, …]
create or replace function public.mark_pay(p_school uuid, p_month date, p_key uuid, p_items jsonb)
returns table (batch_id uuid, saved integer, unchanged integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_item jsonb;
  v_at bigint;
  v_staff uuid;
  v_seen uuid[] := '{}';
  v_paid date;
  v_cur public.payslips%rowtype;
  v_saved integer := 0;
  v_same integer := 0;
begin
  v_me := public.pay_recorder(p_school, p_month, p_key);

  -- As record_pay_sheet(): the key's lock, then the month's.
  perform pg_advisory_xact_lock(hashtextextended('pay-key:' || p_key::text, 0));
  if exists (select 1 from public.pay_batches b where b.id = p_key) then
    return query
      select b.id, b.saved, b.unchanged from public.pay_batches b
      where b.id = p_key and b.school_id = p_school and b.month = p_month and b.source = 'ticks';
    if not found then
      raise exception 'that key belongs to another save' using errcode = 'check_violation', hint = 'pay_key_taken';
    end if;
    return;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 2000 then
    raise exception 'ticks hold 1 to 2000 people' using errcode = 'check_violation', hint = 'pay_rows';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pay:' || p_school::text || ':' || p_month::text, 0));

  for v_item, v_at in select e.v, e.n from jsonb_array_elements(p_items) with ordinality as e(v, n) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'staff_id') is distinct from 'string'
       or (v_item ->> 'staff_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or exists (select 1 from jsonb_object_keys(v_item) k where k not in ('staff_id', 'paid_on')) then
      raise exception 'tick % is not a tick', v_at using errcode = 'check_violation', hint = 'pay_row';
    end if;
    v_staff := (v_item ->> 'staff_id')::uuid;
    if v_staff = any (v_seen) then
      raise exception 'tick % names someone already ticked', v_at using errcode = 'check_violation', hint = 'pay_staff_twice';
    end if;
    v_seen := v_seen || v_staff;
    if not public.pay_on_staff(p_school, v_staff, p_month) then
      raise exception 'tick % is not someone on the staff that month', v_at
        using errcode = 'check_violation', hint = 'pay_staff_unknown';
    end if;

    if coalesce(jsonb_typeof(v_item -> 'paid_on'), 'null') = 'null' then
      v_paid := null;
    elsif jsonb_typeof(v_item -> 'paid_on') <> 'string' or (v_item ->> 'paid_on') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'tick %: paid on is a day', v_at using errcode = 'check_violation', hint = 'pay_paid_on';
    else
      begin
        v_paid := (v_item ->> 'paid_on')::date;
      exception when others then
        raise exception 'tick %: paid on is a day', v_at using errcode = 'check_violation', hint = 'pay_paid_on';
      end;
      if v_paid > v_today then
        raise exception 'tick %: paid on is after today', v_at using errcode = 'check_violation', hint = 'pay_paid_later';
      end if;
      if v_paid < p_month - 31 or v_paid > p_month + 400 then
        raise exception 'tick %: paid on is far from the month', v_at using errcode = 'check_violation', hint = 'pay_paid_on';
      end if;
    end if;

    select * into v_cur from public.payslips p
     where p.school_id = p_school and p.staff_id = v_staff and p.month = p_month
     order by p.version desc limit 1;
    if (found and v_cur.paid_on is not distinct from v_paid) or (not found and v_paid is null) then
      v_same := v_same + 1;
      v_cur := null;
      continue;
    end if;

    insert into public.payslips
      (school_id, batch_id, staff_id, month, version, paid_on, net, gross, deductions, lines, sheet_name, sheet_code)
    values
      (p_school, p_key, v_staff, p_month, coalesce(v_cur.version, 0) + 1, v_paid, v_cur.net, v_cur.gross,
       v_cur.deductions, coalesce(v_cur.lines, '[]'::jsonb), v_cur.sheet_name, v_cur.sheet_code);
    v_saved := v_saved + 1;
    v_cur := null;
  end loop;

  insert into public.pay_batches (id, school_id, month, source, recorded_by, saved, unchanged)
  values (p_key, p_school, p_month, 'ticks', v_me, v_saved, v_same);
  return query select p_key, v_saved, v_same;
end;
$$;
revoke execute on function public.mark_pay(uuid, date, uuid, jsonb) from public, anon;
grant execute on function public.mark_pay(uuid, date, uuid, jsonb) to authenticated;
comment on function public.mark_pay(uuid, date, uuid, jsonb) is
  'Whoever looks after salaries ticks people on the staff that month paid on a day (not after today), or back to not paid yet: each change is the person''s next payslip version, with the amounts and lines of the one in force. Returns the save, how many changed and how many were already so.';

-- ─── §4 the principal's count, and whom to ask ──────────────────────────────

-- How many were on the staff on some day of a month, how many of them have
-- a payslip for it, and how many are paid: numbers only, never a name or an
-- amount. For the principal (the owner's 3a) and whoever looks after
-- salaries.
create or replace function public.pay_month_counts(p_school uuid, p_month date)
returns table (on_staff integer, recorded integer, paid integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (
    p_school in (select public.schools_i_principal())
    or p_school in (select public.schools_i_pay())
  ) then
    raise exception 'only the principal and those who look after salaries see the counts'
      using errcode = 'insufficient_privilege', hint = 'pay_not_yours';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'a month is its first day' using errcode = 'check_violation', hint = 'pay_month';
  end if;
  return query
    with people as (
      select st.id from public.staff st
      where st.school_id = p_school
        and (st.joined_on is null or st.joined_on <= (p_month + interval '1 month' - interval '1 day')::date)
        and (st.left_on is null or st.left_on >= p_month)
    ),
    now_in_force as (
      select distinct on (p.staff_id) p.staff_id, p.paid_on
      from public.payslips p
      where p.school_id = p_school and p.month = p_month
      order by p.staff_id, p.version desc
    )
    select count(*)::integer, count(n.staff_id)::integer, count(n.paid_on)::integer
    from people pe
    left join now_in_force n on n.staff_id = pe.id;
end;
$$;
revoke execute on function public.pay_month_counts(uuid, date) from public, anon;
grant execute on function public.pay_month_counts(uuid, date) to authenticated;
comment on function public.pay_month_counts(uuid, date) is
  'For the principal and pay.manage holders: how many were on the staff on some day of a month, how many have a payslip for it and how many are paid. Numbers only, never a name or an amount (the owner, 15 November 2026, decision 3a).';

-- Whom the signed-in employee's "I have not received it" goes to, for a
-- month (the owner's 4a): whoever recorded their payslip in force for it,
-- if that person still looks after salaries; else whoever recorded the
-- school's latest save; else anyone who looks after salaries, by name.
-- Never the employee themselves. No row when nobody on Rahat does.
create or replace function public.pay_contact(p_school uuid, p_month date)
returns table (staff_id uuid, full_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_to uuid;
begin
  if v_me is null then
    raise exception 'only the school''s staff ask about their pay'
      using errcode = 'insufficient_privilege', hint = 'pay_not_staff';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'a month is its first day' using errcode = 'check_violation', hint = 'pay_month';
  end if;

  select b.recorded_by into v_to
    from public.payslips p
    join public.pay_batches b on b.id = p.batch_id and b.school_id = p.school_id
   where p.school_id = p_school and p.staff_id = v_me and p.month = p_month
   order by p.version desc limit 1;
  if v_to is null or v_to = v_me or not (v_to in (select public.pay_office_today(p_school))) then
    select b.recorded_by into v_to
      from public.pay_batches b
     where b.school_id = p_school
       and b.recorded_by <> v_me
       and b.recorded_by in (select public.pay_office_today(p_school))
     order by b.recorded_at desc, b.id limit 1;
  end if;
  if v_to is null then
    select st.id into v_to
      from public.staff st
     where st.school_id = p_school and st.id <> v_me
       and st.id in (select public.pay_office_today(p_school))
     order by st.full_name, st.id limit 1;
  end if;

  return query
    select st.id, coalesce(st.full_name, '')
    from public.staff st
    where st.id = v_to and st.school_id = p_school;
end;
$$;
revoke execute on function public.pay_contact(uuid, date) from public, anon;
grant execute on function public.pay_contact(uuid, date) to authenticated;
comment on function public.pay_contact(uuid, date) is
  'Whom the signed-in employee asks about a month''s pay: who recorded their payslip in force, if they still look after salaries; else who recorded the school''s latest save; else anyone who does, by name. Never themselves; no row when nobody on Rahat looks after salaries (the owner, 15 November 2026, decision 4a).';
