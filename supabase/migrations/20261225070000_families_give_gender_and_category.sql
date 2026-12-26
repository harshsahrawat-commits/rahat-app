-- A child's gender and category (General, SC, ST, OBC or EWS) are kept on his
-- record, given and changed by his family, and read by the office.
--
-- WHY THIS EXISTS. CBSE's registration and the government's yearly UDISE+
-- form both ask for a child's gender and category (CBSE's notice of 7 December
-- 2026: "Category (General/SC/ST/OBC/EWS, etc., as applicable)"; UDISE+ has
-- the first four and asks about EWS apart), and his record held neither: a
-- gender given on the admission form stayed on the application, and nobody
-- asked for a category. Mrs Iyer (office; board registration) took both from
-- the school's papers, and no parent could see what was sent. Now Meera Nair
-- (parent; mother of Rohan in 9-B) picks them on the page where she keeps his
-- other details, sees them each time Rahat asks her to check his details
-- before a form, and Mrs Iyer reads them on Board registration.
--
-- WHAT IT DOES.
--   §1 students.gender and students.social_category, empty until the family
--      gives them, which whoever adds a child's row cannot write; and the two
--      words added to the lists of what a family may change and the office may
--      ask it to check.
--   §2 family_change_detail(): the family gives, changes or takes away
--      either, recorded like every other detail.
--   §3 Who reads them: the family, the admin, and whoever admits children
--      (pupils.admit), who fills the forms. Narrower than the date of birth
--      on purpose: a category is a person's caste, and a teacher needs it for
--      nothing. child_record() gives them, child_detail_changes() the lines
--      of their changes, child_detail_checks() the school's open checks.
--   §4 board_registration(): both beside the child's other details.
-- Nobody hears of a change (family_changes_to_tell_me() tells the office of a
-- name or a date of birth alone).
--
-- Backward compatible: two new columns that may be empty and are granted to
-- nobody, every other column of a new child's row is still written as before,
-- child_record() keeps every column it had and gains three at its end,
-- board_registration() gains two words in each child's record, and the screens
-- deployed before this ask for none of it.
-- Its reverse, supabase/reverse/20261225070000_families_give_gender_and_category.sql,
-- puts the functions back and takes the columns away with what they hold.

set lock_timeout = '10s';

-- ─── §1 the two details ──────────────────────────────────────────────────────
alter table public.students
  add column gender text check (gender in ('girl', 'boy', 'transgender')),
  add column social_category text check (social_category in ('general', 'sc', 'st', 'obc', 'ews'));
comment on column public.students.gender is
  'The child''s gender, in the words of the admission form (admission_applications.gender); empty until the family gives it. No signed-in person selects, adds or updates it on this table: read through child_record() by the family, the admin and whoever admits children, changed through family_change_detail() (20261225070000).';
comment on column public.students.social_category is
  'The child''s category in the words of CBSE''s notice of 7 December 2026: general, sc, st, obc or ews; empty until the family gives it. No signed-in person selects, adds or updates it on this table: read through child_record() by the family, the admin and whoever admits children, changed through family_change_detail() (20261225070000).';

-- Until now whoever admits children could write any column of a new child's
-- row (20260429120234), so a category no family had given. Every column but
-- these two stays theirs to write.
revoke insert on public.students from authenticated;
grant insert (
  id, school_id, full_name, admission_no, date_of_birth, father_name,
  mother_name, aadhaar, archived_at, source, entered_via, confidence,
  verified_by, verified_at, created_at, updated_at
) on public.students to authenticated;

alter table public.family_detail_changes drop constraint family_detail_changes_field_check;
alter table public.family_detail_changes add constraint family_detail_changes_field_check check (field in (
  'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
  'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
  'emergency_contact',
  'blood_group', 'conditions', 'allergies', 'medicines',
  'parent_contact_email',
  'gender', 'social_category'
));

alter table public.family_detail_checks drop constraint family_detail_checks_field_check;
alter table public.family_detail_checks add constraint family_detail_checks_field_check check (field in (
  'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
  'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
  'emergency_contact',
  'gender', 'social_category'
));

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
    'emergency_contact', 'gender', 'social_category'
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
  'The office asks a child''s family to check one detail it thinks is wrong, with an optional note (audit F-005 a). Only for a child in the caller''s pupils.admit reach still at the school; 20261222185000, 20261225070000.';

-- ─── §2 the family gives and changes them ────────────────────────────────────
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
    when 'gender' then
      v_new := v_line;
      if v_new not in ('girl', 'boy', 'transgender') then
        raise exception 'a gender is one of girl, boy or transgender' using errcode = 'invalid_parameter_value', hint = 'gender';
      end if;
      select s.gender into v_old from public.students s where s.id = p_student;
    when 'social_category' then
      v_new := v_line;
      if v_new not in ('general', 'sc', 'st', 'obc', 'ews') then
        raise exception 'a category is one of general, sc, st, obc or ews' using errcode = 'invalid_parameter_value', hint = 'social_category';
      end if;
      select s.social_category into v_old from public.students s where s.id = p_student;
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
    when 'gender' then update public.students set gender = v_new where id = p_student;
    when 'social_category' then update public.students set social_category = v_new where id = p_student;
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
  'The family changes one of a child''s details (his name, date of birth, parents'' names on his record, Aadhaar, gender, category; the family''s address; a parent''s name, phone, PAN or blood group), naming which of his parents is making the change. Only his confirmed parent while he is at the school; applies at once, asks no reason, and records the old value, the new one and who (audit F-001, F-004, F-007, F-008, F-010, F-014, F-025; Harsh, 22 December 2026); 20261222110000, 20261225070000.';

