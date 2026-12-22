-- A child's family changes his details from their own sign-in, and the page
-- keeps who changed what (lane A of the must-haves, P1; audit F-001, F-006 to
-- F-008, F-010, F-014, F-025; Harsh, 2 and 5 December 2026, plan approved 21
-- December 2026).
--
-- WHY THIS EXISTS. Harsh decided that a child's personal details are entered
-- and changed only by his family, from their own sign-in, that a change
-- applies when it is saved and asks no reason, and that the record keeps the
-- old value, who changed it and when. 20261221200000 took these columns away
-- from the office and the admin; nobody can change them now, the family
-- included, and Rahat keeps no family address, no Aadhaar or PAN after
-- admission, no emergency contact and no regular medicines. This is the
-- database half: the family's page to change them (P2) and the medical room's
-- and the family's health (P3) build on it.
--
-- Sunita Mehta (mother of Kabir, 4-A, and Riya, 2-B) changes the family
-- address once and both children show it, with "Updated by Sunita Mehta
-- (mother), 3 January"; Mrs Gupta (office) and Mrs Rao (admin) read it and
-- the database refuses them a change.
--
-- WHAT IT DOES.
--   §1 New columns, written only through §4 after admission:
--      students.aadhaar (the child's, optional, F-008; no signed-in person
--        selects or updates it, read through child_record() like his date of
--        birth);
--      guardians.address (the family's one address, F-007, written on the
--        row that holds the family's sign-in, so every child linked to it
--        shows it, and still the family's when the office moves the sign-in;
--        read with the child's date of birth), guardians.pan and
--        guardians.blood_group (each parent's own, F-008, F-014 a; read by
--        whoever reads the family's record); each only through §5, so the
--        table's select grant goes column by column and leaves them out;
--      student_health.medicines (regular medicines, a standing fact the
--        family enters, read and recorded as the rest of a child's health).
--      Admission may still write the first version, as it writes the names
--        and phones today (the plan's reading 8).
--   §2 student_emergency_contacts: one or two people other than the parents
--      (name, relation, phone) for each child, entered by the family (the
--      plan's reading 7). Read by the admin, staff the access rule reaches
--      with pupils.family, and the child's family; written only by §4.
--   §3 family_detail_changes: what the family changed, the old and the new
--      value, who of the family made it (their own pick, the plan's reading
--      2) and when (F-010). Append-only: nobody signed in reads, writes or
--      deletes a row directly; child_detail_changes() reads it by the same
--      rule as the detail itself.
--   §4 family_change_detail() and family_set_emergency_contact(): the
--      family's only way to write. Each checks that the signed-in person is
--      the child's confirmed parent and the child is still at the school,
--      that the person named as making the change, and the parent whose
--      detail it is, is one of the child's parents the family speaks for (the
--      family's own sign-in, or a parent with none: a parent with a sign-in
--      of their own changes their own), checks the value, writes only the
--      family's own columns, and records the change for every child it
--      reaches. A link counts as the family's only when it is not denied and,
--      for a parent holding a sign-in, that sign-in confirmed it
--      (family_link_is_theirs()): a link the office made by mistake to
--      another family's parent shows the family nothing of him and carries
--      his changes to no other child.
--   §5 Reads: child_record() also gives the child's Aadhaar and the family's
--      address (to whoever sees his date of birth: "Personal details (date of
--      birth, address)", docs/school-architecture.md); child_family_contacts() also gives each parent's PAN and blood
--      group and which parent holds the family's sign-in, and now answers the
--      child's family too, for their own page; child_emergency_card() also
--      shows regular medicines and the emergency contacts (the plan's
--      readings 6 and 7); child_detail_changes() is new.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds columns, tables and functions;
-- the three read functions keep every column they had, by name and in order,
-- and gain new ones at the end, which the deployed app does not ask for. No
-- grant a screen uses today is taken away.
--
-- Its reverse, supabase/reverse/20261222110000_families_change_their_childs_details.sql,
-- puts the three read functions back as they were, and drops the new
-- functions, tables and columns.

set lock_timeout = '10s';

-- ─── §1 the family's new details ─────────────────────────────────────────────
alter table public.students
  add column aadhaar text check (aadhaar ~ '^[0-9]{12}$');
comment on column public.students.aadhaar is
  'The child''s Aadhaar number, optional and added whenever the family chooses (audit F-008, 5 December 2026). No signed-in person selects or updates it from this table: read through child_record() by whoever sees his date of birth, changed through family_change_detail() (20261222110000).';

alter table public.guardians
  add column address text check (char_length(address) between 1 and 300),
  add column address_set_at timestamptz,
  add column pan text check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  add column blood_group text check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'));
comment on column public.guardians.address is
  'The family''s one address (audit F-007, 5 December 2026), written on the row that holds the family''s sign-in, so every child linked to it shows it; should the sign-in move to another row, the address stays with the family (family_home_address()). Read only through child_record(); changed only by the family (family_change_detail(), 20261222110000).';
comment on column public.guardians.address_set_at is
  'When the family last changed the address, so that a child with two sign-ins shows the newer one (child_record(); 20261222110000).';
comment on column public.guardians.pan is
  'This parent''s PAN, optional (audit F-008, 5 December 2026). Changed only by the family (family_change_detail(), 20261222110000).';
comment on column public.guardians.blood_group is
  'This parent''s blood group (audit F-014 a, 5 December 2026). Changed only by the family (family_change_detail(), 20261222110000).';

-- The address is a personal detail, read with the child's date of birth
-- (pupils.details), and the PAN and blood group are read with the family's
-- record (pupils.family), each only through its read function. The table's
-- own rules let whoever admits children read a parent's row too, so its
-- select grant goes column by column and leaves the new details out. Every
-- column a screen reads today stays granted.
revoke select on public.guardians from authenticated;
grant select (id, school_id, full_name, phone, email, user_id, source, entered_via, confidence, verified_by, verified_at, created_at, updated_at)
  on public.guardians to authenticated;

alter table public.student_health
  add column medicines text check (char_length(medicines) between 1 and 500);
comment on column public.student_health.medicines is
  'The child''s regular medicines, a standing fact the family enters (audit F-002 b), shown in the "In an emergency" box (20261222110000).';

-- ─── §2 emergency contacts ───────────────────────────────────────────────────
create table public.student_emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  position smallint not null check (position in (1, 2)),
  full_name text not null check (char_length(full_name) between 1 and 80),
  relation text not null check (char_length(relation) between 1 and 40),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  unique (student_id, position)
);
comment on table public.student_emergency_contacts is
  'One or two people other than the parents to call for a child (name, relation, phone), entered by his family (audit F-025, 5 December 2026; the families plan, reading 7). Written only through family_set_emergency_contact(); 20261222110000.';
create index student_emergency_contacts_school_idx on public.student_emergency_contacts (school_id);
create trigger student_emergency_contacts_updated_at
  before update on public.student_emergency_contacts
  for each row execute function public.set_updated_at();

alter table public.student_emergency_contacts enable row level security;
grant select on public.student_emergency_contacts to authenticated;
create policy student_emergency_contacts_read on public.student_emergency_contacts
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('pupils.family'))
    or public.is_guardian_of(school_id, student_id)
  );

-- ─── §3 what the family changed ──────────────────────────────────────────────
create table public.family_detail_changes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  field text not null check (field in (
    'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
    'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
    'emergency_contact'
  )),
  -- The parent whose detail it is, for a parent's name, phone, PAN or blood
  -- group; the position, for an emergency contact.
  guardian_id uuid,
  position smallint check (position in (1, 2)),
  old_value text,
  new_value text,
  -- Who of the family made it, as they picked themselves, kept as written
  -- then so the line still reads right if the record changes later.
  changed_by_guardian_id uuid,
  changed_by_name text not null,
  changed_by_relation text,
  changed_by_user uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default clock_timestamp(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (guardian_id, school_id) references public.guardians(id, school_id) on delete set null (guardian_id),
  foreign key (changed_by_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (changed_by_guardian_id),
  check ((field = 'emergency_contact') = (position is not null))
);
comment on table public.family_detail_changes is
  'What a child''s family changed in his details: the old and new value, who of the family (their own pick) and when (audit F-010, 5 December 2026). Append-only; nobody signed in reads or writes it directly: written by family_change_detail() and family_set_emergency_contact(), read through child_detail_changes(); 20261222110000.';
create index family_detail_changes_student_idx on public.family_detail_changes (student_id, changed_at desc);
create index family_detail_changes_school_idx on public.family_detail_changes (school_id);
alter table public.family_detail_changes enable row level security;
-- No grant to anyone signed in: the functions below are its only way in.

-- ─── §4 the family's writes ──────────────────────────────────────────────────

-- Whether a child's link to a parent is the family's own: not denied, and,
-- when the parent holds a sign-in, confirmed by that sign-in. A link the
-- office made by mistake to another family's parent, who has their own
-- sign-in and has not said the child is theirs, joins nobody's details to the
-- child: his address, phone and PAN stay off the child's family page, and his
-- own changes stay off the child's list.
create or replace function public.family_link_is_theirs(
  p_denied_at timestamptz, p_confirmed_at timestamptz, p_confirmed_by uuid, p_user uuid
) returns boolean
language sql immutable set search_path = '' as $$
  select p_denied_at is null
     and (p_user is null or (p_confirmed_at is not null and p_confirmed_by = p_user));
$$;
revoke execute on function public.family_link_is_theirs(timestamptz, timestamptz, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_link_is_theirs(timestamptz, timestamptz, uuid, uuid) is
  'Whether a child''s link to a parent is the family''s own: not denied and, for a parent holding a sign-in, confirmed by that sign-in. For the family''s functions only; 20261222110000.';

-- The family's one address as a child's record shows it (audit F-007): the
-- one the family set last on any of the child's parents' rows that are the
-- family's own. It is written on the row holding the family's sign-in, and
-- stays the family's when the office moves the sign-in to another parent's
-- row; one taken away shows as none, never an older one.
create or replace function public.family_home_address(p_student uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select g.address
  from public.students s
  join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where s.id = p_student
    and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id)
    and (g.address is not null or g.address_set_at is not null)
  order by g.address_set_at desc nulls last, g.id
  limit 1;
$$;
revoke execute on function public.family_home_address(uuid) from public, anon, authenticated, service_role;
comment on function public.family_home_address(uuid) is
  'The family''s address as a child''s record shows it: the newest set on any parent''s row whose link is the family''s own, so it survives the office moving the sign-in, and a removed address shows none. For child_record() and family_change_detail() only; 20261222110000.';

-- Whether the signed-in person is this child's family and may change his
-- details today: his confirmed parent (is_guardian_of()), and he is still at
-- the school (not archived, his last day not past). After the last day the
-- family still reads his pages for 90 days, and changes nothing.
create or replace function public.family_may_change(p_student uuid)
returns uuid
language sql stable security definer set search_path = '' as $$
  select s.school_id
  from public.students s
  where s.id = p_student
    and s.archived_at is null
    and public.is_guardian_of(s.school_id, s.id)
    and public.child_still_at_school(s.school_id, s.id);
$$;
revoke execute on function public.family_may_change(uuid) from public, anon, authenticated, service_role;
comment on function public.family_may_change(uuid) is
  'The school of a child whose details the signed-in person may change today (his confirmed parent, the child still at the school), else null. For the family''s write functions only; 20261222110000.';

-- An Indian mobile as Rahat keeps it, ten digits, or null when it is not one.
create or replace function public.family_phone(p_value text)
returns text
language sql immutable set search_path = '' as $$
  select case
    when d ~ '^(91)?0?[6-9][0-9]{9}$' then right(d, 10)
  end
  from (select regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g') as d) x;
$$;
revoke execute on function public.family_phone(text) from public, anon, authenticated, service_role;
comment on function public.family_phone(text) is
  'An Indian mobile reduced to its ten digits (as lib/contact.ts canonicalizePhone), or null when it is not one; 20261222110000.';

-- Whether a parent recorded for this child is one the signed-in family may
-- speak for: the parent holding the family's sign-in, or one with no sign-in
-- of their own, who shares the family's (audit F-004 a). A parent with a
-- sign-in of their own changes their own details, so a link the office made
-- by mistake to another family's parent lets nobody rewrite that parent.
create or replace function public.family_speaks_for(p_student uuid, p_guardian uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and sg.guardian_id = p_guardian
      and sg.denied_at is null
      and (g.user_id is null or g.user_id = (select auth.uid()))
  );
$$;
revoke execute on function public.family_speaks_for(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_speaks_for(uuid, uuid) is
  'Whether a parent recorded for a child is one the signed-in family may name or change: the family''s own sign-in, or a parent with none (audit F-004 a). For the family''s write functions only; 20261222110000.';

create or replace function public.family_change_detail(
  p_student uuid,
  p_field text,
  p_value text,
  p_who uuid,
  p_guardian uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.family_may_change(p_student);
  v_raw text := nullif(btrim(coalesce(p_value, '')), '');
  v_line text := nullif(btrim(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g')), '');
  v_new text;
  v_old text;
  v_who_name text;
  v_who_relation text;
  v_target uuid;
  v_date date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_school is null then
    raise exception 'only the child''s family changes his details, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;

  -- Who of the family is making the change: one of the child's parents.
  select g.full_name, sg.relation into v_who_name, v_who_relation
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student and sg.school_id = v_school
    and sg.guardian_id = p_who and sg.denied_at is null
    and public.family_speaks_for(p_student, p_who);
  if v_who_name is null then
    raise exception 'say which of the child''s parents is making the change'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;

  if p_field in ('parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group') then
    -- A parent's own detail: a parent of this child the family speaks for.
    if p_guardian is null or not public.family_speaks_for(p_student, p_guardian) then
      raise exception 'that parent is not recorded for this child'
        using errcode = 'invalid_parameter_value', hint = 'guardian';
    end if;
    v_target := p_guardian;
  elsif p_guardian is not null then
    raise exception 'only a parent''s name, phone, PAN or blood group names a parent'
      using errcode = 'invalid_parameter_value', hint = 'guardian';
  elsif p_field = 'address' then
    -- The family's one address, on the row holding the family's sign-in.
    select g.id into v_target
    from public.guardians g
    where g.user_id = (select auth.uid()) and g.school_id = v_school;
  end if;

  -- Check the value and read the old one.
  case p_field
    when 'full_name' then
      if v_line is null or char_length(v_line) > 80 then
        raise exception 'a child''s name is needed, at most 80 letters'
          using errcode = 'invalid_parameter_value', hint = 'full_name';
      end if;
      v_new := v_line;
      select s.full_name into v_old from public.students s where s.id = p_student;
    when 'father_name', 'mother_name' then
      if char_length(v_line) > 80 then
        raise exception 'a parent''s name is at most 80 letters'
          using errcode = 'invalid_parameter_value', hint = p_field;
      end if;
      v_new := v_line;
      select case p_field when 'father_name' then s.father_name else s.mother_name end
        into v_old from public.students s where s.id = p_student;
    when 'date_of_birth' then
      if v_line is not null then
        if v_line !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
          raise exception 'a date of birth is a real day' using errcode = 'invalid_parameter_value', hint = 'date_of_birth';
        end if;
        begin
          v_date := v_line::date;
        exception when others then
          raise exception 'a date of birth is a real day' using errcode = 'invalid_parameter_value', hint = 'date_of_birth';
        end;
        if v_date > v_today or v_date < date '1950-01-01' then
          raise exception 'a date of birth is a real day in the past' using errcode = 'invalid_parameter_value', hint = 'date_of_birth';
        end if;
        v_new := v_date::text;
      end if;
      select s.date_of_birth::text into v_old from public.students s where s.id = p_student;
    when 'aadhaar' then
      v_new := nullif(regexp_replace(coalesce(v_line, ''), '[\s-]', '', 'g'), '');
      if v_new !~ '^[0-9]{12}$' then
        raise exception 'an Aadhaar number has 12 digits' using errcode = 'invalid_parameter_value', hint = 'aadhaar';
      end if;
      select s.aadhaar into v_old from public.students s where s.id = p_student;
    when 'address' then
      v_new := replace(v_raw, E'\r\n', E'\n');
      if char_length(v_new) > 300 then
        raise exception 'an address is at most 300 letters' using errcode = 'invalid_parameter_value', hint = 'address';
      end if;
      -- The address the child's record shows now, wherever it is kept.
      v_old := public.family_home_address(p_student);
    when 'parent_name' then
      if v_line is null or char_length(v_line) > 80 then
        raise exception 'a parent''s name is needed, at most 80 letters'
          using errcode = 'invalid_parameter_value', hint = 'parent_name';
      end if;
      v_new := v_line;
      select g.full_name into v_old from public.guardians g where g.id = v_target;
    when 'parent_phone' then
      if v_line is not null then
        v_new := public.family_phone(v_line);
        if v_new is null then
          raise exception 'a phone number is a ten-digit mobile' using errcode = 'invalid_parameter_value', hint = 'parent_phone';
        end if;
      end if;
      select g.phone into v_old from public.guardians g where g.id = v_target;
    when 'parent_pan' then
      v_new := upper(replace(v_line, ' ', ''));
      if v_new !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then
        raise exception 'a PAN is five letters, four digits and a letter' using errcode = 'invalid_parameter_value', hint = 'parent_pan';
      end if;
      select g.pan into v_old from public.guardians g where g.id = v_target;
    when 'parent_blood_group' then
      v_new := upper(replace(v_line, ' ', ''));
      if v_new not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') then
        raise exception 'a blood group is one of A+, A-, B+, B-, AB+, AB-, O+ or O-' using errcode = 'invalid_parameter_value', hint = 'parent_blood_group';
      end if;
      select g.blood_group into v_old from public.guardians g where g.id = v_target;
    else
      raise exception 'the family does not change that detail here (%)', p_field
        using errcode = 'invalid_parameter_value', hint = 'field';
  end case;

  -- Unchanged: nothing to write and nothing to record.
  if v_new is not distinct from v_old then
    return;
  end if;

  case p_field
    when 'full_name' then update public.students set full_name = v_new where id = p_student;
    when 'father_name' then update public.students set father_name = v_new where id = p_student;
    when 'mother_name' then update public.students set mother_name = v_new where id = p_student;
    when 'date_of_birth' then update public.students set date_of_birth = v_new::date where id = p_student;
    when 'aadhaar' then update public.students set aadhaar = v_new where id = p_student;
    when 'address' then update public.guardians set address = v_new, address_set_at = clock_timestamp() where id = v_target;
    when 'parent_name' then update public.guardians set full_name = v_new where id = v_target;
    when 'parent_phone' then update public.guardians set phone = v_new where id = v_target;
    when 'parent_pan' then update public.guardians set pan = v_new where id = v_target;
    when 'parent_blood_group' then update public.guardians set blood_group = v_new where id = v_target;
  end case;

  -- Recorded for every child it reaches: a detail of the child for him
  -- alone; a parent's detail for each child linked to that parent and not
  -- denied (Kabir and Riya both), as child_family_contacts() shows that
  -- parent on each to the school, so a record never changes with no line
  -- saying who changed it; the address only where it is the child's family
  -- address, a link the parent said is theirs (family_home_address()).
  -- child_detail_changes() shows a family only the lines about a parent
  -- whose link to the child is the family's own.
  insert into public.family_detail_changes
    (school_id, student_id, field, guardian_id, old_value, new_value,
     changed_by_guardian_id, changed_by_name, changed_by_relation, changed_by_user)
  select v_school, c.student_id, p_field,
         case when p_field like 'parent\_%' then v_target end,
         v_old, v_new, p_who, v_who_name, v_who_relation, (select auth.uid())
  from (
    select p_student as student_id
    where v_target is null
    union
    select sg.student_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where v_target is not null
      and sg.guardian_id = v_target and sg.school_id = v_school
      and sg.denied_at is null
      and (p_field <> 'address'
           or public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id))
  ) c;
end;
$$;
revoke execute on function public.family_change_detail(uuid, text, text, uuid, uuid) from public, anon, service_role;
grant execute on function public.family_change_detail(uuid, text, text, uuid, uuid) to authenticated;
comment on function public.family_change_detail(uuid, text, text, uuid, uuid) is
  'The family changes one of a child''s details (his name, date of birth, parents'' names on his record, Aadhaar; the family''s address; a parent''s name, phone, PAN or blood group), naming which of his parents is making the change. Only his confirmed parent while he is at the school; applies at once, asks no reason, and records the old value, the new one and who (audit F-001, F-004, F-007, F-008, F-010, F-014, F-025); 20261222110000.';

create or replace function public.family_set_emergency_contact(
  p_student uuid,
  p_position integer,
  p_full_name text,
  p_relation text,
  p_phone text,
  p_who uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.family_may_change(p_student);
  v_name text := nullif(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), '');
  v_relation text := nullif(btrim(regexp_replace(coalesce(p_relation, ''), '\s+', ' ', 'g')), '');
  v_phone text;
  v_old text;
  v_new text;
  v_who_name text;
  v_who_relation text;
begin
  if v_school is null then
    raise exception 'only the child''s family changes his details, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;
  select g.full_name, sg.relation into v_who_name, v_who_relation
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student and sg.school_id = v_school
    and sg.guardian_id = p_who and sg.denied_at is null
    and public.family_speaks_for(p_student, p_who);
  if v_who_name is null then
    raise exception 'say which of the child''s parents is making the change'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;
  if p_position is null or p_position not in (1, 2) then
    raise exception 'a child has at most two emergency contacts'
      using errcode = 'invalid_parameter_value', hint = 'position';
  end if;

  -- No name takes the contact away.
  if v_name is not null then
    v_phone := public.family_phone(p_phone);
    if char_length(v_name) > 80 then
      raise exception 'a name is at most 80 letters' using errcode = 'invalid_parameter_value', hint = 'emergency_name';
    end if;
    if v_relation is null or char_length(v_relation) > 40 then
      raise exception 'say who they are to the child, at most 40 letters' using errcode = 'invalid_parameter_value', hint = 'emergency_relation';
    end if;
    if v_phone is null then
      raise exception 'a phone number is a ten-digit mobile' using errcode = 'invalid_parameter_value', hint = 'emergency_phone';
    end if;
    v_new := format('%s (%s), %s', v_name, v_relation, v_phone);
  end if;

  select format('%s (%s), %s', c.full_name, c.relation, c.phone) into v_old
  from public.student_emergency_contacts c
  where c.student_id = p_student and c.position = p_position;

  if v_new is not distinct from v_old then
    return;
  end if;

  if v_new is null then
    delete from public.student_emergency_contacts
    where student_id = p_student and position = p_position;
  else
    insert into public.student_emergency_contacts (school_id, student_id, position, full_name, relation, phone)
    values (v_school, p_student, p_position, v_name, v_relation, v_phone)
    on conflict (student_id, position) do update
      set full_name = excluded.full_name, relation = excluded.relation, phone = excluded.phone;
  end if;

  insert into public.family_detail_changes
    (school_id, student_id, field, position, old_value, new_value,
     changed_by_guardian_id, changed_by_name, changed_by_relation, changed_by_user)
  values (v_school, p_student, 'emergency_contact', p_position, v_old, v_new,
          p_who, v_who_name, v_who_relation, (select auth.uid()));
end;
$$;
revoke execute on function public.family_set_emergency_contact(uuid, integer, text, text, text, uuid) from public, anon, service_role;
grant execute on function public.family_set_emergency_contact(uuid, integer, text, text, text, uuid) to authenticated;
comment on function public.family_set_emergency_contact(uuid, integer, text, text, text, uuid) is
  'The family sets, changes or takes away one of a child''s two emergency contacts (name, relation, phone), naming which of his parents is making the change; recorded as the other details are (the families plan, reading 7); 20261222110000.';

-- ─── §5 reads ────────────────────────────────────────────────────────────────
-- Return columns grow, so each read is dropped and made again with every old
-- column first, in its old order. Nothing in the database calls them.

drop function public.child_record(uuid);
create function public.child_record(p_student uuid)
returns table (
  student_id uuid,
  sees_details boolean,
  date_of_birth date,
  sees_family boolean,
  father_name text,
  mother_name text,
  aadhaar text,
  address text
)
language sql stable security definer set search_path = '' as $$
  with kid as (
    select s.id, s.school_id, s.date_of_birth, s.father_name, s.mother_name, s.aadhaar
    from public.students s
    where s.id = p_student
  ),
  who as (
    select
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id) as staff,
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id where me.is_admin) as admin,
      exists (select 1 from kid where public.is_guardian_of(kid.school_id, kid.id)) as parent,
      p_student in (select public.children_in_scope('pupils.details')) as details,
      p_student in (select public.children_in_scope('pupils.family')) as family
  ),
  home as (
    select public.family_home_address(kid.id) as address from kid
  )
  select
    kid.id,
    who.admin or who.parent or who.details,
    case when who.admin or who.parent or who.details then kid.date_of_birth end,
    who.admin or who.parent or who.family,
    case when who.admin or who.parent or who.family then kid.father_name end,
    case when who.admin or who.parent or who.family then kid.mother_name end,
    case when who.admin or who.parent or who.details then kid.aadhaar end,
    -- The address is a personal detail, with his date of birth
    -- (docs/school-architecture.md, "Personal details (date of birth,
    -- address)").
    case when who.admin or who.parent or who.details then (select home.address from home) end
  from kid
  cross join who
  where who.staff or who.parent;
$$;
revoke execute on function public.child_record(uuid) from public, anon;
grant execute on function public.child_record(uuid) to authenticated;
comment on function public.child_record(uuid) is
  'One child''s date of birth, Aadhaar and the family''s address (pupils.details), his parents'' names (pupils.family), each only to whoever the access rule reaches with it, the admin of the child''s school, or the child''s confirmed parent; no row for anyone else. #64; 20261222110000.';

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
  holds_sign_in boolean
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, sg.relation, g.phone, g.email, sg.is_primary_contact,
         g.pan, g.blood_group, g.user_id is not null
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
      -- sign-in of their own who has not said the child is theirs, so a link
      -- the office made by mistake shows the family nothing of a stranger.
      or (public.is_guardian_of(sg.school_id, p_student)
          and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id))
    )
  order by sg.is_primary_contact desc, g.full_name;
$$;
revoke execute on function public.child_family_contacts(uuid) from public, anon;
grant execute on function public.child_family_contacts(uuid) to authenticated;
comment on function public.child_family_contacts(uuid) is
  'The parents and guardians recorded for one child (name, relation, phone, email, main contact, PAN, blood group, whether they hold the family''s sign-in), to the admin of the child''s school, to staff the access rule reaches with pupils.family, and to the child''s confirmed parent, who never sees a parent with a sign-in of their own who has not confirmed the child; links the parent denied are left out. #64; 20261222110000.';

drop function public.child_emergency_card(uuid);
create function public.child_emergency_card(p_student uuid)
returns table (
  blood_group text,
  conditions text,
  allergies text,
  contact_name text,
  contact_relation text,
  contact_phone text,
  medicines text,
  emergency_contacts jsonb
)
language sql stable security definer set search_path = '' as $$
  select h.blood_group, h.conditions, h.allergies,
         c.full_name, c.relation, c.phone,
         h.medicines,
         coalesce((
           select jsonb_agg(jsonb_build_object('full_name', e.full_name, 'relation', e.relation, 'phone', e.phone) order by e.position)
           from public.student_emergency_contacts e
           where e.student_id = stu.id and e.school_id = stu.school_id
         ), '[]'::jsonb)
  from public.students stu
  left join public.student_health h
    on h.student_id = stu.id and h.school_id = stu.school_id
  -- The family's main contact: a parent with a phone before one without,
  -- since the box is for calling; among those, the one marked main, then by
  -- name. A link the parent denied is no contact.
  left join lateral (
    select g.full_name, sg.relation, g.phone
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = stu.id and sg.school_id = stu.school_id
      and sg.denied_at is null
    order by (g.phone is null), sg.is_primary_contact desc, g.full_name, g.id
    limit 1
  ) c on true
  where stu.id = p_student
    and stu.archived_at is null
    -- Still in the school: no last day recorded, or not yet past it.
    and coalesce(public.child_recorded_last_day(stu.school_id, stu.id) >= (now() at time zone 'Asia/Kolkata')::date, true)
    and public.is_school_staff(stu.school_id);
$$;
revoke execute on function public.child_emergency_card(uuid) from public, anon;
grant execute on function public.child_emergency_card(uuid) to authenticated;
comment on function public.child_emergency_card(uuid) is
  'The "In an emergency" box of one child: blood group, conditions, allergies, regular medicines, the family''s main contact (name, relation, phone) and the family''s emergency contacts, for every current member of staff of the child''s school (Harsh, 14 December 2026; 20261222110000); never the health notes, never a parent or another school.';

create or replace function public.child_detail_changes(p_student uuid)
returns table (
  id uuid,
  field text,
  guardian_id uuid,
  "position" smallint,
  old_value text,
  new_value text,
  changed_by_name text,
  changed_by_relation text,
  changed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with kid as (
    select s.id, s.school_id from public.students s where s.id = p_student
  ),
  who as (
    select
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id) as staff,
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id where me.is_admin) as admin,
      exists (select 1 from kid where public.is_guardian_of(kid.school_id, kid.id)) as parent,
      p_student in (select public.children_in_scope('pupils.details')) as details,
      p_student in (select public.children_in_scope('pupils.family')) as family
    -- A staff member's ability, and the admin, count only in the child's
    -- school (my_staffing() above is joined to it; children_in_scope() is
    -- per school already).
  )
  select f.id, f.field, f.guardian_id, f.position, f.old_value, f.new_value,
         f.changed_by_name, f.changed_by_relation, f.changed_at
  from public.family_detail_changes f
  join kid on kid.id = f.student_id and kid.school_id = f.school_id
  cross join who
  where (who.staff or who.parent)
    and case
      -- His name is on every list in the school.
      when f.field = 'full_name' then true
      -- His date of birth, Aadhaar and address, as child_record() shows them.
      when f.field in ('date_of_birth', 'aadhaar', 'address') then who.admin or who.parent or who.details
      -- The rest is the family's record.
      else who.admin or who.parent or who.family
    end
    -- A line about a parent: the admin and pupils.family reach see it while
    -- the parent's link to the child is not denied, as child_family_contacts()
    -- shows them, so a parent who says "not mine" takes his lines with him;
    -- the family only for a parent whose link to the child is its own, so a
    -- link the office made by mistake, or one still waiting for the parent's
    -- yes, shows the family nothing of that parent.
    and (
      f.guardian_id is null
      or ((who.admin or who.family) and exists (
        select 1
        from public.student_guardians sg
        where sg.student_id = p_student and sg.guardian_id = f.guardian_id
          and sg.denied_at is null
      ))
      or exists (
        select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where sg.student_id = p_student and sg.guardian_id = f.guardian_id
          and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id)
      )
    )
  order by f.changed_at desc, f.id;
$$;
revoke execute on function public.child_detail_changes(uuid) from public, anon, service_role;
grant execute on function public.child_detail_changes(uuid) to authenticated;
comment on function public.child_detail_changes(uuid) is
  'What a child''s family changed in his details, newest first, each line only to whoever reads that detail (his name: the school''s staff; date of birth and Aadhaar: as child_record() shows them; the rest: the family''s record), and to his confirmed parent (audit F-010, 5 December 2026); 20261222110000.';

reset lock_timeout;
