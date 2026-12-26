-- Each parent's answer on whether the school may keep their child's record in
-- Rahat (Harsh, 22 December 2026, option A; the Digital Personal Data
-- Protection Act 2023 and its Rules of 2025, whose consent rules start on 13
-- May 2027).
--
-- WHY THIS EXISTS. Harsh decided that the first time any parent signs in to
-- Rahat they see one short page saying what Rahat keeps about their child,
-- why, and who can see it; they press Agree, and Rahat records their name and
-- the date. The Act puts the proof on the school (section 6(10)): who agreed,
-- when, and to exactly which words; and a parent must be able to say no, and
-- to take a yes back as easily as they gave it (section 6(4)). Nothing in
-- Rahat asks or records this today; public.consents (20260629130000) has no
-- writer and holds neither the words nor the parent.
--
-- On Friday 14 May 2027 Sunita Mehta (mother of Kabir, 4-A, and Riya, 2-B)
-- signs in for the first time, reads the page once for both and presses
-- Agree: both records say "Agreed by Sunita Mehta (mother), 14 May 2027",
-- with the version and the language she read. Vikram Mehta (father), on his
-- own sign-in, is asked on his own first day. On 3 June Sunita takes her yes
-- back: both lines stay, and the newer one counts.
--
-- WHAT IT DOES. Each part that may still change is in one place, so changing
-- it redoes nothing else:
--   §1 family_consent_words: the page's exact words, one row for each
--      version, language and revision, never changed once in. A new version
--      (what is kept, why or who sees it changed) asks every parent again; a
--      new language or a corrected wording (a revision) asks nobody again.
--      Each is one more row, in use from its starts_on. This migration puts
--      no words in: until a row starts, nobody is asked anything.
--   §2 family_consent_contacts: the member of staff who answers families'
--      questions about their data (section 6(3)), chosen by the admin. Once
--      that person has left, or before anyone is chosen, the page names the
--      school's admin and no phone or email.
--   §3 family_consent_answers: every answer, yes or no, with the parent's
--      name and relation, the words and what was filled into them, and when.
--      Append-only.
--   §4 Who a parent's answer is for, which words are in force, and which
--      answers stand: those no later one, from the same sign-in or the same
--      parent, has replaced.
--   §5 The parent's side: consent_words(), parent_consents() and
--      answer_consent().
--   §6 The school's side: child_consents() for one child,
--      families_consent() for the office's list, and
--      set_family_consent_contact().
--
-- WHAT IT DOES NOT DO. No other page or function reads an answer yet: what a
-- "Don't agree" closes is its own migration, and so is the signed paper form
-- of a parent who never signs in.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: new tables and new functions only, and
-- nothing in force until words are put in. Its reverse,
-- supabase/reverse/20261225030000_each_parents_answer_on_consent.sql, drops
-- them.

set lock_timeout = '10s';

-- ─── §1 the page's words ─────────────────────────────────────────────────────
create table public.family_consent_words (
  -- What is kept, why, or who sees it: a change of any of these is a new
  -- version, and every parent is asked again.
  version integer not null check (version > 0),
  -- 'en', 'hi', or another of the 22 languages of the Constitution's Eighth
  -- Schedule, which a parent may ask for (section 6(3)).
  language text not null check (language ~ '^[a-z]{2,3}$'),
  -- The same meaning in better words: nobody is asked again.
  revision integer not null check (revision > 0),
  -- The first day, in India, this row is shown.
  starts_on date not null,
  -- The page's text by its parts; {school}, {child} and the like are filled
  -- in when it is shown.
  words jsonb not null check (jsonb_typeof(words) = 'object' and words <> '{}'::jsonb),
  created_at timestamptz not null default now(),
  primary key (version, language, revision)
);
comment on table public.family_consent_words is
  'The exact words of the page that asks a parent whether the school may keep their child''s record in Rahat: a row for each version (a new one asks every parent again), language and revision (neither asks anyone again), in use from starts_on. Put in by a migration, never changed after; read through consent_words(); 20261225030000.';
alter table public.family_consent_words enable row level security;

