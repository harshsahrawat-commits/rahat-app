-- Apply on the plan for the notice period: the admin hands a leaving
-- teacher's classes over from the day after her last day (the leaving plan,
-- docs/leaving-plan.md, Part 3 and pull request L6; the owner's answers 2
-- and A (a) of 29 November 2026).
--
-- WHY THIS EXISTS. Mrs Gupta's last day is Thursday 31 December. She teaches
-- Hindi to 6-A, 6-B, 6-C, 7-A and 7-B, 30 periods a week, and is Class
-- teacher of 6-B. Until now her last day ended her teaching assignments and
-- her Class teacher post, but her lessons stayed hers in the timetable
-- (#1106): from Friday 1 January her periods would go untaught, and only the
-- Substitution page's warning (L3) said so. Rahat's plan for the notice
-- period, which comes in the pull request after this one, proposes who takes
-- each class, the one- or two-lesson swaps that would let a colleague take
-- more, the next Class teacher and what is left for a new teacher. The admin
-- chooses, and Apply (here) makes it so, from the day after her last day.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes.
--   §1 notice_plan_changes: one row for each class (teaching group), Class
--      teacher post or swapped lesson Apply handed over, with the lessons,
--      teaching assignments and post it made, so a later change of her last
--      day can move them. Read by the admin, the leaver herself and the
--      colleague named; written only by the functions below.
--   §2 apply_notice_plan(staff, groups, class_teachers), the admin's alone,
--      all or nothing, from the day after her last day (or tomorrow once that
--      has passed, or the colleague's first day at the school if later):
--        - a swap the admin approved moves each of the colleague's lessons it
--          names to its new period from that day: the lesson ends the day
--          before, and the same class, teacher and room run in the new period
--          from then; nothing the admin did not name moves;
--        - each of her lessons of a class given to a colleague ends the day
--          before, and the colleague's runs from then with the same period,
--          day and room; one not begun by then is the colleague's whole;
--          covers of hers on those days are called off (notice_plan);
--        - the colleague gets a teaching assignment from then, for whichever
--          days no assignment of theirs to the class covers already;
--        - the Class teacher post her last day ended goes to the colleague
--          from then, with no end;
--        - every check the guards make is made (a clash for the colleague, a
--          room or Section taken), and anything refused applies nothing.
--      Each class and post is handed over once; "Give her the rest" (L12)
--      calls it again for what is left, to the new teacher.
--   §3 Her last day moved, or cleared: what Apply handed over follows it.
--      Moving Mrs Gupta's last day to Sunday 31 January gives January back
--      to her: her lessons run to the new last day, the colleagues', the
--      swapped lessons', their assignments and the post begin the day after
--      it (check 10). Clearing her last day gives back everything not begun.
--      What has begun stays as it is. A change the guards refuse moves
--      nothing and marks the rows kept; the last day itself is always saved.
--      Two triggers, named so they run in the right place among the other
--      last-day triggers (triggers on one event run in name order): one
--      before staff_left_back() (a later or cleared day), so the colleague's
--      post has moved before her own is given back; one after
--      staff_left_ends_assignments() (an earlier day), so her post has ended
--      before the colleague's starts sooner.
--
-- RACES. Apply takes the lock on her staff row that the admin's Save of a
-- last day takes, so the two never cross: whichever comes second sees the
-- other.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a new table, a new
-- function, two new triggers that do nothing until Apply has been pressed,
-- and one more reason a substitution may be called off (notice_plan).
--
-- The reverse is supabase/reverse/20261201120000_notice_plan_apply.sql.

set lock_timeout = '10s';

-- A substitution Apply (or a moved last day) calls off gets a reason of its
-- own, notice_plan, so the substitute is not told the class's teacher is on
-- leave, which is what plan_applied (the long-leave plan) says. Adding a
-- value is safe for the deployed app: no row carries it until Apply runs.
alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied', 'plan_ended', 'notice_plan'));
-- Like lesson_ended, notice_plan may be called off by nobody in particular:
-- a last day saved by Rahat itself, with no member of staff signed in.
alter table public.substitutions drop constraint substitutions_cancelled_check;
alter table public.substitutions add constraint substitutions_cancelled_check check (
  (cancelled_at is null) = (cancelled_why is null)
  and (cancelled_at is not null or cancelled_by is null)
  and (cancelled_at is null or cancelled_by is not null or cancelled_why in ('lesson_ended', 'notice_plan'))
);

-- ─── §1 what Apply handed over ──────────────────────────────────────────────

create table public.notice_plan_changes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The member of staff who is leaving.
  leaver_id uuid not null,
  -- A class (teaching group) handed to a colleague, a Section's Class teacher
  -- post, or one of the colleague's own lessons a swap moved to another
  -- period so they could take a class.
  kind text not null,
  teaching_group_id uuid,
  section_id uuid,
  lesson_id uuid,
  to_weekday smallint,
  to_period_id uuid,
  -- The colleague who takes it, or whose lesson moved, and the first day.
  staff_id uuid not null,
  from_on date not null,
  -- The lessons ended the day before from_on, each with where it ran before
  -- ([{id, to_was}]; to_was null: no end): hers for a class, the colleague's
  -- own for a swap.
  ended jsonb not null default '[]',
  -- The lessons made to run from from_on: the colleague's for a class, the
  -- moved lesson in its new period for a swap.
  made_lessons uuid[] not null default '{}',
  -- Her lessons not begun by from_on, given to the colleague whole.
  whole_lessons uuid[] not null default '{}',
  -- The colleague's teaching assignments it made, and the Class teacher post.
  assignment_ids uuid[] not null default '{}',
  post_id uuid,
  applied_by uuid not null,
  applied_at timestamptz not null default now(),
  -- applied; moved (her last day moved, and it with it); kept (her last day
  -- moved, and the school's rules refused moving it); given_back (her last
  -- day cleared before it began).
  last_change text not null default 'applied',
  changed_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (leaver_id, school_id) references public.staff (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (applied_by, school_id) references public.staff (id, school_id),
  foreign key (teaching_group_id, school_id) references public.teaching_groups (id, school_id),
  foreign key (section_id, school_id) references public.sections (id, school_id),
  foreign key (lesson_id, school_id) references public.lessons (id, school_id),
  constraint notice_plan_changes_kind_check check (
    (kind = 'group' and teaching_group_id is not null and section_id is null and lesson_id is null)
    or (kind = 'class_teacher' and section_id is not null and teaching_group_id is null and lesson_id is null)
    or (kind = 'move' and lesson_id is not null and to_weekday between 1 and 6 and to_period_id is not null
        and teaching_group_id is not null and section_id is null)
  ),
  constraint notice_plan_changes_change_check check (last_change in ('applied', 'moved', 'kept', 'given_back')),
  constraint notice_plan_changes_ended_check check (jsonb_typeof(ended) = 'array')
);
comment on table public.notice_plan_changes is
  'What Apply on the plan for the notice period handed over from the day after a leaver''s last day (docs/leaving.md, "The plan for the notice period"): a class or a Class teacher post to a colleague, or a colleague''s own lesson moved by a swap the admin approved, with what it made so a moved last day moves it. Read by the admin, the leaver and the colleague named; written only by apply_notice_plan() and the last-day triggers.';

alter table public.notice_plan_changes enable row level security;
-- Each class and each post is handed over once while it stands; a lesson moves once.
create unique index notice_plan_changes_group_uq on public.notice_plan_changes (leaver_id, teaching_group_id)
  where kind = 'group' and last_change <> 'given_back';
create unique index notice_plan_changes_post_uq on public.notice_plan_changes (leaver_id, section_id)
  where kind = 'class_teacher' and last_change <> 'given_back';
create unique index notice_plan_changes_move_uq on public.notice_plan_changes (lesson_id)
  where kind = 'move' and last_change <> 'given_back';
create index notice_plan_changes_leaver_idx on public.notice_plan_changes (leaver_id, school_id);
create index notice_plan_changes_staff_idx on public.notice_plan_changes (staff_id, school_id);
create index notice_plan_changes_applied_by_idx on public.notice_plan_changes (applied_by, school_id);
create index notice_plan_changes_group_idx on public.notice_plan_changes (teaching_group_id, school_id);
create index notice_plan_changes_section_idx on public.notice_plan_changes (section_id, school_id);
create index notice_plan_changes_lesson_idx on public.notice_plan_changes (lesson_id, school_id);
create index notice_plan_changes_school_idx on public.notice_plan_changes (school_id, applied_at);

revoke all on public.notice_plan_changes from anon, authenticated, service_role;
grant select on public.notice_plan_changes to authenticated;

create policy notice_plan_changes_read on public.notice_plan_changes for select to authenticated
  using (
    public.is_admin(school_id)
    or leaver_id = public.my_staff_id(school_id)
    or staff_id = public.my_staff_id(school_id)
  );

-- ─── §2 Apply ───────────────────────────────────────────────────────────────

-- Hands over the classes and Class teacher posts the admin chose for a
-- member of staff who has a last day, all or nothing. p_groups:
-- [{group, staff, moves?: [{lesson, weekday, period}]}], where moves are the
-- swap the admin approved; p_class_teachers: [{section, staff}]. Returns how
-- many classes and posts it handed over.
create or replace function public.apply_notice_plan(p_staff uuid, p_groups jsonb, p_class_teachers jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_groups jsonb := case when jsonb_typeof(p_groups) = 'array' then p_groups when p_groups is null then '[]'::jsonb end;
  v_posts jsonb := case when jsonb_typeof(p_class_teachers) = 'array' then p_class_teachers when p_class_teachers is null then '[]'::jsonb end;
  v_her record;
  v_me uuid;
  v_item jsonb;
  v_move jsonb;
  v_moves jsonb;
  v_group uuid;
  v_section uuid;
  v_staff uuid;
  v_who record;
  v_from date;
  v_l record;
  v_new uuid;
  v_ended jsonb;
  v_made uuid[];
  v_whole uuid[];
  v_assign uuid[];
  v_open boolean;
  v_last date;
  v_gap record;
  v_r record;
  v_period uuid;
  v_weekday integer;
  v_count integer := 0;
  v_pass integer;
  v_pending jsonb := '[]'::jsonb;
begin
  -- The lock the admin's Save of her last day takes, so the two never cross.
  select st.id, st.school_id, st.left_on into v_her
    from public.staff st where st.id = p_staff
     for no key update;
  if not found then
    raise exception 'no such member of staff'
      using errcode = 'check_violation', hint = 'notice_plan_unknown';
  end if;
  v_me := public.my_staff_id(v_her.school_id);
  if v_me is null or not public.is_admin(v_her.school_id) then
    raise exception 'only the admin applies the plan for a leaver''s classes'
      using errcode = 'insufficient_privilege', hint = 'notice_plan_not_admin';
  end if;
  if v_her.left_on is null then
    raise exception 'she has no last day at the school'
      using errcode = 'check_violation', hint = 'notice_plan_no_last_day';
  end if;
  if v_groups is null or v_posts is null
     or jsonb_array_length(v_groups) + jsonb_array_length(v_posts) = 0
     or jsonb_array_length(v_groups) > 60 or jsonb_array_length(v_posts) > 20 then
    raise exception 'say which classes and posts the plan hands over, at least one'
      using errcode = 'check_violation', hint = 'notice_plan_items';
  end if;

  -- Every check the guards make, as for any writer that asks for them.
  perform set_config('rahat.checked_writer', 'notice_plan', true);

  -- Two passes: every lesson a swap moves leaves its period (pass 1) before
  -- any moved lesson or class arrives (between passes, then pass 2).
  for v_pass in 1..2 loop
  for v_item in select e from jsonb_array_elements(v_groups) as e loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'group', '') !~ c_uuid or coalesce(v_item ->> 'staff', '') !~ c_uuid
       or (v_item ? 'moves' and jsonb_typeof(v_item -> 'moves') <> 'array')
       or jsonb_array_length(coalesce(v_item -> 'moves', '[]'::jsonb)) > 2 then
      raise exception 'each class names the class, the colleague, and at most two lessons a swap moves'
        using errcode = 'check_violation', hint = 'notice_plan_items';
    end if;
    v_group := (v_item ->> 'group')::uuid;
    v_staff := (v_item ->> 'staff')::uuid;
    v_moves := coalesce(v_item -> 'moves', '[]'::jsonb);
    if exists (
      select 1 from public.notice_plan_changes c
      where c.leaver_id = v_her.id and c.kind = 'group' and c.teaching_group_id = v_group and c.last_change <> 'given_back'
    ) then
      raise exception 'this class is already handed over (group %)', v_group
        using errcode = 'check_violation', hint = 'notice_plan_applied_already';
    end if;
    select st.role, st.left_on, st.joined_on into v_who
      from public.staff st where st.id = v_staff and st.school_id = v_her.school_id;
    if not found or v_staff = v_her.id or v_who.role = 'admin' then
      raise exception 'a colleague on the school''s staff takes it (group %)', v_group
        using errcode = 'check_violation', hint = 'notice_plan_colleague';
    end if;
    if v_who.left_on is not null then
      raise exception 'the colleague is leaving the school too (group %)', v_group
        using errcode = 'check_violation', hint = 'notice_plan_colleague_leaving';
    end if;
    v_from := greatest(v_her.left_on + 1, v_today + 1, coalesce(v_who.joined_on, v_her.left_on + 1));

    -- The swap the admin approved: each named lesson of the colleague's moves to its new period from then.
    if v_pass = 1 then
    for v_move in select e from jsonb_array_elements(v_moves) as e loop
      if jsonb_typeof(v_move) <> 'object' or coalesce(v_move ->> 'lesson', '') !~ c_uuid
         or coalesce(v_move ->> 'period', '') !~ c_uuid or coalesce(v_move ->> 'weekday', '') !~ '^[1-6]$' then
        raise exception 'each lesson a swap moves names the lesson, the day and the period'
          using errcode = 'check_violation', hint = 'notice_plan_items';
      end if;
      v_period := (v_move ->> 'period')::uuid;
      v_weekday := (v_move ->> 'weekday')::integer;
      select l.id, l.school_id, l.session_id, l.period_id, l.weekday, l.teaching_group_id, l.room_id, l.valid_from, l.valid_to
        into v_l
        from public.lessons l
        join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
       where l.id = (v_move ->> 'lesson')::uuid and l.school_id = v_her.school_id and l.staff_id = v_staff
         and coalesce(l.valid_to, s.ends_on) >= v_from
       for update of l;
      if not found then
        raise exception 'a swap moves only a lesson of the colleague''s that runs then (group %)', v_group
          using errcode = 'check_violation', hint = 'notice_plan_move_not_theirs';
      end if;
      if v_l.valid_from >= v_from then
        raise exception 'the lesson does not begin until then; the admin changes it in the timetable (group %)', v_group
          using errcode = 'check_violation', hint = 'notice_plan_move_not_begun';
      end if;
      if (v_l.weekday = v_weekday and v_l.period_id = v_period) or not exists (
        select 1 from public.timetable_periods tp
        where tp.id = v_period and tp.school_id = v_her.school_id and tp.session_id = v_l.session_id
      ) then
        raise exception 'a swap moves a lesson to another period of its session (group %)', v_group
          using errcode = 'check_violation', hint = 'notice_plan_items';
      end if;
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'notice_plan'
       where s.lesson_id = v_l.id and s.school_id = v_her.school_id and s.cancelled_at is null and s.on_date >= v_from;
      update public.lessons set valid_to = v_from - 1 where id = v_l.id;
      v_pending := v_pending || jsonb_build_array(jsonb_build_object('l', to_jsonb(v_l), 'weekday', v_weekday, 'period', v_period, 'staff', v_staff, 'from', v_from));
    end loop;
    continue;
    end if;

    -- Her lessons of the class, from then.
    v_ended := '[]'::jsonb;
    v_made := '{}';
    v_whole := '{}';
    v_open := false;
    v_last := null;
    for v_l in
      select l.id, l.school_id, l.session_id, l.period_id, l.weekday, l.teaching_group_id, l.room_id,
             l.valid_from, l.valid_to, coalesce(l.valid_to, s.ends_on) as runs_to
        from public.lessons l
        join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
       where l.school_id = v_her.school_id and l.teaching_group_id = v_group and l.staff_id = v_her.id
         and coalesce(l.valid_to, s.ends_on) >= v_from
       order by l.weekday, l.period_id, l.valid_from
       for update of l
    loop
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'notice_plan'
       where s.lesson_id = v_l.id and s.school_id = v_her.school_id and s.cancelled_at is null and s.on_date >= v_from;
      if v_l.valid_from < v_from then
        update public.lessons set valid_to = v_from - 1 where id = v_l.id;
        insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
        values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_staff, v_l.room_id, v_from, v_l.valid_to)
        returning id into v_new;
        v_ended := v_ended || jsonb_build_array(jsonb_build_object('id', v_l.id, 'to_was', v_l.valid_to, 'made', v_new));
        v_made := v_made || v_new;
      else
        -- Not begun by then: the lesson itself is the colleague's.
        update public.lessons set staff_id = v_staff where id = v_l.id;
        v_whole := v_whole || v_l.id;
      end if;
      v_open := v_open or v_l.valid_to is null;
      v_last := greatest(coalesce(v_last, v_l.runs_to), v_l.runs_to);
    end loop;
    if v_last is null then
      raise exception 'she teaches this class no lesson after her last day (group %)', v_group
        using errcode = 'check_violation', hint = 'notice_plan_not_hers';
    end if;

    -- Their teaching assignment from then, for whichever days none of theirs to the class covers already.
    v_assign := '{}';
    for v_gap in
      select lower(r) as from_on, case when upper_inf(r) then null else upper(r) - 1 end as to_on
        from unnest(
          datemultirange(daterange(v_from, case when v_open then null else v_last + 1 end, '[)'))
          - coalesce((
              select range_agg(daterange(ta.valid_from, ta.valid_to, '[]'))
                from public.teaching_assignments ta
               where ta.staff_id = v_staff and ta.teaching_group_id = v_group and ta.school_id = v_her.school_id
            ), '{}'::datemultirange)
        ) as r
    loop
      insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from, valid_to)
      values (v_her.school_id, v_staff, v_group, v_gap.from_on, v_gap.to_on)
      returning id into v_new;
      v_assign := v_assign || v_new;
    end loop;

    insert into public.notice_plan_changes
      (school_id, leaver_id, kind, teaching_group_id, staff_id, from_on, ended, made_lessons, whole_lessons, assignment_ids, applied_by)
    values
      (v_her.school_id, v_her.id, 'group', v_group, v_staff, v_from, v_ended, v_made, v_whole, v_assign, v_me);
    v_count := v_count + 1;
  end loop;
  if v_pass = 1 then
    -- Every lesson the swaps move has left its period: now each arrives in its new one.
    for v_move in select e from jsonb_array_elements(v_pending) as e loop
      v_staff := (v_move->>'staff')::uuid;
      v_from := (v_move->>'from')::date;
      insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
      values ((v_move->'l'->>'school_id')::uuid, (v_move->'l'->>'session_id')::uuid, (v_move->>'period')::uuid, (v_move->>'weekday')::smallint,
              (v_move->'l'->>'teaching_group_id')::uuid, v_staff, (v_move->'l'->>'room_id')::uuid, v_from, (v_move->'l'->>'valid_to')::date)
      returning id into v_new;
      insert into public.notice_plan_changes
        (school_id, leaver_id, kind, teaching_group_id, lesson_id, to_weekday, to_period_id, staff_id, from_on, ended, made_lessons, applied_by)
      values
        (v_her.school_id, v_her.id, 'move', (v_move->'l'->>'teaching_group_id')::uuid, (v_move->'l'->>'id')::uuid, (v_move->>'weekday')::smallint,
         (v_move->>'period')::uuid, v_staff, v_from,
         jsonb_build_array(jsonb_build_object('id', (v_move->'l'->>'id')::uuid, 'to_was', (v_move->'l'->>'valid_to')::date)), array[v_new], v_me);
    end loop;
  end if;
  end loop;

  for v_item in select e from jsonb_array_elements(v_posts) as e loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'section', '') !~ c_uuid or coalesce(v_item ->> 'staff', '') !~ c_uuid then
      raise exception 'each post names the Section and the colleague'
        using errcode = 'check_violation', hint = 'notice_plan_items';
    end if;
    v_section := (v_item ->> 'section')::uuid;
    v_staff := (v_item ->> 'staff')::uuid;
    if exists (
      select 1 from public.notice_plan_changes c
      where c.leaver_id = v_her.id and c.kind = 'class_teacher' and c.section_id = v_section and c.last_change <> 'given_back'
    ) then
      raise exception 'this Section''s Class teacher post is already handed over (section %)', v_section
        using errcode = 'check_violation', hint = 'notice_plan_applied_already';
    end if;
    select st.role, st.left_on, st.joined_on into v_who
      from public.staff st where st.id = v_staff and st.school_id = v_her.school_id;
    if not found or v_staff = v_her.id or v_who.role = 'admin' then
      raise exception 'a colleague on the school''s staff takes it (section %)', v_section
        using errcode = 'check_violation', hint = 'notice_plan_colleague';
    end if;
    if v_who.left_on is not null then
      raise exception 'the colleague is leaving the school too (section %)', v_section
        using errcode = 'check_violation', hint = 'notice_plan_colleague_leaving';
    end if;
    -- The post her last day ended: she holds it on that day.
    select ra.id into v_r
      from public.responsibility_assignments ra
     where ra.school_id = v_her.school_id and ra.section_id = v_section and ra.code = 'class_teacher'
       and ra.staff_id = v_her.id
       and ra.valid_from <= v_her.left_on and (ra.valid_to is null or ra.valid_to >= v_her.left_on);
    if not found then
      raise exception 'she is not this Section''s Class teacher on her last day (section %)', v_section
        using errcode = 'check_violation', hint = 'notice_plan_not_hers';
    end if;
    v_from := greatest(v_her.left_on + 1, v_today + 1, coalesce(v_who.joined_on, v_her.left_on + 1));
    insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
    values (v_her.school_id, v_staff, 'class_teacher', v_section, v_from)
    returning id into v_new;
    insert into public.notice_plan_changes (school_id, leaver_id, kind, section_id, staff_id, from_on, post_id, applied_by)
    values (v_her.school_id, v_her.id, 'class_teacher', v_section, v_staff, v_from, v_new, v_me);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke execute on function public.apply_notice_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.apply_notice_plan(uuid, jsonb, jsonb) to authenticated;
