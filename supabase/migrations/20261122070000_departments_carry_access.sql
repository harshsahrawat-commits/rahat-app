-- Being in Finance or Medical carries the access its work needs (the
-- groundwork plan, D5; docs/departments.md, "Being in a department carries
-- its access").
--
-- WHY THIS EXISTS. Ms Kapoor teaches Class 8 and also sits in Finance, where
-- she holds Payslips. Since D3 a salary question reaches her through
-- Finance, but she cannot open the payslip it is about: only someone holding
-- "Look after salaries" (pay.manage) reads every employee's pay, and today
-- that comes only from a kind of account (Accounts) or an ability the admin
-- gives one person on the Staff page. The owner decided on 20 November 2026
-- that being in a department carries the access its work needs, "until a
-- school specifically wants ... certain people to see certain something"
-- (decision 5 of the groundwork plan), and that the admin can untick that
-- access for one person ("Ms Kapoor joins Finance for fee receipts but
-- should not see salaries": answer (a), 20 November 2026).
--
-- WHAT IT DOES.
--   §1 department_members.carries_access: whether this place carries its
--      department's access. True unless the admin unticks it for the
--      person on the Departments page.
--   §2 department_access_code(key): the access each of Rahat's own
--      departments carries, by its key, so a renamed one keeps it: Finance
--      "Look after salaries" (pay.manage) and Medical "See and record
--      children's health information" (health.manage), for the whole
--      school. Every other department, the Office included, carries none
--      beyond reading its messages (20261121180000).
--      lib/school/departments.ts keeps the same list, and a test keeps the
--      two equal.
--   §3 department_gives(school, person, code): whether a person holds a code
--      today through a department: a place that covers today and carries
--      its access, in a department that is switched on, of a member of staff
--      who has joined and not left.
--   §4 my_abilities(code), the access rule's list of what the admin gave a
--      person or took away, also lists what a department gives them, as
--      given for the whole school. has_ability(), my_codes(),
--      sections_in_scope(), children_in_scope(), codes_for_child() and
--      codes_for_section() all read it, and through them schools_i_pay()
--      and the rules on payslips, pay_batches and student_health, so the
--      access follows without any of them changing. Taken away still wins:
--      an ability the admin took away on the Staff page is read first, as
--      before, whatever a department gives.
--   §5 pay_office_today(), which keeps has_ability()'s rule for every member
--      of staff rather than for the signed-in person, counts Finance as
--      well, so pay_contact() names whoever now looks after salaries.
--
-- WHAT IT DOES NOT CHANGE. A kind of account grants what it granted, so
-- nobody loses access on the day this lands, and unticking a place takes
-- away only what the department gave. A department that is off gives
-- nothing: it does no work of its own while another takes it. The admin
-- reads every child's health information and no payslip, as before, unless
-- they put themselves in Finance, which gives them salaries like anyone in
-- it (in line with the owner's wider rule that the admin can see anything
-- in the school, 21 November 2026, whose sweep is later work). The
-- principal, too, sees names and amounts only through a place in Finance.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new column with a default, which
-- the deployed app neither reads nor writes (it names the columns it
-- selects); two new functions it never calls; and three functions re-made
-- with the same signatures and answers, apart from the new access. The
-- deployed app asks the database which codes a person holds (my_codes()),
-- so a Finance member's menu offers Salaries as soon as this lands, and the
-- payslips they then open are the ones the database lets them read. The
-- Departments page that says so, and lets the admin untick it, comes with
-- this migration's pull request.
--
-- REVERSE: supabase/reverse/20261122070000_departments_carry_access.sql.

set lock_timeout = '10s';

-- ─── §1 a place carries its department's access, unless the admin unticks it ─

alter table public.department_members
  add column carries_access boolean not null default true;
comment on column public.department_members.carries_access is
  'Whether this place carries its department''s access (department_access_code(): Finance every employee''s pay, Medical every child''s health information). True unless the admin unticks it for the person, who then receives the department''s work without its records (the owner, 20 November 2026). docs/departments.md.';

-- The admin's own write, under the members' existing row rules
-- (department_members_admin_update): nobody else may change it.
grant update (carries_access) on public.department_members to authenticated;

-- ─── §2 the access each of Rahat's departments carries ──────────────────────
-- The same list as DEPARTMENT_ACCESS in lib/school/departments.ts; a test
-- keeps the two equal. By Rahat's key, so a school that renames Finance to
-- "Accounts" keeps it. Callable by no one: department_gives() reads it.
create or replace function public.department_access_code(p_key text) returns text
language sql immutable set search_path = '' as $$
  select case p_key
    when 'finance' then 'pay.manage'
    when 'medical' then 'health.manage'
  end;
$$;
revoke execute on function public.department_access_code(text) from public, anon, authenticated, service_role;
comment on function public.department_access_code(text) is
  'The permission code a department of Rahat''s carries for its members, by its key: Finance pay.manage, Medical health.manage; null for every other. docs/departments.md.';

-- ─── §3 whether a department gives a person a code today ────────────────────
-- A place that covers today and carries its access, in a department that is
-- switched on, of a member of staff who has joined and not yet left, as
-- my_departments_today() reads "in it today". Someone added ahead of their
-- joining day gets nothing until that day, as schools_i_pay() reads it.
-- Callable by no one: my_abilities() and pay_office_today() read it.
create or replace function public.department_gives(s uuid, p_staff uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
    select 1
    from public.department_members m
    join public.departments d on d.id = m.department_id and d.school_id = m.school_id
    join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
    cross join today
    where m.school_id = s and m.staff_id = p_staff
      and m.carries_access
      and d.is_on
      and public.department_access_code(d.built_in_key) = p_code
      and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  );
$$;
revoke execute on function public.department_gives(uuid, uuid, text) from public, anon, authenticated, service_role;
comment on function public.department_gives(uuid, uuid, text) is
  'Whether a member of staff holds a permission code today through a department: a place covering today that carries its access, in a switched-on department whose key carries that code (department_access_code()), of someone who has joined and not left. docs/departments.md.';

-- ─── §4 the access rule reads what a department gives ───────────────────────
-- my_abilities() of 20261003180000, with one more source: a code a
-- department gives the signed-in person today, as an ability given for the
-- whole school. Its readers ask for taken-away abilities first, so one the
-- admin took away still wins. Called only by the access rule's functions.
create or replace function public.my_abilities(p_code text)
returns table (school_id uuid, given boolean, scope text, class_level_ids uuid[], section_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.school_id, a.given, a.scope, a.class_level_ids, a.section_id
  from public.staff_abilities a
  join public.my_staffing() me on me.staff_id = a.staff_id and me.school_id = a.school_id
  where a.code = p_code
    and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  union all
  select me.school_id, true, 'school', null::uuid[], null::uuid
  from public.my_staffing() me
  where public.department_gives(me.school_id, me.staff_id, p_code);
$$;
revoke execute on function public.my_abilities(text) from public, anon, authenticated, service_role;

-- ─── §5 who looks after salaries, for pay_contact() ─────────────────────────
-- pay_office_today() of 20261115220000, which keeps has_ability()'s rule for
-- every member of staff on Rahat: Finance gives "Look after salaries" too.
-- Called only by pay_contact().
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
      or public.department_gives(s, st.id, 'pay.manage')
    );
$$;
revoke execute on function public.pay_office_today(uuid) from public, anon, authenticated, service_role;

reset lock_timeout;
