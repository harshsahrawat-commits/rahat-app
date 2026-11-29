-- The board's circulars: where Rahat keeps each new CBSE circular, its
-- reading in two plain lines, the watcher's daily check, and the tick
-- "Receive the board's circulars" (the owner, 31 October 2026; the board
-- circulars plan in the documents' core brief, "Later idea"; part of the
-- principal's round he agreed on 27 November 2026; docs/board-circulars.md).
--
-- WHY THIS EXISTS. CBSE posts "Scheme of Studies for Class IX 2026-27" on
-- 29 October. Today Mrs Kapoor, the principal, hears of it when a colleague
-- forwards a PDF on WhatsApp, or not at all. With Rahat, the next morning she,
-- the vice principal and the admin see it in For your information: "CBSE,
-- 29 October: Scheme of Studies for Class IX 2026-27", two plain lines on what
-- it says and which Classes it touches, and Rahat's own copy of the circular,
-- with CBSE named as its source. One that asks schools to act by a date goes
-- to Waiting for you with that date. Rahat held nothing of the board's.
--
-- WHAT IT DOES.
--   §1 The tick "Receive the board's circulars" (circulars.receive): known to
--      the database, listed by my_codes(), held by the Principal kind in
--      Rahat's defaults and in every school's copy (the vice principal and
--      the in-charges sit on that kind), and by the admin (admin_holds()).
--      Given to one person or taken from one for the whole school only.
--   §2 school_board(), the board a school follows from the words its admin
--      typed on Settings ("CBSE", "Central Board of Secondary Education"), as
--      isCbse() in lib/attendance-rules/setup.ts reads them; and
--      boards_i_follow(), the boards whose circulars the signed-in person
--      receives today.
--   §3 board_circulars (one row per circular, kept once for every school),
--      board_circular_readings (Rahat's reading of one: its two lines and its
--      judgments; a new reading is a new row) and board_checks (one row per
--      check of the board's page, the watcher's heartbeat). All three are
--      write-once, written only by Rahat's clock with the secret key.
--   §4 The private Storage bucket board-circulars, where Rahat keeps its own
--      copy of each circular's PDF. CBSE's Website Policy lets anyone
--      reproduce its material with the source credited, and asks permission
--      before linking to its site, so Rahat shows its copy, not a link.
--
-- WHO SEES WHAT. A circular, its readings and the checks are read by whoever
-- receives that board's circulars in a school that follows the board, today,
-- and by nobody else: not a parent, not a teacher on the Teacher kind, not a
-- school whose board is not CBSE. The bucket has no policy at all: nobody
-- signed in reads it directly; the server hands out a short link after the
-- person's own rights have read the circular, as the admission documents do.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Three new tables and a bucket that app
-- never reads; new functions it never calls; permission_code_is_known(),
-- my_codes() and admin_holds() knowing one more code. The Principal kind
-- gaining that code would stop that app's Kinds screen saving the Principal
-- kind (its catalogue lacks the code), but production holds no school, so no
-- kind, until the owner sets up the first one (CLAUDE.md, "Working with the
-- owner"), and the app of this pull request, which knows the code, is
-- deployed minutes after the push. The one new check on an existing table,
-- staff_abilities_circulars_whole_school, can refuse no row there: until now
-- staff_abilities_code_known refused circulars.receive. Nothing existing is
-- taken away.
--
-- REVERSE: supabase/reverse/20261128120000_board_circulars.sql.

set lock_timeout = '10s';

-- ─── §1 the tick "Receive the board's circulars" ────────────────────────────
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
    'reports.issue', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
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
    'reports.issue', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

-- admin_holds() of 20261125010000 with the new code: the admin holds every
-- code a kind can carry.
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry. pupils.admit (#1025); a child''s record, the register and marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal). Only the Principal kind changes: it gains circulars.receive, and
-- its words say so. Callable by no one: it runs from the schools trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; receives the board''s circulars; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
           'health.manage', 'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
           'circulars.receive'],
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

-- Every school's Principal kind gains the tick, whatever else its admin
-- changed, as 20261128000000 gave it the register and marks; the admin can
-- take it off on the Kinds screen.
update public.staff_kinds k
   set codes = k.codes || array['circulars.receive']
 where k.built_in_key = 'principal'
   and not ('circulars.receive' = any(k.codes));

-- Its words, only where they are still Rahat's own.
update public.staff_kinds k
   set description = 'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; receives the board''s circulars; an in-charge for their Classes only.'
 where k.built_in_key = 'principal'
   and k.description = 'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; an in-charge for their Classes only.';

-- A circular is the school's, not a Section's: given to one person or taken
-- from one for the whole school only, as salaries are (Permission.wholeSchool
-- in lib/permissions/catalogue.ts), because boards_i_follow() reads a given
-- ability as the whole school's.
alter table public.staff_abilities
  add constraint staff_abilities_circulars_whole_school check (code <> 'circulars.receive' or scope = 'school');

-- ─── §2 which board a school follows, and whose circulars a person gets ────

-- The board a school follows, from the words its admin typed on Settings:
-- 'cbse' for "CBSE" or "Central Board of Secondary Education" in any case,
-- the same reading as isCbse() in lib/attendance-rules/setup.ts; null for any
-- other board or none. One board today; a second one is a new branch here.
create or replace function public.school_board(p_board text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_board ~* '(\mcbse\M|central board of secondary education)' then 'cbse'
  end;
$$;
revoke execute on function public.school_board(text) from public, anon, authenticated, service_role;
comment on function public.school_board(text) is
  'The board a school follows, read from schools.board as its admin typed it: ''cbse'' for CBSE, null otherwise (20261128120000; isCbse() in lib/attendance-rules/setup.ts reads the same words).';

-- The boards whose circulars the signed-in person receives today: those of
-- the schools where they hold "Receive the board's circulars", by their kind,
-- an ability or as the admin, and not taken away (has_ability()), from their
-- joining day (as schools_i_pay() reads it), in a school whose board Rahat
-- watches. A helper, so a table's rule asks once per request.
create or replace function public.boards_i_follow() returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct public.school_board(sc.board)
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  join public.schools sc on sc.id = me.school_id
  where (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and public.school_board(sc.board) is not null
    and public.has_ability(me.school_id, 'circulars.receive');
$$;
revoke execute on function public.boards_i_follow() from public, anon;
grant execute on function public.boards_i_follow() to authenticated;
comment on function public.boards_i_follow() is
  'The boards (''cbse'') whose circulars the signed-in person receives today: in a school that follows that board, holding "Receive the board''s circulars" (circulars.receive) by their kind, an ability or as the admin (20261128120000).';

-- ─── §3 the circulars, their readings and the checks ────────────────────────

-- One circular of one board, kept once for every school. Written once, by
-- Rahat's clock, when the watcher first finds it on the board's page: the
-- link it is known by (the page has no other key), its title and date as the
-- page gives them, and where Rahat keeps its own copy. A link that is not a
-- PDF (a portal, another site) is kept with no copy: its title and date only.
create table public.board_circulars (
  id uuid primary key default gen_random_uuid(),
  board text not null check (board in ('cbse')),
  source_url text not null check (char_length(source_url) between 10 and 2000 and source_url ~ '^https?://[^\s]+$'),
  title text not null check (char_length(title) between 1 and 500 and title = btrim(title)),
  -- The date the page gives beside the title; a few entries carry none.
  published_on date,
  found_at timestamptz not null default now(),
  -- Rahat's copy in the board-circulars bucket, at cbse/<id>.pdf; all three
  -- or none.
  file_path text check (file_path is null or file_path ~ '^[a-z]+/[0-9a-f-]{36}\.pdf$'),
  file_sha256 text check (file_sha256 is null or file_sha256 ~ '^[0-9a-f]{64}$'),
  file_bytes integer check (file_bytes is null or file_bytes > 0),
  constraint board_circulars_file_whole check ((file_path is null) = (file_sha256 is null) and (file_path is null) = (file_bytes is null)),
  constraint board_circulars_one_per_link unique (board, source_url)
);
alter table public.board_circulars enable row level security;
create index board_circulars_board_newest on public.board_circulars (board, found_at desc);
comment on table public.board_circulars is
  'One circular of a board (CBSE), kept once for every school, as the watcher found it on the board''s page: its link, title, date and Rahat''s own copy of the PDF (20261128120000; docs/board-circulars.md). Write-once. Read by whoever receives that board''s circulars (boards_i_follow()); written only by Rahat''s clock with the secret key.';

create policy "board_circulars read by their receivers" on public.board_circulars
  for select to authenticated
  using (board in (select public.boards_i_follow()));

revoke all on public.board_circulars from anon, authenticated, service_role;
grant select on public.board_circulars to authenticated;
grant select, insert on public.board_circulars to service_role;

-- Rahat's reading of one circular: two plain lines on what it says, and the
-- judgments code turns into who is asked to do what. A new reading (a better
-- reader, a correction) is a new row; the newest is the one shown. The date to
-- act by is read from the circular's words in code, never worked out by a
-- model.
create table public.board_circular_readings (
  id uuid primary key default gen_random_uuid(),
  circular_id uuid not null references public.board_circulars (id),
  read_at timestamptz not null default now(),
  -- The two lines: what the circular says, and what it asks of a school.
  summary text not null check (char_length(summary) between 1 and 600 and summary = btrim(summary)),
  -- Whether schools must act by a date the circular gives, must act with no
  -- date given, or are only told. A circular whose date code could not read
  -- is kept as no_date, so a by_date reading always carries its date.
  action text not null check (action in ('by_date', 'no_date', 'info')),
  act_by date,
  -- The stages of school it touches (Foundational: Balvatika to Class 2;
  -- Preparatory: 3 to 5; Middle: 6 to 8; Secondary: 9 and 10; Senior
  -- Secondary: 11 and 12), or every Class.
  stages text[] not null default '{}'
    check (stages <@ array['foundational', 'preparatory', 'middle', 'secondary', 'senior_secondary']::text[]),
  every_class boolean not null,
  -- About assessment or report cards: "This may change your report card layout".
  about_assessment boolean not null,
  -- The model that wrote the lines, as lib/ai-models.ts names it, and the
  -- judgments' own answers with their probabilities, kept for the record.
  model text not null check (char_length(model) between 1 and 100),
  judgments jsonb not null default '{}'::jsonb check (jsonb_typeof(judgments) = 'object'),
  constraint board_circular_readings_date_only_when_dated check ((act_by is not null) = (action = 'by_date')),
  constraint board_circular_readings_every_class_or_stages check (not (every_class and stages <> '{}'))
);
alter table public.board_circular_readings enable row level security;
create index board_circular_readings_newest on public.board_circular_readings (circular_id, read_at desc);
comment on table public.board_circular_readings is
  'Rahat''s reading of one board circular: two plain lines, whether schools must act and by when, the stages it touches, and whether it is about assessment (20261128120000; docs/board-circulars.md). Write-once; a new reading is a new row and the newest is shown. Read as its circular is; written only by Rahat''s clock with the secret key.';

create policy "board_circular_readings read as their circular" on public.board_circular_readings
  for select to authenticated
  using (exists (
    select 1 from public.board_circulars c
    where c.id = board_circular_readings.circular_id and c.board in (select public.boards_i_follow())
  ));

revoke all on public.board_circular_readings from anon, authenticated, service_role;
grant select on public.board_circular_readings to authenticated;
grant select, insert on public.board_circular_readings to service_role;

-- One check of a board's page by the watcher: whether it was read, and how
-- many circulars were new. The newest row tells a receiver "Rahat couldn't
-- check CBSE today" when it failed, and the Rahat team that the watcher runs.
-- The reason is short and plain, never a page's body or a key.
create table public.board_checks (
  id uuid primary key default gen_random_uuid(),
  board text not null check (board in ('cbse')),
  checked_at timestamptz not null default now(),
  outcome text not null check (outcome in ('changed', 'unchanged', 'failed')),
  new_circulars integer not null default 0 check (new_circulars >= 0),
  -- The page's ETag, sent back as If-None-Match the next day.
  etag text check (etag is null or char_length(etag) between 1 and 200),
  reason text check (reason is null or char_length(reason) between 1 and 300),
  constraint board_checks_reason_when_failed check ((outcome = 'failed') = (reason is not null))
);
alter table public.board_checks enable row level security;
create index board_checks_board_newest on public.board_checks (board, checked_at desc);
comment on table public.board_checks is
  'One daily check of a board''s page by Rahat''s watcher: read or failed, and how many circulars were new (20261128120000; docs/board-circulars.md). Append-only. Read by whoever receives that board''s circulars; written only by Rahat''s clock with the secret key.';

create policy "board_checks read by the board's receivers" on public.board_checks
  for select to authenticated
  using (board in (select public.boards_i_follow()));

revoke all on public.board_checks from anon, authenticated, service_role;
grant select on public.board_checks to authenticated;
grant select, insert on public.board_checks to service_role;

-- ─── §4 Rahat's copies of the circulars ─────────────────────────────────────
-- Private, PDFs only, 20 MB a file. No policy on storage.objects: only the
-- server, with the secret key, writes a copy or makes a short link to one.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('board-circulars', 'board-circulars', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

reset lock_timeout;