-- ─── §2 whom a family asks ───────────────────────────────────────────────────
create table public.family_consent_contacts (
  school_id uuid primary key references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- For families, so given here and never taken from the person's own record.
  phone text check (phone = btrim(phone) and phone ~ '^[0-9+][0-9 -]{5,19}$'),
  email text check (email = btrim(email) and char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  set_by_staff_id uuid,
  set_at timestamptz not null default now(),
  constraint family_consent_contacts_reach_check check (phone is not null or email is not null),
  foreign key (staff_id, school_id) references public.staff(id, school_id) on delete cascade,
  foreign key (set_by_staff_id, school_id) references public.staff(id, school_id) on delete set null (set_by_staff_id)
);
comment on table public.family_consent_contacts is
  'The member of staff who answers families'' questions about their data, with the phone or email families use, chosen by the school''s admin (set_family_consent_contact()). Read by the school''s staff, and by families through parent_consents(); once the person has left, families see the admin''s name instead; 20261225030000.';
create index family_consent_contacts_staff_idx on public.family_consent_contacts (staff_id, school_id);
alter table public.family_consent_contacts enable row level security;
grant select on public.family_consent_contacts to authenticated;
create policy family_consent_contacts_read on public.family_consent_contacts
  for select to authenticated
  using (public.is_school_staff(school_id));

-- ─── §3 the answers ──────────────────────────────────────────────────────────
create table public.family_consent_answers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- Who of the family answered, as they picked themselves, kept as written
  -- then so the line still reads right if the record changes later.
  guardian_id uuid,
  parent_name text not null,
  relation text,
  user_id uuid references auth.users(id) on delete set null,
  agreed boolean not null,
  -- "I am 18 or older", ticked on the page. A yes needs it (section 9).
  said_adult boolean not null,
  version integer not null,
  language text not null,
  revision integer not null,
  -- What was filled into the words, as the page showed it: the school's, the
  -- child's, the contact's and the parent's names, and who the parent is to
  -- the child. The page sends it back, and a press on names that have changed
  -- since is refused (answer_consent()).
  shown jsonb not null,
  answered_at timestamptz not null default clock_timestamp(),
  constraint family_consent_answers_adult_check check (said_adult or not agreed),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (guardian_id, school_id) references public.guardians(id, school_id) on delete set null (guardian_id),
  foreign key (version, language, revision) references public.family_consent_words(version, language, revision)
);
comment on table public.family_consent_answers is
  'Each answer a parent gave on whether the school may keep their child''s record in Rahat: yes or no, their name and relation, the version, language and revision of the words, what was filled into them, and when (the Act''s section 6(10) puts the proof on the school). Append-only: a changed mind is a new row, and a replaced one never counts again (family_consent_standing()). Written only by answer_consent(); read through parent_consents(), child_consents() and families_consent(); 20261225030000.';
create index family_consent_answers_student_idx on public.family_consent_answers (student_id, answered_at desc);
create index family_consent_answers_school_idx on public.family_consent_answers (school_id);
create index family_consent_answers_user_idx on public.family_consent_answers (user_id);
create index family_consent_answers_guardian_idx on public.family_consent_answers (guardian_id, school_id);
create index family_consent_answers_words_idx on public.family_consent_answers (version, language, revision);
alter table public.family_consent_answers enable row level security;
-- No grant to anyone signed in on the words or the answers: the functions
-- below are their only way in.

-- Neither the words nor an answer is ever changed or deleted, whoever asks:
-- only an account or a parent's record going away empties its own column.
create or replace function public.family_consent_kept() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'family_consent_answers' then
    if (to_jsonb(new) - array['user_id', 'guardian_id']) = (to_jsonb(old) - array['user_id', 'guardian_id'])
       and (new.user_id is null or new.user_id is not distinct from old.user_id)
       and (new.guardian_id is null or new.guardian_id is not distinct from old.guardian_id) then
      return new;
    end if;
  end if;
  raise exception 'the words of the consent page and the parents'' answers are kept as they were written'
    using errcode = 'insufficient_privilege', hint = 'consent_kept';
end;
$$;
revoke execute on function public.family_consent_kept() from public, anon, authenticated, service_role;
create trigger family_consent_words_kept before update or delete on public.family_consent_words
  for each row execute function public.family_consent_kept();
create trigger family_consent_answers_kept before update or delete on public.family_consent_answers
  for each row execute function public.family_consent_kept();

-- ─── §4 which words, whose child, which answer stands ────────────────────────
-- The version every parent is asked about today, in India: the newest that has
-- started. Empty until one has, and then nobody is asked anything.
create or replace function public.family_consent_version() returns integer
language sql stable security definer set search_path = '' as $$
  select max(w.version) from public.family_consent_words w
  where w.starts_on <= (now() at time zone 'Asia/Kolkata')::date;
