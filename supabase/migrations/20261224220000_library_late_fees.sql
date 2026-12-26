-- The Library, late fees: each school's own late fee for a book a child
-- brings back late, waived with a reason, paid in Fees or at the library
-- (docs/library.md).
--
-- WHY THIS EXISTS. When a child borrows a book, their parent is told the day
-- it is wanted back and what a late book costs; "the late fee will be decided
-- by each school that we onboard" (the owner, 22 December 2026). Rahat kept
-- how many days late each book was, and no money.
--
-- WHAT IT DOES.
--   §1 library_late_fee_rules: one row a school: none, an amount for each day
--      late (with the most for one book, when the school sets one), or one
--      amount for each late book. Rahat fills in none: a school that typed
--      nothing has no late fee.
--   §2 The terms are copied onto each loan as the book is given to a child,
--      because that is what the family was told: a school that changes its
--      late fee changes it for books given from then on. The return date the
--      family was told is kept beside them.
--   §3 library_late_fees: when a child's late book comes back, or is marked
--      lost, what it costs. Only days after the return date the family was
--      told are charged: none before the loan was typed into Rahat, and none
--      because a last day or the calendar changed afterwards. Staff pay none.
--   §4 One place to pay. While the school's fee plan for its current session is in
--      Rahat, the late fees of a month are one line of the child's fees,
--      "Library late fee", under a head Rahat adds to the plan: paid,
--      receipted and never paid twice, as every other fee is. Everywhere else,
--      and once that session is over, the Library marks what is left paid
--      (library_late_fee_paid()).
--   §5 The Library waives one with its reason, but not what is already paid.
--   §6 library_leaving_books() takes the last day being typed, so the list
--      shown before it is saved gives the day each book will be due.
--
-- WHO SEES WHAT. The school's late fee is read and set by whoever keeps the
-- library. A child's late fees are read by those who see the child's books:
-- the family, whoever keeps the library, the principal and the child's Class
-- teacher (library_child_late_fees()); in Fees, by those who see the child's
-- fees. The Library sees nothing else of a child's fees.
--
-- HINTS raised here: library_not_yours, library_reason, library_fee_settled,
-- library_fee_in_fees; fees_head_library when someone who keeps fees tries to
-- change the head Rahat added.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New columns with defaults on
-- library_loans, new tables and functions; library_child_books() answers five
-- more columns, which an older app ignores, and library_leaving_books() takes
-- one more argument, with a default. fee_months_of() answers the same
-- rows for every child until a late fee exists, and none can before a school
-- has the Library and has typed a late fee.
--
-- REVERSE: supabase/reverse/20261224220000_library_late_fees.sql.

set lock_timeout = '10s';

-- ─── §1 the school's own late fee ───────────────────────────────────────────

