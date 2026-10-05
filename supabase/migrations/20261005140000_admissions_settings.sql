-- Admissions settings: which session takes applications, each Class's switch
-- and seats, and each Class's age rule; and the state Rahat works out for
-- every Class from them.
--
-- WHY THIS EXISTS. Step 2 of the paperless admissions plan
-- (docs/admissions.md). Before the school's QR form can open the admission
-- form or the waiting list (step 3), the school says which session takes
-- applications and which Classes are offered, can switch a Class to "waiting
-- list only", and sets the age rule a Class's form warns about. The owner
-- decided on 5 October 2026 that the office and the admin both set this up,
-- that a Class is full when its Sections' seats are taken, and that next
-- session's Classes stay on the waiting list until the school sets their
-- seats.
--
-- WHAT IT DOES.
--   admission_session_settings  per session: taking applications or not, and
--     a short note for parents.
--   admission_class_settings    per session and Class: offered, waiting list
--     only, transfer only (X and XII by default when unset), the new seats it
--     offers, and the streams (XI).
--   admission_age_rules         per session and Class: the reference date,
--     the youngest and the oldest (not reached) age in months, and how many
--     days the head may relax it.
--   admission_class_states(school, session)  the state of every Class (below),
--     for Rahat's own functions only: no one may run it directly.
--   admission_seats(school, session)  the same, for the admin and whoever
--     holds pupils.admit; nothing for anyone else.
--
-- A CLASS'S STATE, in order: 'closed' when the session takes no applications;
-- 'not_offered'; 'waiting_list' when switched to waiting list only; with new
-- seats offered, 'open' while they last and 'full' after; otherwise, in a
-- later session than the one running, 'needs_seats' unless every Section has
-- seats recorded; in the running session, 'needs_seats' with no Sections;
-- 'open' when a Section has no seats recorded (seats unknown: capacity is
-- advisory); else 'open' or 'full' by the seats left. New seats count the
-- children now placed in that session's Sections of the Class whose first
-- place in the school began in that session, each child once; accepted applications waiting for a Section join the count when
-- accepting is built (step 8).
--
-- Rows are read and written by the school's admin and by whoever holds
-- pupils.admit (the office by default); an age rule may be removed, nothing
-- else is deleted. HINT raised here: admission_setting_moves.
--
-- Safe for the app deployed before it: new tables and functions only.

set lock_timeout = '5s';

-- ─── the tables ─────────────────────────────────────────────────────────────

create or replace function public.admission_streams_ok(streams text[]) returns boolean
language sql immutable set search_path = '' as $$
  select streams is null
      or (cardinality(streams) between 1 and 8
          and not exists (
            select 1 from unnest(streams) s
            where s is null or btrim(s) = '' or char_length(btrim(s)) > 40 or s <> btrim(s)
          ));
$$;
revoke execute on function public.admission_streams_ok(text[]) from public, anon;
grant execute on function public.admission_streams_ok(text[]) to authenticated;

create table public.admission_session_settings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  taking_applications boolean not null default false,
  note_for_parents text check (note_for_parents is null or char_length(btrim(note_for_parents)) between 1 and 300),
  updated_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id) on delete cascade,
  unique (school_id, session_id)
);
comment on table public.admission_session_settings is
  'Per session: whether the school takes applications, and a note for parents. docs/admissions.md, step 2.';

create table public.admission_class_settings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  class_level_id uuid not null,
  offered boolean not null default true,
  waiting_list_only boolean not null default false,
  -- Null: Rahat's default, transfer only for Classes X and XII (CBSE
  -- Examination Bye-Laws 7.3 and 7.4).
  transfer_only boolean,
  seats_offered integer check (seats_offered is null or seats_offered between 0 and 999),
  streams text[] check (public.admission_streams_ok(streams)),
  updated_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete cascade,
  unique (session_id, class_level_id)
);
comment on table public.admission_class_settings is
  'Per session and Class: offered, waiting list only, transfer only (null: X and XII), new seats offered, streams. docs/admissions.md, step 2.';

