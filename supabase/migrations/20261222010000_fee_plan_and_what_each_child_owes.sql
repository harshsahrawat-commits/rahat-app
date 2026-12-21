-- Fees, part 1: the school's fee plan and what each child owes (the office
-- and Accounts plan, pieces B1 and B2; planning/office-and-accounts-plan-30-nov.md;
-- docs/fees.md).
--
-- WHY THIS EXISTS. Mr Arun, NextGen's accountant, keeps the fee book on paper
-- and in old software: tuition ₹5,000 a month for Class 4, bus fees by
-- distance band, a 10% sibling concession. Sunita Mehta cannot see what she
-- owes for Kabir, and the principal cannot see who has paid. Rahat held
-- nothing about fees: the tick "fees.manage" was reserved as "Not in Rahat
-- yet". The owner chose fees as a must-have for a school's first day
-- (21 December 2026, option a, core only).
--
-- The owner decided:
--   30 Nov  Rahat keeps the school's fee book, broken down by head, as on a
--           fee receipt. Rahat never invents a fee: the school types its own
--           (CBSE Affiliation Bye-Laws 7.2, 7.3).
--   2 Dec   Fee heads and concessions (sibling, staff child), and how
--           concessions combine, are the school's own settings, asked at
--           onboarding; never assumed. A child's fees are seen by the family,
--           Accounts, the admin, the child's own Class teacher and the
--           principal (any child). Fees are a module, off unless switched on.
--   Fixed   A leaving child owes fees only up to the month they leave (CBSE
--           Bye-Laws 7.4).
--
-- WHAT IT DOES.
--   §1 The module "fees" in the library, fees_on() and schools_i_keep_fees();
--      "Keep fees" given or taken for the whole school only.
--   §2 The plan, one a session: fee_plans (how concessions combine),
--      fee_heads (a head, the months it is charged, its due day; charged by
--      Class, or by a choice such as a bus band), fee_rates (the amounts),
--      fee_concessions and the heads each one reduces.
--   §3 Each child's choices (Kabir on bus band 2) and concessions (Meera's
--      staff-child concession), dated by month.
--   §4 fee_child_months(): what a child owes, month by month and head by head,
--      for whoever may see it; fee_school_months() for Accounts, the admin
--      and the principal, every child of the school at once.
--
-- WHO SEES WHAT. The plan is read by whoever keeps fees (Accounts, the admin)
-- and the principal, and written by whoever keeps fees. A child's choices and
-- concessions, and fee_child_months(), are read by the child's family, whoever
-- keeps fees, the principal and the child's Class teacher today. Nothing at
-- all while the module is off.
--
-- HINTS raised here, put into words by the screens: fees_not_yours,
-- fees_head_kind, fees_rate_kind, fees_choice_unknown, fees_choice_in_use,
-- fees_concession_plan, fees_months.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions that app
-- never reads; one row in rahat_modules, which that app never reads; one new
-- check on staff_abilities that can refuse no existing row, because nothing
-- offered fees.manage to be given (its catalogue entry says "Not in Rahat
-- yet"); one new check on staff_kinds that refuses "Keep fees" on a kind
-- reaching only its own children, which no kind holds (production holds no
-- school). Nothing existing changes.
--
-- REVERSE: supabase/reverse/20261222010000_fee_plan_and_what_each_child_owes.sql.

set lock_timeout = '10s';

-- ─── §1 the module and who keeps fees ───────────────────────────────────────

insert into public.rahat_modules (key, name, what_it_does) values (
  'fees', 'Fees',
  'The school''s fee plan by head, what each child owes month by month, payments with receipts, and paying the school directly by UPI or bank transfer.'
);

-- Whether the fees module is switched on for a school today. It answers
-- only the school's own staff and families, as school_modules does; to
-- anyone else every school's fees are off.
create or replace function public.fees_on(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_modules m
     where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null
  ) and (
    public.is_school_staff(s)
    or exists (
      select 1 from public.guardians g
       where g.school_id = s and g.user_id = (select auth.uid())
    )
  );
$$;
revoke execute on function public.fees_on(uuid) from public, anon;
grant execute on function public.fees_on(uuid) to authenticated;
comment on function public.fees_on(uuid) is
  'Whether the fees module is switched on for the school (docs/fees.md): while it is off, nobody reads or writes any fee.';

-- The schools where the signed-in person keeps fees today: "Keep fees"
-- (fees.manage) by their kind, an ability given to them or being the admin,
-- the rule has_ability() keeps; from their joining day; and only where the
-- module is on. A helper, so a table's rule asks once per request.
create or replace function public.schools_i_keep_fees() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  where (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and public.has_ability(me.school_id, 'fees.manage')
    and public.fees_on(me.school_id);
$$;
revoke execute on function public.schools_i_keep_fees() from public, anon;
grant execute on function public.schools_i_keep_fees() to authenticated;
comment on function public.schools_i_keep_fees() is
  'The schools where the signed-in person keeps fees today (Accounts, the admin, anyone given "Keep fees"), with the fees module on.';

-- "Keep fees" is the school's, as "Look after salaries" is: has_ability()
-- reads a given ability as the whole school's, so one given "for 4-A" would
-- show every child's fees. For the same reason a kind that reaches only its
-- own children (the Teacher kind) cannot hold it: has_ability() would read
-- the tick as the whole school's, and every teacher would see every child's
-- fees. No kind holds the tick on an "own" kind today: no screen offered it.
alter table public.staff_abilities
  add constraint staff_abilities_fees_whole_school check (code <> 'fees.manage' or scope = 'school');
alter table public.staff_kinds
  add constraint staff_kinds_fees_whole_school check (reach = 'school' or not ('fees.manage' = any(codes)));

-- The child's Class teacher today: in charge of the Section the child is
-- placed in today (the 2 December rule: the child's own Class teacher sees the
-- child's fees). A helper for fee_child_readable(); callable by no one else.
create or replace function public.fees_class_teacher_today(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
    select 1
      from public.enrollments e
      cross join today
      join public.responsibility_assignments ra
        on ra.school_id = e.school_id and ra.section_id = e.section_id
       and ra.code in ('class_teacher', 'co_class_teacher')
       and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
     where e.school_id = s and e.student_id = stu
       and e.status <> 'entered_in_error'
       and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
       and st.user_id = (select auth.uid())
       and (st.left_on is null or st.left_on >= today.d)
  );
$$;
revoke execute on function public.fees_class_teacher_today(uuid, uuid) from public, anon, service_role;
grant execute on function public.fees_class_teacher_today(uuid, uuid) to authenticated;

-- Whether the signed-in person may see this child's fees: the family, whoever
-- keeps fees, the principal and the child's Class teacher today, with the
-- module on (the owner, 2 December 2026).
create or replace function public.fee_child_readable(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.fees_on(s) and (
       public.is_guardian_of(s, stu)
    or s in (select public.schools_i_keep_fees())
    or s in (select public.schools_i_principal())
    or public.fees_class_teacher_today(s, stu)
  );
$$;
revoke execute on function public.fee_child_readable(uuid, uuid) from public, anon;
grant execute on function public.fee_child_readable(uuid, uuid) to authenticated;
comment on function public.fee_child_readable(uuid, uuid) is
  'Whether the signed-in person may see a child''s fees: the child''s family, whoever keeps fees, the principal, and the child''s Class teacher today; nobody while the fees module is off (the owner, 2 December 2026).';

-- ─── §2 the school's fee plan ───────────────────────────────────────────────

-- One plan a session. How a child's concessions combine is the school's
-- choice, with no default (the owner, 2 December 2026): "larger" counts only
-- the largest, "add" adds them up (never past 100%).
create table public.fee_plans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  concessions_combine text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  unique (school_id, session_id),
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id) on delete cascade,
  constraint fee_plans_combine_check check (concessions_combine in ('larger', 'add'))
);
comment on table public.fee_plans is
  'A school''s fee plan for one session (docs/fees.md): its heads, amounts and concessions hang off it. concessions_combine is the school''s own choice: "larger" (the largest counts) or "add" (added up, never past 100%).';

-- A fee head: tuition, transport, labs. Charged in the calendar months listed
-- (4 = April), due on its day of the month. "class": every child, by the
-- amount for their Class. "choice": only children placed on one of its
-- choices (bus band 2), by that choice's amount.
create table public.fee_heads (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  plan_id uuid not null,
  name text not null,
  charged_by text not null,
  months smallint[] not null,
  due_day smallint not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  unique (id, plan_id, school_id),
  foreign key (plan_id, school_id) references public.fee_plans(id, school_id) on delete cascade,
  constraint fee_heads_name_check check (name = btrim(name) and char_length(name) between 1 and 60),
  constraint fee_heads_charged_by_check check (charged_by in ('class', 'choice')),
  constraint fee_heads_months_check check (
    cardinality(months) between 1 and 12
    and months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]
    and array_position(months, null) is null
  ),
  constraint fee_heads_due_day_check check (due_day between 1 and 28)
);
create unique index fee_heads_name_uq on public.fee_heads (plan_id, lower(name));
create index fee_heads_school_idx on public.fee_heads (school_id);
comment on table public.fee_heads is
  'A fee head of a school''s plan, typed by the school (Rahat never invents one): the calendar months it is charged, its due day, and whether it is charged by Class or by a choice such as a bus band.';

-- An amount. A "class" head: one for each Class it charges (no row, no
-- charge). A "choice" head: one for each choice, the same for every Class
-- (no Class) or one for a given Class, which wins over the one for all.
create table public.fee_rates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  head_id uuid not null,
  class_level_id uuid,
  choice text,
  amount numeric(10, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (head_id, school_id) references public.fee_heads(id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete cascade,
  constraint fee_rates_choice_check check (choice is null or (choice = btrim(choice) and char_length(choice) between 1 and 60)),
  constraint fee_rates_amount_check check (amount >= 0 and amount < 10000000)
);
create unique index fee_rates_uq on public.fee_rates (head_id, class_level_id, lower(choice)) nulls not distinct;
create index fee_rates_school_idx on public.fee_rates (school_id);
create index fee_rates_class_idx on public.fee_rates (class_level_id, school_id) where class_level_id is not null;
comment on table public.fee_rates is
  'An amount of a fee head, a month: for a Class (a head charged by Class), or for a choice such as a bus band, for every Class or one Class (a head charged by choice).';

-- A concession: 10% for a younger brother or sister, 50% for a staff
-- member's child. It reduces the heads listed in fee_concession_heads.
create table public.fee_concessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  plan_id uuid not null,
  name text not null,
  percent numeric(5, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (plan_id, school_id) references public.fee_plans(id, school_id) on delete cascade,
  constraint fee_concessions_name_check check (name = btrim(name) and char_length(name) between 1 and 60),
  constraint fee_concessions_percent_check check (percent > 0 and percent <= 100)
);
create unique index fee_concessions_name_uq on public.fee_concessions (plan_id, lower(name));
create index fee_concessions_school_idx on public.fee_concessions (school_id);
comment on table public.fee_concessions is
  'A concession of a school''s plan, typed by the school: a percentage off the heads it lists (fee_concession_heads). Rahat gives none the school did not type.';

create table public.fee_concession_heads (
  concession_id uuid not null,
  head_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  primary key (concession_id, head_id),
  foreign key (concession_id, school_id) references public.fee_concessions(id, school_id) on delete cascade,
  foreign key (head_id, school_id) references public.fee_heads(id, school_id) on delete cascade
);
create index fee_concession_heads_head_idx on public.fee_concession_heads (head_id);
create index fee_concession_heads_school_idx on public.fee_concession_heads (school_id);
comment on table public.fee_concession_heads is
  'The heads a concession reduces; a concession reduces nothing until it lists one.';

-- A concession and the heads it reduces belong to the same plan.
create or replace function public.fee_concession_heads_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.fee_concessions c
      join public.fee_heads h on h.plan_id = c.plan_id and h.school_id = c.school_id
     where c.id = new.concession_id and h.id = new.head_id and c.school_id = new.school_id
  ) then
    raise exception 'a concession reduces only heads of its own plan'
      using errcode = 'check_violation', hint = 'fees_concession_plan';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_concession_heads_guard() from public, anon, authenticated, service_role;
create trigger fee_concession_heads_guard before insert or update on public.fee_concession_heads
  for each row execute function public.fee_concession_heads_guard();

-- An amount fits its head: a Class for a head charged by Class, a choice for
-- a head charged by choice.
create or replace function public.fee_rates_guard() returns trigger
language plpgsql set search_path = '' as $$
declare k text;
begin
  select h.charged_by into k from public.fee_heads h where h.id = new.head_id and h.school_id = new.school_id;
  if (k = 'class' and (new.class_level_id is null or new.choice is not null))
     or (k = 'choice' and new.choice is null) then
    raise exception 'an amount names a Class for a head charged by Class, and a choice for a head charged by choice'
      using errcode = 'check_violation', hint = 'fees_rate_kind';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_rates_guard() from public, anon, authenticated, service_role;
create trigger fee_rates_guard before insert or update on public.fee_rates
  for each row execute function public.fee_rates_guard();

-- Whether a choice has an amount for every Class a child holds while on it:
-- one for every Class, or one for the Class of the place held in the plan's
-- session in those months (the Class fee_months_of() charges by). A helper
-- for the two guards below; callable by no one else.
create or replace function public.fee_choice_priced(p_head uuid, p_choice text, p_student uuid, p_from date, p_to date)
returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1
      from public.fee_heads h
      join public.fee_plans p on p.id = h.plan_id and p.school_id = h.school_id
      join public.enrollments e
        on e.school_id = h.school_id and e.student_id = p_student and e.session_id = p.session_id
       and e.status <> 'entered_in_error'
       and e.valid_from <= coalesce((p_to + interval '1 month' - interval '1 day')::date, 'infinity'::date)
       and (e.valid_to is null or e.valid_to >= p_from)
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
     where h.id = p_head
       and not exists (
         select 1 from public.fee_rates r
          where r.head_id = h.id and lower(r.choice) = lower(p_choice)
            and (r.class_level_id is null or r.class_level_id = sec.class_level_id)
       )
  );