comment on function public.apply_notice_plan(uuid, jsonb, jsonb) is
  'Apply on the plan for the notice period, the admin''s alone, all or nothing: hands a leaver''s classes ([{group, staff, moves?}], moves being the swap the admin approved) and Class teacher posts ([{section, staff}]) to colleagues from the day after her last day (tomorrow once that has passed, or the colleague''s joining day), with every guard''s check made. Each class and post once.';

-- ─── §3 her last day moved or cleared: the handover follows it ─────────────

-- Moves one row of what Apply handed over to begin on p_from, or gives it
-- back when p_from is null (her last day cleared). Returns false, changing
-- nothing, when anything it made or ended was changed since Apply (by the
-- admin in the timetable): the admin's own change stands, as
-- staff_left_back() leaves a change made since. It also returns false when
-- a later day would pass the end of a part it handed over (a lesson or
-- teaching assignment with a set end before p_from): that part could not be
-- made again if the day later came back, so the row stays as it is (kept)
-- rather than lose it. A lesson of hers that was split at the handover day,
-- and that a sooner day reaches back before, goes back to the colleague
-- whole. Refusals by the guards are raised, for the trigger to catch.
-- Called only by notice_plan_follows_last_day().
create or replace function public.notice_plan_change_moves(p_change uuid, p_from date, p_me uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.notice_plan_changes;
  v_l record;
  v_e record;
  v_to date;
  v_a record;
  v_new uuid;
  v_made uuid[] := '{}';
  v_whole uuid[] := '{}';
  v_ended jsonb := '[]'::jsonb;
  v_assign uuid[] := '{}';
  v_kept_ended jsonb := '[]'::jsonb;
  v_why text := 'notice_plan';
begin
  select c.* into v_c from public.notice_plan_changes c where c.id = p_change for update;

  -- Changed since: each part is still as Apply (or the last move) left it, else nothing moves.
  if exists (
       select 1 from unnest(v_c.made_lessons) as m(id)
       where not exists (
         select 1 from public.lessons l
         where l.id = m.id and l.staff_id = v_c.staff_id and l.valid_from = v_c.from_on
           and (v_c.kind <> 'move' or (l.weekday = v_c.to_weekday and l.period_id = v_c.to_period_id))))
     or exists (
       select 1 from unnest(v_c.whole_lessons) as w(id)
       where not exists (select 1 from public.lessons l where l.id = w.id and l.staff_id = v_c.staff_id and l.valid_from >= v_c.from_on))
     or exists (
       select 1 from jsonb_to_recordset(v_c.ended) as x(id uuid, to_was date)
       where not exists (
         select 1 from public.lessons l
         where l.id = x.id and l.valid_to = case when x.to_was is null then v_c.from_on - 1 else least(x.to_was, v_c.from_on - 1) end))
     or exists (
       select 1 from unnest(v_c.assignment_ids) as a(id)
       where not exists (
         select 1 from public.teaching_assignments ta where ta.id = a.id and ta.staff_id = v_c.staff_id and ta.valid_from >= v_c.from_on))
     or (v_c.post_id is not null and not exists (
       select 1 from public.responsibility_assignments ra
       where ra.id = v_c.post_id and ra.staff_id = v_c.staff_id and ra.valid_from = v_c.from_on and ra.valid_to is null))
  then
    return false;
  end if;

  -- A later day that passes the set end of a part handed over would give that
  -- part back with no record to make it again, should the day come back
  -- sooner: the row stays as it is instead.
  if p_from is not null and (
       exists (
         select 1 from public.lessons l
           join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
          where (l.id = any (v_c.made_lessons) or l.id = any (v_c.whole_lessons))
            and coalesce(l.valid_to, s.ends_on) < p_from)
       or exists (
         select 1 from public.teaching_assignments ta
          where ta.id = any (v_c.assignment_ids) and ta.valid_to is not null and ta.valid_to < p_from))
  then
    return false;
  end if;

  -- A lesson of hers split at the handover day (her part, then the
  -- colleague's) that begins on or after the new day: the colleague's whole
  -- again, as it would have been had Apply used that day. The colleague's
  -- part is removed first, so the two never overlap. Only for a class: a
  -- swap's lesson is the colleague's own and stays where the swap put it.
  for v_e in
    select x.id, x.to_was, x.made, e.entry
      from jsonb_array_elements(v_c.ended) as e(entry),
           jsonb_to_record(e.entry) as x(id uuid, to_was date, made uuid)
  loop
    if p_from is not null and v_c.kind <> 'move' and v_e.made is not null
       and v_e.made = any (v_c.made_lessons)
       and exists (select 1 from public.lessons l where l.id = v_e.id and l.valid_from >= p_from) then
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = p_me, cancelled_why = v_why
       where s.lesson_id in (v_e.made, v_e.id) and s.cancelled_at is null;
      delete from public.lessons where id = v_e.made and school_id = v_c.school_id;
      update public.lessons set staff_id = v_c.staff_id, valid_to = v_e.to_was where id = v_e.id;
      v_c.made_lessons := array_remove(v_c.made_lessons, v_e.made);
      v_whole := v_whole || v_e.id;
    else
      v_kept_ended := v_kept_ended || jsonb_build_array(v_e.entry);
    end if;
  end loop;

  -- Her lessons that had not begun by then, the colleague's whole: hers again until the new day, or for good.
  for v_l in
    select l.id, l.school_id, l.session_id, l.period_id, l.weekday, l.teaching_group_id, l.room_id,
           l.valid_from, l.valid_to, coalesce(l.valid_to, s.ends_on) as runs_to
      from public.lessons l
      join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
     where l.id = any (v_c.whole_lessons) and l.school_id = v_c.school_id
     order by l.id
     for update of l
  loop
    if p_from is null or p_from > v_l.runs_to then
      -- Substitutions arranged for the colleague's lesson no longer apply.
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = p_me, cancelled_why = v_why
       where s.lesson_id = v_l.id and s.cancelled_at is null;
      update public.lessons set staff_id = v_c.leaver_id where id = v_l.id;
    elsif p_from > v_l.valid_from then
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = p_me, cancelled_why = v_why
       where s.lesson_id = v_l.id and s.cancelled_at is null and s.on_date < p_from;
      update public.lessons set staff_id = v_c.leaver_id, valid_to = p_from - 1 where id = v_l.id;
      insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
      values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_c.staff_id, v_l.room_id, p_from, v_l.valid_to)
      returning id into v_new;
      v_ended := v_ended || jsonb_build_array(jsonb_build_object('id', v_l.id, 'to_was', v_l.valid_to, 'made', v_new));
      v_made := v_made || v_new;
    else
      v_whole := v_whole || v_l.id;
    end if;
  end loop;

  -- What it made, beginning on from_on: later, sooner, or not at all.
  for v_l in
    select l.id, l.valid_from, coalesce(l.valid_to, s.ends_on) as runs_to
      from public.lessons l
      join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
     where l.id = any (v_c.made_lessons) and l.school_id = v_c.school_id
     order by l.id
     for update of l
  loop
    if p_from is null or p_from > v_l.runs_to then
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = p_me, cancelled_why = v_why
       where s.lesson_id = v_l.id and s.cancelled_at is null;
      -- Refused (lesson_has_cover) once a cover names it: then the handover stays.
      delete from public.lessons where id = v_l.id;
    else
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = p_me, cancelled_why = v_why
       where s.lesson_id = v_l.id and s.cancelled_at is null and s.on_date < p_from;
      update public.lessons set valid_from = p_from where id = v_l.id;
      v_made := v_made || v_l.id;
    end if;
  end loop;

  -- What it ended the day before from_on runs to the day before the new one, never past where it ran before.
  for v_e in select * from jsonb_to_recordset(v_kept_ended) as x(id uuid, to_was date) loop
    v_to := case
      when p_from is null then v_e.to_was
      when v_e.to_was is null then p_from - 1
      else least(v_e.to_was, p_from - 1)
    end;
    update public.substitutions s
       set cancelled_at = now(), cancelled_by = p_me, cancelled_why = v_why
     where s.lesson_id = v_e.id and s.cancelled_at is null and v_to is not null and s.on_date > v_to;
    update public.lessons set valid_to = v_to where id = v_e.id;
  end loop;

  for v_a in
    select ta.id, ta.valid_from, ta.valid_to from public.teaching_assignments ta
     where ta.id = any (v_c.assignment_ids) and ta.school_id = v_c.school_id
     order by ta.valid_from
     for update
  loop
    if p_from is null or (v_a.valid_to is not null and v_a.valid_to < p_from) then
      delete from public.teaching_assignments where id = v_a.id;
    else
      if v_a.valid_from = v_c.from_on or v_a.valid_from < p_from then
        update public.teaching_assignments set valid_from = p_from where id = v_a.id;
      end if;
      v_assign := v_assign || v_a.id;
    end if;
  end loop;

  if v_c.post_id is not null then
    if p_from is null then
      delete from public.responsibility_assignments where id = v_c.post_id and school_id = v_c.school_id;
    else
      update public.responsibility_assignments set valid_from = p_from where id = v_c.post_id and school_id = v_c.school_id;
    end if;
  end if;

  update public.notice_plan_changes
     set from_on = coalesce(p_from, from_on),
         made_lessons = case when p_from is null then made_lessons else v_made end,
         whole_lessons = case when p_from is null then whole_lessons else v_whole end,
         ended = case when p_from is null then ended else v_kept_ended || v_ended end,
         assignment_ids = case when p_from is null then assignment_ids else v_assign end,
         last_change = case when p_from is null then 'given_back' else 'moved' end,
         changed_at = now()
   where id = v_c.id;
  return true;
end;
$$;
revoke execute on function public.notice_plan_change_moves(uuid, date, uuid) from public, anon, authenticated, service_role;

create or replace function public.notice_plan_follows_last_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_sooner boolean := new.left_on is not null and new.left_on < old.left_on;
  v_me uuid;
  v_c record;
  v_from date;
  v_pass integer;
begin
  if not exists (
    select 1 from public.notice_plan_changes c
    where c.leaver_id = new.id and c.school_id = new.school_id and c.last_change <> 'given_back' and c.from_on > v_today
  ) then
    return null;
  end if;
  select st.id into v_me from public.staff st where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  -- Sooner: the swapped lessons first, so the colleague's own lesson has left
  -- the period before the class they take there begins sooner. Later or
  -- cleared: the classes first, the other way round.
  -- Twice: a swap row refused because another swap row of the same plan had not
  -- moved yet follows on the second pass.
  for v_pass in 1..2 loop
  for v_c in
    select c.id, c.from_on, c.kind, st.joined_on
      from public.notice_plan_changes c
      join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
     where c.leaver_id = new.id and c.school_id = new.school_id
       and c.last_change <> 'given_back' and c.from_on > v_today
     order by case when v_sooner then (c.kind <> 'move') else (c.kind = 'move') end, c.applied_at, c.id
     for update of c
  loop
    v_from := case
      when new.left_on is null then null
      else greatest(new.left_on + 1, v_today + 1, coalesce(v_c.joined_on, new.left_on + 1))
    end;
    if v_from is not distinct from v_c.from_on then
      continue;
    end if;
    -- Each row on its own: one the school's rules refuse, or one changed
    -- since Apply, stays as it is (kept), and the last day is still saved.
    begin
      if not public.notice_plan_change_moves(v_c.id, v_from, v_me) then
        update public.notice_plan_changes set last_change = 'kept', changed_at = now() where id = v_c.id;
      end if;
    exception when check_violation or unique_violation or exclusion_violation or foreign_key_violation then
      update public.notice_plan_changes set last_change = 'kept', changed_at = now() where id = v_c.id;
    end;
  end loop;
  end loop;
  return null;
end;
$$;
revoke execute on function public.notice_plan_follows_last_day() from public, anon, authenticated, service_role;
comment on function public.notice_plan_follows_last_day() is
  'A leaver''s last day moved or cleared: what Apply on the plan for the notice period handed over, and has not begun, begins the day after the new last day, or is given back when it is cleared (check 10 of the leaving plan). Each row refused by the school''s rules, or changed since in the timetable, stays as it is (kept).';

-- Before staff_left_back(): the colleague's post has moved later before hers is given back.
create trigger staff_left_a_notice_plan_waits
  after update of left_on on public.staff
  for each row
  when (old.left_on is not null and (new.left_on is null or new.left_on > old.left_on))
  execute function public.notice_plan_follows_last_day();

-- After staff_left_ends_assignments() and staff_left_ends_departments(): her post has ended before the colleague's begins sooner.
create trigger staff_left_notice_plan_comes_sooner
  after update of left_on on public.staff
  for each row
  when (old.left_on is not null and new.left_on is not null and new.left_on < old.left_on)
  execute function public.notice_plan_follows_last_day();
