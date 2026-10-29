-- Notices: a member of staff writes to the parents or the staff they are
-- responsible for, and each person reached finds it in "Waiting for you",
-- "For your information" and the bell.
--
-- WHY THIS EXISTS. Rahat has no notices yet (docs/build-plan.md, step 1). The
-- owner decided how they work (build plan decisions 6, 6a, 7 and 8, and the
-- notices planning session of 29 October 2026):
--   - one tick, "Send notices to parents", whose reach follows responsibility:
--     the whole school for the Principal kind and the office, an in-charge's
--     Classes, a Class teacher's Section, a subject teacher's teaching group,
--     one child's parents for anyone whose work reaches the child;
--   - staff receive notices too, along the lines of 19 October 2026 and with
--     no tick: the Principal kind and the admin to all staff, the Principal
--     kind to the teachers of some Classes or of a subject, an in-charge to the
--     teachers of their Classes, a head of department or subject coordinator
--     to their subject's teachers;
--   - the audience is a group Rahat records, read at the moment of sending,
--     never a typed list; who it reached is fixed then, and people who have
--     left are skipped;
--   - how urgent a notice is (Urgent, needs them, or for information) is
--     decided once, when it is sent: by the sender's own choices until JEV is
--     switched on, then by JEV, which only Rahat's server may record;
--   - "Ask for a reply" turns a one-child notice into a request: the first
--     reply counts for the family, and replies close seven days after sending
--     or on the deadline, whichever is later;
--   - a notice is never edited; the sender may withdraw it, and it leaves
--     every list. No "read" state is kept, only done;
--   - school-wide parent notices also appear, for every member of staff, in
--     "What's happening in school", which each person can hide;
--   - a leaver's notices stay as sent.
--
-- WHAT IT DOES.
--   §1 The tick notices.send, in the catalogue the database knows, in the
--      codes the screens ask for, in Rahat's default Principal, Teacher and
--      Office kinds, and in every school's copy of those three kinds (the
--      school's admin can take it off again).
--   §2 notices: one row per notice, kept as it was sent.
--   §3 notice_recipients: one row per child (for the child's parents) or
--      per member of staff reached, with done and the family's reply.
--   §4 person_state.hides_school_news: the per-person Hide switch.
--   §5 notice_audiences(): who the signed-in person may write to; and
--      notice_children(): finding one child whose parents they may write to.
--   §6 audience_children() and audience_staff(): who is in an audience
--      today ("who is responsible", build plan section 4.2); and
--      notice_reach(): how many a notice would reach, before Send.
--   §7 send_notice().
--   §8 After sending: set_notice_level() (Rahat's server only),
--      withdraw_notice(), mark_notice_done(), reply_to_notice().
--   §9 Reading: staff_notices(), parent_notices(), and sent_notices() for
--      the sender's own list with its counts. Everyone else reads nothing:
--      the sender reads their own notices and who they reached, and the
--      admin reads every notice of the school.
--
-- HINTS raised here: notice_not_staff, notice_key_taken, notice_title,
-- notice_body, notice_due, notice_lead_days, notice_reply_only_child,
-- notice_audience_unknown, notice_out_of_reach, notice_no_recipients,
-- notice_as_sent, notice_level_settled, notice_not_yours, notice_withdrawn,
-- notice_asks_no_reply, notice_reply_closed, notice_reply_length,
-- notice_already_replied.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables, a new column with a
-- default, new functions, and a new tick no screen acts on: the deployed app
-- asks can() only about codes it knows. One thing reads differently until the
-- new app is deployed, minutes later: that app's catalogue lacks the tick, so
-- its Kinds screen shows the Principal, Teacher and Office kinds as changed
-- from Rahat's default, and saving one of them is refused as an unknown tick.

set lock_timeout = '10s';

-- ─── §1 the tick "Send notices to parents" ──────────────────────────────────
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
    'notices.send',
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
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal). Only the Principal, Teacher and Office kinds change: each gains
-- notices.send. Callable by no one: it runs from the schools trigger.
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
           'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'notices.send', 'documents.capture', 'tasks.review'],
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

-- Every school's copy of the three kinds gains the tick, whatever else its
-- admin changed: a new ability goes where Rahat's defaults put it, and the
-- admin can take it off on the Kinds screen.
update public.staff_kinds k
   set codes = k.codes || array['notices.send']
 where k.built_in_key in ('principal', 'teacher', 'office')
   and not ('notices.send' = any(k.codes));

-- ─── §2 notices: one row per notice, kept as it was sent ─────────────────────

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The sender, and their name as the people reached saw it on the day.
  sender_staff_id uuid,
  sender_user_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  -- The form's own id for one press of Send: a second press finds this row.
  request_key uuid not null,
  -- Who it went to, and the words they saw for it ("Parents of 8-B").
  audience text not null,
  class_level_ids uuid[],
  section_id uuid,
  teaching_group_id uuid,
  student_id uuid,
  subject_id uuid,
  audience_label text not null,
  title text not null,
  body text not null default '',
  due_on date,
  lead_days smallint,
  sender_urgent boolean not null default false,
  asks_reply boolean not null default false,
  -- How urgent: decided once, when sent (decision 6a).
  level text not null,
  level_by text not null default 'sender',
  level_confidence real,
  level_model text,
  level_fell_back boolean not null default false,
  level_decided_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  sent_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  recipient_count integer not null,
  no_sign_in_count integer not null default 0,
  withdrawn_at timestamptz,
  unique (id, school_id),
  unique (school_id, request_key),
  foreign key (sender_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (sender_staff_id),
  foreign key (section_id, school_id)
    references public.sections (id, school_id) on delete set null (section_id),
  foreign key (teaching_group_id, school_id)
    references public.teaching_groups (id, school_id) on delete set null (teaching_group_id),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete set null (subject_id),
  constraint notices_audience_check check (
    audience in ('school', 'classes', 'section', 'group', 'child', 'staff', 'staff_classes', 'staff_subject')
  ),
  constraint notices_title_check check (char_length(title) between 1 and 120 and title = btrim(title)),
  constraint notices_body_check check (char_length(body) <= 5000),
  constraint notices_due_check check (due_on is null or due_on >= sent_on),
  constraint notices_lead_days_check check (
    lead_days is null or (due_on is not null and lead_days between 1 and 60)
  ),
  constraint notices_reply_only_child check (not asks_reply or audience = 'child'),
  constraint notices_level_check check (level in ('urgent', 'waiting', 'information')),
  constraint notices_level_by_check check (level_by in ('sender', 'jev')),
  constraint notices_reply_waits check (not (asks_reply and level = 'information')),
  constraint notices_confidence_check check (level_confidence is null or level_confidence between 0 and 1),
  constraint notices_counts_check check (recipient_count > 0 and no_sign_in_count between 0 and recipient_count)
);

comment on table public.notices is
  'One notice, kept as it was sent (docs/build-plan.md, decisions 6 and 6a): who sent it and their name that day, the audience and its words, the title and text, the deadline and "About how many days does this take?" (lead_days), the sender''s Urgent tick and "Ask for a reply", and how urgent it is (level), decided by the sender''s choices or by JEV (level_by). Written only by send_notice(); afterwards only withdrawn_at, and the level once by set_notice_level(), change.';

alter table public.notices enable row level security;
create index notices_school_sent_idx on public.notices (school_id, sent_at desc);
create index notices_sender_idx on public.notices (sender_user_id);
create index notices_sender_staff_idx on public.notices (sender_staff_id, school_id);
create index notices_section_idx on public.notices (section_id, school_id);
create index notices_group_idx on public.notices (teaching_group_id, school_id);
create index notices_student_idx on public.notices (student_id, school_id);
create index notices_subject_idx on public.notices (subject_id, school_id);

-- ─── §3 notice_recipients: who a notice reached ──────────────────────────────

create table public.notice_recipients (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- A child, for the child's parents (the family counts as one), or a
  -- member of staff.
  student_id uuid,
  staff_id uuid,
  -- When sent, someone could see it in Rahat: a parent with a confirmed
  -- sign-in (always true for a member of staff).
  on_rahat boolean not null,
  done_at timestamptz,
  done_by uuid references auth.users(id) on delete set null,
  reply_text text,
  replied_at timestamptz,
  replied_by uuid references auth.users(id) on delete set null,
  foreign key (notice_id, school_id) references public.notices (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  unique (notice_id, student_id),
  unique (notice_id, staff_id),
  constraint notice_recipients_one_check check (num_nonnulls(student_id, staff_id) = 1),
  constraint notice_recipients_reply_check check (
    (reply_text is null) = (replied_at is null)
    and (reply_text is null or (student_id is not null and char_length(reply_text) between 1 and 1000))
  ),
  constraint notice_recipients_done_check check ((done_at is null) = (done_by is null) or done_by is null)
);

comment on table public.notice_recipients is
  'Who a notice reached, fixed when it was sent: one row per child (for the child''s confirmed parents; the family counts as one) or per member of staff. done_at: Done or "I know", the first press counting for the family. reply_text: the family''s answer to "Ask for a reply", the first reply counting. No "read" state, by the owner''s decision.';

alter table public.notice_recipients enable row level security;
create index notice_recipients_notice_idx on public.notice_recipients (notice_id, school_id);
create index notice_recipients_student_idx on public.notice_recipients (student_id, school_id);
create index notice_recipients_staff_idx on public.notice_recipients (staff_id, school_id);
create index notice_recipients_school_idx on public.notice_recipients (school_id);

-- A notice and who it reached are kept as they were sent. Only the functions
-- below write them, and these guards keep even those to their own changes.
-- A reference may still be emptied, as a foreign key does when the row it
-- names is deleted.
create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
begin
  if (to_jsonb(new) - v_refs - v_level - 'withdrawn_at') is distinct from (to_jsonb(old) - v_refs - v_level - 'withdrawn_at')
     or exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
     ) then
    raise exception 'a notice is kept as it was sent (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'a withdrawn notice stays withdrawn (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if (to_jsonb(new) - v_refs - 'withdrawn_at') is distinct from (to_jsonb(old) - v_refs - 'withdrawn_at')
     and (old.level_by <> 'sender' or new.level_by <> 'jev') then
    raise exception 'a notice''s level is decided once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_level_settled';
  end if;
  return new;
end;
$$;
revoke execute on function public.notices_guard() from public, anon, authenticated, service_role;
create trigger notices_guard before update on public.notices
  for each row execute function public.notices_guard();

create or replace function public.notice_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_answer text[] := array['done_at', 'done_by', 'reply_text', 'replied_at', 'replied_by'];
begin
  if (to_jsonb(new) - v_answer) is distinct from (to_jsonb(old) - v_answer)
     or (old.done_at is not null and new.done_at is distinct from old.done_at)
     or (old.done_by is not null and new.done_by is not null and new.done_by is distinct from old.done_by)
     or (old.replied_at is not null
         and (new.reply_text, new.replied_at) is distinct from (old.reply_text, old.replied_at))
     or (old.replied_by is not null and new.replied_by is not null and new.replied_by is distinct from old.replied_by) then
    raise exception 'who a notice reached, and what they answered, stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_recipients_guard() from public, anon, authenticated, service_role;
create trigger notice_recipients_guard before update on public.notice_recipients
  for each row execute function public.notice_recipients_guard();

-- The notices the signed-in person sent, while they are still staff of the
-- school. A helper, so the recipients' rule does not read notices under
-- notices' own rule.
create or replace function public.notices_i_sent() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select n.id from public.notices n
  where n.sender_user_id = (select auth.uid())
    and public.is_school_staff(n.school_id);
$$;
revoke execute on function public.notices_i_sent() from public, anon;
grant execute on function public.notices_i_sent() to authenticated;
comment on function public.notices_i_sent() is
  'The notices the signed-in person sent, at schools where they are still staff today.';

-- Read: the sender (their own notices and who they reached), and the
-- school's admin (every notice). The people reached read through
-- staff_notices() and parent_notices() (§9). Nobody writes directly.
grant select on public.notices to authenticated;
grant select on public.notice_recipients to authenticated;

create policy notices_sender_or_admin_read on public.notices for select
  to authenticated
  using (
    (sender_user_id = (select auth.uid()) and public.is_school_staff(school_id))
    or school_id in (select public.schools_i_admin())
  );

create policy notice_recipients_sender_or_admin_read on public.notice_recipients for select
  to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
  );

-- ─── §4 the per-person Hide switch for "What's happening in school" ─────────

alter table public.person_state add column hides_school_news boolean not null default false;
comment on column public.person_state.hides_school_news is
  'The person hid "What''s happening in school" on their home page (on by default; the owner, 29 October 2026). Changed by the person, under person_state''s own rules.';

-- ─── §5 who the signed-in person may write to ────────────────────────────────

-- The current Sections whose parents the person may write to: those within
-- their reach for notices.send (sections_in_scope), except a Section they
-- only teach a group in. A subject teacher writes to the parents of the
-- groups they teach, not to everyone in those Sections (#326). Called only by
-- the functions below.
create or replace function public.notice_sections(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sec.id
  from public.sections sec
  join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
  where sec.school_id = s
    and sec.id in (select public.sections_in_scope('notices.send'))
    and (
      exists (select 1 from public.my_staffing() me where me.school_id = s and me.reach = 'school')
      or exists (
        select 1 from public.my_abilities('notices.send') a
        where a.school_id = s and a.given
          and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
      )
      or exists (
        select 1 from public.my_responsibilities() r
        where r.school_id = s
          and ((r.code = 'class_teacher' and r.section_id = sec.id)
               or (r.code = 'in_charge'
                   and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))))
      )
    );
$$;
revoke execute on function public.notice_sections(uuid) from public, anon, authenticated, service_role;

-- Whether the person writes to the whole school by their kind or an ability:
-- a kind that reaches every child, ticked, and not an in-charge of only some
-- Classes; or the ability given for the whole school. Taken away anywhere,
-- and the whole school is out of reach. Called only by the functions below.
create or replace function public.notice_whole_school(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.my_staffing() me where me.school_id = s)
     and not exists (select 1 from public.my_abilities('notices.send') a where a.school_id = s and not a.given)
     and (
       exists (select 1 from public.my_abilities('notices.send') a where a.school_id = s and a.given and a.scope = 'school')
       or exists (
         select 1 from public.my_staffing() me
         where me.school_id = s and me.reach = 'school' and 'notices.send' = any(me.codes)
           and not exists (
             select 1 from public.my_responsibilities() r
             where r.school_id = s and r.code = 'in_charge' and r.class_level_ids is not null
           )
       )
     );
$$;
revoke execute on function public.notice_whole_school(uuid) from public, anon, authenticated, service_role;

-- Whether the person leads all the school's staff (the 19 October lines):
-- the admin, or the Principal kind when not an in-charge of only some
-- Classes. Called only by the functions below.
create or replace function public.notice_leads_all_staff(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin(s)
      or (public.has_role(s, array['principal'])
          and not exists (
            select 1 from public.my_responsibilities() r
            where r.school_id = s and r.code = 'in_charge' and r.class_level_ids is not null
          ));
$$;
revoke execute on function public.notice_leads_all_staff(uuid) from public, anon, authenticated, service_role;

-- Every audience the signed-in person may write to in one school, with the
-- words the form shows, in the school's order. One child's parents are not
-- listed: the form finds a child, and send_notice() checks them.
--   school          the parents of the whole school
--   classes         the parents of one Class (several may be chosen)
--   section         the parents of one Section
--   group           the parents of one teaching group's children
--   staff           all staff
--   staff_classes   the teachers of one Class (several may be chosen)
--   staff_subject   the teachers of one subject
create or replace function public.notice_audiences(s uuid)
returns table (audience text, target_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  cur as (
    select sec.id, sec.class_level_id, sec.name, cl.name as class_name, cl.short_name, cl.sort_order
    from public.sections sec
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where sec.school_id = s
  ),
  mine as (select public.notice_sections(s) as id),
  -- A Class is offered to whoever reaches it as a Class (the whole school, an
  -- in-charge of it, an ability given for it) and every one of its Sections:
  -- a Class teacher of a Class's only Section is offered the Section alone.
  my_classes as (
    select cur.class_level_id, min(cur.class_name) as class_name, min(cur.sort_order) as sort_order
    from cur left join mine on mine.id = cur.id
    where public.notice_whole_school(s)
       or exists (
         select 1 from public.my_responsibilities() r
         where r.school_id = s and r.code = 'in_charge'
           and (r.class_level_ids is null or cur.class_level_id = any(r.class_level_ids))
       )
       or exists (
         select 1 from public.my_abilities('notices.send') a
         where a.school_id = s and a.given
           and (a.scope = 'school' or cur.class_level_id = any(a.class_level_ids))
       )
    group by cur.class_level_id
    having bool_and(mine.id is not null)
  ),
  groups as (
    select g.id, g.name, subj.name as subject_name,
           string_agg(public.section_label(cur.class_name, cur.short_name, cur.name), ', '
                      order by cur.sort_order, cur.name) as sections,
           min(cur.sort_order) as sort_order,
           bool_and(mine.id is not null) as all_mine
    from public.teaching_groups g
    join public.schools sch on sch.id = g.school_id and sch.current_session_id = g.session_id
    join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join cur on cur.id = gs.section_id
    left join mine on mine.id = gs.section_id
    cross join today
    where g.school_id = s and (g.closed_on is null or g.closed_on >= today.d)
    group by g.id, g.name, subj.name
  ),
  sends as (select public.has_ability(s, 'notices.send') as yes),
  leads as (select public.notice_leads_all_staff(s) as yes),
  in_charge as (
    select r.class_level_ids from public.my_responsibilities() r
    where r.school_id = s and r.code = 'in_charge'
  ),
  subject_lead as (
    select r.subject_id from public.my_responsibilities() r
    where r.school_id = s and r.code in ('head_of_department', 'subject_coordinator') and r.subject_id is not null
  )
  select 'school', null::uuid, 'Parents of the whole school', 0
   where public.notice_whole_school(s)
  union all
  select 'classes', c.class_level_id, c.class_name, c.sort_order from my_classes c
  union all
  select 'section', cur.id, public.section_label(cur.class_name, cur.short_name, cur.name), cur.sort_order
    from cur join mine on mine.id = cur.id
  union all
  select 'group', g.id, coalesce(g.name, g.subject_name || ', ' || g.sections), g.sort_order
    from groups g
   where g.all_mine
      or ((select yes from sends) and g.id in (select public.groups_i_teach()))
  union all
  select 'staff', null::uuid, 'All staff', 0 where (select yes from leads)
  union all
  select distinct on (cur.class_level_id) 'staff_classes', cur.class_level_id, cur.class_name, cur.sort_order
    from cur
   where (select yes from leads)
      or exists (
        select 1 from in_charge ic
        where ic.class_level_ids is null or cur.class_level_id = any(ic.class_level_ids)
      )
  union all
  select 'staff_subject', subj.id, subj.name, 0
    from public.subjects subj
   where subj.school_id = s and subj.archived_at is null
     and ((select yes from leads) or subj.id in (select subject_id from subject_lead))
  order by 1, 4, 3;
$$;
revoke execute on function public.notice_audiences(uuid) from public, anon;
grant execute on function public.notice_audiences(uuid) to authenticated;
comment on function public.notice_audiences(uuid) is
  'Every audience the signed-in person may write a notice to in a school, with its words and order: the parents of the whole school, a Class, a Section or a teaching group (by notices.send and its reach; a Section they only teach a group in is not theirs, #326), and the staff along the 19 October 2026 lines (all staff for the admin and the Principal kind; the teachers of a Class for them and for an in-charge of that Class; the teachers of a subject for them and for its head of department or coordinator). One child''s parents are checked by send_notice().';

-- The children whose parents the signed-in person may write to, found by
-- name or admission number for the form's "One child's parents": at most
-- twenty, by name, each with their Section today. Only a child within their
-- reach for notices.send (children_in_scope), the same check send_notice()
-- makes; two letters at least, so nobody lists the school by typing one.
create or replace function public.notice_children(p_school_id uuid, p_search text)
returns table (student_id uuid, full_name text, admission_no text, place text)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  q as (select btrim(coalesce(p_search, '')) as t),
  -- The search words taken literally: % and _ match only themselves.
  pattern as (
    select '%' || replace(replace(replace(q.t, '\', '\\'), '%', '\%'), '_', '\_') || '%' as p from q
  )
  select stu.id, stu.full_name, stu.admission_no,
         (select public.section_label(cl.name, cl.short_name, sec.name)
            from public.enrollments e
            join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
            join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
            join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
            cross join today
           where e.school_id = stu.school_id and e.student_id = stu.id
             and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
           limit 1)
  from public.students stu
  cross join q
  cross join pattern
  where stu.school_id = p_school_id and stu.archived_at is null
    and public.is_school_staff(p_school_id)
    and char_length(q.t) between 2 and 100
    and (stu.full_name ilike pattern.p or lower(stu.admission_no) = lower(q.t))
    and stu.id in (select public.children_in_scope('notices.send'))
  order by stu.full_name, stu.id
  limit 20;
$$;
revoke execute on function public.notice_children(uuid, text) from public, anon;
grant execute on function public.notice_children(uuid, text) to authenticated;
comment on function public.notice_children(uuid, text) is
  'Up to twenty children of a school whose parents the signed-in member of staff may write a notice to (children_in_scope for notices.send), found by name or admission number (two characters at least), with their Section today.';

-- ─── §6 who is in an audience today ("who is responsible") ──────────────────
-- Read at the moment of sending (communication plan, "Groups"). Children: not
-- archived, placed today in the current session, or an active member today of
-- the teaching group. Staff: with a sign-in, joined and not yet past their
-- last day. Called only by send_notice().

create or replace function public.audience_children(
  s uuid, p_audience text, p_targets uuid[]
) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  placed as (
    select e.student_id, e.section_id, sec.class_level_id
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
    cross join today
    where e.school_id = s
      and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  )
  select student_id from placed where p_audience = 'school'
  union
  select student_id from placed where p_audience = 'classes' and class_level_id = any(p_targets)
  union
  select student_id from placed where p_audience = 'section' and section_id = any(p_targets)
  union
  select se.student_id
    from public.subject_enrollments se
    join public.students stu on stu.id = se.student_id and stu.school_id = se.school_id and stu.archived_at is null
    cross join today
   where p_audience = 'group' and se.school_id = s and se.teaching_group_id = any(p_targets)
     and se.status = 'active'
     and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
  union
  select stu.id from public.students stu
   where p_audience = 'child' and stu.school_id = s and stu.id = any(p_targets) and stu.archived_at is null;
$$;
revoke execute on function public.audience_children(uuid, text, uuid[]) from public, anon, authenticated, service_role;

create or replace function public.audience_staff(
  s uuid, p_audience text, p_targets uuid[]
) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  present as (
    select st.id from public.staff st cross join today
    where st.school_id = s and st.user_id is not null
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  ),
  cur as (
    select sec.id, sec.class_level_id
    from public.sections sec
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    where sec.school_id = s
  ),
  -- Who teaches which Section, and what, today; and the Class teachers.
  teaching as (
    select ta.staff_id, g.subject_id, cur.class_level_id
    from public.teaching_assignments ta
    join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = ta.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join cur on cur.id = gs.section_id
    cross join today
    where ta.school_id = s
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
  ),
  class_teachers as (
    select ra.staff_id, cur.class_level_id
    from public.responsibility_assignments ra
    join cur on cur.id = ra.section_id
    cross join today
    where ra.school_id = s and ra.code = 'class_teacher'
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
  )
  select p.id from present p where p_audience = 'staff'
  union
  select p.id from present p
   where p_audience = 'staff_classes'
     and (p.id in (select staff_id from teaching where class_level_id = any(p_targets))
          or p.id in (select staff_id from class_teachers where class_level_id = any(p_targets)))
  union
  select p.id from present p
   where p_audience = 'staff_subject'
     and p.id in (select staff_id from teaching where subject_id = any(p_targets));
$$;
revoke execute on function public.audience_staff(uuid, text, uuid[]) from public, anon, authenticated, service_role;

-- The words the people reached see for an audience ("Parents of 8-B"), once
-- it is checked to be one the signed-in person may write to: a known
-- audience, the right number of targets, and each target within their reach
-- (notice_audiences(), or children_in_scope() for one child). Called only by
-- send_notice() and notice_reach().
create or replace function public.notice_audience_label(s uuid, p_audience text, p_targets uuid[])
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_targets uuid[] := coalesce(p_targets, '{}');
  v_names text;
begin
  if p_audience is null or p_audience not in ('school', 'classes', 'section', 'group', 'child', 'staff', 'staff_classes', 'staff_subject') then
    raise exception 'no such audience' using errcode = 'check_violation', hint = 'notice_audience_unknown';
  end if;

  if p_audience = 'child' then
    select stu.full_name into v_names from public.students stu
     where stu.school_id = s and stu.id = v_targets[1] and stu.archived_at is null;
    if cardinality(v_targets) <> 1 or v_names is null
       or not (v_targets[1] in (select public.children_in_scope('notices.send'))) then
      raise exception 'that child is not within your reach' using errcode = 'insufficient_privilege', hint = 'notice_out_of_reach';
    end if;
    return v_names || '''s parents';
  end if;

  if (p_audience in ('school', 'staff') and cardinality(v_targets) <> 0)
     or (p_audience in ('section', 'group', 'staff_subject') and cardinality(v_targets) <> 1)
     or (p_audience in ('classes', 'staff_classes') and cardinality(v_targets) = 0)
     or (p_audience in ('school', 'staff')
         and not exists (select 1 from public.notice_audiences(s) a where a.audience = p_audience))
     or exists (
       select 1 from unnest(v_targets) t(id)
       where not exists (
         select 1 from public.notice_audiences(s) a where a.audience = p_audience and a.target_id = t.id
       )
     ) then
    raise exception 'that audience is not within your reach' using errcode = 'insufficient_privilege', hint = 'notice_out_of_reach';
  end if;
  select string_agg(a.label, ', ' order by a.sort_order, a.label) into v_names
    from public.notice_audiences(s) a
   where a.audience = p_audience and (a.target_id = any(v_targets) or a.target_id is null);
  return case p_audience
    when 'school' then v_names
    when 'staff' then v_names
    when 'staff_classes' then 'Teachers of ' || v_names
    when 'staff_subject' then v_names || ' teachers'
    else 'Parents of ' || v_names
  end;
end;
$$;
revoke execute on function public.notice_audience_label(uuid, text, uuid[]) from public, anon, authenticated, service_role;

-- Who a notice to an audience reaches today: one row per child (with
-- whether a parent of theirs is on Rahat: a confirmed link with a sign-in)
-- or per member of staff. The sender is never their own recipient. Called
-- only by send_notice() and notice_reach().
create or replace function public.notice_people(s uuid, p_audience text, p_targets uuid[], p_sender uuid)
returns table (student_id uuid, staff_id uuid, on_rahat boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, null::uuid,
         exists (
           select 1 from public.student_guardians sg
           join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
           where sg.school_id = s and sg.student_id = c.id
             and g.user_id is not null
             and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
             and not (sg.denied_at is not null and sg.denied_by = g.user_id)
         )
    from public.audience_children(s, p_audience, coalesce(p_targets, '{}')) as c(id)
   where p_audience in ('school', 'classes', 'section', 'group', 'child')
  union all
  select null::uuid, p.id, true
    from public.audience_staff(s, p_audience, coalesce(p_targets, '{}')) as p(id)
   where p_audience in ('staff', 'staff_classes', 'staff_subject')
     and p.id is distinct from p_sender;
$$;
revoke execute on function public.notice_people(uuid, text, uuid[], uuid) from public, anon, authenticated, service_role;

-- How many a notice would reach today, for the form to say before Send
-- ("Reaches 34 families today. 2 have no parent on Rahat yet."). The same
-- checks as sending: the school's staff today, and an audience within reach.
create or replace function public.notice_reach(p_school_id uuid, p_audience text, p_targets uuid[])
returns table (recipient_count integer, no_sign_in_count integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff_id uuid;
begin
  select st.id into v_staff_id from public.staff st
   where st.school_id = p_school_id and st.user_id = (select auth.uid())
     and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
   limit 1;
  if v_staff_id is null or not public.is_school_staff(p_school_id) then
    raise exception 'only the school''s staff send notices'
      using errcode = 'insufficient_privilege', hint = 'notice_not_staff';
  end if;
  perform public.notice_audience_label(p_school_id, p_audience, p_targets);
  return query
    select count(*)::integer,
           (count(*) filter (where np.student_id is not null and not np.on_rahat))::integer
      from public.notice_people(p_school_id, p_audience, p_targets, v_staff_id) np;
end;
$$;
revoke execute on function public.notice_reach(uuid, text, uuid[]) from public, anon;
grant execute on function public.notice_reach(uuid, text, uuid[]) to authenticated;
comment on function public.notice_reach(uuid, text, uuid[]) is
  'How many people a notice to this audience would reach today, and how many of those children have no parent on Rahat yet, for the signed-in member of staff, with the same checks as send_notice(). Nothing is sent.';

-- ─── §7 send_notice() ────────────────────────────────────────────────────────

create or replace function public.send_notice(
  p_school_id uuid,
  p_request_key uuid,
  p_audience text,
  p_targets uuid[],
  p_title text,
  p_body text default '',
  p_due_on date default null,
  p_lead_days integer default null,
  p_urgent boolean default false,
  p_asks_reply boolean default false
) returns table (notice_id uuid, recipient_count integer, no_sign_in_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_staff public.staff%rowtype;
  v_existing public.notices%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_targets uuid[] := coalesce(p_targets, '{}');
  v_urgent boolean := coalesce(p_urgent, false);
  v_asks boolean := coalesce(p_asks_reply, false);
  v_label text;
  v_children uuid[];
  v_off_rahat uuid[];
  v_people uuid[];
  v_count integer;
  v_no_sign_in integer := 0;
  v_id uuid := gen_random_uuid();
begin
  -- The sender: a member of staff of this school today.
  select st.* into v_staff from public.staff st
   where st.school_id = p_school_id and st.user_id = (select auth.uid())
     and (st.left_on is null or st.left_on >= v_today)
   limit 1;
  if not found or not public.is_school_staff(p_school_id) then
    raise exception 'only the school''s staff send notices'
      using errcode = 'insufficient_privilege', hint = 'notice_not_staff';
  end if;

  -- A second press of the same Send finds the notice the first one made.
  if p_request_key is null then
    raise exception 'a notice needs the form''s key' using errcode = 'check_violation', hint = 'notice_key_taken';
  end if;
  select n.* into v_existing from public.notices n
   where n.school_id = p_school_id and n.request_key = p_request_key;
  if found then
    if v_existing.sender_user_id is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another notice' using errcode = 'check_violation', hint = 'notice_key_taken';
    end if;
    return query select v_existing.id, v_existing.recipient_count, v_existing.no_sign_in_count;
    return;
  end if;

  -- The words and the dates.
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a notice needs a title of up to 120 characters' using errcode = 'check_violation', hint = 'notice_title';
  end if;
  if char_length(v_body) > 5000 then
    raise exception 'a notice holds up to 5000 characters' using errcode = 'check_violation', hint = 'notice_body';
  end if;
  if p_due_on is not null and p_due_on < v_today then
    raise exception 'a deadline cannot be before today' using errcode = 'check_violation', hint = 'notice_due';
  end if;
  if p_lead_days is not null and (p_due_on is null or p_lead_days not between 1 and 60) then
    raise exception 'how many days it takes goes with a deadline, from 1 to 60'
      using errcode = 'check_violation', hint = 'notice_lead_days';
  end if;
  if v_asks and p_audience is distinct from 'child' then
    raise exception 'only a notice to one child''s parents asks for a reply'
      using errcode = 'check_violation', hint = 'notice_reply_only_child';
  end if;

  -- Within the sender's reach, and the words the people reached see for it.
  v_label := public.notice_audience_label(p_school_id, p_audience, v_targets);

  -- Who it reaches, read now and fixed from here on.
  select coalesce(array_agg(np.student_id) filter (where np.student_id is not null), '{}'),
         coalesce(array_agg(np.student_id) filter (where np.student_id is not null and not np.on_rahat), '{}'),
         coalesce(array_agg(np.staff_id) filter (where np.staff_id is not null), '{}')
    into v_children, v_off_rahat, v_people
    from public.notice_people(p_school_id, p_audience, v_targets, v_staff.id) np;
  v_count := cardinality(v_children) + cardinality(v_people);
  v_no_sign_in := cardinality(v_off_rahat);
  if v_count = 0 then
    raise exception 'nobody is in that audience today' using errcode = 'check_violation', hint = 'notice_no_recipients';
  end if;

  insert into public.notices (
    id, school_id, sender_staff_id, sender_user_id, sender_name, request_key,
    audience, class_level_ids, section_id, teaching_group_id, student_id, subject_id, audience_label,
    title, body, due_on, lead_days, sender_urgent, asks_reply,
    level, sent_on, recipient_count, no_sign_in_count
  ) values (
    v_id, p_school_id, v_staff.id, (select auth.uid()), coalesce(nullif(btrim(v_staff.full_name), ''), 'A member of staff'),
    p_request_key, p_audience,
    case when p_audience in ('classes', 'staff_classes') then v_targets end,
    case when p_audience = 'section' then v_targets[1] end,
    case when p_audience = 'group' then v_targets[1] end,
    case when p_audience = 'child' then v_targets[1] end,
    case when p_audience = 'staff_subject' then v_targets[1] end,
    v_label, v_title, v_body, p_due_on, p_lead_days, v_urgent, v_asks,
    -- The sender's own choices until JEV decides (lib/notices/level.ts,
    -- levelFromSender): Urgent; a deadline or a reply asked for; information.
    case when v_urgent then 'urgent' when p_due_on is not null or v_asks then 'waiting' else 'information' end,
    v_today, v_count, v_no_sign_in
  );

  insert into public.notice_recipients (notice_id, school_id, student_id, on_rahat)
  select v_id, p_school_id, c.id, not (c.id = any(v_off_rahat)) from unnest(v_children) c(id);
  insert into public.notice_recipients (notice_id, school_id, staff_id, on_rahat)
  select v_id, p_school_id, p.id, true from unnest(v_people) p(id);

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_staff.id, 'notice', v_id, 'notice.sent',
          jsonb_build_object('audience', p_audience, 'recipients', v_count, 'no_sign_in', v_no_sign_in));

  return query select v_id, v_count, v_no_sign_in;
end;
$$;
revoke execute on function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean) from public, anon;
grant execute on function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean) to authenticated;
comment on function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean) is
  'Sends a notice as the signed-in member of staff: checks the audience is within their reach (notice_audiences, or children_in_scope for one child), reads who is in it today (audience_children, audience_staff; the sender is never their own recipient), sets how urgent it is by the sender''s own choices, and records it. The same request key sends once. Returns the notice, how many it reached, and how many of those children have no parent on Rahat yet.';

-- ─── §8 after sending ────────────────────────────────────────────────────────

-- JEV's decision, recorded by Rahat's server once, within ten minutes of the
-- notice being sent and while the sender's choices still stand.
create or replace function public.set_notice_level(
  p_notice_id uuid, p_level text, p_confidence real, p_model text, p_fell_back boolean
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.notices n
     set level = p_level,
         level_by = 'jev',
         level_confidence = p_confidence,
         level_model = p_model,
         level_fell_back = coalesce(p_fell_back, false),
         level_decided_at = now()
   where n.id = p_notice_id
     and n.level_by = 'sender'
     and n.withdrawn_at is null
     and n.sent_at > now() - interval '10 minutes';
  if not found then
    raise exception 'that notice''s level is already settled' using errcode = 'check_violation', hint = 'notice_level_settled';
  end if;
end;
$$;
revoke execute on function public.set_notice_level(uuid, text, real, text, boolean) from public, anon, authenticated;
grant execute on function public.set_notice_level(uuid, text, real, text, boolean) to service_role;
comment on function public.set_notice_level(uuid, text, real, text, boolean) is
  'Records JEV''s level for a notice, once, within ten minutes of sending. Rahat''s server only (service_role): no member of staff can set a level beyond their own Urgent tick.';

-- The sender takes a notice back. It leaves every list; anyone who opens it
-- sees that it was withdrawn, and no longer its text.
create or replace function public.withdraw_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and n.sender_user_id = (select auth.uid())
     and public.is_school_staff(n.school_id);
  if not found then
    raise exception 'only its sender withdraws a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is already withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  update public.notices set withdrawn_at = now() where id = p_notice_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', p_notice_id, 'notice.withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_notice(uuid) from public, anon;
grant execute on function public.withdraw_notice(uuid) to authenticated;
comment on function public.withdraw_notice(uuid) is
  'The sender, still staff of the school, withdraws their notice, once.';

-- Done, or "I know": a member of staff for themselves; a parent for one of
-- their children, or for every one of their children the notice reached. The
-- first press counts for the family. Returns how many rows it marked.
create or replace function public.mark_notice_done(p_notice_id uuid, p_student_id uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_marked integer;
begin
  update public.notice_recipients r
     set done_at = now(), done_by = (select auth.uid())
    from public.notices n
   where n.id = r.notice_id and n.school_id = r.school_id
     and n.id = p_notice_id and n.withdrawn_at is null
     and r.done_at is null
     and (
       (r.staff_id is not null and r.staff_id = public.my_staff_id(n.school_id)
        and public.is_school_staff(n.school_id))
       or (r.student_id is not null
           and (p_student_id is null or r.student_id = p_student_id)
           and public.is_guardian_of(r.school_id, r.student_id))
     );
  get diagnostics v_marked = row_count;
  return v_marked;
end;
$$;
revoke execute on function public.mark_notice_done(uuid, uuid) from public, anon;
grant execute on function public.mark_notice_done(uuid, uuid) to authenticated;
comment on function public.mark_notice_done(uuid, uuid) is
  'Done or "I know" on a notice that reached the signed-in person: their own staff row, or their confirmed children''s rows (one child, or all of them). Already done, withdrawn, or not theirs: nothing changes, and it returns 0.';

-- A parent answers "Ask for a reply". The first reply counts for the family,
-- and it also marks the notice done.
create or replace function public.reply_to_notice(p_notice_id uuid, p_student_id uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_text text := btrim(coalesce(p_text, ''));
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id
     and exists (
       select 1 from public.notice_recipients r
       where r.notice_id = n.id and r.school_id = n.school_id and r.student_id = p_student_id
     )
     and public.is_guardian_of(n.school_id, p_student_id);
  if not found then
    raise exception 'that notice did not reach you about that child' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if not v_notice.asks_reply then
    raise exception 'that notice asks for no reply' using errcode = 'check_violation', hint = 'notice_asks_no_reply';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice was withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if v_today > greatest(v_notice.sent_on + 7, coalesce(v_notice.due_on, v_notice.sent_on)) then
    raise exception 'replies to that notice have closed' using errcode = 'check_violation', hint = 'notice_reply_closed';
  end if;
  if char_length(v_text) not between 1 and 1000 then
    raise exception 'a reply holds 1 to 1000 characters' using errcode = 'check_violation', hint = 'notice_reply_length';
  end if;
  update public.notice_recipients r
     set reply_text = v_text, replied_at = now(), replied_by = (select auth.uid()),
         done_at = coalesce(r.done_at, now()), done_by = coalesce(r.done_by, (select auth.uid()))
   where r.notice_id = p_notice_id and r.student_id = p_student_id and r.reply_text is null;
  if not found then
    raise exception 'your family has already replied' using errcode = 'check_violation', hint = 'notice_already_replied';
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, null, 'notice', p_notice_id, 'notice.replied',
          jsonb_build_object('student_id', p_student_id));
end;
$$;
revoke execute on function public.reply_to_notice(uuid, uuid, text) from public, anon;
grant execute on function public.reply_to_notice(uuid, uuid, text) to authenticated;
comment on function public.reply_to_notice(uuid, uuid, text) is
  'A confirmed parent answers a notice that asked their child''s family for a reply: not withdrawn, before replies close (seven days after sending, or the deadline if later), the first reply counting for the family.';

-- ─── §9 reading ──────────────────────────────────────────────────────────────

-- A member of staff's notices in one school: those that reached them, and
-- every notice to the parents of the whole school ("What's happening in
-- school"). The last year's; a withdrawn notice keeps its title and loses
-- its text.
create or replace function public.staff_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, sender_name text, sent_by_me boolean,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  withdrawn_at timestamptz, for_me boolean, done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with me as (select public.my_staff_id(s) as id where public.is_school_staff(s))
  select n.id, n.audience, n.audience_label, n.sender_name, n.sender_user_id = (select auth.uid()),
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level, n.withdrawn_at,
         r.id is not null, r.done_at
  from me
  join public.notices n on n.school_id = s
  left join public.notice_recipients r
    on r.notice_id = n.id and r.school_id = n.school_id and r.staff_id = me.id
  where n.sent_at > now() - interval '365 days'
    and (r.id is not null or n.audience = 'school')
  order by n.sent_at desc;
$$;
revoke execute on function public.staff_notices(uuid) from public, anon;
grant execute on function public.staff_notices(uuid) to authenticated;
comment on function public.staff_notices(uuid) is
  'The signed-in member of staff''s notices in a school, from the last year: those that reached them (for_me), and every notice to the parents of the whole school, for "What''s happening in school". A withdrawn notice has no text.';

-- A parent's notices: those that reached any of their confirmed children,
-- one row per child, from the last year. A withdrawn notice keeps its title
-- and loses its text.
create or replace function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id and stu.archived_at is null
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  )
  select n.id, n.school_id, r.student_id, n.audience_label, n.sender_name,
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level,
         n.asks_reply,
         case when n.asks_reply then greatest(n.sent_on + 7, coalesce(n.due_on, n.sent_on)) end,
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, with the family''s Done and reply, and when replies close. Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

-- The notices the signed-in person sent in one school, from the last year,
-- with how each is going: how many it reached, how many of those children
-- have no parent on Rahat, how many are done and how many families replied.
-- Never who has read it: Rahat keeps no read state. Only while the sender is
-- still on the school's staff, as the table's own rule.
create or replace function public.sent_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, title text, sent_at timestamptz,
  due_on date, level text, asks_reply boolean, withdrawn_at timestamptz,
  recipient_count integer, no_sign_in_count integer, done_count integer, reply_count integer
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.audience, n.audience_label, n.title, n.sent_at,
         n.due_on, n.level, n.asks_reply, n.withdrawn_at,
         n.recipient_count, n.no_sign_in_count,
         (select count(*) from public.notice_recipients r
           where r.notice_id = n.id and r.school_id = n.school_id and r.done_at is not null)::integer,
         (select count(*) from public.notice_recipients r
           where r.notice_id = n.id and r.school_id = n.school_id and r.reply_text is not null)::integer
  from public.notices n
  where n.school_id = s and n.sender_user_id = (select auth.uid())
    and public.is_school_staff(s)
    and n.sent_at > now() - interval '365 days'
  order by n.sent_at desc;
$$;
revoke execute on function public.sent_notices(uuid) from public, anon;
grant execute on function public.sent_notices(uuid) to authenticated;
comment on function public.sent_notices(uuid) is
  'The notices the signed-in member of staff sent in a school, from the last year, with how many each reached, how many of those have no parent on Rahat, and how many are done and replied. No read state.';

reset lock_timeout;