$$;
revoke execute on function public.fee_choice_priced(uuid, text, uuid, date, date) from public, anon, authenticated, service_role;

-- A choice children are on keeps an amount for each of their Classes:
-- renaming "Band 2", removing its amount for every Class or moving it to
-- Class VII while Kabir (Class III) is on it would stop charging him without
-- a word. Checked after the change, so the amounts left are the ones that
-- count. Removing the whole head takes the children's choices with it.
create or replace function public.fee_rates_choice_in_use() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.choice is not null
     and exists (select 1 from public.fee_heads h where h.id = old.head_id)
     and exists (
       select 1 from public.fee_child_choices c
        where c.head_id = old.head_id and lower(c.choice) = lower(old.choice)
          and not public.fee_choice_priced(c.head_id, c.choice, c.student_id, c.from_month, c.to_month)
     ) then
    raise exception 'children are on this choice: move them first'
      using errcode = 'check_violation', hint = 'fees_choice_in_use';
  end if;
  return null;
end;
$$;
revoke execute on function public.fee_rates_choice_in_use() from public, anon, authenticated, service_role;
create trigger fee_rates_choice_in_use after update or delete on public.fee_rates
  for each row execute function public.fee_rates_choice_in_use();

-- A head keeps how it is charged once it has amounts.
create or replace function public.fee_heads_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.charged_by is distinct from old.charged_by
     and exists (select 1 from public.fee_rates r where r.head_id = old.id) then
    raise exception 'a head with amounts keeps how it is charged'
      using errcode = 'check_violation', hint = 'fees_head_kind';
  end if;
  if tg_op = 'UPDATE' and new.plan_id is distinct from old.plan_id then
    raise exception 'a head stays in its plan'
      using errcode = 'check_violation', hint = 'fees_head_kind';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_heads_guard() from public, anon, authenticated, service_role;