create table public.admission_age_rules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  class_level_id uuid not null,
  reference_date date not null,
  min_months integer not null check (min_months between 0 and 300),
  -- The age not yet reached: "3+ to under 4" is 36 to 48.
  max_months integer check (max_months is null or (max_months > min_months and max_months <= 360)),
  relaxation_days integer not null default 0 check (relaxation_days between 0 and 366),
  updated_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete cascade,
  unique (session_id, class_level_id)
);
comment on table public.admission_age_rules is
  'Per session and Class: the age a child should be on the reference date, in months (the oldest not reached), and the days the head may relax it. docs/admissions.md, step 2.';

-- Who changed a setting, and when, from the signed-in person; a setting stays
-- with its school, session and Class.
create or replace function public.admission_settings_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (
    new.school_id is distinct from old.school_id
    or new.session_id is distinct from old.session_id
    or (to_jsonb(new) ? 'class_level_id' and (to_jsonb(new)->>'class_level_id') is distinct from (to_jsonb(old)->>'class_level_id'))
  ) then
    raise exception 'a setting stays with its school, session and Class'
      using errcode = 'check_violation', hint = 'admission_setting_moves';
  end if;
  new.updated_at := now();
  if (select auth.uid()) is not null then
    select st.id into new.updated_by from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.admission_settings_stamp() from public, anon, authenticated, service_role;
create trigger admission_session_settings_stamp before insert or update on public.admission_session_settings
  for each row execute function public.admission_settings_stamp();
create trigger admission_class_settings_stamp before insert or update on public.admission_class_settings
  for each row execute function public.admission_settings_stamp();
create trigger admission_age_rules_stamp before insert or update on public.admission_age_rules
  for each row execute function public.admission_settings_stamp();

-- ─── who reads and writes them ──────────────────────────────────────────────

alter table public.admission_session_settings enable row level security;
alter table public.admission_class_settings enable row level security;
alter table public.admission_age_rules enable row level security;

revoke all on public.admission_session_settings, public.admission_class_settings, public.admission_age_rules
  from anon, authenticated, service_role;
grant select, insert, update on public.admission_session_settings to authenticated;
grant select, insert, update on public.admission_class_settings to authenticated;
grant select, insert, update, delete on public.admission_age_rules to authenticated;

