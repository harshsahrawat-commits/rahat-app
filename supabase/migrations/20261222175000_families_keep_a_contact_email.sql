-- A family keeps a contact email of its own, beside the email it signs in
-- with, and checks it with a one-time code before Rahat uses it (lane A of
-- the must-haves, P4; audit F-011 b, Harsh, 5 December 2026; the families
-- plan, reading 5).
--
-- WHY THIS EXISTS. Harsh decided that a family has two emails (F-011 b): the
-- email it signs in with, which the school's office keeps and changes on the
-- child's record, and a contact email the parent keeps herself. The sign-in
-- code always goes to the sign-in email; everything else Rahat emails the
-- family goes to the contact email when there is one, else to the sign-in
-- email (reading 5). A new contact email gets a one-time code before it is
-- used, so a typing mistake never sends the family's mail to a stranger.
-- Today a parent has no contact email, and can change the email she signs in
-- with herself on My details.
--
-- Sunita Mehta (mother of Aarav, 4-A) signs in with sunita.m@example.com,
-- which Mrs Gupta (office) keeps. She adds sunita.work@example.com as her
-- contact email; Rahat emails a six-digit code there, she types it, and from
-- then on a form to sign sends its code to her work address, while her
-- sign-in code still goes to sunita.m@example.com. Aarav's page and his
-- sister Riya's both show who changed it and when; nobody at the school is
-- told (Harsh, 21 December 2026, Q1 a).
--
-- WHAT IT DOES.
--   §1 guardians.contact_email and contact_email_set_at, on the row that
--      holds the family's sign-in; family_detail_changes keeps its changes
--      as "parent_contact_email". A member of staff who adds a parent's
--      record can no longer write the details only the family gives on it
--      (the contact email, address, PAN, blood group): insert is granted
--      column by column, as reading and changing already are.
--      guardians_contact_email_goes(): the contact email belongs to the
--      person whose sign-in checked it, so when the office moves or takes
--      away the sign-in on that record, the contact email goes with it, and
--      the child's history says so. Otherwise a sign-in given to a wrong
--      address and then corrected would leave the family's mail going to
--      the stranger.
--   §2 family_email_codes: the codes Rahat's server emails, kept only as
--      sha256("<id>:<code>") in hex, ten minutes, five tries, one a minute
--      and five an hour, as signing codes are kept (20261111060000). Nobody
--      signed in reads or writes it.
--   §3 family_email_code_make() and family_email_code_check(), for Rahat's
--      server only: the first keeps a code for the parent signed in with a
--      confirmed link to a child still at the school; the second checks the
--      code typed and, when it is right, makes the address the contact email
--      and records the change on every child linked to that parent, naming
--      the parent picked under "Who is this?" (family_who()), as every
--      other change by the family does: most families share one sign-in.
--   §4 family_clear_contact_email(): the family takes its contact email
--      away, with no code, so Rahat writes to the sign-in email again; it
--      names who did it the same way.
--   §5 family_contact_email(): for Rahat's server, the address to email a
--      parent at a school: their contact email, or none (the caller then
--      uses the sign-in email).
--   §6 child_family_contacts() answers the contact email too, under its
--      same gates (the admin, pupils.family reach, the child's confirmed
--      parent).
--
-- The history reader child_detail_changes() needs no change: a parent's
-- detail is the family's record, read by the admin, pupils.family reach and
-- the parent. family_changes_to_tell_me() tells nobody of an email change.
--
-- Backward compatible: two new columns, a new table, new functions, a
-- trigger and one read with a new last column; nothing the deployed app
-- reads is removed, and it adds a parent's record only with the columns that
-- stay granted (name, phone, email and where the record came from).
-- Its reverse, supabase/reverse/20261222175000_families_keep_a_contact_email.sql,
-- puts child_family_contacts() and the history's check back as
-- 20261222130000 left them, deletes the contact email lines, and drops the
-- rest.

set lock_timeout = '10s';