create table public.library_late_fee_rules (
  school_id uuid primary key references public.schools(id) on delete cascade,
  charged text not null,
  amount numeric(8, 2),
  most numeric(8, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint library_late_fee_rules_charged_check check (charged in ('none', 'day', 'book')),
  constraint library_late_fee_rules_amount_check check (
    (charged = 'none') = (amount is null) and (amount is null or (amount > 0 and amount <= 10000))
  ),
  constraint library_late_fee_rules_most_check check (most is null or (charged = 'day' and most >= amount and most <= 100000))
);
comment on table public.library_late_fee_rules is
  'A school''s own late fee for a library book a child brings back late (docs/library.md): none, an amount for each day late with the most for one book, or one amount for each late book. No row: the school has typed none.';
create trigger library_late_fee_rules_updated_at before update on public.library_late_fee_rules
  for each row execute function public.set_updated_at();
alter table public.library_late_fee_rules enable row level security;
revoke all on public.library_late_fee_rules from anon, authenticated, service_role;
grant select, insert, update on public.library_late_fee_rules to authenticated;
create policy library_late_fee_rules_keeper on public.library_late_fee_rules for all to authenticated
  using (school_id in (select public.schools_i_keep_library()))
  with check (school_id in (select public.schools_i_keep_library()));

-- ─── §2 the terms each book was given on ────────────────────────────────────

alter table public.library_loans
  add column late_fee_charged text,
  add column late_fee_amount numeric(8, 2),
  add column late_fee_most numeric(8, 2),
  -- The day a loan was typed into Rahat, when the book was late already: the
  -- family was told of no late fee before it, so only days after it cost.
  add column late_from date,
  -- The return date the family was told when the book was given or last
  -- renewed, and beside each renewal the one told before it. due_before holds
  -- the day a renewal found the book due by the calendar of that day, which
  -- may have changed since the family was told.
  add column told_due date,
  add column told_before date[] not null default '{}',
  add constraint library_loans_late_fee_check check (
    (late_fee_charged is null) = (late_fee_amount is null)
    and (late_fee_charged is null or (late_fee_charged in ('day', 'book') and student_id is not null))
    and (late_fee_most is null or coalesce(late_fee_charged = 'day', false))
  );

create or replace function public.library_loan_terms() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.library_loans l
     set late_fee_charged = r.charged, late_fee_amount = r.amount, late_fee_most = r.most, told_due = o.due_on,
         late_from = case when o.days_late > 0 then (now() at time zone 'Asia/Kolkata')::date end
    from public.library_late_fee_rules r, public.library_loans_out(new.school_id, p_loan => new.id) o
   where l.id = new.id and r.school_id = l.school_id and r.charged <> 'none';
  return null;
end;
$$;
revoke execute on function public.library_loan_terms() from public, anon, authenticated, service_role;
create trigger library_loan_terms after insert on public.library_loans
  for each row when (new.student_id is not null and new.ended_on is null)
  execute function public.library_loan_terms();

-- A new return date, by a renewal or set right by hand, is told as the first
-- one was: the day library_renew() answers.
create or replace function public.library_loan_told() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.library_loans l
     set told_due = o.due_on,
         told_before = case when cardinality(new.renewed_on) > cardinality(old.renewed_on) then l.told_before || old.told_due else l.told_before end
    from public.library_loans_out(new.school_id, p_loan => new.id) o
   where l.id = new.id;
  return null;
end;
$$;
revoke execute on function public.library_loan_told() from public, anon, authenticated, service_role;
create trigger library_loan_told after update of due_on on public.library_loans
  for each row when (new.late_fee_charged is not null and new.ended_on is null)
  execute function public.library_loan_told();

-- The days a loan is charged for by a day: past each return date it has had,
-- up to its renewal or that day. A return date is the one the family was told,
-- so neither a last day typed nor a holiday opened afterwards adds a day; when
-- it is later by the calendar and the last day as they stand now, the later
-- one, because the school was closed or the child was admitted again.
-- Callable by no one.
create or replace function public.library_days_charged(p_loan uuid, p_on date) returns integer
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(greatest(least(p_on, h.renewed) - greatest(h.due, h.told, l.late_from), 0))
                      from unnest(l.renewed_on, l.due_before, l.told_before) h(renewed, due, told)), 0)
          + greatest(p_on - greatest(least(o.open_on, a.left_on), l.told_due, l.late_from), 0))::integer
    from public.library_loans l
    cross join lateral public.library_open_days(l.school_id, array[l.student_id], array[l.due_on]) o
    left join lateral public.library_admission_on(l.school_id, l.student_id, (now() at time zone 'Asia/Kolkata')::date) a on true
   where l.id = p_loan;
$$;
revoke execute on function public.library_days_charged(uuid, date) from public, anon, authenticated, service_role;

-- What so many days late cost on a loan's own terms: with no most of its own,
-- never above ₹1,00,000, the highest a school can type. Callable by no one.
create or replace function public.library_late_fee_for(p_charged text, p_amount numeric, p_most numeric, p_days integer)
returns numeric
language sql immutable set search_path = '' as $$
  select case
    when p_charged is null or p_days <= 0 then 0
    when p_charged = 'book' then p_amount
    else least(p_amount * p_days, coalesce(p_most, 100000))
  end;
$$;
revoke execute on function public.library_late_fee_for(text, numeric, numeric, integer) from public, anon, authenticated, service_role;

-- ─── §3 what a late book cost ───────────────────────────────────────────────