create policy admission_session_settings_read on public.admission_session_settings
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_session_settings_insert on public.admission_session_settings
  for insert to authenticated
  with check (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_session_settings_update on public.admission_session_settings
  for update to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')))
  with check (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

create policy admission_class_settings_read on public.admission_class_settings
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_class_settings_insert on public.admission_class_settings
  for insert to authenticated
  with check (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_class_settings_update on public.admission_class_settings
  for update to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')))
  with check (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

create policy admission_age_rules_read on public.admission_age_rules
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_age_rules_insert on public.admission_age_rules
  for insert to authenticated
  with check (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_age_rules_update on public.admission_age_rules
  for update to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')))
  with check (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));
create policy admission_age_rules_delete on public.admission_age_rules
  for delete to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── each Class's state ─────────────────────────────────────────────────────

create or replace function public.admission_class_states(p_school_id uuid, p_session_id uuid)
returns table (
  class_level_id uuid,
  class_name text,
  standard_level smallint,
  sort_order integer,
  sections integer,
  capacity integer,
  placed integer,
  new_children integer,
  offered boolean,
  waiting_list_only boolean,
  transfer_only boolean,
  seats_offered integer,
  streams text[],
  free integer,
  state text
)
language sql
stable
security definer
set search_path = ''
as $$
  with ses as (
    select s.id, s.starts_on, s.ends_on,
           coalesce(ss.taking_applications, false) as taking,
           -- A session after the one running (or, with none marked, after today).
           s.starts_on > coalesce(
             (select c.starts_on from public.schools sch join public.academic_sessions c
                on c.id = sch.current_session_id and c.school_id = sch.id where sch.id = p_school_id),
             (now() at time zone 'Asia/Kolkata')::date) as later
    from public.academic_sessions s
    left join public.admission_session_settings ss on ss.session_id = s.id and ss.school_id = s.school_id
    where s.id = p_session_id and s.school_id = p_school_id
  ),
  counts as (
    select cl.id as class_level_id,
           count(sec.id)::integer as sections,
           case when count(sec.id) > 0 and count(sec.id) = count(sec.capacity) then sum(sec.capacity)::integer end as capacity,
           coalesce(sum((select count(*) from public.enrollments e
                         where e.section_id = sec.id and e.school_id = sec.school_id and e.valid_to is null)), 0)::integer as placed,
           -- Counted per child across the Class, from current places only: a
           -- child moved between its Sections counts once, and a child who
           -- has left frees the seat.
           (select count(distinct e.student_id)
              from public.enrollments e
              join public.sections s2 on s2.id = e.section_id and s2.school_id = e.school_id
             where s2.class_level_id = cl.id and s2.session_id = p_session_id and s2.school_id = p_school_id
               and e.valid_to is null
               and not exists (
                 select 1 from public.enrollments earlier
                 where earlier.student_id = e.student_id and earlier.school_id = e.school_id
                   and earlier.valid_from < (select starts_on from ses)))::integer as new_children
    from public.class_levels cl
    left join public.sections sec
      on sec.class_level_id = cl.id and sec.school_id = cl.school_id and sec.session_id = p_session_id
    where cl.school_id = p_school_id
    group by cl.id
  ),
  merged as (
    select cl.id, cl.name, cl.standard_level, cl.sort_order,
           k.sections, k.capacity, k.placed, k.new_children,
           coalesce(cs.offered, true) as offered,
           coalesce(cs.waiting_list_only, false) as waiting_list_only,
           coalesce(cs.transfer_only, cl.standard_level in (10, 12)) as transfer_only,
           cs.seats_offered, cs.streams,
           ses.taking, ses.later
    from public.class_levels cl
    cross join ses
    join counts k on k.class_level_id = cl.id
    left join public.admission_class_settings cs
      on cs.class_level_id = cl.id and cs.session_id = p_session_id and cs.school_id = cl.school_id
    where cl.school_id = p_school_id
  )
  select m.id, m.name, m.standard_level, m.sort_order, m.sections, m.capacity, m.placed, m.new_children,
         m.offered, m.waiting_list_only, m.transfer_only, m.seats_offered, m.streams,
         case
           when m.seats_offered is not null then greatest(m.seats_offered - m.new_children, 0)
           when m.capacity is not null then greatest(m.capacity - m.placed, 0)
         end as free,
         case
           when not m.taking then 'closed'
           when not m.offered then 'not_offered'
           when m.waiting_list_only then 'waiting_list'
           when m.seats_offered is not null then case when m.seats_offered > m.new_children then 'open' else 'full' end
           when m.later and m.capacity is null then 'needs_seats'
           when m.sections = 0 then 'needs_seats'
           when m.capacity is null then 'open'
           when m.capacity > m.placed then 'open'
           else 'full'
         end as state
  from merged m
  order by m.sort_order, m.name;
$$;
revoke execute on function public.admission_class_states(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.admission_class_states(uuid, uuid) is
  'Every Class''s admissions state for a session (closed, not_offered, waiting_list, open, full, needs_seats) with its seats. For Rahat''s own functions only. docs/admissions.md, step 2.';

create or replace function public.admission_seats(p_school_id uuid, p_session_id uuid)
returns table (
  class_level_id uuid,
  class_name text,
  standard_level smallint,
  sort_order integer,
  sections integer,
  capacity integer,
  placed integer,
  new_children integer,
  offered boolean,
  waiting_list_only boolean,
  transfer_only boolean,
  seats_offered integer,
  streams text[],
  free integer,
  state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select st.*
  from public.admission_class_states(p_school_id, p_session_id) st
  where p_school_id in (select public.schools_i_admin())
     or public.has_ability(p_school_id, 'pupils.admit');
$$;
revoke execute on function public.admission_seats(uuid, uuid) from public, anon;
grant execute on function public.admission_seats(uuid, uuid) to authenticated;
comment on function public.admission_seats(uuid, uuid) is
  'Every Class''s admissions state and seats for a session, for the school''s admin and whoever holds pupils.admit; nothing for anyone else. docs/admissions.md, step 2.';
