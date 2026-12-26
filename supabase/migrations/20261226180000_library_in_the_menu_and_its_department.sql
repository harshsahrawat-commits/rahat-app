-- The Library opens for the people who keep it: the Library department carries
-- the access, and Library joins the side menu (docs/library.md, part 2; the
-- owner asked for the Library on 22 December 2026).
--
-- WHY THIS EXISTS. 20261223210000 keeps the school's books, copies and loans,
-- and until now only the Library and laboratory kind of account and the admin
-- could reach them. Mr Gupta (teacher; in the Library department) sits at the
-- library desk on Fridays: being in a department carries the access its work
-- needs (the owner, 20 November 2026, decision 5 in docs/departments.md), as
-- Finance carries salaries and Transport carries the buses, unless the
-- admin unticks it for that person on the Departments page.
--
-- WHAT IT DOES.
--   §1 department_access_code() also answers library.manage for the Library
--      department. has_ability(), and through it schools_i_keep_library() and
--      every rule on the library's tables, follow without changing.
--      lib/school/departments.ts keeps the same list, and a test keeps the
--      two equal.
--   §2 habits_suggest_links() leaves '/library' out of the suggested Quick
--      links, since the side menu now holds it (Harsh's choice (a),
--      1 November 2026).
--   §3 The Library and laboratory kind's description no longer says "when
--      built": in the kinds a new school starts with, and in every school's
--      own kind still carrying Rahat's words.
--   §4 library_give_new_copy(): "New copy" on the Library page. Mrs Joshi
--      types Godaan, is asked which copy it is, and says none of them.
--      library_give_by_title() would take the copy with no number from the
--      shelf, the very one she said it is not, so this adds one more.
--
-- Each function is the newest version before it: of
-- 20261226120000_everyone_in_the_office_admits_children.sql,
-- 20261223120000_transport_in_the_menu.sql and
-- 20261223130000_driver_and_marshal_sign_in_to_their_own_bus.sql, with the one change named.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. No table, column or answer the deployed
-- app reads changes shape. The library module is off for every school, so
-- schools_i_keep_library() still answers nothing for anyone.
--
-- REVERSE: supabase/reverse/20261226180000_library_in_the_menu_and_its_department.sql.

set lock_timeout = '10s';

-- ─── §1 the Library department carries the library ──────────────────────────

create or replace function public.department_access_code(p_key text) returns text
  language sql immutable set search_path = '' as $$
  select case p_key
    when 'finance' then 'pay.manage'
    when 'medical' then 'health.manage'
    when 'transport' then 'transport.manage'
    when 'library' then 'library.manage'
    when 'office' then 'pupils.admit'
  end;
$$;
revoke execute on function public.department_access_code(text) from public, anon, authenticated, service_role;
comment on function public.department_access_code(text) is
  'The permission a place in one of Rahat''s departments carries, by the department''s fixed key: Finance pay.manage, Medical health.manage, Transport transport.manage, Library library.manage, the Office pupils.admit; null for every other. lib/school/departments.ts (DEPARTMENT_ACCESS) keeps the same list.';

-- ─── §2 Library is the side menu's, so never a suggested Quick link ─────────

