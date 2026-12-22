-- Rahat asks a child's family by itself to check his details before they go
-- on an official form, and the office reads who has on "Board registration"
-- (Harsh, 22 December 2026: "whenever such a thing is coming up, Rahat should
-- automatically send a notification to the parents and basically have them
-- look at the current existing details").
--
-- WHY THIS EXISTS. CBSE holds the parents to what the school sends it: they
-- confirm the child's details at registration in Class IX, again before the
-- Class X exam list, and the same in Classes XI and XII, the details must
-- also be right on the transfer certificate, and nothing can be corrected
-- once CBSE's window closes (its circulars of 11 September 2025 and
-- 23 September 2026). Rahat can already ask a family to confirm
-- (20261222185000), but only when somebody in the office remembers to.
--
-- On 1 September 2027 Meera Nair (mother of Rohan in 9-B) finds "Check
-- Rohan's details", for CBSE registration, though nobody pressed anything.
-- She corrects his father's name and confirms. Mrs Iyer (office) opens Board
-- registration and sees who has confirmed and what is still missing.
--
-- WHAT IT DOES.
--   §1 family_confirm_asks.form: which form an ask of Rahat's own is for;
--      empty for the office's asks. Rahat's go into the same table as the
--      office's, so the family confirms them the same way and nothing here
--      asks a second way.
--   §2 board_form_window(): the days Rahat asks for CBSE. The one place that
--      holds them.
--   §3 family_forms_due(): whom Rahat asks on a day, and for which form.
--      A family that confirmed in the 30 days before the ask would go out is
--      left alone, and one asked for a form is not asked for it again.
--   §4 ask_families_before_forms(): Rahat's hourly clock asks them. The
--      service role only.
--   §5 family_confirm_state() again: a family that takes its notice back is
--      no longer asked for a transfer certificate (#1639).
--   §6 board_registration(): the office's page, one row a Section.
-- An unconfirmed child blocks nothing (the families plan, reading 4): his
-- certificate can still be issued. "Rahat to families" (20261222080000)
-- does not stop these asks: that switch holds back what Rahat tells a family
-- about their child from the staff's notes and attendance, and an ask tells
-- nothing; it is the check the family is also asked for when a session starts.
--
-- Backward compatible: one new column that may be empty, new functions, and
-- one function that answers as before until Rahat has asked somebody. Nothing
-- is asked until the app that calls §4 is deployed. Its reverse,
-- supabase/reverse/20261225040000_rahat_asks_families_before_official_forms.sql,
-- drops them and puts that function back.

set lock_timeout = '10s';

-- ─── §1 which form an ask is for ─────────────────────────────────────────────
alter table public.family_confirm_asks
  add column form text check (form in ('board_registration', 'transfer_certificate'));
comment on column public.family_confirm_asks.form is
  'The official form Rahat asked the family for by itself (ask_families_before_forms(), 20261225040000); empty when somebody in the office asked.';

-- ─── §2 when Rahat asks for the board ────────────────────────────────────────
-- 1 September, about two weeks before CBSE opened in 2025 and 2026, to
-- 31 October, when it closed for Classes IX and XI in 2025. CBSE moves its
-- dates, so they stand here alone, by school and year: a year or a school
-- with days of its own is one more case here.
create or replace function public.board_form_window(p_school uuid, p_year integer)
returns table (opens_on date, closes_on date)
language sql immutable set search_path = '' as $$
  select make_date(p_year, 9, 1), make_date(p_year, 10, 31);
$$;
revoke execute on function public.board_form_window(uuid, integer) from public, anon, authenticated, service_role;
comment on function public.board_form_window(uuid, integer) is
  'The first and last day Rahat asks families to check a child''s details for the board, for a school in a year: 1 September to 31 October. The one place these days are kept. For this migration''s functions only; 20261225040000.';

-- ─── §3 whom Rahat asks on a day ─────────────────────────────────────────────
create or replace function public.family_forms_due(p_today date)
returns table (school_id uuid, student_id uuid, form text, reason text)
language sql stable security definer set search_path = '' as $$
  with board as (
    -- CBSE registers Classes IX and XI and takes the exam list of X and XII:
    -- each child with a place in one of them on the day, from the day he
    -- first had one. A child whose last day comes by the window's end is not
    -- registered; his transfer certificate asks instead. A day the family
    -- named that passed with nothing recorded says nothing: he is still here.
    select sc.id as school_id, e.student_id, w.opens_on,
           max(cl.standard_level) filter (
             where e.valid_from <= p_today and (e.valid_to is null or e.valid_to >= p_today)
           ) as level_now,
           min(e.valid_from) as placed_on,
           w.closes_on
    from public.schools sc
    cross join lateral public.board_form_window(sc.id, extract(year from p_today)::integer) w
    join public.enrollments e on e.school_id = sc.id and e.session_id = sc.current_session_id
    join public.sections sec on sec.id = e.section_id and sec.school_id = sc.id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sc.id
    where public.school_board(sc.board) = 'cbse'
      and p_today between w.opens_on and w.closes_on
      and cl.standard_level between 9 and 12
    group by sc.id, e.student_id, w.opens_on, w.closes_on
  ),
  leaving as (
    -- Everyone whose last day may be within 30 days; transfer_last_day()
    -- then says which day stands.
    select n.school_id, n.student_id from public.child_leaving_notices n
    where n.taken_back_at is null and n.settled_at is null and n.last_day between p_today and p_today + 30
    union
    select a.school_id, a.student_id from public.student_admissions a
    where a.entered_in_error_at is null and a.left_on between p_today and p_today + 30
  ),
  due as (
    -- due_on: the day the ask goes out; asked_from: an ask for the same form
    -- since then is this one.
    select b.school_id, b.student_id, 'board_registration' as form,
           case when b.level_now in (9, 11) then 'CBSE registration' else 'CBSE board exam registration' end as reason,
           greatest(b.opens_on, b.placed_on) as due_on,
           b.opens_on as asked_from
    from board b
    left join lateral public.transfer_last_day(b.school_id, b.student_id) l on true
    where b.level_now is not null
      and not coalesce(l.last_day <= b.closes_on and (l.recorded or l.last_day >= p_today), false)
    union all
    -- 30 days before the last day, or the day the school learned of a nearer
    -- one: from the family's notice that named it or, with none, when the
    -- office recorded it. An ask more than 60 days before the last day was
    -- for an earlier one the family has since changed.
    select g.school_id, g.student_id, 'transfer_certificate', 'Transfer certificate',
           greatest(l.last_day - 30, (coalesce(
             (select max(n.told_at) from public.child_leaving_notices n
              where n.school_id = g.school_id and n.student_id = g.student_id and n.taken_back_at is null
                and n.last_day = l.last_day),
             (select a.updated_at from public.student_admissions a where a.id = l.admission_id)
           ) at time zone 'Asia/Kolkata')::date),
           l.last_day - 60
    from leaving g
    cross join lateral public.transfer_last_day(g.school_id, g.student_id) l
    where l.last_day between p_today and p_today + 30
  )
  select d.school_id, d.student_id, d.form, d.reason
  from due d
  join public.students s on s.id = d.student_id and s.school_id = d.school_id and s.archived_at is null
  where not exists (
      select 1 from public.family_confirm_asks k
      where k.student_id = d.student_id and k.form = d.form
        and k.asked_at >= d.asked_from::timestamp at time zone 'Asia/Kolkata'
    )
    and not exists (
      select 1 from public.family_confirmations c
      where c.student_id = d.student_id
        and c.confirmed_at >= (d.due_on - 30)::timestamp at time zone 'Asia/Kolkata'
        and public.family_word_counts(d.student_id, c.confirmed_by_user)
    );
$$;
revoke execute on function public.family_forms_due(date) from public, anon, authenticated, service_role;
comment on function public.family_forms_due(date) is
  'The children whose family Rahat asks on a day to check their details for an official form, and which: CBSE (Classes IX to XII of a CBSE school, inside board_form_window()) and the transfer certificate (from 30 days before the last day). Never one asked for that form already, nor one whose family confirmed in the 30 days before the ask would go out. For this migration''s functions only; 20261225040000.';

-- ─── §4 Rahat asks ───────────────────────────────────────────────────────────
create or replace function public.ask_families_before_forms_at(p_now timestamptz)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  -- Two runs at once would each see nobody asked yet.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ask_families_before_forms', 0));
  insert into public.family_confirm_asks (school_id, student_id, reason, form, asked_by, asked_by_name, asked_at)
  select d.school_id, d.student_id, d.reason, d.form, null, 'Rahat', p_now
  from public.family_forms_due((p_now at time zone 'Asia/Kolkata')::date) d;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.ask_families_before_forms_at(timestamptz) from public, anon, authenticated, service_role;
comment on function public.ask_families_before_forms_at(timestamptz) is
  'ask_families_before_forms() as it runs at a given time, so its tests can stand on 1 September. For that function only; 20261225040000.';

create or replace function public.ask_families_before_forms()
returns integer
language sql security definer set search_path = '' as $$
  select public.ask_families_before_forms_at(now());
$$;
revoke execute on function public.ask_families_before_forms() from public, anon, authenticated;
grant execute on function public.ask_families_before_forms() to service_role;
comment on function public.ask_families_before_forms() is
  'For Rahat''s hourly clock: asks the families family_forms_due() names today to check their child''s details, in Rahat''s name, as an office ask does (family_confirm_asks); how many it asked. The service role only; 20261225040000.';

-- ─── §5 an ask for a certificate no longer coming ────────────────────────────
-- family_confirm_state() of 20261222185000 again, with one line more: Rahat's
-- ask for the transfer certificate counts only while a last day stands that it
-- was for (the 60 days of §3). When Meera takes her notice back, or moves the
-- day far away, "Needed for: Transfer certificate" would no longer be true, so
-- the ask falls away at once and what she confirmed before it stands again; a
-- notice given again for a day the ask was for brings it back. An ask from the
-- office always counts.
create or replace function public.family_confirm_state(p_student uuid)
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
      and case when k.form = 'transfer_certificate' then exists (
        select 1 from public.transfer_last_day(k.school_id, k.student_id) l
        where (l.recorded or l.last_day >= (now() at time zone 'Asia/Kolkata')::date)
          and k.asked_at >= (l.last_day - 60)::timestamp at time zone 'Asia/Kolkata'
      ) else true end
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
revoke execute on function public.family_confirm_state(uuid) from public, anon, authenticated, service_role;
comment on function public.family_confirm_state(uuid) is
  'One child''s confirmation: from when it is due, the school''s reason when an ask made it due, and the family''s confirmation since, if any. Rahat''s own ask for a transfer certificate counts only while the last day it was for stands. Asks nothing of the caller, so for the functions of 20261222185000 and 20261225040000 only.';

-- ─── §6 the office's page ────────────────────────────────────────────────────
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
  cross join lateral public.family_confirm_state(kids.id) c
  left join lateral public.transfer_last_day(kids.school_id, kids.id) l on true
  left join forms f on f.student_id = kids.id
  where public.child_still_at_school(kids.school_id, kids.id)
  group by kids.section_id, kids.standard_level, w.opens_on, w.closes_on;
$$;
revoke execute on function public.board_registration(uuid) from public, anon, service_role;
grant execute on function public.board_registration(uuid) to authenticated;
comment on function public.board_registration(uuid) is
  'Board registration, for the office and the admin of a CBSE school: by today''s Section of Classes IX to XII, the children in the caller''s pupils.admit reach still at the school, each with what CBSE needs (names, date of birth, APAAR ID), what the admission form said, what the family was already asked to check, his last day when it comes before the window ends, whether a parent is on Rahat and whether the family has confirmed; and the days Rahat asks them (this year''s, or next year''s once passed). No row for anyone else or for a school of another board; 20261225040000.';