create trigger fee_heads_guard before update on public.fee_heads
  for each row execute function public.fee_heads_guard();

-- ─── §3 each child's choices and concessions ────────────────────────────────

-- Kabir on bus band 2 from April: a child on one choice of a head charged by
-- choice, from the first of a month, until the end of another (or open).
create table public.fee_child_choices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  head_id uuid not null,
  choice text not null,
  from_month date not null,
  to_month date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (head_id, school_id) references public.fee_heads(id, school_id) on delete cascade,
  constraint fee_child_choices_months_check check (
    from_month = date_trunc('month', from_month)::date
    and (to_month is null or (to_month = date_trunc('month', to_month)::date and to_month >= from_month))
  )
);
create index fee_child_choices_child_idx on public.fee_child_choices (student_id, school_id);
create index fee_child_choices_head_idx on public.fee_child_choices (head_id, school_id);
create index fee_child_choices_school_idx on public.fee_child_choices (school_id);
comment on table public.fee_child_choices is
  'A child on one choice of a head charged by choice (Kabir on bus band 2), from the first of a month until the month to_month (or open). At most one choice of a head a month.';

-- Meera's staff-child concession from April.
create table public.fee_child_concessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  concession_id uuid not null,
  from_month date not null,
  to_month date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (concession_id, school_id) references public.fee_concessions(id, school_id) on delete cascade,
  constraint fee_child_concessions_months_check check (
    from_month = date_trunc('month', from_month)::date
    and (to_month is null or (to_month = date_trunc('month', to_month)::date and to_month >= from_month))
  )
);
create index fee_child_concessions_child_idx on public.fee_child_concessions (student_id, school_id);
create index fee_child_concessions_concession_idx on public.fee_child_concessions (concession_id, school_id);
create index fee_child_concessions_school_idx on public.fee_child_concessions (school_id);
comment on table public.fee_child_concessions is
  'A concession given to a child from the first of a month until the month to_month (or open).';