$$;
revoke execute on function public.family_consent_version() from public, anon, authenticated, service_role;
comment on function public.family_consent_version() is
  'The version of the consent page in force today in India: the newest that has started; null when none has, and then nobody is asked. For the consent functions only; 20261225030000.';

-- The school of a child the signed-in person answers for: they are his
-- confirmed parent, he is not archived, and his family still reads him. It
-- never asks is_guardian_of(), so a "Don't agree" that closes the family's
-- pages never closes the way to change that answer.
create or replace function public.family_consent_school(p_student uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.school_id
  from public.students s
  where s.id = p_student and s.archived_at is null
    and public.family_word_counts(s.id, (select auth.uid()))
    and public.family_window_open(s.school_id, s.id);
$$;
revoke execute on function public.family_consent_school(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_school(uuid) is
  'The school of a child the signed-in person gives the consent answer for: his confirmed parent, the child not archived and still read by his family (family_window_open()); null otherwise. Never asks is_guardian_of(), so closing the family''s pages never closes the way back. For the consent functions only; 20261225030000.';

-- Whom a school's families ask about their data, as the page shows it: the
-- person the admin chose while they work there, otherwise the school's admin by
-- name alone, since nobody chose to give families that phone or email.
create or replace function public.family_consent_contact(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('name', st.full_name, 'phone', c.phone, 'email', c.email)
     from public.family_consent_contacts c
     join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
     where c.school_id = p_school and nullif(btrim(st.full_name), '') is not null
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)),
    (select jsonb_build_object('name', st.full_name, 'phone', null, 'email', null)
     from public.staff st
     where st.school_id = p_school and st.role = 'admin' and nullif(btrim(st.full_name), '') is not null
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
     order by st.created_at, st.id
     limit 1)
  );