-- ─── §1 the contact email ────────────────────────────────────────────────────
alter table public.guardians
  add column contact_email text check (
    char_length(contact_email) <= 254
    and contact_email = lower(contact_email)
    and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  add column contact_email_set_at timestamptz;
comment on column public.guardians.contact_email is
  'The email this parent keeps for Rahat''s mail other than the sign-in code (audit F-011 b, 5 December 2026; the families plan, reading 5), on the row holding the family''s sign-in. Set only after a one-time code sent to it is typed back (family_email_code_check()), taken away by family_clear_contact_email(); 20261222175000.';
comment on column public.guardians.contact_email_set_at is
  'When the contact email was last set or taken away; 20261222175000.';

-- Until now a member of staff who may add a parent could write any column of
-- the new record (20260629140000), so a contact email nobody had checked.
revoke insert on public.guardians from authenticated;
grant insert (
  id, school_id, full_name, phone, email, user_id, source, entered_via,
  confidence, verified_by, verified_at, created_at, updated_at
) on public.guardians to authenticated;

alter table public.family_detail_changes drop constraint family_detail_changes_field_check;
alter table public.family_detail_changes add constraint family_detail_changes_field_check check (field in (
  'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
  'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
  'emergency_contact',
  'blood_group', 'conditions', 'allergies', 'medicines',
  'parent_contact_email'
));
comment on table public.family_detail_changes is
  'What a child''s family changed in his details, and what the family or the medical room changed in his standing health facts: the old and new value, who (a parent, their own pick; or the nurse, with "medical room" as the relation) and when (audit F-010, 5 December 2026). Append-only; nobody signed in reads or writes it directly: written by family_change_detail(), family_set_emergency_contact(), the student_health trigger, family_email_code_check(), family_clear_contact_email() and guardians_contact_email_goes(), read through child_detail_changes() and family_changes_to_tell_me(); 20261222110000, 20261222130000, 20261222175000.';

-- The sign-in that checked the contact email is moved to another person or
-- taken away: the contact email goes with it. Recorded on every child linked
-- to the parent, naming the member of staff who did it, or Rahat when an
-- account was removed with nobody signed in.
create or replace function public.guardians_contact_email_goes()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select coalesce(nullif(btrim(st.full_name), ''), 'The office') into v_name
  from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = old.school_id;
  insert into public.family_detail_changes
    (school_id, student_id, field, guardian_id, old_value, new_value,
     changed_by_name, changed_by_relation, changed_by_user)
  select old.school_id, sg.student_id, 'parent_contact_email', old.id, old.contact_email, null,
         coalesce(v_name, 'Rahat'), case when v_name is not null then 'office' end, (select auth.uid())
  from public.student_guardians sg
  where sg.guardian_id = old.id and sg.school_id = old.school_id and sg.denied_at is null;
  new.contact_email := null;
  new.contact_email_set_at := clock_timestamp();
  return new;
end;
$$;
revoke execute on function public.guardians_contact_email_goes() from public, anon, authenticated, service_role;
comment on function public.guardians_contact_email_goes() is
  'Takes a parent''s contact email away when the sign-in on their record is moved or removed, since only the person signed in then had checked it, and records it on every child linked to them. Fired only by the trigger on guardians; 20261222175000.';
create trigger guardians_contact_email_goes
  before update of user_id on public.guardians
  for each row
  when (old.user_id is distinct from new.user_id and old.contact_email is not null)
  execute function public.guardians_contact_email_goes();

-- ─── §2 the codes ────────────────────────────────────────────────────────────
create table public.family_email_codes (
  -- Made by Rahat's server, which keeps the code only as
  -- sha256('<id>:<code>') in hex and emails the code itself.
  id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  guardian_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null check (char_length(email) <= 254 and email = lower(email)),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  tries smallint not null default 0 check (tries between 0 and 5),
  used_at timestamptz,
  foreign key (guardian_id, school_id) references public.guardians(id, school_id) on delete cascade,
  check (expires_at > sent_at)
);
comment on table public.family_email_codes is
  'The six-digit codes Rahat emails to a contact email a parent asked to use: whose, which address, the code only as a hash (as signing codes are kept, 20261111060000), ten minutes to use it, five tries, and when it was used. No person reads or writes it: only family_email_code_make() and family_email_code_check(), for Rahat''s server; 20261222175000.';
alter table public.family_email_codes enable row level security;
create index family_email_codes_user_idx on public.family_email_codes (user_id, sent_at desc);
create index family_email_codes_guardian_idx on public.family_email_codes (guardian_id, school_id);
create index family_email_codes_school_idx on public.family_email_codes (school_id);
-- No grant and no policy: the functions below are its only way in.

-- ─── §3 asking for and checking a code ───────────────────────────────────────

-- The parent's own row for a child, when that parent may change the child's
-- details today: the row holding their sign-in, linked to the child and
-- confirmed by them, the child not archived and still at the school. For the
-- server's functions, which name the person rather than read auth.uid().
create or replace function public.family_own_row(p_user uuid, p_student uuid)
returns table (guardian_id uuid, school_id uuid, full_name text, relation text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.school_id, g.full_name, sg.relation
  from public.students s
  join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where s.id = p_student
    and p_user is not null
    and g.user_id = p_user
    and s.archived_at is null
    and public.signing_guardian_of(s.school_id, s.id, p_user)
    and sg.confirmed_at is not null and sg.confirmed_by = p_user
    and sg.denied_at is null
    and public.child_still_at_school(s.school_id, s.id)
  limit 1;
$$;
revoke execute on function public.family_own_row(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_own_row(uuid, uuid) is
  'The row holding a person''s sign-in for a child they may change today (confirmed link, child not archived and still at the school), else nothing. For the contact email functions only; 20261222175000.';

-- Who of the family is making the change, as they picked under "Who is
-- this?": one of the child's parents the sign-in speaks for, by the rule of
-- family_speaks_for() (20261222110000), which reads auth.uid() and so cannot
-- serve the server's function. Most families share one sign-in, so the
-- parent holding it is often not the one at the keys.
create or replace function public.family_who(p_user uuid, p_student uuid, p_who uuid)
returns table (full_name text, relation text)
language sql stable security definer set search_path = '' as $$
  select g.full_name, sg.relation
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student and sg.guardian_id = p_who
    and sg.denied_at is null
    and (g.user_id is null or g.user_id = p_user);
$$;
revoke execute on function public.family_who(uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_who(uuid, uuid, uuid) is
  'The name and relation of the parent a family picked under "Who is this?", when the sign-in may speak for them (their own row, or a parent with no sign-in; audit F-004 a), else nothing. For the contact email functions only; 20261222175000.';

-- Rahat's server keeps a fresh code it is about to email to the new address.
-- Returns the address as it will be kept.
create or replace function public.family_email_code_make(
  p_code_id uuid, p_user uuid, p_student uuid, p_email text, p_code_hash text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me record;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_now text;
begin
  if p_code_id is null or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'a code is for one address' using errcode = 'check_violation', hint = 'code';
  end if;
  select * into me from public.family_own_row(p_user, p_student);
  if me.guardian_id is null then
    raise exception 'only the child''s family sets its contact email, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'that is not an email address' using errcode = 'invalid_parameter_value', hint = 'email';
  end if;
  select g.contact_email into v_now from public.guardians g where g.id = me.guardian_id;
  if v_now = v_email then
    raise exception 'that is already the contact email' using errcode = 'invalid_parameter_value', hint = 'same';
  end if;
  -- Two asks at the same moment wait their turn, so the limit counts both.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('family_email_code:' || p_user::text, 0));
  if exists (select 1 from public.family_email_codes k where k.user_id = p_user and k.sent_at > now() - interval '1 minute')
     or (select count(*) from public.family_email_codes k where k.user_id = p_user and k.sent_at > now() - interval '1 hour') >= 5 then
    raise exception 'a new code can be sent once a minute, five times an hour'
      using errcode = 'check_violation', hint = 'too_soon';
  end if;
  insert into public.family_email_codes (id, school_id, guardian_id, user_id, email, code_hash, expires_at)
  values (p_code_id, me.school_id, me.guardian_id, p_user, v_email, p_code_hash, now() + interval '10 minutes');
  return v_email;
end;
$$;
revoke execute on function public.family_email_code_make(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.family_email_code_make(uuid, uuid, uuid, text, text) to service_role;
comment on function public.family_email_code_make(uuid, uuid, uuid, text, text) is
  'For Rahat''s server, before it emails a code to a contact email a parent asked for: keeps the code''s hash (sha256 of "<id>:<code>") for ten minutes, for the parent signed in with a confirmed link to the child, while he is at the school. At most one code a minute and five an hour for a person. Returns the address as kept. The service role only; 20261222175000.';

-- Rahat's server checks the code a parent typed against their newest code
-- for that parent's row. A wrong code spends one of its five tries; the
-- answer says what happened rather than raising, so the try is kept. A right
-- code makes its address the contact email and records the change, with who
-- of the family made it, on every child linked to that parent.
create or replace function public.family_email_code_check(p_user uuid, p_student uuid, p_who uuid, p_code text)
returns table (outcome text, email text)
language plpgsql security definer set search_path = '' as $$
declare
  me record;
  who record;
  k public.family_email_codes%rowtype;
  v_old text;
begin
  select * into me from public.family_own_row(p_user, p_student);
  if me.guardian_id is null then
    return query select 'not_family'::text, null::text;
    return;
  end if;
  select * into who from public.family_who(p_user, p_student, p_who);
  if who.full_name is null then
    return query select 'who'::text, null::text;
    return;
  end if;
  select * into k from public.family_email_codes c
   where c.user_id = p_user and c.guardian_id = me.guardian_id and c.school_id = me.school_id
   order by c.sent_at desc
   limit 1
   for update;
  if k.id is null then
    return query select 'none'::text, null::text;
  elsif k.used_at is not null then
    return query select 'used'::text, null::text;
  elsif k.expires_at <= now() then
    return query select 'expired'::text, null::text;
  elsif k.tries >= 5 then
    return query select 'tries'::text, null::text;
  elsif p_code is null or p_code !~ '^[0-9]{6}$'
        or encode(sha256(convert_to(k.id::text || ':' || p_code, 'UTF8')), 'hex') <> k.code_hash then
    update public.family_email_codes c set tries = c.tries + 1 where c.id = k.id;
    return query select case when k.tries + 1 >= 5 then 'tries' else 'wrong' end, null::text;
  else
    -- Still this person's record, held until the end: the office may be
    -- moving the sign-in at this moment.
    select g.contact_email into v_old from public.guardians g
     where g.id = me.guardian_id and g.user_id = p_user
     for update;
    if not found then
      return query select 'not_family'::text, null::text;
      return;
    end if;
    update public.family_email_codes c set used_at = now() where c.id = k.id;
    if v_old is distinct from k.email then
      update public.guardians g set contact_email = k.email, contact_email_set_at = clock_timestamp()
       where g.id = me.guardian_id;
      insert into public.family_detail_changes
        (school_id, student_id, field, guardian_id, old_value, new_value,
         changed_by_guardian_id, changed_by_name, changed_by_relation, changed_by_user)
      select me.school_id, sg.student_id, 'parent_contact_email', me.guardian_id, v_old, k.email,
             p_who, who.full_name, who.relation, p_user
      from public.student_guardians sg
      -- Every child linked to the parent and not denied, as the school sees
      -- them on each child (child_family_contacts()); child_detail_changes()
      -- shows a family only the lines about its own parents (20261222110000).
      where sg.guardian_id = me.guardian_id and sg.school_id = me.school_id and sg.denied_at is null;
    end if;
    return query select 'ok'::text, k.email;
  end if;
end;
$$;
revoke execute on function public.family_email_code_check(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.family_email_code_check(uuid, uuid, uuid, text) to service_role;
comment on function public.family_email_code_check(uuid, uuid, uuid, text) is
  'For Rahat''s server: checks the code a parent typed against their newest contact email code, spending a try when it is wrong (five, ten minutes), and when it is right makes its address the parent''s contact email and records the change on every child linked to that parent (audit F-010, F-011 b). p_who is the parent picked under "Who is this?". Answers ok, wrong, tries, expired, used, none, who (not one the sign-in speaks for) or not_family. The service role only; 20261222175000.';

-- ─── §4 taking it away ───────────────────────────────────────────────────────
create or replace function public.family_clear_contact_email(p_student uuid, p_who uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me record;
  who record;
  v_old text;
begin
  select * into me from public.family_own_row((select auth.uid()), p_student);
  if me.guardian_id is null then
    raise exception 'only the child''s family changes its contact email, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;
  select * into who from public.family_who((select auth.uid()), p_student, p_who);
  if who.full_name is null then
    raise exception 'say which of the child''s parents is making the change'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;
  select g.contact_email into v_old from public.guardians g where g.id = me.guardian_id;
  if v_old is null then
    return;
  end if;
  update public.guardians g set contact_email = null, contact_email_set_at = clock_timestamp()
   where g.id = me.guardian_id;
  insert into public.family_detail_changes
    (school_id, student_id, field, guardian_id, old_value, new_value,
     changed_by_guardian_id, changed_by_name, changed_by_relation, changed_by_user)
  select me.school_id, sg.student_id, 'parent_contact_email', me.guardian_id, v_old, null,
         p_who, who.full_name, who.relation, (select auth.uid())
  from public.student_guardians sg
  where sg.guardian_id = me.guardian_id and sg.school_id = me.school_id and sg.denied_at is null;
end;
$$;
revoke execute on function public.family_clear_contact_email(uuid, uuid) from public, anon, service_role;
grant execute on function public.family_clear_contact_email(uuid, uuid) to authenticated;
comment on function public.family_clear_contact_email(uuid, uuid) is
  'The parent signed in takes their contact email away, so Rahat writes to the email they sign in with again; recorded on every child linked to them with who of the family did it (the parent picked under "Who is this?"). Only a confirmed parent of a child still at the school; 20261222175000.';

-- ─── §5 where Rahat writes to a parent ───────────────────────────────────────
create or replace function public.family_contact_email(p_user uuid, p_school uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select g.contact_email
  from public.guardians g
  where g.user_id = p_user and g.school_id = p_school and g.contact_email is not null
  order by g.contact_email_set_at desc nulls last, g.id
  limit 1;
$$;
revoke execute on function public.family_contact_email(uuid, uuid) from public, anon, authenticated;
grant execute on function public.family_contact_email(uuid, uuid) to service_role;
comment on function public.family_contact_email(uuid, uuid) is
  'For Rahat''s server, before it emails a parent anything but the sign-in code: the contact email the parent keeps at that school, or null, when the sign-in email is used (the families plan, reading 5). The service role only; 20261222175000.';

-- ─── §6 the family's contacts, with the contact email ────────────────────────
-- The return columns grow, so the read is dropped and made again with every
-- old column first, in its old order. Nothing in the database calls it.
drop function public.child_family_contacts(uuid);
create function public.child_family_contacts(p_student uuid)
returns table (
  guardian_id uuid,
  full_name text,
  relation text,
  phone text,
  email text,
  is_primary_contact boolean,
  pan text,
  blood_group text,
  holds_sign_in boolean,
  contact_email text
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, sg.relation, g.phone, g.email, sg.is_primary_contact,
         g.pan, g.blood_group, g.user_id is not null, g.contact_email
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student
    and sg.denied_at is null
    and (
      -- The admin and the staff the rule reaches see every link not denied,
      -- the office's mistakes included, so they can put them right.
      sg.school_id in (select public.schools_i_admin())
      or p_student in (select public.children_in_scope('pupils.family'))
      -- The child's own family, for the family's page: never a parent with a
      -- sign-in of their own who has not said the child is theirs, as
      -- 20261222110000 made it.
      or (public.is_guardian_of(sg.school_id, p_student)
          and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id))
    )
  order by sg.is_primary_contact desc, g.full_name;
$$;
revoke execute on function public.child_family_contacts(uuid) from public, anon;
grant execute on function public.child_family_contacts(uuid) to authenticated;
comment on function public.child_family_contacts(uuid) is
  'The parents and guardians recorded for one child (name, relation, phone, email, main contact, PAN, blood group, whether they hold the family''s sign-in, the contact email they keep), to the admin of the child''s school, to staff the access rule reaches with pupils.family, and to the child''s confirmed parent, who never sees a parent with a sign-in of their own who has not confirmed the child; links the parent denied are left out. #64; 20261222110000, 20261222175000.';

reset lock_timeout;
