-- A family confirms each child's details again every session, and before a
-- trip or competition when the school asks; the office asks a family to
-- check one detail it thinks is wrong, and sees who has not confirmed (lane
-- A of the must-haves, P5; audit F-009 a and F-005 a, Harsh, 5 December
-- 2026; the families plan, reading 4).
--
-- WHY THIS EXISTS. Harsh decided that a family's confirmation of a child's
-- details clears at the start of each session, and also before a trip or
-- competition if the school asks (F-009 a), and that the office can ask the
-- family to check a detail it thinks is wrong (F-005 a). Today a family
-- confirms a child once, as theirs, when it first signs in, and nothing asks
-- it to look at the details again.
--
-- On 1 April 2027, when the school's 2027-28 session is the current one,
-- Aarav's details read "Unconfirmed" and "Check Aarav's details" waits for
-- his mother, Sunita Mehta. She confirms on 2 April and his record says
-- "Confirmed by Sunita Mehta (mother), 2 April 2027". Mrs Gupta (office;
-- holds pupils.admit) sees which families have not confirmed. Before the
-- Jaipur trip she asks 4-A's families to confirm again ("Trip to Jaipur on
-- 10 Jan"), and she taps "Ask the family to check" on Kabir's address; his
-- mother corrects it, and the request is answered by the change itself.
--
-- WHAT IT DOES.
--   §1 Three append-only tables nobody signed in reads or writes directly:
--      family_confirmations (a parent confirmed a child's details, who of
--      the family and when), family_confirm_asks (the school asked a child's
--      family to confirm again, with an optional reason) and
--      family_detail_checks (the school asked the family to check one
--      detail, with an optional note).
--   §2 family_confirm_state(): from when a child's details need a new
--      confirmation (the start of the school's current session once it has
--      begun, or the school's latest ask for that child, whichever is
--      later) and the family's confirmation since. A check is answered once
--      the family confirms the child's details with the check on their page,
--      or changes that detail when the child has only one of it. Both count
--      only while the sign-in that gave them is still the child's confirmed
--      parent.
--   §3 family_confirm_details(): the family confirms, naming which parent
--      is confirming, as family_change_detail() names who changes.
--   §4 ask_families_to_confirm() and ask_family_to_check(): for whoever the
--      access rule reaches with pupils.admit (the office; the admin), for
--      children still at the school. Reading 4: an unconfirmed child blocks
--      nothing.
--   §5 child_details_confirmation() and child_detail_checks(): one child's
--      state and his open checks, to whoever reads his record (the admin,
--      pupils.details, pupils.family or pupils.admit reach) and to his
--      confirmed parent, a check of the parents' own details only to those
--      who read the parents' or ask them; families_not_confirmed(): by
--      Section, the children in the caller's pupils.admit reach and those
--      still waiting for their family.
--
-- Backward compatible: new tables and new functions only. Its reverse,
-- supabase/reverse/20261222185000_families_confirm_each_session.sql, drops
-- them.

set lock_timeout = '10s';

-- ─── §1 the records ──────────────────────────────────────────────────────────
create table public.family_confirmations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- Who of the family confirmed, as they picked themselves, kept as written
  -- then so the line still reads right if the record changes later.
  confirmed_by_guardian_id uuid,
  confirmed_by_name text not null,
  confirmed_by_relation text,
  confirmed_by_user uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz not null default clock_timestamp(),
  -- The school's latest ask or check that was on the page they confirmed
  -- from; empty when there was none. What the school asked after the page was
  -- opened is not answered by it.
  asks_seen_until timestamptz,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (confirmed_by_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (confirmed_by_guardian_id)
);
comment on table public.family_confirmations is
  'A child''s family confirmed his details: who of the family (their own pick) and when (audit F-009 a). Append-only; written by family_confirm_details(), read through child_details_confirmation() and families_not_confirmed(); 20261222185000.';
create index family_confirmations_student_idx on public.family_confirmations (student_id, confirmed_at desc);
create index family_confirmations_school_idx on public.family_confirmations (school_id);
alter table public.family_confirmations enable row level security;