create or replace function public.habits_suggest_links(p_user uuid, p_school uuid, p_night date, p_habits jsonb, p_links jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_register constant text := '/sections/[sectionId]/attendance';
  -- The pages the side menu's own links open (components/app/SideMenu.tsx);
  -- lib/habits/quick-links.ts MENU_PLACES is the same list, and its test
  -- holds the three together.
  c_menu constant text[] := array[
    '/', '/your-class', '/classes', '/students', '/staff', '/marks', '/homework', '/remarks', '/notices', '/messages',
    '/calendar', '/workspace', '/cover', '/timetable', '/leave', '/rules', '/admissions', '/salaries', '/fees', '/transport', '/library', '/admin', '/fit', '/chats', '/memory', '/pay', '/feedback', '/me'
  ];
  v_pins integer;
  v_suggested integer;
  v_strict boolean;
  v_pick record;
begin
  -- Either exit stops every change; "Stop changing my screens" has already
  -- put the suggestions back.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school and a.kind = 'exit' and a.ended_at is null
  ) then
    return;
  end if;

  -- A suggestion goes once the person pinned its page (kept), or once no
  -- shown habit leads to it, four weeks after they stopped opening it.
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat',
         value = a.value || jsonb_build_object('ended', case when exists (
           select 1 from public.habit_arrangement p
            where p.user_id = a.user_id and p.school_id = a.school_id
              and p.kind = 'pin' and p.ended_at is null and 'link:' || p.key = a.key
         ) then 'kept' else 'gone' end)
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link'
     and (
       exists (
         select 1 from public.habit_arrangement p
          where p.user_id = a.user_id and p.school_id = a.school_id
            and p.kind = 'pin' and p.ended_at is null and 'link:' || p.key = a.key
       )
       or not exists (
         select 1 from jsonb_array_elements(p_habits) h
          where h ->> 'screen' = a.value ->> 'screen'
            and (h ->> 'subject_id') is not distinct from (a.value ->> 'subject_id')
       )
     );

  -- A page the menu already holds is never suggested (Harsh's choice (a),
  -- 1 November 2026): a suggestion of one made before that ends now.
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "in the menu"}'::jsonb
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link'
     and a.value ->> 'screen' = any (c_menu);

  -- A pin is never replaced: the suggestions keep only the places the pins
  -- leave, and the newest gives way first.
  select count(*) into v_pins from public.habit_arrangement a
   where a.user_id = p_user and a.school_id = p_school and a.kind = 'pin' and a.ended_at is null;
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "no place"}'::jsonb
   where a.id in (
     select s.id from public.habit_arrangement s
      where s.user_id = p_user and s.school_id = p_school
        and s.kind = 'change' and s.ended_at is null and s.value ->> 'slot' = 'link'
      order by s.value ->> 'night', s.id
     offset greatest(4 - v_pins, 0)
   );

  select count(*) into v_suggested from public.habit_arrangement a
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link';
  if v_pins + v_suggested >= 4 then
    return;
  end if;
  -- At most one new suggestion a week.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school
       and a.kind = 'change' and a.value ->> 'slot' = 'link'
       and (a.value ->> 'night')::date > p_night - 7
  ) then
    return;
  end if;

  -- After two suggestions put back, the bar rises from half the days to
  -- three quarters.
  v_strict := (
    select count(*) from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school
       and a.kind = 'dismissed' and a.value ->> 'slot' = 'link'
  ) >= 2;

  select l.screen, l.subject_kind, l.subject_id, l.days, l."of",
         l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '') as dest,
         h.key as habit, h.hour, h.weekday
    into v_pick
    from jsonb_to_recordset(p_links) as l(screen text, subject_kind text, subject_id uuid, days integer, "of" integer)
    cross join lateral (
      select x ->> 'key' as key, (x ->> 'hour')::integer as hour, (x ->> 'weekday')::integer as weekday
        from jsonb_array_elements(p_habits) x
       where x ->> 'screen' = l.screen and (x ->> 'subject_id') is not distinct from l.subject_id::text
       order by (x ->> 'days')::integer desc, x ->> 'key'
       limit 1
    ) h
   where l.screen <> c_register
     and l.screen <> all (c_menu)
     -- A page about one record only with its record: a visit to a Workspace
     -- document keeps no record of which (lib/habits/screens.ts), and a
     -- link to "a document" could not be opened.
     and (l.subject_id is not null or position('[' in l.screen) = 0)
     and (not v_strict or l.days * 4 >= l."of" * 3)
     and not exists (
       select 1 from public.habit_arrangement p
        where p.user_id = p_user and p.school_id = p_school and p.kind = 'pin' and p.ended_at is null
          and p.key = l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
     )
     and not exists (
       select 1 from public.habit_arrangement c
        where c.user_id = p_user and c.school_id = p_school and c.kind = 'change' and c.ended_at is null
          and c.key = 'link:' || l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
     )
     and not exists (
       select 1 from public.habit_arrangement d
        where d.user_id = p_user and d.school_id = p_school and d.kind = 'dismissed'
          and d.key = 'link:' || l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
          and (d.started_at at time zone 'Asia/Kolkata')::date > p_night - 28
     )
   order by l.days desc, l.screen, l.subject_id
   limit 1;
  if not found then
    return;
  end if;

  insert into public.habit_arrangement (school_id, user_id, kind, key, value, because)
  values (
    p_school, p_user, 'change', 'link:' || v_pick.dest,
    jsonb_strip_nulls(jsonb_build_object(
      'slot', 'link', 'screen', v_pick.screen, 'subject_kind', v_pick.subject_kind, 'subject_id', v_pick.subject_id,
      'habit', v_pick.habit, 'hour', v_pick.hour, 'weekday', v_pick.weekday, 'night', p_night
    )),
    format('Suggested because you opened it on %s of the %s days you used Rahat in the last three weeks', v_pick.days, v_pick."of")
  );
