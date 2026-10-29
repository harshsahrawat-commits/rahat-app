-- Reverse of migration 20261029180000_notices.sql: takes the notices
-- database out again and leaves the schema as 20261029120000 left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations, so going back from a
-- change is a change someone writes. While Rahat holds no real school's data
-- the owner lets the agents write to the hosted database themselves (29
-- October 2026), and each migration comes with a tested way back. This is
-- that way back for the notices database. It is not a migration: it lives
-- outside supabase/migrations, so neither db reset nor db push runs it.
--
-- WHAT IT LOSES. Every notice, everyone it reached, their Done presses and
-- replies, and each person's "What's happening in school" Hide switch. The
-- tick "Send notices to parents" leaves every staff kind and every person's
-- own ticks.
--
-- HOW TO USE IT, only if the notices change has to come out: deploy
-- application code that no longer uses notices first, since the notices
-- screens need these tables; then copy this file to a new timestamped
-- migration and promote it like any other (docs/operations.md).
--
-- Tested on a throwaway PostgreSQL 16 (29 October 2026): every migration up
-- to 20261029120000, then 20261029180000, then this file, leaves the public
-- schema and the staff kinds exactly as before 20261029180000, and
-- 20261029180000 applies again cleanly afterwards.

set lock_timeout = '10s';

-- §9 to §5: the functions the migration added, readers first.
drop function public.sent_notices(uuid);
drop function public.parent_notices();
drop function public.staff_notices(uuid);
drop function public.reply_to_notice(uuid, uuid, text);
drop function public.mark_notice_done(uuid, uuid);
drop function public.withdraw_notice(uuid);
drop function public.set_notice_level(uuid, text, real, text, boolean);
drop function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean);
drop function public.notice_reach(uuid, text, uuid[]);
drop function public.notice_people(uuid, text, uuid[], uuid);
drop function public.notice_audience_label(uuid, text, uuid[]);
drop function public.audience_staff(uuid, text, uuid[]);
drop function public.audience_children(uuid, text, uuid[]);
drop function public.notice_children(uuid, text);
drop function public.notice_audiences(uuid);
drop function public.notice_leads_all_staff(uuid);
drop function public.notice_whole_school(uuid);
drop function public.notice_sections(uuid);

-- §4: the per-person Hide switch.
alter table public.person_state drop column hides_school_news;

-- §3 and §2: the two tables, with their rules, guards and indexes.
drop table public.notice_recipients;
drop table public.notices;
drop function public.notices_i_sent();
drop function public.notice_recipients_guard();
drop function public.notices_guard();

-- §1: the tick leaves every kind and every person's own ticks before the
-- catalogue forgets it, so no row is left holding a code the checks refuse.
update public.staff_kinds
   set codes = array_remove(codes, 'notices.send')
 where 'notices.send' = any(codes);
delete from public.staff_abilities where code = 'notices.send';

-- The three functions as 20261003180000 and 20261003230000 left them.
create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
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
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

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
           'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'documents.capture', 'tasks.review'],
     'school', false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: finds any child and, when fees are built, keeps the fee ledger.',
     array['fees.manage'],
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