create table public.library_late_fees (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  loan_id uuid not null,
  -- The session whose fees it joins, and the month of it; none for a child
  -- who was never placed in a session.
  session_id uuid,
  month date not null,
  days integer not null,
  amount numeric(8, 2) not null,
  waived_at timestamptz,
  waived_by uuid references auth.users(id) on delete set null,
  waived_reason text,
  -- What the Library itself took, when, and who took it last. The rest of the
  -- amount is what the child's fees ask for.
  taken numeric(8, 2) not null default 0,
  paid_at timestamptz,
  paid_to uuid references auth.users(id) on delete set null,
  -- The moment itself: a month's payment pays the oldest late fee first.
  created_at timestamptz not null default clock_timestamp(),
  unique (loan_id),
  unique (id, school_id),
  -- It holds the child's record, as their fee payments do.
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (loan_id) references public.library_loans(id) on delete cascade,
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id),
  constraint library_late_fees_month_check check (month = date_trunc('month', month)::date),
  constraint library_late_fees_amount_check check (days > 0 and amount > 0),
  constraint library_late_fees_settled_check check (
    (waived_at is null) = (waived_reason is null)
    and (waived_reason is null or (waived_reason = btrim(waived_reason) and char_length(waived_reason) between 1 and 200))
    and (waived_at is null or paid_at is null)
    and taken between 0 and amount and (taken > 0) = (paid_at is not null)
  )
);
create index library_late_fees_student_idx on public.library_late_fees (school_id, student_id, session_id);
create index library_late_fees_session_idx on public.library_late_fees (session_id, school_id) where session_id is not null;
comment on table public.library_late_fees is
  'What a library book a child brought back late cost, on the terms it was given on: the days charged, the amount, and whether the Library waived it (who, when, why) or took the money itself. While the school''s current session has a fee plan it is paid in Fees instead. Written only by the Library''s functions.';
alter table public.library_late_fees enable row level security;
revoke all on public.library_late_fees from anon, authenticated, service_role;
grant select on public.library_late_fees to authenticated;
create policy library_late_fees_keeper on public.library_late_fees for select to authenticated
  using (school_id in (select public.schools_i_keep_library()));

-- ─── §4 its line in the child's fees ────────────────────────────────────────

-- A third kind of head: the Library's. It has no amounts of its own; Rahat
-- adds it to a plan the first time a late fee joins that session's fees.
alter table public.fee_heads drop constraint fee_heads_charged_by_check;
alter table public.fee_heads add constraint fee_heads_charged_by_check check (charged_by in ('class', 'choice', 'library'));
create unique index fee_heads_library_uq on public.fee_heads (plan_id) where charged_by = 'library';

-- Whoever keeps fees changes every head but this one. Rahat's own functions
-- run as their owner, so only a signed-in person's own statement is stopped;
-- a whole plan removed takes it along.
create or replace function public.fee_heads_library_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated'
     and ((tg_op <> 'INSERT' and old.charged_by = 'library') or (tg_op <> 'DELETE' and new.charged_by = 'library')) then
    raise exception 'Rahat adds the Library''s head itself'
      using errcode = 'insufficient_privilege', hint = 'fees_head_library';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public.fee_heads_library_guard() from public, anon, authenticated, service_role;
create trigger fee_heads_library_guard before insert or update or delete on public.fee_heads
  for each row execute function public.fee_heads_library_guard();

