-- Part B of a staff member's page, "What Rahat has learned" (the memory page
-- plan, DB3; Harsh's decision 4 of 14 December 2026): lines about how she
-- works, each with its proof, found by fixed nightly checks in her work
-- records. Harsh's words: "Part A and Part B are shown together. I want every
-- employee of the school to be able to view Mrs. Sharma's page", and "Mrs.
-- Sharma can delete things from part B". So:
--
-- 1. Every member of the school's staff reads her open lines (not a parent,
--    not another school), whatever records the proof came from: a line states
--    numbers and dates only, never the records themselves.
-- 2. Only she deletes one of her lines, through staff_pattern_delete(); a
--    deleted line never comes back, whatever the checks find later (check 6:
--    "Mrs Sharma deletes 'Usually the substitute for 8-B Maths', and it does
--    not come back"). Not the admin, not the principal.
-- 3. Part B holds only how she works, never a line that counts lateness or
--    slowness (Harsh, 14 December 2026, answer 3b (a)). The kinds are fixed
--    below: the substitutions she usually takes, the time of day she usually
--    takes a Section's attendance register, and answering parents the same
--    day; the page words each one from fixed words that never count anything
--    late (lib/staff-page/learned-words.ts).
-- 4. The checks read her work records only: substitutions she took, the
--    attendance marks she saved (the attendance register itself, whose
--    marker and time the database stamps, never the request), and her replies to
--    families' messages. Never her private diary (personal_memory) and never
--    her chats with Rahat (check 7).
--
-- Rahat's server writes the lines through two functions only the service
-- role may run, as the child's lines do (20261214030000); no person writes
-- one. Its reverse, supabase/reverse/20261214040000_staff_memory_lines.sql,
-- drops the tables and functions.

create table public.staff_patterns (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- Which check found it.
  kind text not null,
  -- The same line from night to night: the kind and where it applies.
  key text not null,
  -- The numbers, dates and names the line is worded from.
  facts jsonb not null,
  -- The records that prove it, each checked as hers when it is written.
  substitution_ids uuid[] not null default '{}',
  attendance_ids uuid[] not null default '{}',
  request_ids uuid[] not null default '{}',
  found_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  checked_at timestamptz not null default now(),
  -- The nightly check no longer finds it.
  ended_at timestamptz,
  -- She deleted it; a deleted key is never written again.
  deleted_at timestamptz,
  unique (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  constraint staff_patterns_kind check (kind in ('usual_substitution', 'register_time', 'parent_replies')),
  constraint staff_patterns_key check (char_length(key) between 1 and 200),
  -- Each kind is proved by its own records and no others.
  constraint staff_patterns_proof check (
    (kind = 'usual_substitution' and cardinality(substitution_ids) > 0
      and cardinality(attendance_ids) = 0 and cardinality(request_ids) = 0)
    or (kind = 'register_time' and cardinality(attendance_ids) > 0
      and cardinality(substitution_ids) = 0 and cardinality(request_ids) = 0)
    or (kind = 'parent_replies' and cardinality(request_ids) > 0
      and cardinality(substitution_ids) = 0 and cardinality(attendance_ids) = 0)
  )
);
create unique index staff_patterns_open on public.staff_patterns (school_id, staff_id, key)
  where ended_at is null and deleted_at is null;
create index staff_patterns_staff on public.staff_patterns (school_id, staff_id)
  where ended_at is null and deleted_at is null;

alter table public.staff_patterns enable row level security;

-- Every member of the school's staff reads her lines while they hold and she
-- has not deleted them.
create policy staff_patterns_read on public.staff_patterns
  for select to authenticated
  using (ended_at is null and deleted_at is null and public.is_school_staff(school_id));

grant select (id, school_id, staff_id, kind, key, facts, found_on, checked_at, ended_at, deleted_at) on public.staff_patterns to authenticated;

-- She deletes one of her own lines. Anyone else, the admin included, is
-- refused; a line already gone is refused too, so a second press says so.
create or replace function public.staff_pattern_delete(p_pattern uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff_patterns p
     set deleted_at = now()
   where p.id = p_pattern
     and p.deleted_at is null
     and p.ended_at is null
     and p.staff_id = public.my_staff_id(p.school_id);
  if not found then
    raise exception 'only she deletes a line of her own page' using errcode = 'insufficient_privilege', hint = 'staff_pattern_not_hers';
  end if;
end;
$$;
revoke execute on function public.staff_pattern_delete(uuid) from public, anon;
grant execute on function public.staff_pattern_delete(uuid) to authenticated;

-- Which members of staff the nightly checks have looked at today (India), so
-- each is checked once a day however often the clock runs.
create table public.staff_pattern_checks (
  staff_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  checked_on date not null,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade
);
alter table public.staff_pattern_checks enable row level security;

-- Rahat's server records one person's lines after a night's checks: each found
-- line is kept (the same key updates its numbers and proof), each open line
-- not found again ends, and a key she deleted is never written again. Every
-- proving record must be hers, at this school: a substitution she took and
-- nobody called off, an attendance mark the register says she saved, a
-- family's message she answered.
create or replace function public.staff_patterns_record(p_school uuid, p_staff uuid, p_found jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_keys text[] := '{}';
  v_subs uuid[];
  v_marks uuid[];
  v_requests uuid[];
  v_count integer := 0;
begin
  if jsonb_typeof(coalesce(p_found, '[]'::jsonb)) <> 'array' then
    raise exception 'lines must be a list' using hint = 'staff_patterns_list';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school) then
    raise exception 'not a member of this school''s staff' using hint = 'staff_patterns_staff';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_found, '[]'::jsonb)) loop
    v_subs := coalesce(array(select jsonb_array_elements_text(v_item -> 'substitution_ids'))::uuid[], '{}');
    v_marks := coalesce(array(select jsonb_array_elements_text(v_item -> 'attendance_ids'))::uuid[], '{}');
    v_requests := coalesce(array(select jsonb_array_elements_text(v_item -> 'request_ids'))::uuid[], '{}');
    if exists (
      select 1 from unnest(v_subs) as x(id)
      where not exists (
        select 1 from public.substitutions su
        where su.id = x.id and su.school_id = p_school and su.staff_id = p_staff and su.cancelled_at is null
      )
    ) or exists (
      select 1 from unnest(v_marks) as x(id)
      where not exists (
        select 1 from public.attendance a
        where a.id = x.id and a.school_id = p_school and a.marked_by = p_staff
      )
    ) or exists (
      select 1 from unnest(v_requests) as x(id)
      where not exists (
        select 1 from public.requests r
        join public.request_messages m on m.request_id = r.id and m.school_id = r.school_id
        where r.id = x.id and r.school_id = p_school and r.asker_kind = 'family'
          and m.side = 'recipient' and m.author_staff_id = p_staff
      )
    ) then
      raise exception 'a line names a record that is not hers' using hint = 'staff_patterns_proof';
    end if;
    v_keys := v_keys || (v_item ->> 'key');
    -- A key she deleted stays deleted.
    if exists (
      select 1 from public.staff_patterns p
      where p.school_id = p_school and p.staff_id = p_staff and p.key = v_item ->> 'key' and p.deleted_at is not null
    ) then
      continue;
    end if;
    update public.staff_patterns
       set kind = v_item ->> 'kind', facts = v_item -> 'facts', substitution_ids = v_subs, attendance_ids = v_marks,
           request_ids = v_requests, checked_at = now()
     where school_id = p_school and staff_id = p_staff and key = v_item ->> 'key'
       and ended_at is null and deleted_at is null;
    if not found then
      insert into public.staff_patterns (school_id, staff_id, kind, key, facts, substitution_ids, attendance_ids, request_ids)
      values (p_school, p_staff, v_item ->> 'kind', v_item ->> 'key', v_item -> 'facts', v_subs, v_marks, v_requests);
    end if;
    v_count := v_count + 1;
  end loop;
  update public.staff_patterns
     set ended_at = now()
   where school_id = p_school and staff_id = p_staff and ended_at is null and deleted_at is null
     and not (key = any (v_keys));
  insert into public.staff_pattern_checks (staff_id, school_id, checked_on)
  values (p_staff, p_school, (now() at time zone 'Asia/Kolkata')::date)
  on conflict (staff_id) do update set checked_on = excluded.checked_on;
  return v_count;
end;
$$;
revoke execute on function public.staff_patterns_record(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.staff_patterns_record(uuid, uuid, jsonb) to service_role;

-- Rahat's server reads the members of staff not yet checked today, still at
-- the school, with their work records of the last 120 days and nothing else:
-- the substitutions they took (not called off), with the teaching group and
-- day; the first moment each day they saved a mark in a Section's attendance
-- register, counting only a register she started (no earlier mark in it that
-- day is anyone else's, so correcting one child's mark late in a colleague's
-- register is not taking it) and only marks saved on the register's own day (a
-- mark taken back is gone from the register, and one caught up a day later
-- says nothing about when she takes it); and when they first answered each family's
-- message, beside when it was sent. No diary, no chat with Rahat, no leave,
-- no pay.
create or replace function public.staff_patterns_to_check(p_limit integer)
returns table (school_id uuid, staff_id uuid, substitutions jsonb, registers jsonb, replies jsonb)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.id,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', su.id, 'on', su.on_date, 'groupId', l.teaching_group_id) order by su.on_date)
      from public.substitutions su
      join public.lessons l on l.id = su.lesson_id and l.school_id = su.school_id
      where su.staff_id = st.id and su.school_id = st.school_id and su.cancelled_at is null
        and su.on_date > (now() at time zone 'Asia/Kolkata')::date - 120
        and su.on_date < (now() at time zone 'Asia/Kolkata')::date
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('attendanceId', f.id, 'sectionId', f.section_id, 'day', f.day, 'at', f.marked_at) order by f.day)
      from (
        select distinct on (a.section_id, a.day) a.id, a.section_id, a.day, a.marked_at
        from public.attendance a
        where a.marked_by = st.id and a.school_id = st.school_id
          and a.day > (now() at time zone 'Asia/Kolkata')::date - 120
          and a.day < (now() at time zone 'Asia/Kolkata')::date
          and (a.marked_at at time zone 'Asia/Kolkata')::date = a.day
        order by a.section_id, a.day, a.marked_at
      ) f
      where not exists (
        select 1 from public.attendance o
        where o.section_id = f.section_id and o.day = f.day and o.school_id = st.school_id
          and o.marked_at < f.marked_at and o.marked_by is distinct from st.id
      )
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('requestId', q.id, 'sentAt', q.sent_at, 'answeredAt', q.answered_at) order by q.sent_at)
      from (
        select r.id, r.sent_at, min(m.sent_at) as answered_at
        from public.requests r
        join public.request_messages m on m.request_id = r.id and m.school_id = r.school_id
        where r.school_id = st.school_id and r.asker_kind = 'family'
          and m.side = 'recipient' and m.author_staff_id = st.id
          and r.sent_at > now() - interval '120 days'
        group by r.id, r.sent_at
      ) q
    ), '[]'::jsonb)
  from public.staff st
  left join public.staff_pattern_checks c on c.staff_id = st.id
  where (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (c.checked_on is null or c.checked_on < (now() at time zone 'Asia/Kolkata')::date)
  order by c.checked_on nulls first, st.id
  limit greatest(least(p_limit, 500), 0);
$$;
revoke execute on function public.staff_patterns_to_check(integer) from public, anon, authenticated;
grant execute on function public.staff_patterns_to_check(integer) to service_role;

comment on table public.staff_patterns is
  'Part B of a staff member''s page, what Rahat learned about how she works (the memory page, Harsh 14 December 2026): read by every member of the school''s staff, deleted only by her through staff_pattern_delete(), never a line that counts lateness; written only by staff_patterns_record() from her work records.';