-- A choice names one of the head's own choices, on a head charged by
-- choice, with an amount for the child's Class (Band 3 typed for Class VII
-- alone is no choice for Ishaan in Class III), and a child holds at most one
-- choice of a head in any month.
create or replace function public.fee_child_choices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.fee_heads h
      join public.fee_rates r on r.head_id = h.id and r.school_id = h.school_id
     where h.id = new.head_id and h.school_id = new.school_id and h.charged_by = 'choice'
       and lower(r.choice) = lower(new.choice)
  ) or not public.fee_choice_priced(new.head_id, new.choice, new.student_id, new.from_month, new.to_month) then
    raise exception 'a child is placed only on a choice the head has, with an amount for the child''s Class'
      using errcode = 'check_violation', hint = 'fees_choice_unknown';
  end if;
  if exists (
    select 1 from public.fee_child_choices o
     where o.school_id = new.school_id and o.student_id = new.student_id and o.head_id = new.head_id
       and o.id <> new.id
       and o.from_month <= coalesce(new.to_month, 'infinity'::date)
       and new.from_month <= coalesce(o.to_month, 'infinity'::date)
  ) then
    raise exception 'a child holds one choice of a head in a month'
      using errcode = 'check_violation', hint = 'fees_months';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_child_choices_guard() from public, anon, authenticated, service_role;