end;
$$;
revoke execute on function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb) is
  'The suggested Quick links of a member of staff after a night''s summary (decision 9): a suggestion ends once its page is pinned, is no longer a habit, or a pin needs its place; one new suggestion at most a week, into an empty place of the four, from the night''s link scores, never the register, never a page the side menu already holds (one already suggested ends, "in the menu"), never a page about one record without its record, never a page put back in the last four weeks, at three quarters of the days after two put back; nothing while an exit is in force. Called only by the habits functions.';

-- ─── §3 the Library and laboratory kind keeps the library ───────────────────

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
           'health.see', 'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
           'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
           'documents.issue_forms', 'documents.issue_other', 'circulars.receive'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.see',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.see',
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
     'Librarian and laboratory staff: finds any child and keeps the library.',
     array['library.manage'],
     'school', false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge: finds any child, and keeps the buses, their routes and stops, and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'driver', 'custom', 'Driver',
     'Drives a school bus: signs in to see their own bus of the day, its stops with the times, and which child gets on and off where. Opens nothing else of the school.',
     '{}'::text[],
     'school', true),
    (s, 'marshal', 'custom', 'Marshal',
     'Bus marshal, conductor and bus attendant, who looks after the children on a school bus: signs in to see their own bus of the day, its stops with the times, and which child gets on and off where. Opens nothing else of the school.',
     '{}'::text[],
     'school', true),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

update public.staff_kinds k
   set description = 'Librarian and laboratory staff: finds any child and keeps the library.'
 where k.built_in_key = 'library_lab'
   and k.description = 'Librarian and laboratory staff: finds any child and, when built, keeps the library.';

-- ─── §4 one more copy of a title, given as it is added ──────────────────────

create or replace function public.library_give_new_copy(
  p_school uuid, p_title text, p_author text, p_student uuid, p_staff uuid,
  p_on date default null, p_due date default null
)
returns table (loan_id uuid, due_on date)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_title text := public.library_words(p_title);
  v_author text := public.library_words(p_author);
  v_listed text;
  v_book uuid;
  v_copy uuid;
begin
  if p_school is null or p_school not in (select public.schools_i_keep_library()) then
    raise exception 'not whoever keeps this library' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_title is null or char_length(v_title) > 200 or char_length(v_author) > 200 then
    raise exception 'a title, and no words too long to keep' using errcode = 'check_violation', hint = 'library_words';
  end if;

  -- The lock library_add_books() and library_give_by_title() take, so a book is never added twice.
  perform pg_advisory_xact_lock(hashtextextended('library.books:' || p_school::text, 0));

  -- The author as the list has it, by the rule of library_give_by_title().
  select min(b.author) into v_listed
    from public.library_books b
   where b.school_id = p_school and lower(b.title) = lower(v_title)
  having count(distinct lower(coalesce(b.author, ''))) = 1 and bool_and(b.author is null or v_author is null);
  if not found then
    v_listed := v_author;
  end if;

  select b.id into v_book from public.library_books b
   where b.school_id = p_school
     and lower(b.title) = lower(v_title) and lower(coalesce(b.author, '')) = lower(coalesce(v_listed, ''))
   order by b.created_at, b.id
   limit 1;
  if v_book is null then
    insert into public.library_books (school_id, title, author) values (p_school, v_title, v_author) returning id into v_book;
  elsif v_author is not null then
    -- The list takes the author it lacked. No other book of this title and
    -- author can be there: it would have been the one found.
    update public.library_books set author = v_author where id = v_book and author is null;
  end if;
  insert into public.library_copies (school_id, book_id) values (p_school, v_book) returning id into v_copy;

  -- A refusal here (too many books out, the person not at the school) takes the new copy back with it.
  return query select i.loan_id, i.due_on from public.library_issue(v_copy, p_student, p_staff, p_on, p_due) i;
end;
$$;
revoke execute on function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date) from public, anon;
grant execute on function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date) to authenticated;
comment on function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date) is
  'Adds one more copy of a title, with no accession number yet, and gives that copy: the answer "New copy" when the Library page asks which copy is being given. Never takes a copy already in the list. For whoever keeps the library; every rule of the loan is library_issue()''s.';