$$;
revoke execute on function public.family_consent_contact(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_contact(uuid) is
  'Whom a school''s families ask about their data: the member of staff the admin chose, with the phone or email given for families, while they work there; otherwise the school''s admin, by name alone; null when the school has neither. For the consent functions only; 20261225030000.';

-- Whether a sign-in answers in the name of a parent on a child's record: that
-- parent's own sign-in, or the family's one sign-in for a parent who has none.
-- Not family_speaks_for() (20261222110000), which any "not mine" on the link
-- closes: one left by an earlier sign-in is not theirs (family_word_counts()),
-- and a parent whose email the office had corrected would be asked and never
-- able to answer. Their own "not mine" is refused before this is asked.
create or replace function public.family_consent_speaks_for(p_student uuid, p_guardian uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and sg.guardian_id = p_guardian
      and (g.user_id is null or g.user_id = p_user)
  );
$$;
revoke execute on function public.family_consent_speaks_for(uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_speaks_for(uuid, uuid, uuid) is
  'Whether a sign-in gives the consent answer in the name of a parent on the child''s record: the parent''s own sign-in, or the family''s for a parent with none. Never whether the sign-in is the child''s confirmed parent: ask family_consent_school() or family_word_counts() for that. For the consent functions only; 20261225030000.';

-- The answers that stand for a child: at most one for each sign-in that is
-- still a confirmed parent of theirs.
-- An answer is replaced by a later one from the same sign-in, whoever gave
-- it: a father and a mother who share one sign-in give one answer, the later
-- one. It is also replaced by a later one from the same parent on any other
-- sign-in: Vikram agreed on Sunita's, was given a sign-in of his own and
-- pressed Don't agree there; when the office gives the sign-in back to
-- Sunita, his old yes is not his last word, so she is asked again.
-- An answer counts only while its sign-in speaks for the parent who gave it.
-- Once Vikram has a sign-in of his own, the yes he gave on Sunita's stops
-- counting: each is asked for themselves. What replaced an answer need not
-- count itself, so a replaced answer never comes back: when Vikram's no
-- replaced Sunita's yes and then stops counting, she is asked again.
create or replace function public.family_consent_standing(p_student uuid)
returns table (
  answer_id uuid,
  user_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  version integer,
  answered_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.user_id, a.parent_name, a.relation, a.agreed, a.version, a.answered_at
  from public.family_consent_answers a
  where a.student_id = p_student
    and not exists (
      select 1
      from public.family_consent_answers later
      where later.student_id = a.student_id
        and (later.user_id = a.user_id or later.guardian_id = a.guardian_id)
        and (later.answered_at, later.id) > (a.answered_at, a.id)
    )
    and public.family_word_counts(p_student, a.user_id)
    and public.family_consent_speaks_for(p_student, a.guardian_id, a.user_id);
$$;
revoke execute on function public.family_consent_standing(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_standing(uuid) is
  'The answers that stand for a child, at most one for each sign-in still their confirmed parent: neither that sign-in nor the parent who gave it has a later one, and it still speaks for that parent. A replaced answer never comes back. Asks nothing of the caller, so for the consent functions only; 20261225030000.';

-- ─── §5 the parent's side ────────────────────────────────────────────────────
create or replace function public.consent_words()
returns table (version integer, language text, revision integer, words jsonb)
language sql stable security definer set search_path = '' as $$
  select distinct on (w.language) w.version, w.language, w.revision, w.words
  from public.family_consent_words w
  where w.version = public.family_consent_version()
    and w.starts_on <= (now() at time zone 'Asia/Kolkata')::date
  order by w.language, w.revision desc;
$$;
revoke execute on function public.consent_words() from public, anon, service_role;
grant execute on function public.consent_words() to authenticated;
comment on function public.consent_words() is
  'The consent page''s words in force today: of the version in force, the newest started revision in each language it is in; no row until one has started; 20261225030000.';

create or replace function public.parent_consents()
returns table (
  school_id uuid,
  school_name text,
  student_id uuid,
  student_name text,
  people jsonb,
  contact jsonb,
  needs_answer boolean,
  agreed boolean,
  answered_at timestamptz,
  answered_by_name text,
  answered_by_relation text
)
language sql stable security definer set search_path = '' as $$
  with force as (select public.family_consent_version() as version)
  select s.school_id, sc.name, s.id, s.full_name,
         -- Who may be answering: the child's parents this sign-in speaks for.
         (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.full_name, 'relation', sg.relation)
                                    order by (g.user_id is null), sg.created_at, g.id), '[]'::jsonb)
          from public.student_guardians sg
          join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
          where sg.student_id = s.id and sg.school_id = s.school_id
            and public.family_consent_speaks_for(s.id, g.id, (select auth.uid()))),
         public.family_consent_contact(s.school_id),
         mine.version is distinct from force.version,
         mine.agreed, mine.answered_at, mine.parent_name, mine.relation
  from force
  join (
    select distinct sg.student_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
  ) linked on force.version is not null
  join public.students s on s.id = linked.student_id
  join public.schools sc on sc.id = s.school_id
  left join lateral (
    select st.* from public.family_consent_standing(s.id) st where st.user_id = (select auth.uid())
  ) mine on true
  where public.family_consent_school(s.id) is not null
  order by sc.name, s.school_id, s.full_name, s.id;
$$;
revoke execute on function public.parent_consents() from public, anon, service_role;
grant execute on function public.parent_consents() to authenticated;
comment on function public.parent_consents() is
  'For the signed-in parent, each confirmed child their family still reads: whether they have still to answer the consent page in force, their answer that stands, the parents they may be answering as, and whom the school''s families ask. No row while no words are in force. A child whose family pages a "Don''t agree" closed is still here; 20261225030000.';

-- One press answers for every child on the page: all of one school, and all
-- or none. A page opened before a new version started, or before a name on it
-- changed, is refused (words_changed), so nobody agrees to what they did not
-- read and the record never says they did. p_shown is what the page filled in,
-- by the child's id: {school, child, contact, parent, relation}, each as
-- parent_consents() gave it.
create or replace function public.answer_consent(
  p_students uuid[], p_who uuid, p_agree boolean, p_adult boolean,
  p_version integer, p_language text, p_revision integer, p_shown jsonb
)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_students uuid[];
  v_school uuid;
  v_schools integer;
  v_at timestamptz;
begin
  select array_agg(distinct x.id) into v_students from unnest(p_students) as x(id);
  if v_me is null or v_students is null or cardinality(v_students) > 50 then
    raise exception 'only a child''s own parent answers for him'
      using errcode = 'insufficient_privilege', hint = 'not_yours';
  end if;
  -- One press of a sign-in at a time, and what it reads stays as it is until
  -- its line is written: a second press of the same button waits here for the
  -- first and writes no second line, and a name the office corrects in the
  -- same second is either on the page's check below or after the line.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('family_consent:' || v_me::text, 0));
  perform 1
  from public.students s
  join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id and sg.guardian_id = p_who
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where s.id = any (v_students)
  order by s.id
  for share of s, sg, g;
  -- array_agg keeps an empty value, whose school is none, so it is refused too.
  if exists (select 1 from unnest(v_students) as x(id) where public.family_consent_school(x.id) is null) then
    raise exception 'only a child''s own parent answers for him'
      using errcode = 'insufficient_privilege', hint = 'not_yours';
  end if;
  select count(distinct s.school_id), min(s.school_id::text)::uuid into v_schools, v_school
  from public.students s where s.id = any (v_students);
  if v_schools <> 1 then
    raise exception 'one answer is for the children of one school'
      using errcode = 'invalid_parameter_value', hint = 'school';
  end if;
  if p_agree is null then
    raise exception 'an answer is yes or no'
      using errcode = 'invalid_parameter_value', hint = 'answer';
  end if;
  if p_version is distinct from public.family_consent_version() then
    raise exception 'the words have changed since this page was opened'
      using errcode = 'invalid_parameter_value', hint = 'words_changed';
  end if;
  if not exists (
    select 1 from public.family_consent_words w
    where w.version = p_version and w.language = p_language and w.revision = p_revision
      and w.starts_on <= (now() at time zone 'Asia/Kolkata')::date
  ) then
    raise exception 'say which words were read'
      using errcode = 'invalid_parameter_value', hint = 'words';
  end if;
  if exists (
    select 1 from unnest(v_students) as x(id)
    where not public.family_consent_speaks_for(x.id, p_who, v_me)
  ) then
    raise exception 'say which of the child''s parents is answering'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;
  if exists (
    select 1
    from public.students s
    join public.schools sc on sc.id = s.school_id
    join public.guardians g on g.id = p_who and g.school_id = s.school_id
    join public.student_guardians sg on sg.student_id = s.id and sg.guardian_id = g.id and sg.school_id = s.school_id
    where s.id = any (v_students)
      and p_shown -> s.id::text is distinct from jsonb_build_object(
        'school', sc.name, 'child', s.full_name, 'contact', public.family_consent_contact(s.school_id),
        'parent', g.full_name, 'relation', sg.relation)
  ) then
    raise exception 'a name on the page has changed since it was opened'
      using errcode = 'invalid_parameter_value', hint = 'words_changed';
  end if;
  if p_agree and p_adult is not true then
    raise exception 'a parent who agrees says they are 18 or older'
      using errcode = 'invalid_parameter_value', hint = 'adult';
  end if;

  -- The same answer to the same words writes no second line while it stands.
  v_at := clock_timestamp();
  insert into public.family_consent_answers
    (school_id, student_id, guardian_id, parent_name, relation, user_id, agreed, said_adult,
     version, language, revision, shown, answered_at)
  select s.school_id, s.id, g.id, g.full_name, sg.relation, v_me, p_agree, coalesce(p_adult, false),
         p_version, p_language, p_revision, p_shown -> s.id::text, v_at
  from public.students s
  join public.guardians g on g.id = p_who and g.school_id = s.school_id
  join public.student_guardians sg on sg.student_id = s.id and sg.guardian_id = g.id and sg.school_id = s.school_id
  where s.id = any (v_students)
    and not exists (
      select 1
      from public.family_consent_standing(s.id) st
      join public.family_consent_answers a on a.id = st.answer_id
      where st.user_id = v_me and a.agreed = p_agree and a.guardian_id = p_who
        and a.version = p_version and a.language = p_language and a.revision = p_revision
    );
  return (
    select max(st.answered_at)
    from unnest(v_students) as x(id)
    cross join lateral public.family_consent_standing(x.id) st
    where st.user_id = v_me
  );
end;
$$;
revoke execute on function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb) from public, anon, service_role;
grant execute on function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb) to authenticated;
comment on function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb) is
  'A parent''s yes or no on keeping their children''s record in Rahat, for the children of one school on the page: naming which parent is answering, that they are 18 or older (a yes needs it), the version, language and revision they read, which must be the version in force, and the names the page showed, which must be today''s. A changed mind is answered the same way, either way. Only the children''s confirmed parent; all or none; returns when the answer was given; 20261225030000.';

