-- The staff handover package (the leaving plan, L16a; Part 10; the owner's
-- answer of 29 November 2026 to section 7.1's question 3, and the answer key
-- of ten checks approved by Harsh on 3 December 2026, with option (a) for how
-- a new holder finds their part).
--
-- WHY THIS EXISTS. Mrs Gupta teaches Hindi to 6-A, 6-B, 6-C, 7-A and 7-B and
-- is Class teacher of 6-B; her last day is Thursday 31 December 2026. Mr
-- Verma takes Hindi in 6-A and 6-C from Friday 1 January. Until now he started
-- with nothing from her: no note of what is half-done, and no list of what
-- she handed him. Rahat now keeps a package for her, one part for each piece
-- of her work, each opening to whoever took that piece, on the day they took
-- it. The same holds for anyone on the staff (Harsh, 3 December 2026): an
-- accountant who heads Finance and holds its Payslips job has a part for each.
--
-- WHAT IT DOES.
--   §1 handover_notes: the note she writes for each part, during her notice
--      period. Each save is a new row and the newest is the note; nothing is
--      changed or deleted. No role reads or writes the table itself: the
--      functions below are the only way in.
--   §2 handover_parts_on(school, leaver, today, user): her parts, as that
--      user may see them on that day. Her parts are what she held on her last
--      day: each class she taught (her lessons running that day, and any class
--      Apply handed over for her), each Class teacher post, each headship and
--      each job of a switched-on department. Each part has one row for each
--      person who took it from the day after her last day (whoever Apply or
--      "Give her the rest" gave a class to, else a colleague whose own lessons
--      of the class begin after her last day when Apply handed it to nobody;
--      whoever holds the Class teacher post, the headship or the job from
--      then on), opening on the day they took it and never before the day
--      after her last day, counting only takers still on the staff, or one
--      row with nobody when nobody has taken it. A class closed by the day
--      after her last day is no part. The admin sees every row; she sees
--      every row until the end of her last day; anyone else sees only the
--      rows naming them, from the day they open, while they are on the staff.
--      Her diary, her chats with Rahat, her skills and habits, her leave and
--      her pay are never part of it (docs/memory.md, decision 3).
--   §3 handover_package(school, leaver): §2 for the signed-in person today.
--   §4 handover_files(school, leaver): her working files that passed on the
--      day after her last day (leaver_files), to the admin and to whoever
--      received them, so they appear in that person's parts.
--   §5 my_handovers(school): for the signed-in person's home page, each
--      leaver whose parts they hold, for the first 14 days from the day the
--      first of them opened (Harsh's option (a), 3 December 2026).
--   §6 write_handover_note_on() and write_handover_note(): she writes or
--      changes a part's note from the day her last day is saved to the end of
--      that day; an empty note clears it.

set lock_timeout = '5s';

-- ─── §1 her notes ───────────────────────────────────────────────────────────

create table public.handover_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The member of staff who is leaving and wrote it.
  leaver_id uuid not null,
  -- Which part: a class (teaching group), a Class teacher post (Section), a
  -- headship (department) or a job (department job).
  part text not null,
  ref uuid not null,
  body text not null,
  written_at timestamptz not null default clock_timestamp(),
  foreign key (leaver_id, school_id) references public.staff (id, school_id) on delete cascade,
  constraint handover_notes_part_check check (part in ('group', 'class_teacher', 'head', 'job')),
  constraint handover_notes_body_check check (body = btrim(body) and char_length(body) <= 2000)
);
comment on table public.handover_notes is
  'A leaving member of staff''s handover note for each part of her work (the staff handover package, L16): each save a new row, the newest the note, an empty one clearing it; never changed or deleted. Read and written only through handover_parts_on() and write_handover_note_on().';
create index handover_notes_leaver_idx on public.handover_notes (school_id, leaver_id, part, ref, written_at desc);
alter table public.handover_notes enable row level security;
-- No grant to anon, authenticated or service_role: the functions below are the way in.