create trigger fee_child_choices_guard before insert or update on public.fee_child_choices
  for each row execute function public.fee_child_choices_guard();

-- A child holds a concession once in any month: twice would count it twice
-- at a school that adds concessions up.
create or replace function public.fee_child_concessions_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.fee_child_concessions o
     where o.school_id = new.school_id and o.student_id = new.student_id and o.concession_id = new.concession_id
       and o.id <> new.id
       and o.from_month <= coalesce(new.to_month, 'infinity'::date)
       and new.from_month <= coalesce(o.to_month, 'infinity'::date)
  ) then
    raise exception 'a child holds a concession once in a month'
      using errcode = 'check_violation', hint = 'fees_months';
  end if;
  return new;
end;
$$;
revoke execute on function public.fee_child_concessions_guard() from public, anon, authenticated, service_role;
create trigger fee_child_concessions_guard before insert or update on public.fee_child_concessions
  for each row execute function public.fee_child_concessions_guard();

-- ─── who reads and writes the plan and a child's fees ──────────────────────

alter table public.fee_plans enable row level security;
alter table public.fee_heads enable row level security;
alter table public.fee_rates enable row level security;
alter table public.fee_concessions enable row level security;
alter table public.fee_concession_heads enable row level security;
alter table public.fee_child_choices enable row level security;
alter table public.fee_child_concessions enable row level security;