-- ─── §3 who reads them ───────────────────────────────────────────────────────
-- Return columns grow, so the read is dropped and made again with every old
-- column first, in its old order. Nothing in the database calls it.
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
  address text,
  sees_gender_and_category boolean,
  gender text,
  social_category text
)
language sql stable security definer set search_path = '' as $$
  with kid as (
    select s.id, s.school_id, s.date_of_birth, s.father_name, s.mother_name, s.aadhaar,
           s.gender, s.social_category
    from public.students s
    where s.id = p_student
  ),
  who as (
    select
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id) as staff,
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id where me.is_admin) as admin,
      exists (select 1 from kid where public.is_guardian_of(kid.school_id, kid.id)) as parent,
      p_student in (select public.children_in_scope('pupils.details')) as details,
      p_student in (select public.children_in_scope('pupils.family')) as family,
      p_student in (select public.children_in_scope('pupils.admit')) as admits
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
    case when who.admin or who.parent or who.details then (select home.address from home) end,
    -- For the office's forms (CBSE, UDISE+), so only to whoever fills them.
    who.admin or who.parent or who.admits,
    case when who.admin or who.parent or who.admits then kid.gender end,
    case when who.admin or who.parent or who.admits then kid.social_category end
  from kid
  cross join who
  where who.staff or who.parent;
$$;
revoke execute on function public.child_record(uuid) from public, anon;
grant execute on function public.child_record(uuid) to authenticated;
comment on function public.child_record(uuid) is
  'One child''s date of birth, Aadhaar and the family''s address (pupils.details), his parents'' names (pupils.family), his gender and category (pupils.admit), each only to whoever the access rule reaches with it, the admin of the child''s school, or the child''s confirmed parent; no row for anyone else. #64; 20261222110000, 20261225070000.';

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
      p_student in (select public.children_in_scope('pupils.family')) as family,
      p_student in (select public.children_in_scope('health.see'))
        or p_student in (select public.children_in_scope('health.manage')) as health,
      p_student in (select public.children_in_scope('pupils.admit')) as admits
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
      -- His gender and category, as child_record() shows them.
      when f.field in ('gender', 'social_category') then who.admin or who.parent or who.admits
      -- His health, as student_health is read (D-0029).
      when f.field in ('blood_group', 'conditions', 'allergies', 'medicines') then who.admin or who.parent or who.health
      -- The rest is the family's record.
      else who.admin or who.parent or who.family
    end
    -- A line about a parent: the admin and pupils.family reach see it while
    -- the parent's link to the child is not denied, as child_family_contacts()
    -- shows them; the family only for a parent whose link to the child is its
    -- own, as 20261222110000 made it.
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
  'What changed in a child''s details and standing health facts, newest first, each line only to whoever reads that detail (his name: the school''s staff; date of birth and Aadhaar: as child_record() shows them; gender and category: whoever admits children; health: as student_health is read; the rest: the family''s record), and to his confirmed parent (audit F-010, 5 December 2026); 20261222110000, 20261222130000, 20261225070000.';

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
      -- Not of his gender or category, which child_record() keeps to
      -- whoever admits children.
      or (k.field not in ('gender', 'social_category')
          and p_student in (select public.children_in_scope('pupils.family')))
      or p_student in (select public.children_in_scope('pupils.admit'))
      or public.is_guardian_of(k.school_id, p_student)
    )
  order by k.asked_at desc;
$$;
revoke execute on function public.child_detail_checks(uuid) from public, anon;
grant execute on function public.child_detail_checks(uuid) to authenticated;
comment on function public.child_detail_checks(uuid) is
  'The checks the school asked of a child''s family still open (family_detail_check_open()), newest first, to whoever reads his record and his confirmed parent; a check of a parent''s detail or an emergency contact not to someone who reads only the child''s own details, and one of his gender or category only to the family, the admin and whoever admits children (audit F-005 a); 20261222185000, 20261225070000.';

-- ─── §4 Board registration ───────────────────────────────────────────────────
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
           s.gender, s.social_category,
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
           -- Everyone who reads this page admits these children, and so reads
           -- both on the child's record (child_record()).
           'gender', kids.gender,
           'social_category', kids.social_category,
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
                 and d.field in ('full_name', 'date_of_birth', 'father_name', 'mother_name', 'gender', 'social_category')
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
  -- A certificate's ask is not the board's (family_confirm_state()).
  cross join lateral public.family_confirm_state(kids.id, 'certificate') c
  left join lateral public.transfer_last_day(kids.school_id, kids.id) l on true
  left join forms f on f.student_id = kids.id
  where public.child_still_at_school(kids.school_id, kids.id)
  group by kids.section_id, kids.standard_level, w.opens_on, w.closes_on;
$$;
revoke execute on function public.board_registration(uuid) from public, anon, service_role;
grant execute on function public.board_registration(uuid) to authenticated;
comment on function public.board_registration(uuid) is
  'Board registration, for the office and the admin of a CBSE school: by today''s Section of Classes IX to XII, the children in the caller''s pupils.admit reach still at the school, each with what CBSE needs (names, date of birth, gender, category, APAAR ID), what the admission form said, what the family was already asked to check, his last day when it comes before the window ends, whether a parent is on Rahat and whether the family has confirmed, an ask for a certificate left aside; and the days Rahat asks them (this year''s, or next year''s once passed). No row for anyone else or for a school of another board; 20261225040000, 20261225060000, 20261225070000.';

reset lock_timeout;
