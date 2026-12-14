-- The lines Rahat adds to a child's memory page (the memory page plan, DB2;
-- Harsh, 14 December 2026). Two kinds, each kept apart:
--
-- 1. Rahat's short lines repeating colleagues' notes ("Mother prefers calls
--    after 6 pm", from Mr Rao's note of 12 October). Harsh's answer 2a: they
--    show at once, each naming its note, and any reader can press Wrong,
--    which hides the line for everyone. Rahat only repeats what someone
--    wrote, so a line is drawn from one note for the record and nothing
--    else: never a private diary. A reader sees a line only while they may
--    read its note and the note still holds (not replaced, not marked no
--    longer true: its until_on is empty while it holds); the table rule on record_notes decides that, so a line
--    never reaches anyone its note does not.
--
-- 2. Pattern lines with clear proof in the child's records ("Maths fell in
--    each of his last three tests: 52, 44, 38"; "Absent on 4 of the last 6
--    Mondays"). Harsh's rule: a pattern is shown only to people who may read
--    all of the data it is built from. Each pattern keeps the marks and
--    attendance rows that prove it, and a reader sees it only when the table
--    rules on marks and attendance hand them every one of those rows. So a
--    subject teacher sees his own subject's pattern and not another's, and
--    the admin never sees one built on an unpublished mark. A pattern that
--    stops being true is ended by the nightly check and disappears. "Not
--    useful" hides a pattern for the person who pressed it alone.
--
-- Rahat's server writes both, through two functions only the service role
-- may run; no person writes a line. Staff press Wrong and Not useful through
-- two insert-only tables whose triggers fill in who and when. Parents read
-- none of this: what reaches a family goes through "Tell the parent"
-- (DB4 of the plan).
--
-- Its reverse, supabase/reverse/20261214030000_child_memory_lines.sql, drops
-- the tables and functions.

-- ── Rahat's lines repeating notes ─────────────────────────────────────────

create table public.child_note_lines (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  note_id uuid not null,
  body text not null,
  -- Which model wrote the words, from lib/ai-models.ts.
  model text not null,
  made_at timestamptz not null default now(),
  unique (id, school_id),
  unique (note_id, body),
  foreign key (note_id, school_id) references public.record_notes (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  constraint child_note_lines_body check (char_length(btrim(body)) between 1 and 300)
);
create index child_note_lines_student on public.child_note_lines (school_id, student_id);

-- Which notes Rahat has read for lines, so a note is read once; a note with
-- nothing to repeat keeps its row with no lines.
create table public.child_note_reads (
  note_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  lines integer not null,
  read_at timestamptz not null default now(),
  foreign key (note_id, school_id) references public.record_notes (id, school_id) on delete cascade
);

-- One row per line someone marked Wrong: the line is then hidden for everyone.
create table public.child_note_line_wrongs (
  line_id uuid primary key references public.child_note_lines(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid,
  staff_name text,
  wrong_at timestamptz not null default now()
);

-- The note a line repeats, for the read rule of a line marked Wrong, which
-- the line's own rule no longer shows. Internal: it answers only staff of
-- the line's school.
create or replace function public.child_note_line_note(p_line uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.note_id from public.child_note_lines l
  where l.id = p_line and public.is_school_staff(l.school_id);
$$;
revoke execute on function public.child_note_line_note(uuid) from public, anon;
grant execute on function public.child_note_line_note(uuid) to authenticated;

-- Whether someone marked a line Wrong, for the line's read rule; a function,
-- so the two tables' rules don't read each other in a loop. Internal: it
-- answers only staff of the line's school.
create or replace function public.child_note_line_is_wrong(p_line uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.child_note_line_wrongs w
    where w.line_id = p_line and public.is_school_staff(w.school_id)
  );
$$;
revoke execute on function public.child_note_line_is_wrong(uuid) from public, anon;
grant execute on function public.child_note_line_is_wrong(uuid) to authenticated;

alter table public.child_note_lines enable row level security;
alter table public.child_note_reads enable row level security;
alter table public.child_note_line_wrongs enable row level security;

-- A line shows while its note holds and the reader may read the note, and
-- nobody marked it Wrong. The subquery on record_notes runs under the
-- reader's own table rules.
create policy child_note_lines_read on public.child_note_lines
  for select to authenticated
  using (
    not public.child_note_line_is_wrong(id)
    and exists (
      select 1 from public.record_notes n
      where n.id = note_id
        and n.replaced_at is null
        and n.until_on is null
    )
  );

-- Wrong: any member of staff who reads the line. The trigger below says who.
create policy child_note_line_wrongs_insert on public.child_note_line_wrongs
  for insert to authenticated
  with check (
    public.is_school_staff(school_id)
    and exists (
      select 1 from public.child_note_lines l
      where l.id = child_note_line_wrongs.line_id and l.school_id = child_note_line_wrongs.school_id
    )
  );

-- Whoever may read the note sees who marked its line Wrong, and when.
create policy child_note_line_wrongs_read on public.child_note_line_wrongs
  for select to authenticated
  using (exists (select 1 from public.record_notes n where n.id = public.child_note_line_note(line_id)));

create or replace function public.child_note_line_wrongs_who() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.staff_id := public.my_staff_id(new.school_id);
  new.staff_name := (select st.full_name from public.staff st where st.id = new.staff_id);
  new.wrong_at := now();
  return new;
end;
$$;
revoke execute on function public.child_note_line_wrongs_who() from public, anon, authenticated;
create trigger child_note_line_wrongs_who before insert on public.child_note_line_wrongs
  for each row execute function public.child_note_line_wrongs_who();

grant select on public.child_note_lines to authenticated;
grant select, insert (line_id, school_id) on public.child_note_line_wrongs to authenticated;

-- Rahat's server records what it read in one note: its lines (none, one or a
-- few). Only a current note on a child can be read; a note already read is
-- left as it was. A line over 300 letters is left out rather than failing
-- the note, so no note is read again night after night. A line someone
-- marked Wrong on an earlier version of the same note is not written again
-- when the corrected version is read, so Wrong holds through corrections.
create or replace function public.child_note_lines_record(p_note uuid, p_lines text[], p_model text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_note public.record_notes;
  v_body text;
  v_count integer := 0;
begin
  select * into v_note from public.record_notes where id = p_note;
  if v_note.id is null or v_note.student_id is null or v_note.replaced_at is not null
     or v_note.until_on is not null then
    raise exception 'not a current note on a child' using hint = 'child_note_not_current';
  end if;
  if exists (select 1 from public.child_note_reads r where r.note_id = p_note) then
    return 0;
  end if;
  foreach v_body in array coalesce(p_lines, '{}'::text[]) loop
    if char_length(btrim(coalesce(v_body, ''))) between 1 and 300
       and not exists (
         select 1
           from public.child_note_line_wrongs w
           join public.child_note_lines l on l.id = w.line_id
           join public.record_notes n on n.id = l.note_id
          where n.chain_id = v_note.chain_id
            and lower(btrim(l.body)) = lower(btrim(v_body))
       ) then
      insert into public.child_note_lines (school_id, student_id, note_id, body, model)
      values (v_note.school_id, v_note.student_id, p_note, btrim(v_body), p_model)
      on conflict (note_id, body) do nothing;
      if found then
        v_count := v_count + 1;
      end if;
    end if;
  end loop;
  insert into public.child_note_reads (note_id, school_id, lines) values (p_note, v_note.school_id, v_count);
  return v_count;
end;
$$;
revoke execute on function public.child_note_lines_record(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.child_note_lines_record(uuid, text[], text) to service_role;

-- The notes Rahat has still to read, for the nightly run: current notes on a
-- child with no read row, oldest first.
create or replace function public.child_notes_to_read(p_limit integer)
returns table (note_id uuid, school_id uuid, student_id uuid, body text, writer_name text, about_on date)
language sql stable security definer set search_path = '' as $$
  select n.id, n.school_id, n.student_id, n.body, n.writer_name, n.about_on
  from public.record_notes n
  where n.student_id is not null and n.replaced_at is null
    and n.until_on is null
    and not exists (select 1 from public.child_note_reads r where r.note_id = n.id)
  order by n.noted_at
  limit greatest(0, least(coalesce(p_limit, 50), 500));
$$;
revoke execute on function public.child_notes_to_read(integer) from public, anon, authenticated;
grant execute on function public.child_notes_to_read(integer) to service_role;

-- ── Pattern lines ─────────────────────────────────────────────────────────

create table public.child_patterns (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- Which check found it: marks falling in one subject, a weekday the child
  -- keeps missing, a long absence, attendance under the school's rule.
  kind text not null,
  subject_id uuid,
  -- The same pattern from night to night: the kind and its subject or weekday.
  key text not null,
  -- The numbers and dates the line is worded from.
  facts jsonb not null,
  -- The records that prove it; the read rule checks the reader sees every one.
  mark_ids uuid[] not null default '{}',
  attendance_ids uuid[] not null default '{}',
  found_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  checked_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (id, school_id),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  constraint child_patterns_kind check (kind in ('marks_falling', 'weekday_absence', 'long_absence', 'attendance_below_rule')),
  constraint child_patterns_proof check (cardinality(mark_ids) + cardinality(attendance_ids) > 0)
);
create unique index child_patterns_open on public.child_patterns (school_id, student_id, key) where ended_at is null;
create index child_patterns_student on public.child_patterns (school_id, student_id) where ended_at is null;

-- "Not useful": one person's hide.
create table public.child_pattern_hides (
  pattern_id uuid not null references public.child_patterns(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (pattern_id, user_id)
);

-- Whether the person signed in hid a pattern, for the pattern's read rule;
-- a function, so the two tables' rules don't read each other in a loop.
create or replace function public.child_pattern_hidden_by_me(p_pattern uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.child_pattern_hides h
    where h.pattern_id = p_pattern and h.user_id = (select auth.uid())
  );
$$;
revoke execute on function public.child_pattern_hidden_by_me(uuid) from public, anon;
grant execute on function public.child_pattern_hidden_by_me(uuid) to authenticated;

alter table public.child_patterns enable row level security;
alter table public.child_pattern_hides enable row level security;

-- A pattern shows to a member of staff of the school while it holds, when
-- the table rules on marks and attendance hand them every row behind it, and
-- they have not hidden it.
create policy child_patterns_read on public.child_patterns
  for select to authenticated
  using (
    ended_at is null
    and public.is_school_staff(school_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
    and not public.child_pattern_hidden_by_me(id)
  );

create policy child_pattern_hides_own on public.child_pattern_hides
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.child_patterns p where p.id = pattern_id)
  );

grant select on public.child_patterns to authenticated;
grant select, insert (pattern_id), delete on public.child_pattern_hides to authenticated;

-- Rahat's server records one child's patterns after a night's checks: each
-- found pattern is kept (the same key updates its numbers and proof), each
-- open pattern not found again ends. Every proving row must be this child's,
-- at this school.
create or replace function public.child_patterns_record(p_school uuid, p_student uuid, p_found jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_keys text[] := '{}';
  v_marks uuid[];
  v_att uuid[];
begin
  if jsonb_typeof(coalesce(p_found, '[]'::jsonb)) <> 'array' then
    raise exception 'patterns must be a list' using hint = 'child_patterns_list';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_found, '[]'::jsonb)) loop
    v_marks := coalesce(array(select jsonb_array_elements_text(v_item -> 'mark_ids'))::uuid[], '{}');
    v_att := coalesce(array(select jsonb_array_elements_text(v_item -> 'attendance_ids'))::uuid[], '{}');
    if exists (
      select 1 from unnest(v_marks) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id and x.school_id = p_school and x.student_id = p_student)
    ) or exists (
      select 1 from unnest(v_att) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id and x.school_id = p_school and x.student_id = p_student)
    ) then
      raise exception 'a pattern names a record that is not this child''s' using hint = 'child_patterns_proof';
    end if;
    v_keys := v_keys || (v_item ->> 'key');
    update public.child_patterns
       set facts = v_item -> 'facts', mark_ids = v_marks, attendance_ids = v_att, checked_at = now(),
           subject_id = nullif(v_item ->> 'subject_id', '')::uuid
     where school_id = p_school and student_id = p_student and key = v_item ->> 'key' and ended_at is null;
    if not found then
      insert into public.child_patterns (school_id, student_id, kind, subject_id, key, facts, mark_ids, attendance_ids)
      values (p_school, p_student, v_item ->> 'kind', nullif(v_item ->> 'subject_id', '')::uuid, v_item ->> 'key',
              v_item -> 'facts', v_marks, v_att);
    end if;
  end loop;
  update public.child_patterns
     set ended_at = now()
   where school_id = p_school and student_id = p_student and ended_at is null
     and not (key = any (v_keys));
  insert into public.child_pattern_checks (student_id, school_id, checked_on)
  values (p_student, p_school, (now() at time zone 'Asia/Kolkata')::date)
  on conflict (student_id) do update set checked_on = excluded.checked_on;
  return cardinality(v_keys);
end;
$$;
revoke execute on function public.child_patterns_record(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.child_patterns_record(uuid, uuid, jsonb) to service_role;

-- Which children the nightly checks have looked at today (India), so each
-- child is checked once a day however often the clock runs.
create table public.child_pattern_checks (
  student_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  checked_on date not null,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade
);
alter table public.child_pattern_checks enable row level security;

-- Rahat's server reads the children not yet checked today, with what the
-- checks need: published marks out of a total, with their subject and date,
-- and the last 120 days of attendance. Only children still at the school.
create or replace function public.child_patterns_to_check(p_limit integer)
returns table (school_id uuid, student_id uuid, first_name text, marks jsonb, attendance jsonb)
language sql stable security definer set search_path = '' as $$
  select stu.school_id, stu.id, split_part(btrim(stu.full_name), ' ', 1),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'subjectId', s.id, 'subjectName', s.name,
        'on', coalesce(a.conducted_on, (a.published_at at time zone 'Asia/Kolkata')::date),
        'obtained', m.obtained_marks, 'max', a.max_marks))
      from public.marks m
      join public.assessments a on a.id = m.assessment_id and a.school_id = m.school_id
      join public.teaching_groups tg on tg.id = a.teaching_group_id and tg.school_id = a.school_id
      join public.subjects s on s.id = tg.subject_id and s.school_id = tg.school_id
      where m.student_id = stu.id and m.school_id = stu.school_id
        and m.obtained_marks is not null and a.published_at is not null
        and a.archived_at is null and a.grading = 'marks' and a.max_marks > 0
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'day', x.day, 'status', x.status))
      from public.attendance x
      where x.student_id = stu.id and x.school_id = stu.school_id
        and x.day > (now() at time zone 'Asia/Kolkata')::date - 120
    ), '[]'::jsonb)
  from public.students stu
  left join public.child_pattern_checks c on c.student_id = stu.id
  where stu.archived_at is null
    and coalesce(public.child_recorded_last_day(stu.school_id, stu.id) >= (now() at time zone 'Asia/Kolkata')::date, true)
    and exists (select 1 from public.enrollments e where e.student_id = stu.id and e.school_id = stu.school_id and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date))
    and (c.checked_on is null or c.checked_on < (now() at time zone 'Asia/Kolkata')::date)
  order by c.checked_on nulls first, stu.id
  limit greatest(least(p_limit, 500), 0);
$$;
revoke execute on function public.child_patterns_to_check(integer) from public, anon, authenticated;
grant execute on function public.child_patterns_to_check(integer) to service_role;

comment on table public.child_note_lines is
  'Rahat''s short lines repeating one note for the record on a child (the memory page, Harsh 14 December 2026): read by whoever may read the note while it holds, hidden for everyone once marked Wrong; written only by child_note_lines_record().';
comment on table public.child_patterns is
  'Pattern lines with proof in a child''s records (the memory page, Harsh 14 December 2026): read by a member of staff only when the table rules hand them every mark and attendance row behind it; written only by child_patterns_record().';