-- ─── §6 the school's side ────────────────────────────────────────────────────
-- One child's answers, newest first. Staff who read his family (the admin,
-- pupils.family or pupils.admit reach) see them all; a parent sees their own.
create or replace function public.child_consents(p_student uuid)
returns table (
  answer_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  answered_at timestamptz,
  version integer,
  language text,
  revision integer,
  stands boolean
)
language sql stable security definer set search_path = '' as $$
  with staff_reads as materialized (
    select exists (
      select 1 from public.students s
      where s.id = p_student
        and (s.school_id in (select public.schools_i_admin())
             or s.id in (select public.children_in_scope('pupils.family'))
             or s.id in (select public.children_in_scope('pupils.admit')))
    ) as ok
  )
  select a.id, a.parent_name, a.relation, a.agreed, a.answered_at, a.version, a.language, a.revision,
         a.id in (select st.answer_id from public.family_consent_standing(p_student) st)
  from public.family_consent_answers a
  cross join staff_reads
  where a.student_id = p_student
    and (staff_reads.ok
         or (a.user_id = (select auth.uid()) and public.family_consent_school(p_student) is not null))
  order by a.answered_at desc, a.id desc;
$$;
revoke execute on function public.child_consents(uuid) from public, anon, service_role;
grant execute on function public.child_consents(uuid) to authenticated;
comment on function public.child_consents(uuid) is
  'One child''s consent answers, newest first: who answered, yes or no, when, which words, and whether it stands. All of them to the admin and to staff whose pupils.family or pupils.admit reach holds the child; to his confirmed parent, their own; 20261225030000.';