revoke all on public.fee_plans, public.fee_heads, public.fee_rates, public.fee_concessions,
  public.fee_concession_heads, public.fee_child_choices, public.fee_child_concessions
  from anon, authenticated, service_role;
grant select, insert, update, delete on public.fee_plans, public.fee_heads, public.fee_rates, public.fee_concessions,
  public.fee_concession_heads, public.fee_child_choices, public.fee_child_concessions
  to authenticated;

-- The plan: read by whoever keeps fees and the principal; written by whoever
-- keeps fees.
create policy fee_plans_read on public.fee_plans for select to authenticated
  using (school_id in (select public.schools_i_keep_fees())
         or (public.fees_on(school_id) and school_id in (select public.schools_i_principal())));
create policy fee_plans_write on public.fee_plans for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

create policy fee_heads_read on public.fee_heads for select to authenticated
  using (school_id in (select public.schools_i_keep_fees())
         or (public.fees_on(school_id) and school_id in (select public.schools_i_principal())));
create policy fee_heads_write on public.fee_heads for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

create policy fee_rates_read on public.fee_rates for select to authenticated
  using (school_id in (select public.schools_i_keep_fees())
         or (public.fees_on(school_id) and school_id in (select public.schools_i_principal())));
create policy fee_rates_write on public.fee_rates for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

create policy fee_concessions_read on public.fee_concessions for select to authenticated
  using (school_id in (select public.schools_i_keep_fees())
         or (public.fees_on(school_id) and school_id in (select public.schools_i_principal())));
create policy fee_concessions_write on public.fee_concessions for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

create policy fee_concession_heads_read on public.fee_concession_heads for select to authenticated
  using (school_id in (select public.schools_i_keep_fees())
         or (public.fees_on(school_id) and school_id in (select public.schools_i_principal())));
create policy fee_concession_heads_write on public.fee_concession_heads for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

-- A child's choices and concessions: read by whoever may see the child's
-- fees; written by whoever keeps fees.
create policy fee_child_choices_read on public.fee_child_choices for select to authenticated
  using (public.fee_child_readable(school_id, student_id));
create policy fee_child_choices_write on public.fee_child_choices for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

create policy fee_child_concessions_read on public.fee_child_concessions for select to authenticated
  using (public.fee_child_readable(school_id, student_id));
create policy fee_child_concessions_write on public.fee_child_concessions for all to authenticated
  using (school_id in (select public.schools_i_keep_fees()))
  with check (school_id in (select public.schools_i_keep_fees()));