create table public.family_confirm_asks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  reason text check (reason is null or (reason = btrim(reason) and reason <> '' and char_length(reason) <= 120)),
  asked_by uuid references auth.users(id) on delete set null,
  asked_by_name text not null,
  asked_at timestamptz not null default clock_timestamp(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
comment on table public.family_confirm_asks is
  'The school asked a child''s family to confirm his details again, as before a trip or competition (audit F-009 a), with the reason it gave. Append-only; written by ask_families_to_confirm(); 20261222185000.';
create index family_confirm_asks_student_idx on public.family_confirm_asks (student_id, asked_at desc);
create index family_confirm_asks_school_idx on public.family_confirm_asks (school_id);
alter table public.family_confirm_asks enable row level security;

create table public.family_detail_checks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The family's details the office reads and may doubt, named as
  -- family_detail_changes names them; the family's health is the medical
  -- room's to ask about, not the office's.
  field text not null check (field in (
    'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
    'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
    'emergency_contact'
  )),
  note text check (note is null or (note = btrim(note) and note <> '' and char_length(note) <= 200)),
  asked_by uuid references auth.users(id) on delete set null,
  asked_by_name text not null,
  asked_at timestamptz not null default clock_timestamp(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
comment on table public.family_detail_checks is
  'The school asked a child''s family to check one of his details it thinks is wrong (audit F-005 a), with an optional note. Append-only; answered as family_detail_check_open() says; written by ask_family_to_check(), read through child_detail_checks() and families_not_confirmed(); 20261222185000.';
create index family_detail_checks_student_idx on public.family_detail_checks (student_id, asked_at desc);
create index family_detail_checks_school_idx on public.family_detail_checks (school_id);
alter table public.family_detail_checks enable row level security;
-- No grant to anyone signed in on any of the three: the functions below are
-- their only way in.

-- ─── §2 when a confirmation is due ───────────────────────────────────────────
-- The first moment, in India, of the school's current session. One the admin
-- sets up and switches to in March clears nothing before its first day: until
-- 1 April the session before it still counts (F-009 a: "at the start of each
-- session"). '-infinity' for a school with no session begun.
create or replace function public.family_session_since(p_school uuid)
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(max(a.starts_on)::timestamp at time zone 'Asia/Kolkata', '-infinity'::timestamptz)
  from public.schools sc
  join public.academic_sessions cur on cur.id = sc.current_session_id and cur.school_id = sc.id
  join public.academic_sessions a on a.school_id = sc.id
    and a.starts_on <= cur.starts_on
    and a.starts_on <= (now() at time zone 'Asia/Kolkata')::date
  where sc.id = p_school;
$$;
revoke execute on function public.family_session_since(uuid) from public, anon, authenticated, service_role;
comment on function public.family_session_since(uuid) is
  'The first moment, in India, of a school''s current session, or of the one before it while the current one has not begun; -infinity when none has (audit F-009 a). For this migration''s functions only; 20261222185000.';

-- Whether what a sign-in confirmed or changed for a child still counts: it is
-- still his confirmed parent's. A sign-in the office linked by mistake, moved
-- or took away leaves his details waiting for his own family, as its contact
-- email goes with it (20261222175000). The rule is is_guardian_of()'s, less
-- the window after a child leaves, so what a parent may confirm always counts:
-- a "not mine" left on the link by an earlier sign-in is not theirs.
create or replace function public.family_word_counts(p_student uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and g.user_id = p_user
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;
revoke execute on function public.family_word_counts(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_word_counts(uuid, uuid) is
  'Whether a sign-in is still a child''s confirmed parent, so that its confirmation of his details, or its change that answered a check, still counts. For this migration''s functions only; 20261222185000.';

-- When the school last asked a child's family anything, to confirm or to
-- check; empty when it never did. No page can have shown a later ask.
create or replace function public.family_last_asked(p_student uuid)
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(
    (select max(k.asked_at) from public.family_confirm_asks k where k.student_id = p_student),
    (select max(k.asked_at) from public.family_detail_checks k where k.student_id = p_student)
  );
$$;
revoke execute on function public.family_last_asked(uuid) from public, anon, authenticated, service_role;
comment on function public.family_last_asked(uuid) is
  'When the school last asked a child''s family to confirm his details or to check one; null when it never did. For this migration''s functions only; 20261222185000.';

-- One child's confirmation, with no question of who asks: from when it is
-- due (the current session's start or the school's latest ask, whichever is
-- later), the reason when an ask made it due, and the family's latest
-- confirmation since. Its callers decide who reads it.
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
  'One child''s confirmation: from when it is due, the school''s reason when an ask made it due, and the family''s confirmation since, if any. Asks nothing of the caller, so for this migration''s functions only; 20261222185000.';

-- Whether a check the school asked is still open. A confirmation of the
-- child's details given with the check on the page answers it, and so does a change of that detail
-- when the child has only one of it. A parent's detail and an emergency
-- contact have two holders and the check does not say which, so the mother
-- changing her own phone does not answer a check of the father's: only a
-- confirmation does.
create or replace function public.family_detail_check_open(p_student uuid, p_field text, p_asked_at timestamptz)
returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
      select 1 from public.family_detail_changes f
      where f.student_id = p_student and f.field = p_field and f.changed_at > p_asked_at
        and f.guardian_id is null and f.position is null
        and public.family_word_counts(p_student, f.changed_by_user)
    )
    and not exists (
      select 1 from public.family_confirmations c
      where c.student_id = p_student and c.asks_seen_until >= p_asked_at
        and public.family_word_counts(p_student, c.confirmed_by_user)
    );
$$;
revoke execute on function public.family_detail_check_open(uuid, text, timestamptz) from public, anon, authenticated, service_role;
comment on function public.family_detail_check_open(uuid, text, timestamptz) is
  'Whether a check the school asked of a child''s family is still open: no confirmation given with it on the page and, for a detail the child has only one of, no change of it since (audit F-005 a). For this migration''s functions only; 20261222185000.';

-- ─── §3 the family confirms ──────────────────────────────────────────────────
-- p_asks_seen: the latest of what the page they confirm from shows, its
-- needed_since (child_details_confirmation()) and the asked_at of each open
-- check (child_detail_checks()). An ask made since then stays open, so a tap on an
-- old page never answers a request its parent has not read.
create or replace function public.family_confirm_details(p_student uuid, p_who uuid, p_asks_seen timestamptz default null)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_who_name text;
  v_who_relation text;
  v_asked timestamptz := public.family_last_asked(p_student);
  v_at timestamptz;
begin
  -- His confirmed parent, the child not archived and still at the school.
  v_school := public.family_may_change(p_student);
  if v_school is null then
    raise exception 'only the child''s family confirms his details, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;

  -- Who of the family is confirming: one of the child's parents the
  -- sign-in speaks for, as family_change_detail() checks.
  select g.full_name, sg.relation into v_who_name, v_who_relation
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student and sg.school_id = v_school
    and sg.guardian_id = p_who and sg.denied_at is null
    and public.family_speaks_for(p_student, p_who);
  if v_who_name is null then
    raise exception 'say which of the child''s parents is confirming'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;

  insert into public.family_confirmations
    (school_id, student_id, confirmed_by_guardian_id, confirmed_by_name, confirmed_by_relation, confirmed_by_user, asks_seen_until)
  values (v_school, p_student, p_who, v_who_name, v_who_relation, (select auth.uid()),
          -- Never later than what the school has asked, whatever is sent, and
          -- nothing when it never asked: least() passes over an empty value.
          case when p_asks_seen is not null and v_asked is not null then least(p_asks_seen, v_asked) end)
  returning confirmed_at into v_at;
  return v_at;
end;
$$;
revoke execute on function public.family_confirm_details(uuid, uuid, timestamptz) from public, anon, service_role;
grant execute on function public.family_confirm_details(uuid, uuid, timestamptz) to authenticated;
comment on function public.family_confirm_details(uuid, uuid, timestamptz) is
  'The family confirms a child''s details as they stand, naming which of his parents is confirming (audit F-009 a). Only his confirmed parent while he is at the school; answers what the school had asked up to p_asks_seen, the latest ask or check on the page they confirm from; 20261222185000.';

-- ─── §4 the school asks ──────────────────────────────────────────────────────
-- The name the school's line is signed with: the asker's own name at the
-- child's school.
create or replace function public.family_ask_name(p_school uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(st.full_name), '') from public.staff st
     where st.user_id = (select auth.uid()) and st.school_id = p_school
     limit 1),
    'The school'
  );
$$;
revoke execute on function public.family_ask_name(uuid) from public, anon, authenticated, service_role;
comment on function public.family_ask_name(uuid) is
  'The name of the member of staff signed in at a school, for the asks of this migration; 20261222185000.';

create or replace function public.ask_families_to_confirm(p_students uuid[], p_reason text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_count integer;
begin
  if p_students is null or cardinality(p_students) = 0 then
    return 0;
  end if;
  if cardinality(p_students) > 20000 then
    raise exception 'at most 20000 children at once'
      using errcode = 'invalid_parameter_value', hint = 'students';
  end if;
  if v_reason is not null and char_length(v_reason) > 120 then
    raise exception 'a reason is at most 120 letters'
      using errcode = 'invalid_parameter_value', hint = 'reason';
  end if;
  -- Every child must be within the caller's pupils.admit reach, on the
  -- school's roll and still at the school; otherwise nothing is asked.
  if exists (
    select 1 from unnest(p_students) as x(id)
    where x.id is null
       or x.id not in (select public.children_in_scope('pupils.admit'))
       or not exists (
         select 1 from public.students s
         where s.id = x.id and s.archived_at is null
           and public.child_still_at_school(s.school_id, s.id)
       )
  ) then
    raise exception 'only the office asks a child''s family, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;

  insert into public.family_confirm_asks (school_id, student_id, reason, asked_by, asked_by_name)
  select s.school_id, s.id, v_reason, (select auth.uid()), public.family_ask_name(s.school_id)
  from public.students s
  where s.id in (select distinct unnest(p_students));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.ask_families_to_confirm(uuid[], text) from public, anon, service_role;
grant execute on function public.ask_families_to_confirm(uuid[], text) to authenticated;
comment on function public.ask_families_to_confirm(uuid[], text) is
  'The office asks the families of chosen children (a Section, a Class, the school, or a few) to confirm their details again, with an optional reason such as a trip (audit F-009 a; reading 4). Only for children in the caller''s pupils.admit reach still at the school; all or nothing; blocks nothing; 20261222185000.';

create or replace function public.ask_family_to_check(p_student uuid, p_field text, p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  select s.school_id into v_school
  from public.students s
  where s.id = p_student and s.archived_at is null
    and p_student in (select public.children_in_scope('pupils.admit'))
    and public.child_still_at_school(s.school_id, s.id);
  if v_school is null then
    raise exception 'only the office asks a child''s family, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;
  if p_field is null or p_field not in (
    'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
    'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
    'emergency_contact'
  ) then
    raise exception 'say which detail the family should check'
      using errcode = 'invalid_parameter_value', hint = 'field';
  end if;
  if v_note is not null and char_length(v_note) > 200 then
    raise exception 'a note is at most 200 letters'
      using errcode = 'invalid_parameter_value', hint = 'note';
  end if;

  insert into public.family_detail_checks (school_id, student_id, field, note, asked_by, asked_by_name)
  values (v_school, p_student, p_field, v_note, (select auth.uid()), public.family_ask_name(v_school))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.ask_family_to_check(uuid, text, text) from public, anon, service_role;
grant execute on function public.ask_family_to_check(uuid, text, text) to authenticated;
comment on function public.ask_family_to_check(uuid, text, text) is
  'The office asks a child''s family to check one detail it thinks is wrong, with an optional note (audit F-005 a). Only for a child in the caller''s pupils.admit reach still at the school; 20261222185000.';

-- ─── §5 the reads ────────────────────────────────────────────────────────────
-- Who reads one child's confirmation and checks: whoever reads his record
-- (the admin of his school, pupils.details, pupils.family or pupils.admit
-- reach) and his confirmed parent.
create or replace function public.family_confirm_reader(p_student uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.students s
    where s.id = p_student
      and (
        s.school_id in (select public.schools_i_admin())
        or s.id in (select public.children_in_scope('pupils.details'))
        or s.id in (select public.children_in_scope('pupils.family'))
        or s.id in (select public.children_in_scope('pupils.admit'))
        or public.is_guardian_of(s.school_id, s.id)
      )
  );
$$;
revoke execute on function public.family_confirm_reader(uuid) from public, anon, authenticated, service_role;
comment on function public.family_confirm_reader(uuid) is
  'Whether the signed-in person reads a child''s confirmation and checks: the admin, pupils.details, pupils.family or pupils.admit reach, or his confirmed parent; 20261222185000.';

create or replace function public.child_details_confirmation(p_student uuid)
returns table (
  needed_since timestamptz,
  reason text,
  confirmed_at timestamptz,
  confirmed_by_name text,
  confirmed_by_relation text
)
language sql stable security definer set search_path = '' as $$
  select c.needed_since, c.reason, c.confirmed_at, c.confirmed_by_name, c.confirmed_by_relation
  from public.family_confirm_state(p_student) c
  where public.family_confirm_reader(p_student);
$$;
revoke execute on function public.child_details_confirmation(uuid) from public, anon;
grant execute on function public.child_details_confirmation(uuid) to authenticated;
comment on function public.child_details_confirmation(uuid) is
  'One child''s confirmation: from when it is due (null for a school with no session), the reason the school gave when an ask made it due, the family''s confirmation since, if any (null: Unconfirmed). To whoever reads his record and his confirmed parent; no row for anyone else (audit F-009 a); 20261222185000.';

create or replace function public.child_detail_checks(p_student uuid)
returns table (
  id uuid,
  field text,
  note text,
  asked_by_name text,
  asked_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select k.id, k.field, k.note, k.asked_by_name, k.asked_at
  from public.family_detail_checks k
  where k.student_id = p_student
    and public.family_detail_check_open(k.student_id, k.field, k.asked_at)
    and public.family_confirm_reader(p_student)
    -- The parents' own details and the child's other contacts, as
    -- child_detail_changes() keeps them, and to whoever asks families.
    and (
      k.field in ('full_name', 'date_of_birth', 'aadhaar', 'address')
      or k.school_id in (select public.schools_i_admin())
      or p_student in (select public.children_in_scope('pupils.family'))
      or p_student in (select public.children_in_scope('pupils.admit'))
      or public.is_guardian_of(k.school_id, p_student)
    )
  order by k.asked_at desc;
$$;
revoke execute on function public.child_detail_checks(uuid) from public, anon;
grant execute on function public.child_detail_checks(uuid) to authenticated;
comment on function public.child_detail_checks(uuid) is
  'The checks the school asked of a child''s family still open (family_detail_check_open()), newest first, to whoever reads his record and his confirmed parent; a check of a parent''s detail or an emergency contact not to someone who reads only the child''s own details (audit F-005 a); 20261222185000.';

create or replace function public.families_not_confirmed(p_school uuid)
returns table (
  section_id uuid,
  children uuid[],
  not_confirmed uuid[]
)
language sql stable security definer set search_path = '' as $$
  -- One row a Section, never one a child: an answer is cut at 1,000 rows on
  -- its way to the page, and a child cut off would read as confirmed. The
  -- caller's reach is asked once for the whole school, not once a child.
  with kids as materialized (
    select s.id, s.school_id
    from public.students s
    where s.school_id = p_school and s.archived_at is null
      and s.id in (select public.children_in_scope('pupils.admit'))
      and public.child_still_at_school(s.school_id, s.id)
  )
  select place.section_id,
         array_agg(kids.id order by kids.id),
         -- Before the first session begins nothing is due, unless the school asked.
         coalesce(array_agg(kids.id order by kids.id) filter (where c.needed_since is not null and c.confirmed_at is null), '{}')
  from kids
  cross join lateral public.family_confirm_state(kids.id) c
  left join lateral (
    -- Today's place in the current session, as the Students page counts it.
    select e.section_id
    from public.enrollments e
    join public.schools sc on sc.id = e.school_id and sc.current_session_id = e.session_id
    where e.student_id = kids.id and e.school_id = kids.school_id
      and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
      and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    order by e.valid_from desc
    limit 1
  ) place on true
  group by place.section_id;
$$;
revoke execute on function public.families_not_confirmed(uuid) from public, anon;
grant execute on function public.families_not_confirmed(uuid) to authenticated;
comment on function public.families_not_confirmed(uuid) is
  'Who has not confirmed, for the office: by today''s Section (null: in none yet), the children in the caller''s pupils.admit reach still at the school, and those among them whose family has not confirmed their details since it was due (audit F-009 a); 20261222185000.';