-- Adds the head to a session's plan, once, when there is a plan and a late
-- fee to show. It never counts on the fee certificate for income tax: a late
-- fee is no tuition fee, and nobody can answer for this head, so an empty
-- answer would hold every certificate up (20261222230000). Callable by no one.
create or replace function public.library_fee_head(s uuid, p_session uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.fee_heads (school_id, plan_id, name, charged_by, months, due_day, sort_order, counts_for_tax)
  select p.school_id, p.id,
         -- A head the school typed itself keeps its name.
         case when exists (select 1 from public.fee_heads h where h.plan_id = p.id and lower(h.name) = 'library late fee')
              then 'Library late fee (Rahat)' else 'Library late fee' end,
         'library', array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[], 28, 10000, false
    from public.fee_plans p
   where p.school_id = s and p.session_id = p_session
     and exists (select 1 from public.library_late_fees f where f.school_id = s and f.session_id = p_session)
  on conflict (plan_id) where charged_by = 'library' do nothing;
$$;
revoke execute on function public.library_fee_head(uuid, uuid) from public, anon, authenticated, service_role;

-- A plan typed after the first late fee of its session gets the head too.
create or replace function public.fee_plans_library_head() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.library_fee_head(new.school_id, new.session_id);
  return null;
end;
$$;
revoke execute on function public.fee_plans_library_head() from public, anon, authenticated, service_role;
create trigger fee_plans_library_head after insert on public.fee_plans
  for each row execute function public.fee_plans_library_head();

-- A child's late book ends: what it cost, on its own terms. The session is
-- the last one the child had a place in that had begun, so a book a leaver
-- brings back in April stands in the fees of the year they left; the month is
-- the one the book came back in, never after that session's last.
create or replace function public.library_loan_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_days integer := public.library_days_charged(new.id, new.ended_on);
  v_amount numeric := public.library_late_fee_for(new.late_fee_charged, new.late_fee_amount, new.late_fee_most, v_days);
  v_session uuid;
  v_last date;
begin
  if v_amount <= 0 then
    return null;
  end if;
  select ses.id, ses.ends_on into v_session, v_last
    from public.enrollments e
    join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
   where e.school_id = new.school_id and e.student_id = new.student_id and e.status <> 'entered_in_error'
     and ses.starts_on <= new.ended_on
   order by ses.starts_on desc
   limit 1;
  insert into public.library_late_fees (school_id, student_id, loan_id, session_id, month, days, amount)
  values (new.school_id, new.student_id, new.id, v_session,
          date_trunc('month', least(new.ended_on, coalesce(v_last, new.ended_on)))::date, v_days, v_amount);
  perform public.library_fee_head(new.school_id, v_session);
  return null;
end;
$$;
revoke execute on function public.library_loan_ended() from public, anon, authenticated, service_role;
create trigger library_loan_ended after update of ended_on on public.library_loans
  for each row when (old.ended_on is null and new.ended_on is not null and new.student_id is not null)
  execute function public.library_loan_ended();

-- What a child owes, as 20261222010000 wrote it, with the Library's line added
-- at the end. Built on the newest fee_months_of() on main; the reverse puts
-- that one back.
create or replace function public.fee_months_of(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date, sort_order integer
)
language sql stable security definer set search_path = '' as $$
  with plan as (
    select p.id, p.concessions_combine, se.starts_on, se.ends_on
      from public.fee_plans p
      join public.academic_sessions se on se.id = p.session_id and se.school_id = p.school_id
     where p.school_id = s and p.session_id = p_session
  ),
  months as (
    select gs::date as m, plan.*
      from plan, generate_series(date_trunc('month', plan.starts_on), date_trunc('month', plan.ends_on), interval '1 month') gs
  ),
  on_roll as (
    -- The months the child is on the school's roll, from admission to the
    -- month of the last day, and the Class of the place held that month.
    select mo.m, mo.id as plan_id, mo.concessions_combine, lvl.class_level_id
      from months mo
      cross join lateral (
        select sec.class_level_id
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
         where e.school_id = s and e.student_id = stu and e.session_id = p_session
           and e.status <> 'entered_in_error'
           and e.valid_from <= (mo.m + interval '1 month' - interval '1 day')::date
           and (e.valid_to is null or e.valid_to >= mo.m)
         order by least(coalesce(e.valid_to, 'infinity'::date), (mo.m + interval '1 month' - interval '1 day')::date) desc,
                  e.valid_from desc, e.id
         limit 1
      ) lvl
     where exists (
       select 1 from public.student_admissions a
        where a.school_id = s and a.student_id = stu and a.entered_in_error_at is null
          and date_trunc('month', a.admitted_on) <= mo.m
          and (a.left_on is null or date_trunc('month', a.left_on) >= mo.m)
     )
  ),
  charged as (
    select r.m, r.plan_id, r.concessions_combine, h.id as head_id, h.name as head, h.due_day, h.sort_order,
           case when h.charged_by = 'class' then null else ch.choice end as choice,
           case when h.charged_by = 'class' then cr.amount else chr.amount end as amount
      from on_roll r
      join public.fee_heads h on h.plan_id = r.plan_id and h.school_id = s
       and extract(month from r.m)::smallint = any(h.months)
      left join public.fee_rates cr
        on h.charged_by = 'class' and cr.head_id = h.id and cr.class_level_id = r.class_level_id
      left join lateral (
        select c.choice from public.fee_child_choices c
         where h.charged_by = 'choice' and c.school_id = s and c.student_id = stu and c.head_id = h.id
           and c.from_month <= r.m and (c.to_month is null or c.to_month >= r.m)
         limit 1
      ) ch on true
      left join lateral (
        select x.amount from public.fee_rates x
         where h.charged_by = 'choice' and ch.choice is not null and x.head_id = h.id
           and lower(x.choice) = lower(ch.choice)
           and (x.class_level_id is null or x.class_level_id = r.class_level_id)
         order by (x.class_level_id is null)
         limit 1
      ) chr on true
  ),
  priced as (
    select c.*,
           coalesce((
             -- least() skips a null, so a child with no concession must
             -- count 0 here, never 100.
             select case when c.concessions_combine = 'larger' then coalesce(max(fc.percent), 0)
                         else least(100, coalesce(sum(fc.percent), 0)) end
               from public.fee_child_concessions cc
               join public.fee_concessions fc on fc.id = cc.concession_id and fc.school_id = cc.school_id
               join public.fee_concession_heads fch on fch.concession_id = fc.id and fch.head_id = c.head_id
              where cc.school_id = s and cc.student_id = stu and fc.plan_id = c.plan_id
                and cc.from_month <= c.m and (cc.to_month is null or cc.to_month >= c.m)
           ), 0) as pct
      from charged c
     where c.amount is not null
  )
  select x.* from (
  select p.m, p.head_id, p.head, p.choice, p.amount,
         round(p.amount * p.pct / 100, 2) as concession,
         p.amount - round(p.amount * p.pct / 100, 2) as due,
         make_date(extract(year from p.m)::int, extract(month from p.m)::int, p.due_day) as due_on,
         p.sort_order
    from priced p
  union all
  -- The Library's late fees of a month, together: not waived, and without what
  -- the Library itself took. Owed whether or not the child is still on the
  -- roll, by the month's last day.
  select f.month, h.id, h.name, null, sum(f.amount - f.taken), 0, sum(f.amount - f.taken),
         (f.month + interval '1 month' - interval '1 day')::date, h.sort_order
    from public.library_late_fees f
    join plan pl on true
    join public.fee_heads h on h.plan_id = pl.id and h.school_id = s and h.charged_by = 'library'
   where f.school_id = s and f.student_id = stu and f.session_id = p_session
     and f.waived_at is null and f.amount > f.taken
   group by f.month, h.id, h.name, h.sort_order
  ) x (month, head_id, head, choice, amount, concession, due, due_on, sort_order)
   order by x.month, x.sort_order, x.head;
$$;

-- ─── §5 a child's late fees, and settling one ───────────────────────────────

-- Whether a late fee is paid in Fees: the school keeps its fees in Rahat, and
-- the fee's session is the current one, the only one Fees shows and takes
-- money for, with a plan (and the Library's head). A late fee the last session
-- still held is taken at the library. Callable by no one.
create or replace function public.library_fee_in_fees(s uuid, p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_modules m where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null)
     and exists (select 1 from public.schools sch where sch.id = s and sch.current_session_id = p_session)
     and exists (select 1 from public.fee_plans p join public.fee_heads h on h.plan_id = p.id and h.charged_by = 'library'
                  where p.school_id = s and p.session_id = p_session);
$$;
revoke execute on function public.library_fee_in_fees(uuid, uuid) from public, anon, authenticated, service_role;

-- Each late fee of a child with what is still owed of it. A payment in Fees
-- pays a month's late fees together, the oldest first; "waiting" is one the
-- family says it has paid and Accounts has not confirmed yet, which nobody can
-- once Fees is switched off, so it then holds nothing up. Callable by no one.
create or replace function public.library_late_fees_of(s uuid, stu uuid)
returns table (fee_id uuid, loan_id uuid, session_id uuid, month date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text)
language sql stable security definer set search_path = '' as $$
  with fees as (
    select f.*, sum(f.amount - f.taken) filter (where f.waived_at is null)
                  over (partition by f.session_id, f.month order by f.created_at, f.id) as upto
      from public.library_late_fees f
     where f.school_id = s and f.student_id = stu
  ),
  paid as (
    select ses.session_id, p.month, p.paid
      from (select distinct f.session_id from fees f where f.session_id is not null) ses
      cross join lateral public.fees_paid_of(s, stu, ses.session_id) p
      join public.fee_heads h on h.id = p.head_id and h.charged_by = 'library'
  ),
  waiting as (
    select ses.session_id, w.month, w.waiting
      from (select distinct f.session_id from fees f where f.session_id is not null) ses
      cross join lateral public.fees_waiting_of(s, stu, ses.session_id) w
      join public.fee_heads h on h.id = w.head_id and h.charged_by = 'library'
     where exists (select 1 from public.school_modules m where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null)
  ),
  left_to_pay as (
    select f.*,
           case when f.waived_at is not null then 0
                else least(f.amount - f.taken, greatest(f.upto - coalesce(p.paid, 0), 0)) end as owed,
           case when f.waived_at is not null then 0
                else least(f.amount - f.taken, greatest(f.upto - coalesce(p.paid, 0) - coalesce(w.waiting, 0), 0)) end as unclaimed
      from fees f
      left join paid p on p.session_id = f.session_id and p.month = f.month
      left join waiting w on w.session_id = f.session_id and w.month = f.month
  )
  select l.id, l.loan_id, l.session_id, l.month, l.days, l.amount, l.owed,
         case when l.waived_at is not null then 'waived' when l.owed = 0 then 'paid' when l.unclaimed < l.owed then 'waiting' else 'owed' end,
         public.library_fee_in_fees(s, l.session_id), l.waived_reason
    from left_to_pay l
   order by l.created_at desc, l.id;
$$;
revoke execute on function public.library_late_fees_of(uuid, uuid) from public, anon, authenticated, service_role;

-- A child's late fees, for whoever may see the child's books.
create or replace function public.library_child_late_fees(p_school uuid, p_student uuid)
returns table (fee_id uuid, title text, accession_no text, ended_on date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select f.fee_id, b.title, c.accession_no, l.ended_on, f.days, f.amount, f.owed, f.standing, f.in_fees, f.waived_reason
    from public.library_late_fees_of(p_school, p_student) f
    join public.library_loans l on l.id = f.loan_id
    join public.library_copies c on c.id = l.copy_id
    join public.library_books b on b.id = c.book_id
   order by l.ended_on desc, b.title, f.fee_id;
end;
$$;
revoke execute on function public.library_child_late_fees(uuid, uuid) from public, anon;
grant execute on function public.library_child_late_fees(uuid, uuid) to authenticated;
comment on function public.library_child_late_fees(uuid, uuid) is
  'A child''s late fees for library books, each with what is still owed, whether it is paid in Fees, and why one was waived: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';

-- The Library waives a late fee, with its reason. What the family has already
-- paid of that month stays paid, so it can never come to more than is owed.
create or replace function public.library_waive_late_fee(p_fee uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fee public.library_late_fees%rowtype;
  v_reason text := public.library_words(p_reason);
begin
  select f.* into v_fee from public.library_late_fees f
   where f.id = p_fee and f.school_id in (select public.schools_i_keep_library());
  if not found then
    raise exception 'not a late fee of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'a late fee is waived with its reason' using errcode = 'check_violation', hint = 'library_reason';
  end if;
  -- The lock a payment in Fees takes, so one is never paid and waived at once.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_fee.school_id::text || ':' || v_fee.student_id::text, 0));
  if not exists (
    select 1 from public.library_late_fees_of(v_fee.school_id, v_fee.student_id) o
     where o.fee_id = v_fee.id and o.standing = 'owed' and o.owed = o.amount
  ) then
    raise exception 'this late fee is paid, in part or in full, said to be paid, or already waived' using errcode = 'check_violation', hint = 'library_fee_settled';
  end if;
  update public.library_late_fees set waived_at = now(), waived_by = (select auth.uid()), waived_reason = v_reason where id = v_fee.id;
end;
$$;
revoke execute on function public.library_waive_late_fee(uuid, text) from public, anon;
grant execute on function public.library_waive_late_fee(uuid, text) to authenticated;
comment on function public.library_waive_late_fee(uuid, text) is
  'Whoever keeps the library waives a child''s late fee, with the reason; never one that is paid, in part or in full, or that the family says it has paid.';

-- The family paid the Library what was left of a late fee: only while it is
-- not paid in Fees, so it has one place to be paid.
create or replace function public.library_late_fee_paid(p_fee uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fee public.library_late_fees%rowtype;
  v_owed numeric;
begin
  select f.* into v_fee from public.library_late_fees f
   where f.id = p_fee and f.school_id in (select public.schools_i_keep_library());
  if not found then
    raise exception 'not a late fee of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_fee.school_id::text || ':' || v_fee.student_id::text, 0));
  if public.library_fee_in_fees(v_fee.school_id, v_fee.session_id) then
    raise exception 'this school takes late fees in Fees' using errcode = 'check_violation', hint = 'library_fee_in_fees';
  end if;
  select o.owed into v_owed from public.library_late_fees_of(v_fee.school_id, v_fee.student_id) o where o.fee_id = v_fee.id and o.standing = 'owed';
  if v_owed is null then
    raise exception 'this late fee is paid or waived already' using errcode = 'check_violation', hint = 'library_fee_settled';
  end if;
  update public.library_late_fees set taken = taken + v_owed, paid_at = now(), paid_to = (select auth.uid()) where id = v_fee.id;
end;
$$;
revoke execute on function public.library_late_fee_paid(uuid) from public, anon;
grant execute on function public.library_late_fee_paid(uuid) to authenticated;
comment on function public.library_late_fee_paid(uuid) is
  'Whoever keeps the library marks what is left of a child''s late fee paid to it, while Fees does not take it: a school without Fees in Rahat, a session with no fee plan, or a session that is over.';

-- The books one child has now, with the late fee each was given on, what it
-- comes to today and the day the loan was typed into Rahat, which is the first
-- day the family can be told of it.
drop function public.library_child_books(uuid, uuid);
create function public.library_child_books(p_school uuid, p_student uuid)
returns table (
  loan_id uuid, accession_no text, title text, author text, issued_on date, due_on date, days_late integer,
  late_fee_charged text, late_fee_amount numeric, late_fee_most numeric, late_fee_so_far numeric,
  typed_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, o.author, o.issued_on, o.due_on, o.days_late,
         l.late_fee_charged, l.late_fee_amount, l.late_fee_most,
         public.library_late_fee_for(l.late_fee_charged, l.late_fee_amount, l.late_fee_most, public.library_days_charged(l.id, (now() at time zone 'Asia/Kolkata')::date)),
         (l.created_at at time zone 'Asia/Kolkata')::date
    from public.library_loans_out(p_school, p_student => p_student) o
    join public.library_loans l on l.id = o.loan_id
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_child_books(uuid, uuid) from public, anon;
grant execute on function public.library_child_books(uuid, uuid) to authenticated;
comment on function public.library_child_books(uuid, uuid) is
  'The library books one child has now, with the day each is due, how many days late it is, the late fee it was given on, what that comes to today and the day it was typed into Rahat: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';

-- ─── §6 the list before a last day ──────────────────────────────────────────

-- The books a leaver still has, as they will be due once the day being typed
-- is saved. A last day already saved had cut each due day, so moving it later
-- showed the old one.
drop function public.library_leaving_books(uuid, uuid, uuid);
create function public.library_leaving_books(p_school uuid, p_student uuid, p_staff uuid, p_day date default null)
returns table (loan_id uuid, accession_no text, title text, due_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or (p_student is null) = (p_staff is null)
     or (p_student is not null and not public.i_admit_child(p_student))
     or (p_staff is not null and not public.is_admin(p_school)) then
    raise exception 'only whoever records this person leaving reads the books they have'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if not public.library_on(p_school) then
    return;
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, d.due
    from public.library_loans_out(p_school, p_student => p_student, p_staff => p_staff) o
    join public.library_loans l on l.id = o.loan_id
    cross join lateral (
      select case when p_day is null then o.due_on
                  else least((select w.open_on from public.library_open_days(l.school_id, array[l.student_id], array[l.due_on]) w), p_day) end as due
      offset 0
    ) d
   order by d.due, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_leaving_books(uuid, uuid, uuid, date) from public, anon;
grant execute on function public.library_leaving_books(uuid, uuid, uuid, date) to authenticated;
comment on function public.library_leaving_books(uuid, uuid, uuid, date) is
  'The library books one child (for whoever may admit that child) or one member of staff (for the admin) still has, shown before their last day is saved, each due as it will be once that day (p_day) is saved; empty while the library module is off.';