create trigger fee_plans_updated_at before update on public.fee_plans
  for each row execute function public.set_updated_at();
create trigger fee_heads_updated_at before update on public.fee_heads
  for each row execute function public.set_updated_at();
create trigger fee_rates_updated_at before update on public.fee_rates
  for each row execute function public.set_updated_at();
create trigger fee_concessions_updated_at before update on public.fee_concessions
  for each row execute function public.set_updated_at();
create trigger fee_child_choices_updated_at before update on public.fee_child_choices
  for each row execute function public.set_updated_at();
create trigger fee_child_concessions_updated_at before update on public.fee_child_concessions
  for each row execute function public.set_updated_at();

-- ─── §4 what a child owes ───────────────────────────────────────────────────

-- What a child owes in one session, month by month and head by head, with
-- nobody's access checked: called only by the two functions below.
--   A month counts from the month the child was admitted to the month of
--   their last day (CBSE Bye-Laws 7.4), and only while the child holds a
--   place in a Section of that session in it (the place on its last day
--   decides the Class).
--   A head is charged in its months; by Class, at the child's Class amount;
--   by choice, at the amount of the child's choice that month (the one for
--   the child's Class winning over the one for every Class).
--   Concessions held that month that reduce the head: the largest, or the
--   sum up to 100%, as the plan says; the reduction is rounded to the paisa.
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
  select p.m, p.head_id, p.head, p.choice, p.amount,
         round(p.amount * p.pct / 100, 2) as concession,
         p.amount - round(p.amount * p.pct / 100, 2) as due,
         make_date(extract(year from p.m)::int, extract(month from p.m)::int, p.due_day) as due_on,
         p.sort_order
    from priced p
   order by p.m, p.sort_order, p.head;
$$;
revoke execute on function public.fee_months_of(uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.fee_months_of(uuid, uuid, uuid) is
  'What a child owes in a session, month by month and head by head, with nobody''s access checked: called only by fee_child_months() and fee_school_months().';

-- What one child owes in a session, for whoever may see the child's fees.
create or replace function public.fee_child_months(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fee_child_readable(s, stu) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select f.month, f.head_id, f.head, f.choice, f.amount, f.concession, f.due, f.due_on
      from public.fee_months_of(s, stu, p_session) f;
end;
$$;
revoke execute on function public.fee_child_months(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_child_months(uuid, uuid, uuid) to authenticated;
comment on function public.fee_child_months(uuid, uuid, uuid) is
  'What a child owes in a session, month by month and head by head (docs/fees.md), for the child''s family, whoever keeps fees, the principal and the child''s Class teacher today (hint fees_not_yours otherwise).';

-- Every child of the school at once, one line a child and a month: for
-- whoever keeps fees and the principal (the Fees page by Class, the
-- principal's tile).
create or replace function public.fee_school_months(s uuid, p_session uuid)
returns table (student_id uuid, month date, due numeric, due_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (s in (select public.schools_i_keep_fees())
          or (public.fees_on(s) and s in (select public.schools_i_principal()))) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'fees_not_yours';
  end if;
  return query
    select st.id, f.month, sum(f.due), min(f.due_on)
      from public.students st
      cross join lateral public.fee_months_of(s, st.id, p_session) f
     where st.school_id = s
       and exists (select 1 from public.enrollments e
                    where e.school_id = s and e.student_id = st.id and e.session_id = p_session
                      and e.status <> 'entered_in_error')
     group by st.id, f.month
     order by st.id, f.month;
end;
$$;
revoke execute on function public.fee_school_months(uuid, uuid) from public, anon, service_role;
grant execute on function public.fee_school_months(uuid, uuid) to authenticated;
comment on function public.fee_school_months(uuid, uuid) is
  'What every child of the school owes in a session, one line a child and a month, for whoever keeps fees and the principal (hint fees_not_yours otherwise).';
