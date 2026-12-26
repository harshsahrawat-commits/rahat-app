-- Reverse of 20261225060000_rahat_asks_families_before_a_certificate.sql:
-- Rahat asks a family nothing more before a certificate. An ask whose
-- certificate is still to come stays as an ask of the school's with its
-- reason, so the family still finds it and its confirmation still answers it;
-- one nobody needed any more, or that the family's confirmation set aside,
-- goes, or it would be asked for again.
-- family_confirm_state() and board_registration() go back to their form of
-- 20261225040000.

set lock_timeout = '10s';

drop trigger certificate_sent_asks_family on public.document_issue_requests;
drop function public.certificate_sent_asks_family();
drop trigger certificate_started_asks_family on public.workspace_documents;
drop function public.certificate_started_asks_family();
drop trigger certificate_request_asks_family on public.certificate_requests;
drop function public.certificate_request_asks_family();
drop function public.certificate_belongs_to_request(uuid);
drop function public.ask_family_before_certificate(uuid, uuid, text, uuid, uuid);

drop function public.family_confirm_state(uuid, text);
create function public.family_confirm_state(p_student uuid)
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
comment on function public.board_registration(uuid) is
  'Board registration, for the office and the admin of a CBSE school: by today''s Section of Classes IX to XII, the children in the caller''s pupils.admit reach still at the school, each with what CBSE needs (names, date of birth, APAAR ID), what the admission form said, what the family was already asked to check, his last day when it comes before the window ends, whether a parent is on Rahat and whether the family has confirmed; and the days Rahat asks them (this year''s, or next year''s once passed). No row for anyone else or for a school of another board; 20261225040000.';

delete from public.family_confirm_asks k
where k.form = 'certificate' and not public.certificate_ask_counts(k.id);
drop trigger confirmation_sets_asks_aside on public.family_confirmations;
drop function public.confirmation_sets_asks_aside();
drop function public.certificate_ask_counts(uuid);
alter table public.family_confirmations drop column asks_set_aside;
drop index public.family_confirm_asks_request_idx;
drop index public.family_confirm_asks_document_idx;
alter table public.family_confirm_asks
  drop constraint family_confirm_asks_certificate_check,
  drop constraint family_confirm_asks_request_fkey,
  drop constraint family_confirm_asks_document_fkey,
  drop column request_id,
  drop column document_id,
  drop constraint family_confirm_asks_form_check;
update public.family_confirm_asks set form = null where form = 'certificate';
alter table public.family_confirm_asks
  add constraint family_confirm_asks_form_check check (form in ('board_registration', 'transfer_certificate'));
comment on column public.family_confirm_asks.form is
  'The official form Rahat asked the family for by itself (ask_families_before_forms(), 20261225040000); empty when somebody in the office asked.';

reset lock_timeout;