-- ─── §2 her parts, as a user may see them ──────────────────────────────────

create or replace function public.handover_parts_on(p_school uuid, p_leaver uuid, p_today date, p_user uuid)
returns table (part text, ref uuid, dept_id uuid, holder_id uuid, holder_name text, opens_on date, note text, noted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_leaver_user uuid;
  v_sees_all boolean;
  v_day date;
begin
  select st.left_on, st.user_id into v_left, v_leaver_user
    from public.staff st where st.id = p_leaver and st.school_id = p_school;
  if p_today is null or p_user is null or v_left is null then
    return;
  end if;
  -- The day a taker must still hold a piece on: today, or the day after her
  -- last day while that is still to come.
  v_day := greatest(p_today, v_left + 1);

  -- The school's admin on that day sees every part; so does she, up to the
  -- end of her last day, while she writes her notes.
  v_sees_all := exists (
      select 1 from public.staff st
       where st.school_id = p_school and st.user_id = p_user and st.role = 'admin'
         and (st.joined_on is null or st.joined_on <= p_today)
         and (st.left_on is null or st.left_on >= p_today))
    or (p_user = v_leaver_user and p_today <= v_left);

  return query
  with parts as (
    -- Each class she taught on her last day, and each class Apply handed over for her.
    select 'group'::text as part, l.teaching_group_id as ref, null::uuid as dept_id
      from public.lessons l
      join public.academic_sessions ses on ses.id = l.session_id and ses.school_id = l.school_id
      join public.teaching_groups tg on tg.id = l.teaching_group_id and tg.school_id = l.school_id
     where l.school_id = p_school and l.staff_id = p_leaver
       and l.valid_from <= v_left and coalesce(l.valid_to, ses.ends_on) >= v_left
       and (tg.closed_on is null or tg.closed_on > v_left + 1)
    union
    select 'group', c.teaching_group_id, null::uuid
      from public.notice_plan_changes c
      join public.teaching_groups tg on tg.id = c.teaching_group_id and tg.school_id = c.school_id
     where c.school_id = p_school and c.leaver_id = p_leaver and c.kind = 'group' and c.last_change <> 'given_back'
       and (tg.closed_on is null or tg.closed_on > v_left + 1)
    union
    -- Each Class teacher post she held on her last day.
    select 'class_teacher', ra.section_id, null::uuid
      from public.responsibility_assignments ra
     where ra.school_id = p_school and ra.staff_id = p_leaver and ra.code = 'class_teacher' and ra.section_id is not null
       and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
    union
    -- Each headship of a switched-on department she held on her last day.
    select 'head', m.department_id, m.department_id
      from public.department_members m
      join public.departments d on d.id = m.department_id and d.school_id = m.school_id
     where m.school_id = p_school and m.staff_id = p_leaver and m.is_head and d.is_on
       and m.head_from <= v_left
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_left
    union
    -- Each job of a switched-on department she held on her last day.
    select 'job', j.job_id, m.department_id
      from public.department_members m
      join public.department_member_jobs j on j.member_id = m.id and j.school_id = m.school_id
      join public.department_jobs dj on dj.id = j.job_id and dj.school_id = j.school_id and dj.retired_at is null
      join public.departments d on d.id = m.department_id and d.school_id = m.school_id
     where m.school_id = p_school and m.staff_id = p_leaver and d.is_on
       and m.valid_from <= v_left and (m.valid_to is null or m.valid_to >= v_left)
  ),
  takers as (
    -- Whoever holds each piece now: on today, or on the day after her last
    -- day while that is still to come. Someone who held a piece for a while
    -- and has given it up no longer counts (#1200 review), and the day a
    -- taker's part opens is the day they began to hold it.
    --
    -- A class: the colleague Apply or "Give her the rest" gave it to, from
    -- that day, while a lesson of it Apply gave them still runs ...
    select 'group'::text as part, c.teaching_group_id as ref, c.staff_id as holder_id, c.from_on as from_on
      from public.notice_plan_changes c
     where c.school_id = p_school and c.leaver_id = p_leaver and c.kind = 'group' and c.last_change <> 'given_back'
       and exists (
         select 1 from public.lessons l
           join public.academic_sessions ses on ses.id = l.session_id and ses.school_id = l.school_id
          where l.school_id = p_school and l.teaching_group_id = c.teaching_group_id and l.staff_id = c.staff_id
            and coalesce(l.valid_to, ses.ends_on) >= v_day)
    union all
    -- ... else, when nobody Apply named still teaches it, each colleague
    -- whose own lessons of it begin after her last day and still run.
    select 'group', l.teaching_group_id, l.staff_id, l.valid_from
      from public.lessons l
      join public.academic_sessions ses on ses.id = l.session_id and ses.school_id = l.school_id
     where l.school_id = p_school and l.staff_id <> p_leaver and l.valid_from > v_left
       and coalesce(l.valid_to, ses.ends_on) >= v_day
       and l.teaching_group_id in (select p.ref from parts p where p.part = 'group')
       and not exists (
         select 1 from public.notice_plan_changes c
           join public.lessons cl on cl.school_id = c.school_id and cl.teaching_group_id = c.teaching_group_id and cl.staff_id = c.staff_id
           join public.academic_sessions cses on cses.id = cl.session_id and cses.school_id = cl.school_id
          where c.school_id = p_school and c.leaver_id = p_leaver and c.kind = 'group'
            and c.teaching_group_id = l.teaching_group_id and c.last_change <> 'given_back'
            and coalesce(cl.valid_to, cses.ends_on) >= v_day)
    union all
    -- A Class teacher post: whoever holds it now, from their first day in it.
    select 'class_teacher', ra.section_id, ra.staff_id, ra.valid_from
      from public.responsibility_assignments ra
     where ra.school_id = p_school and ra.code = 'class_teacher' and ra.staff_id <> p_leaver
       and (ra.valid_to is null or ra.valid_to >= v_day)
       and ra.section_id in (select p.ref from parts p where p.part = 'class_teacher')
    union all
    -- A headship: whoever heads the department now, from their first day as head.
    select 'head', m.department_id, m.staff_id, m.head_from
      from public.department_members m
     where m.school_id = p_school and m.is_head and m.staff_id <> p_leaver
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_day
       and m.department_id in (select p.ref from parts p where p.part = 'head')
    union all
    -- A job: whoever holds it in the department now, from the day they were
    -- given it (in India time, never before they joined the department), so
    -- a colleague given it during her notice period takes it from the day
    -- after her last day, as the day-after card counts them.
    select 'job', x.job_id, x.staff_id, x.given_on
      from (
        select j.job_id, m.staff_id, m.valid_to,
               greatest(m.valid_from, (j.created_at at time zone 'Asia/Kolkata')::date) as given_on
          from public.department_member_jobs j
          join public.department_members m on m.id = j.member_id and m.school_id = j.school_id
         where j.school_id = p_school and m.staff_id <> p_leaver
           and j.job_id in (select p.ref from parts p where p.part = 'job')
      ) x
     where x.valid_to is null or x.valid_to >= v_day
  ),
  holders as (
    -- A taker counts only while on the staff, from the day it opens (or
    -- today, if later) on, as the day-after card counts a hand-over: a part
    -- whose only taker has left waits with the admin again.
    select x.part, x.ref, x.holder_id, x.opens_on
      from (
        select t.part, t.ref, t.holder_id, greatest(min(t.from_on), v_left + 1) as opens_on
          from takers t
         group by t.part, t.ref, t.holder_id
      ) x
      join public.staff hs on hs.id = x.holder_id and hs.school_id = p_school
     where hs.left_on is null or hs.left_on >= greatest(x.opens_on, p_today)
  ),
  rows_ as (
    select p.part, p.ref, p.dept_id, h.holder_id, h.opens_on
      from parts p
      left join holders h on h.part = p.part and h.ref = p.ref
  ),
  notes as (
    select distinct on (n.part, n.ref) n.part, n.ref, n.body, n.written_at
      from public.handover_notes n
     where n.school_id = p_school and n.leaver_id = p_leaver
     order by n.part, n.ref, n.written_at desc, n.id desc
  )
  select r.part, r.ref, r.dept_id, r.holder_id,
         coalesce(nullif(btrim(hs.full_name), ''), hs.email) as holder_name,
         r.opens_on, nullif(n.body, '') as note, case when n.body <> '' then n.written_at end as noted_at
    from rows_ r
    left join public.staff hs on hs.id = r.holder_id and hs.school_id = p_school
    left join notes n on n.part = r.part and n.ref = r.ref
   where v_sees_all
      or (hs.user_id = p_user and r.opens_on <= p_today
          and (hs.joined_on is null or hs.joined_on <= p_today))
   order by r.part, r.ref, r.opens_on nulls first, r.holder_id;
end;
$$;
revoke execute on function public.handover_parts_on(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.handover_parts_on(uuid, uuid, date, uuid) is
  'A leaving member of staff''s handover package as a user may see it on a day (L16): one row for each part of her work on her last day (a class, a Class teacher post, a headship or a job of a switched-on department) and each person who holds it now, having taken it after her last day (or one with nobody), with the day it opens to them and her newest note. The admin sees every row, she sees every row up to the end of her last day, anyone else only the rows naming them from the day they open while on the staff. Called only by handover_package(), my_handovers() and write_handover_note_on().';

-- ─── §3 for the package page ───────────────────────────────────────────────

create or replace function public.handover_package(p_school uuid, p_leaver uuid)
returns table (part text, ref uuid, dept_id uuid, holder_id uuid, holder_name text, opens_on date, note text, noted_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.part, p.ref, p.dept_id, p.holder_id, p.holder_name, p.opens_on, p.note, p.noted_at
    from public.handover_parts_on(p_school, p_leaver, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid())) p
   where public.is_school_staff(p_school);
$$;
revoke execute on function public.handover_package(uuid, uuid) from public, anon;
grant execute on function public.handover_package(uuid, uuid) to authenticated;
comment on function public.handover_package(uuid, uuid) is
  'The signed-in member of staff''s view of a leaver''s handover package today (handover_parts_on()): every part for the admin and, up to her last day, for the leaver; only their own parts, once open, for whoever took them; nothing for anyone else (L16).';

-- ─── §4 her working files ──────────────────────────────────────────────────

create or replace function public.handover_files(p_school uuid, p_leaver uuid)
returns table (document_id uuid, passed_to uuid, passed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, lf.passed_to, lf.passed_at
    from public.leaver_files lf
    cross join lateral unnest(lf.passed_documents) as d(id)
   where lf.school_id = p_school and lf.staff_id = p_leaver and lf.passed_at is not null
     and public.is_school_staff(p_school)
     and (public.is_admin(p_school) or lf.passed_to = (select auth.uid()))
   order by d.id;
$$;
revoke execute on function public.handover_files(uuid, uuid) from public, anon;
grant execute on function public.handover_files(uuid, uuid) to authenticated;
comment on function public.handover_files(uuid, uuid) is
  'A leaver''s working files that passed on the day after her last day (leaver_files), for her handover package: to the admin, and to whoever received them, so they appear in that person''s parts and nobody else''s (L16).';

-- ─── §5 for the new holder's home page ─────────────────────────────────────

create or replace function public.my_handovers_on(p_school uuid, p_today date, p_user uuid)
returns table (leaver_id uuid, leaver_name text, left_on date, opens_on date, parts integer)
language sql stable security definer set search_path = '' as $$
  select lv.id, coalesce(nullif(btrim(lv.full_name), ''), lv.email), lv.left_on, min(p.opens_on), count(*)::integer
    from public.staff lv
    cross join lateral public.handover_parts_on(p_school, lv.id, p_today, p_user) p
    join public.staff hs on hs.id = p.holder_id and hs.school_id = p_school and hs.user_id = p_user
   where p.opens_on <= p_today and (hs.joined_on is null or hs.joined_on <= p_today)
     and lv.school_id = p_school and lv.left_on is not null
     and lv.left_on < p_today and lv.left_on >= p_today - 400
     and lv.user_id is distinct from p_user
   group by lv.id, lv.full_name, lv.email, lv.left_on
  having p_today < min(p.opens_on) + 14
   order by min(p.opens_on), lv.id;
$$;
revoke execute on function public.my_handovers_on(uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.my_handovers_on(uuid, date, uuid) is
  'For a user on a day: each leaver whose handover parts they hold, opened by that day, for the first 14 days from the day the first opened (Harsh''s option (a), 3 December 2026), with how many parts (L16). Called only by my_handovers().';

create or replace function public.my_handovers(p_school uuid)
returns table (leaver_id uuid, leaver_name text, left_on date, opens_on date, parts integer)
language sql stable security definer set search_path = '' as $$
  select h.leaver_id, h.leaver_name, h.left_on, h.opens_on, h.parts
    from public.my_handovers_on(p_school, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid())) h
   where public.is_school_staff(p_school);
$$;
revoke execute on function public.my_handovers(uuid) from public, anon;
grant execute on function public.my_handovers(uuid) to authenticated;
comment on function public.my_handovers(uuid) is
  'The signed-in member of staff''s handovers today (my_handovers_on()), for the line on their home page (L16).';

-- ─── §6 she writes a note ──────────────────────────────────────────────────

create or replace function public.write_handover_note_on(p_school uuid, p_user uuid, p_today date, p_part text, p_ref uuid, p_body text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_left date;
  v_body text := btrim(coalesce(p_body, ''));
begin
  select st.id, st.left_on into v_me, v_left
    from public.staff st
   where st.school_id = p_school and st.user_id = p_user
     and (st.joined_on is null or st.joined_on <= p_today)
     and st.left_on is not null and st.left_on >= p_today
   order by st.left_on
   limit 1;
  if v_me is null or v_left is null or p_today > v_left then
    raise exception 'only a member of staff whose last day is saved writes handover notes, up to the end of that day'
      using errcode = 'insufficient_privilege', hint = 'handover_not_leaving';
  end if;
  if not exists (
    select 1 from public.handover_parts_on(p_school, v_me, p_today, p_user) p
     where p.part = p_part and p.ref = p_ref) then
    raise exception 'that is not a part of your work'
      using errcode = 'check_violation', hint = 'handover_not_her_part';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'a handover note is at most 2000 characters'
      using errcode = 'check_violation', hint = 'handover_note_too_long';
  end if;
  insert into public.handover_notes (school_id, leaver_id, part, ref, body)
  values (p_school, v_me, p_part, p_ref, v_body);
end;
$$;
revoke execute on function public.write_handover_note_on(uuid, uuid, date, text, uuid, text) from public, anon, authenticated, service_role;
comment on function public.write_handover_note_on(uuid, uuid, date, text, uuid, text) is
  'A leaving member of staff writes or changes the note for one part of her handover package (L16), from the day her last day is saved to the end of that day; an empty note clears it. Each save is a new row of handover_notes. Called only by write_handover_note().';

create or replace function public.write_handover_note(p_school uuid, p_part text, p_ref uuid, p_body text)
returns void
language sql security definer set search_path = '' as $$
  select public.write_handover_note_on(p_school, (select auth.uid()), (now() at time zone 'Asia/Kolkata')::date, p_part, p_ref, p_body);
$$;
revoke execute on function public.write_handover_note(uuid, text, uuid, text) from public, anon;
grant execute on function public.write_handover_note(uuid, text, uuid, text) to authenticated;
comment on function public.write_handover_note(uuid, text, uuid, text) is
  'The signed-in member of staff writes the note for a part of her handover package today (write_handover_note_on(), L16).';

reset lock_timeout;