create or replace function public.families_consent(p_school uuid)
returns table (
  section_id uuid,
  children uuid[],
  waiting uuid[],
  not_agreed uuid[]
)
language sql stable security definer set search_path = '' as $$
  -- One row a Section, never one a child: an answer is cut at 1,000 rows on
  -- its way to the page, and a child cut off would read as agreed.
  with force as (select public.family_consent_version() as version),
  kids as materialized (
    select s.id, s.school_id
    from public.students s
    where s.school_id = p_school and s.archived_at is null
      and s.id in (select public.children_in_scope('pupils.admit'))
      and public.child_still_at_school(s.school_id, s.id)
  )
  select place.section_id,
         array_agg(kids.id order by kids.id),
         -- No parent has answered the words in force. One parent's yes is the family's yes.
         coalesce(array_agg(kids.id order by kids.id) filter (where answer.yes is null), '{}'),
         coalesce(array_agg(kids.id order by kids.id) filter (where not answer.yes), '{}')
  from force
  join kids on force.version is not null
  cross join lateral (
    select bool_or(st.agreed) as yes
    from public.family_consent_standing(kids.id) st
    where st.version = force.version
  ) answer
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
revoke execute on function public.families_consent(uuid) from public, anon, service_role;
grant execute on function public.families_consent(uuid) to authenticated;
comment on function public.families_consent(uuid) is
  'For the office: by today''s Section (null: in none yet), the children in the caller''s pupils.admit reach still at the school, those none of whose parents has answered the consent page in force, and those whose parents answered and none agreed. No row while no words are in force; 20261225030000.';

create or replace function public.set_family_consent_contact(p_school uuid, p_staff uuid, p_phone text, p_email text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the admin chooses whom families ask'
      using errcode = 'insufficient_privilege', hint = 'not_admin';
  end if;
  if not exists (
    select 1 from public.staff st
    where st.id = p_staff and st.school_id = p_school and nullif(btrim(st.full_name), '') is not null
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ) then
    raise exception 'choose someone who works at the school'
      using errcode = 'invalid_parameter_value', hint = 'staff';
  end if;
  if v_phone is null and v_email is null then
    raise exception 'give a phone or an email families can use'
      using errcode = 'invalid_parameter_value', hint = 'reach';
  end if;
  insert into public.family_consent_contacts (school_id, staff_id, phone, email, set_by_staff_id, set_at)
  values (p_school, p_staff, v_phone, v_email, public.my_staff_id(p_school), now())
  on conflict (school_id) do update
    set staff_id = excluded.staff_id, phone = excluded.phone, email = excluded.email,
        set_by_staff_id = excluded.set_by_staff_id, set_at = excluded.set_at;
end;
$$;
revoke execute on function public.set_family_consent_contact(uuid, uuid, text, text) from public, anon, service_role;
grant execute on function public.set_family_consent_contact(uuid, uuid, text, text) to authenticated;
comment on function public.set_family_consent_contact(uuid, uuid, text, text) is
  'The admin chooses the member of staff who answers families'' questions about their data, with the phone or email families use; 20261225030000.';
