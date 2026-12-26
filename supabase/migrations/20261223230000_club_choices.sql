-- Club choices: every year the families are shown the school's clubs, give a
-- first, a second and a third choice for each child, and the admin gives the
-- places (docs/school-architecture.md, "Houses, clubs and teams").
--
-- WHY THIS EXISTS. Schools send a paper form home each year: these are the
-- clubs, write three in order. The owner asked on 22 December 2026 for the
-- same in the family's app: "the parents should be shown what the club is, and
-- what the student will learn in the club. And then the parent can confirm the
-- top three priorities of the clubs through their app. And therefore we get
-- rid of the paperwork." Three, because "all the clubs might not be able to
-- fulfill each student's first priority or even the second". And "if the
-- schools introduce new clubs in a year, then the parents should be aware of
-- them as well".
--
-- WHAT IT ADDS.
--   §1 On a club: what it is, what children learn there, how many places it
--      has, and the Classes it is for (every Class unless some are named).
--      save_club_details() writes them together, for the admin.
--   §2 club_choice_rounds: one time the school asks its families to choose,
--      until the end of a last day, with the clubs on offer
--      (club_choice_round_clubs). A school has one going at a time. A new club
--      in the middle of the year is a round of its own. The admin picks how the
--      places are given when asking, because the families read it before they
--      choose: a fair draw unless the school picks another way.
--      club_choice_answers: what a family chose, who of the family and when; a
--      changed mind is a new row and the latest counts.
--      club_choice_places: what the admin gave each child, and whether it was
--      the family's first, second or third choice, and the child's turn.
--   §3 For the admin: ask_club_choices(), move_club_round() (another last
--      day), stop_club_round(), and place_club_children(), which saves every
--      child's place at once after the last day is over. A child given a place
--      leaves the other clubs of this round he was in, and nothing else; a
--      child left out of the save keeps what he has.
--   §4 For a parent: choose_clubs(), up to three different clubs on offer to
--      the child, or none at all ("no club this time").
--   §5 The reads: club_round_children() for the admin; for a parent,
--      parent_club_choices() while the round runs and parent_club_places()
--      once the places are given.
--
-- WHO GETS A PLACE when more ask for a club than it has room for. The owner, 22
-- December 2026: "this might be different for every school. But of course, I do
-- want to have an inbuilt feature of basically a fair draw, so that everyone
-- gets a fair chance." The children who chose are put in one order, and each in
-- turn gets his highest choice that still has a place. club_round_turns() says
-- whose turn it is:
--   draw        one random order. The admin makes the draw once the last day is
--               over (draw_club_round()): until then there is no order for
--               anybody to look at, and from then on it is on record with who
--               made it, no family chooses any more, and it is not made again.
--               With take_turns, off at first, the last draw is turned round:
--               the child who was last goes first, and one who was not in it
--               gets a random place.
--   first_come  the family that chose first; one that changes its mind goes
--               behind those who chose before the change, and one asked again
--               because a club it chose has closed, or is not for its child's
--               Class any more, keeps its place. Settled when the answer is
--               saved (turn_since), so what the admin does to a club later
--               moves nobody.
--   school      nobody has a turn: the admin gives every place.
-- Which place each turn gets is worked out on the admin's page, which the admin
-- reads and changes before saving; the database keeps what was saved, with each
-- child's turn, and never refuses a club for being full, so the admin can
-- always squeeze one more child in.
--
-- WHO READS. Every member of staff reads what a club is, as they read the club.
-- The rounds and their clubs are the admin's; what families chose is read by no
-- table, only by the admin and the child's own family through §5.
--
-- HINTS. club_details_bad, club_round_running, club_round_clubs,
-- club_about_missing, club_round_day, club_round_over, club_round_early,
-- club_round_drawn, club_round_undrawn, club_places_bad,
-- club_choices_not_yours, club_choices_closed, club_choices_pick;
-- student_group_not_yours, student_group_gone, student_group_closed and
-- student_group_child_gone as before.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables, functions and columns only.
--
-- REVERSE: supabase/reverse/20261223230000_club_choices.sql.

set lock_timeout = '10s';

-- ─── §1 what a club is ──────────────────────────────────────────────────────

alter table public.student_groups
  add column about text,
  add column learns text,
  add column places integer,
  -- False means the Classes in student_group_classes, so a Class deleted from
  -- set-up never opens its club to the whole school.
  add column all_classes boolean not null default true,
  add constraint student_groups_about_check check (about is null or (kind = 'club' and about = btrim(about) and char_length(about) between 1 and 300)),
  add constraint student_groups_learns_check check (learns is null or (kind = 'club' and learns = btrim(learns) and char_length(learns) between 1 and 300)),
  add constraint student_groups_places_check check (places is null or (kind = 'club' and places between 1 and 1000)),
  add constraint student_groups_all_classes_check check (all_classes or kind = 'club');
comment on column public.student_groups.about is 'What a club is, as its families read it when they choose. Written by save_club_details(), with learns, places and all_classes.';
comment on column public.student_groups.learns is 'What children learn in a club, as its families read it when they choose.';
comment on column public.student_groups.places is 'How many children a club has room for; empty for no limit. For the admin''s page: the database refuses no child for it.';

create table public.student_group_classes (
  group_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  class_level_id uuid not null,
  primary key (group_id, class_level_id),
  foreign key (group_id, school_id) references public.student_groups (id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels (id, school_id) on delete cascade
);
comment on table public.student_group_classes is
  'The Classes a club is for, when it is not for every Class (student_groups.all_classes). Written only by save_club_details().';
create index student_group_classes_class_idx on public.student_group_classes (class_level_id, school_id);
create index student_group_classes_school_idx on public.student_group_classes (school_id);
alter table public.student_group_classes enable row level security;
grant select on public.student_group_classes to authenticated;
create policy student_group_classes_staff_read on public.student_group_classes for select to authenticated
  using (public.is_school_staff(school_id));

create or replace function public.save_club_details(p_club uuid, p_about text, p_learns text, p_places integer, p_classes uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_about text := nullif(btrim(p_about), '');
  v_learns text := nullif(btrim(p_learns), '');
  v_classes uuid[] := array(select distinct x from unnest(p_classes) as x);
begin
  -- Locked as ask_club_choices() locks its clubs, so of the two at one moment
  -- the later sees what the earlier did.
  select sg.school_id into v_school from public.student_groups sg where sg.id = p_club for no key update;
  -- One answer for a club that is not there and one of another school.
  if v_school is null or not coalesce(public.is_admin(v_school), false) then
    raise exception 'only the admin writes what a club is'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if char_length(v_about) > 300 or char_length(v_learns) > 300 or p_places not between 1 and 1000
     or (select count(*) from public.class_levels cl where cl.school_id = v_school and cl.id = any(v_classes)) <> cardinality(v_classes) then
    raise exception 'a club has two lines of up to 300 letters, from 1 to 1000 places or no limit, and Classes of its own school'
      using errcode = 'check_violation', hint = 'club_details_bad';
  end if;
  update public.student_groups
     set about = v_about, learns = v_learns, places = p_places, all_classes = cardinality(v_classes) = 0
   where id = p_club and kind = 'club' and closed_on is null;
  if not found then
    raise exception 'that is not a club that runs (group %)', p_club
      using errcode = 'check_violation', hint = 'student_group_gone';
  end if;
  if (v_about is null or v_learns is null) and exists (
       select 1 from public.club_choice_round_clubs rc
         join public.club_choice_rounds r on r.id = rc.round_id and r.stopped_at is null and r.placed_at is null
        where rc.group_id = p_club) then
    raise exception 'families are choosing clubs now, so this one keeps what it is and what children learn there'
      using errcode = 'check_violation', hint = 'club_about_missing';
  end if;
  delete from public.student_group_classes where group_id = p_club and class_level_id <> all(v_classes);
  insert into public.student_group_classes (group_id, school_id, class_level_id)
  select p_club, v_school, x from unnest(v_classes) as x
  on conflict do nothing;
end;
$$;
revoke execute on function public.save_club_details(uuid, text, text, integer, uuid[]) from public, anon, service_role;
grant execute on function public.save_club_details(uuid, text, text, integer, uuid[]) to authenticated;
comment on function public.save_club_details(uuid, text, text, integer, uuid[]) is
  'The admin writes what a running club is, what children learn there, how many places it has (empty for no limit) and the Classes it is for (none for every Class), together. While families are asked to choose it, the first two may change and never be empty.';

-- ─── §2 the records ─────────────────────────────────────────────────────────

create table public.club_choice_rounds (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Families choose until the end of it, in India.
  last_day date not null,
  asked_at timestamptz not null default clock_timestamp(),
  asked_by uuid,
  stopped_at timestamptz,
  stopped_by uuid,
  placed_at timestamptz,
  placed_by uuid,
  -- Whose turn comes first; never changed once the families are asked.
  places_by text not null default 'draw' check (places_by in ('draw', 'first_come', 'school')),
  take_turns boolean not null default false,
  -- When the admin made the draw, and what it was made from; the second is
  -- granted to nobody.
  drawn_at timestamptz,
  drawn_by uuid,
  seed uuid,
  unique (id, school_id),
  foreign key (asked_by, school_id) references public.staff (id, school_id) on delete set null (asked_by),
  foreign key (stopped_by, school_id) references public.staff (id, school_id) on delete set null (stopped_by),
  foreign key (placed_by, school_id) references public.staff (id, school_id) on delete set null (placed_by),
  foreign key (drawn_by, school_id) references public.staff (id, school_id) on delete set null (drawn_by),
  constraint club_choice_rounds_end_check check (
    (stopped_at is null or placed_at is null)
    and (stopped_by is null or stopped_at is not null) and (placed_by is null or placed_at is not null)
  ),
  constraint club_choice_rounds_draw_check check (
    (places_by = 'draw' or (not take_turns and drawn_at is null))
    and (drawn_at is null) = (seed is null) and (drawn_by is null or drawn_at is not null)
  )
);
comment on table public.club_choice_rounds is
  'One time a school asks its families to choose clubs. It runs until the admin gives the places or stops it, one at a time in a school. Written by ask_club_choices(), move_club_round(), stop_club_round(), draw_club_round() and place_club_children().';
create unique index club_choice_rounds_one_uq on public.club_choice_rounds (school_id) where stopped_at is null and placed_at is null;
create index club_choice_rounds_school_idx on public.club_choice_rounds (school_id, asked_at);
alter table public.club_choice_rounds enable row level security;
-- Every column but the seed.
grant select (id, school_id, last_day, asked_at, asked_by, stopped_at, stopped_by, placed_at, placed_by, places_by, take_turns, drawn_at, drawn_by)
  on public.club_choice_rounds to authenticated;
create policy club_choice_rounds_admin_read on public.club_choice_rounds for select to authenticated
  using (public.is_admin(school_id));

create table public.club_choice_round_clubs (
  round_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid not null,
  primary key (round_id, group_id),
  foreign key (round_id, school_id) references public.club_choice_rounds (id, school_id) on delete cascade,
  foreign key (group_id, school_id) references public.student_groups (id, school_id) on delete restrict
);
comment on table public.club_choice_round_clubs is 'The clubs on offer in a club_choice_rounds row, as the admin chose them when asking.';
create index club_choice_round_clubs_group_idx on public.club_choice_round_clubs (group_id, school_id);
create index club_choice_round_clubs_school_idx on public.club_choice_round_clubs (school_id);
alter table public.club_choice_round_clubs enable row level security;
grant select on public.club_choice_round_clubs to authenticated;
create policy club_choice_round_clubs_admin_read on public.club_choice_round_clubs for select to authenticated
  using (public.is_admin(school_id));

create table public.club_choice_answers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  round_id uuid not null,
  student_id uuid not null,
  -- In the family's order, first choice first; empty for no club this time.
  clubs uuid[] not null,
  -- Who of the family chose, kept as it read then.
  chosen_by uuid references auth.users(id) on delete set null,
  chosen_by_name text not null,
  chosen_by_relation text,
  chosen_at timestamptz not null default clock_timestamp(),
  -- Since when the child's turn counts where the first to choose goes first:
  -- chosen_at, or what the answer before it says when the family was asked
  -- again.
  turn_since timestamptz not null,
  foreign key (round_id, school_id) references public.club_choice_rounds (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  -- One plain list counted from 1, so a club's place in it is its choice.
  constraint club_choice_answers_clubs_check check (
    cardinality(clubs) <= 3 and coalesce(array_ndims(clubs), 1) = 1 and coalesce(array_lower(clubs, 1), 1) = 1
    and array_position(clubs, null) is null
  )
);
comment on table public.club_choice_answers is
  'The clubs a child''s family chose in a round, in order. A changed mind is a new row; the latest counts (club_round_answers()). Written by choose_clubs(); no table grant: the admin reads it through club_round_children(), the family through parent_club_choices().';
create index club_choice_answers_latest_idx on public.club_choice_answers (round_id, student_id, chosen_at desc);
create index club_choice_answers_student_idx on public.club_choice_answers (student_id, school_id);
create index club_choice_answers_school_idx on public.club_choice_answers (school_id);
alter table public.club_choice_answers enable row level security;

create table public.club_choice_places (
  round_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- Empty for a child who leaves the clubs of the round and joins none.
  group_id uuid,
  -- 1, 2 or 3 when it is one the family chose; empty when the admin chose it.
  choice smallint,
  -- His turn when the places were given, 1 first; empty for a child whose
  -- family chose no club, and for all when the school gave the places itself.
  turn integer check (turn > 0),
  primary key (round_id, student_id),
  foreign key (round_id, school_id) references public.club_choice_rounds (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (group_id, school_id) references public.student_groups (id, school_id) on delete restrict,
  constraint club_choice_places_choice_check check (choice is null or (group_id is not null and choice between 1 and 3))
);
comment on table public.club_choice_places is
  'What the admin gave each child at the end of a round. The place itself is in student_group_members. Written by place_club_children(); no table grant: read through club_round_children() and parent_club_places().';
create index club_choice_places_student_idx on public.club_choice_places (student_id, school_id);
create index club_choice_places_group_idx on public.club_choice_places (group_id, school_id);
create index club_choice_places_school_idx on public.club_choice_places (school_id);
alter table public.club_choice_places enable row level security;

-- What each child's family chose last in a round, as it gave it: a club that
-- has closed since is still there, so the second choice stays the second.
create or replace function public.club_round_answers(p_round uuid, p_student uuid default null)
returns table (student_id uuid, clubs uuid[], chosen_at timestamptz, chosen_by_name text, chosen_by_relation text, turn_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (a.student_id) a.student_id, a.clubs, a.chosen_at, a.chosen_by_name, a.chosen_by_relation, a.turn_since
    from public.club_choice_answers a
   where a.round_id = p_round and (p_student is null or a.student_id = p_student)
   order by a.student_id, a.chosen_at desc, a.id;
$$;
revoke execute on function public.club_round_answers(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.club_round_answers(uuid, uuid) is
  'The latest answer of every family, or of one child''s, in a round. For the other functions of 20261223230000 alone.';

-- The one place that says which clubs a round offers a child, so the family's
-- page, its save and the admin's list agree.
-- A child still at the school, or about to join, is offered the running clubs
-- of the round that are for every Class or for the Class he sits in today; one
-- offered nothing has no row. Asks nobody who they are: nobody may call it.
create or replace function public.club_round_offers(p_round uuid, p_student uuid default null)
returns table (
  student_id uuid, offered uuid[], clubs uuid[], answered boolean,
  chosen_at timestamptz, chosen_by_name text, chosen_by_relation text
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as day),
  child as (
    select stu.id, e.class_level_id
      from public.club_choice_rounds r
      join public.students stu on stu.school_id = r.school_id and stu.archived_at is null
      cross join today t
      left join lateral (
        select sec.class_level_id
          from public.enrollments en
          join public.schools sch on sch.id = en.school_id and sch.current_session_id = en.session_id
          join public.sections sec on sec.id = en.section_id
         where en.student_id = stu.id and en.school_id = stu.school_id
           and t.day between en.valid_from and coalesce(en.valid_to, t.day)
         order by en.valid_from desc limit 1
      ) e on true
     where r.id = p_round and (p_student is null or stu.id = p_student)
       -- As change_student_group_children() asks before it gives a place.
       and exists (
         select 1 from public.student_admissions a
          where a.student_id = stu.id and a.school_id = stu.school_id and a.entered_in_error_at is null
            and coalesce(a.left_on, 'infinity'::date) >= t.day
       )
  ),
  offer as (
    select c.id, array_agg(sg.id order by lower(sg.name), sg.id) as offered
      from child c
      join public.club_choice_round_clubs rc on rc.round_id = p_round
      join public.student_groups sg on sg.id = rc.group_id and sg.closed_on is null
       and (sg.all_classes or exists (
             select 1 from public.student_group_classes k where k.group_id = sg.id and k.class_level_id = c.class_level_id))
     group by c.id
  )
  select o.id, o.offered, a.clubs,
         -- A family one of whose choices has closed since is asked again.
         coalesce(a.clubs <@ o.offered, false),
         a.chosen_at, a.chosen_by_name, a.chosen_by_relation
    from offer o
    left join public.club_round_answers(p_round, p_student) a on a.student_id = o.id;
$$;
revoke execute on function public.club_round_offers(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.club_round_offers(uuid, uuid) is
  'The clubs a round offers each child of the school, or one child, today, and what his family has chosen. For the other functions of 20261223230000 alone.';

-- Whose turn it is: every child whose family chose a club, from 1. For a draw,
-- once it is made, a child's lot is worked out from the round's seed and the
-- child, so the order is the same each time and another child joining or leaving
-- moves nobody past anybody.
create or replace function public.club_round_turns(p_round uuid)
returns table (student_id uuid, turn integer)
language sql stable security definer set search_path = '' as $$
  with chose as (
    select r.school_id, r.take_turns, o.student_id,
           md5(r.seed::text || o.student_id::text) as lot,
           case when r.places_by = 'first_come' then a.turn_since end as since
      from public.club_choice_rounds r
      cross join lateral public.club_round_offers(r.id) o
      join public.club_round_answers(p_round) a on a.student_id = o.student_id
     where r.id = p_round and (r.places_by = 'first_come' or r.seed is not null) and cardinality(o.clubs) > 0
  ),
  -- The last draw each child was in, and how many turns it had.
  last_draw as (
    select distinct on (p.student_id) p.student_id, p.turn, d.turns
      from (
        select b.id, b.asked_at, max(x.turn) as turns
          from public.club_choice_rounds b
          join public.club_choice_places x on x.round_id = b.id
         where b.school_id = (select r.school_id from public.club_choice_rounds r where r.id = p_round) and b.places_by = 'draw' and b.placed_at is not null
         group by b.id
      ) d
      join public.club_choice_places p on p.round_id = d.id and p.turn is not null
     order by p.student_id, d.asked_at desc
  )
  select c.student_id,
         (row_number() over (
           order by c.since,
                    -- Between 0 and 1: the last of 40 turns becomes the first of
                    -- them, and a new child falls anywhere among the others.
                    coalesce((l.turns - l.turn + 0.5) / l.turns, ('x' || left(c.lot, 8))::bit(32)::bigint / 4294967296.0),
                    c.lot
         ))::integer
    from chose c
    left join last_draw l on c.take_turns and l.student_id = c.student_id;
$$;
revoke execute on function public.club_round_turns(uuid) from public, anon, authenticated, service_role;
comment on function public.club_round_turns(uuid) is
  'The order in which the children of a round are given their places: drawn, first come, or nobody before the draw is made or when the school gives them itself. For the other functions of 20261223230000 alone, which show it to the admin only once the last day is over.';

-- ─── §3 the admin asks, and gives the places ────────────────────────────────

create or replace function public.ask_club_choices(
  p_school uuid, p_clubs uuid[], p_last_day date, p_places_by text default 'draw', p_take_turns boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_by uuid := public.my_staff_id(p_school);
  v_clubs uuid[] := array(select distinct x from unnest(p_clubs) as x);
  v_round uuid;
  v_running integer;
  v_told integer;
begin
  if v_by is null or not coalesce(public.is_admin(p_school), false) then
    raise exception 'only the admin asks families to choose clubs'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if p_last_day is null or p_last_day < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'the last day is today or a later day (%)', p_last_day
      using errcode = 'check_violation', hint = 'club_round_day';
  end if;
  -- Locked in one order, so one closing at this moment waits, or is seen closed.
  select count(*), count(*) filter (where g.about is not null and g.learns is not null) into v_running, v_told
    from (
      select sg.about, sg.learns from public.student_groups sg
       where sg.school_id = p_school and sg.id = any(v_clubs) and sg.kind = 'club' and sg.closed_on is null
       order by sg.id
         for no key update
    ) g;
  if v_running = 0 or v_running <> cardinality(v_clubs) then
    raise exception 'families choose among clubs of the school that run, one at least'
      using errcode = 'check_violation', hint = 'club_round_clubs';
  end if;
  -- The families read what each club is and what their child will learn there.
  if v_told <> v_running then
    raise exception 'one of these clubs does not say what it is, or what children learn there'
      using errcode = 'check_violation', hint = 'club_about_missing';
  end if;
  begin
    insert into public.club_choice_rounds (school_id, last_day, asked_by, places_by, take_turns)
    values (p_school, p_last_day, v_by, p_places_by, p_places_by = 'draw' and coalesce(p_take_turns, false)) returning id into v_round;
  exception when unique_violation then
    raise exception 'families are already being asked to choose clubs'
      using errcode = 'check_violation', hint = 'club_round_running';
  end;
  insert into public.club_choice_round_clubs (round_id, school_id, group_id) select v_round, p_school, x from unnest(v_clubs) as x;
  return v_round;
end;
$$;
revoke execute on function public.ask_club_choices(uuid, uuid[], date, text, boolean) from public, anon, service_role;
grant execute on function public.ask_club_choices(uuid, uuid[], date, text, boolean) to authenticated;
comment on function public.ask_club_choices(uuid, uuid[], date, text, boolean) is
  'The admin asks every family to choose among these running clubs until the end of the last day. Each club must say what it is and what children learn there. The places go by a draw, first come, or the school''s own hand. One round at a time.';

-- A round of the caller's own school that is neither stopped nor finished,
-- locked; refused otherwise.
create or replace function public.club_round_for_admin(p_round uuid) returns public.club_choice_rounds
language plpgsql security definer set search_path = '' as $$
declare
  v public.club_choice_rounds;
begin
  select r.* into v from public.club_choice_rounds r where r.id = p_round for update;
  -- One answer for a round that is not there and one of another school.
  if v.id is null or not coalesce(public.is_admin(v.school_id), false) then
    raise exception 'only the admin changes the choice of clubs'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if v.stopped_at is not null or v.placed_at is not null then
    raise exception 'this choice of clubs is over (round %)', p_round
      using errcode = 'check_violation', hint = 'club_round_over';
  end if;
  return v;
end;
$$;
revoke execute on function public.club_round_for_admin(uuid) from public, anon, authenticated, service_role;

create or replace function public.move_club_round(p_round uuid, p_last_day date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.club_choice_rounds := public.club_round_for_admin(p_round);
begin
  -- Nobody chooses knowing whose turn it is.
  if v.drawn_at is not null then
    raise exception 'the draw is made (round %)', p_round
      using errcode = 'check_violation', hint = 'club_round_drawn';
  end if;
  if p_last_day is null or p_last_day < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'the last day is today or a later day (%)', p_last_day
      using errcode = 'check_violation', hint = 'club_round_day';
  end if;
  update public.club_choice_rounds set last_day = p_last_day where id = p_round;
end;
$$;
revoke execute on function public.move_club_round(uuid, date) from public, anon, service_role;
grant execute on function public.move_club_round(uuid, date) to authenticated;
comment on function public.move_club_round(uuid, date) is
  'The admin gives families another last day to choose clubs, today or later, also after the first one is over, until the draw is made or the places are given.';

create or replace function public.stop_club_round(p_round uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.club_round_for_admin(p_round);
  update public.club_choice_rounds r set stopped_at = now(), stopped_by = public.my_staff_id(r.school_id) where r.id = p_round;
end;
$$;
revoke execute on function public.stop_club_round(uuid) from public, anon, service_role;
grant execute on function public.stop_club_round(uuid) to authenticated;
comment on function public.stop_club_round(uuid) is
  'The admin stops asking: families are no longer asked, no place changes, and what they chose stays on record.';

create or replace function public.draw_club_round(p_round uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v public.club_choice_rounds := public.club_round_for_admin(p_round);
begin
  if v.last_day >= (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'families may still choose, until the end of %', v.last_day
      using errcode = 'check_violation', hint = 'club_round_early';
  end if;
  -- Made once: pressed again, it is the same draw.
  update public.club_choice_rounds r
     set seed = gen_random_uuid(), drawn_at = now(), drawn_by = public.my_staff_id(r.school_id)
   where r.id = p_round and r.places_by = 'draw' and r.drawn_at is null;
  return found;
end;
$$;
revoke execute on function public.draw_club_round(uuid) from public, anon, service_role;
grant execute on function public.draw_club_round(uuid) to authenticated;
comment on function public.draw_club_round(uuid) is
  'The admin makes the draw of a round whose places go by one, once, after its last day is over. From then on families cannot be given another day, and the order stays. True when this press made it.';

create or replace function public.place_club_children(p_round uuid, p_places jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v public.club_choice_rounds;
  v_changes jsonb;
begin
  -- Locked, so a family choosing at this moment is waited for.
  v := public.club_round_for_admin(p_round);
  if v.last_day >= v_today then
    raise exception 'families may still choose, until the end of %', v.last_day
      using errcode = 'check_violation', hint = 'club_round_early';
  end if;
  if v.places_by = 'draw' and v.drawn_at is null then
    raise exception 'the draw comes before the places (round %)', p_round
      using errcode = 'check_violation', hint = 'club_round_undrawn';
  end if;
  -- Each child once, in a club of this round or in none; and every child who
  -- had a turn, so that it is kept for the next draw.
  if p_places is null or jsonb_typeof(p_places) <> 'array' or jsonb_array_length(p_places) > 20000
     or exists (
       select 1 from jsonb_to_recordset(p_places) as x(student uuid, club uuid)
        where x.student is null
           or (x.club is not null and not exists (
                 select 1 from public.club_choice_round_clubs rc where rc.round_id = p_round and rc.group_id = x.club))
     )
     or exists (select 1 from jsonb_to_recordset(p_places) as x(student uuid) group by x.student having count(*) > 1)
     or exists (
       select t.student_id from public.club_round_turns(p_round) t
       except
       select x.student from jsonb_to_recordset(p_places) as x(student uuid)
     ) then
    raise exception 'a place names a child, once, and one of the clubs families chose from, or none, for every child who had a turn'
      using errcode = 'check_violation', hint = 'club_places_bad';
  end if;
  perform 1 from public.student_groups sg
    where sg.id in (select rc.group_id from public.club_choice_round_clubs rc where rc.round_id = p_round)
    order by sg.id
      for no key update;
  insert into public.club_choice_places (round_id, school_id, student_id, group_id, choice, turn)
  select p_round, v.school_id, stu.id, x.club, array_position(a.clubs, x.club), t.turn
    from jsonb_to_recordset(p_places) as x(student uuid, club uuid)
    join public.students stu on stu.id = x.student and stu.school_id = v.school_id
    left join public.club_round_answers(p_round) a on a.student_id = x.student
    left join public.club_round_turns(p_round) t on t.student_id = x.student;
  -- He leaves the other clubs of this round he is in, and joins his own. The
  -- same function as every other change of who is in a club, 500 at a time.
  for v_changes in
    select jsonb_agg(jsonb_build_object('group', c.club, 'student', c.student, 'joins', c.joins))
      from (
        select a.*, (row_number() over (order by a.student, a.joins, a.club) - 1) / 500 as part
          from (
            select x.student, x.club, true as joins
              from jsonb_to_recordset(p_places) as x(student uuid, club uuid)
             where x.club is not null
            union all
            select distinct x.student, m.group_id, false
              from jsonb_to_recordset(p_places) as x(student uuid, club uuid)
              join public.student_group_members m on m.student_id = x.student and coalesce(m.valid_to, 'infinity'::date) >= v_today
              join public.club_choice_round_clubs rc on rc.round_id = p_round and rc.group_id = m.group_id
             where m.group_id is distinct from x.club
          ) a
      ) c
     group by c.part
     order by c.part
  loop
    perform public.change_student_group_children(v.school_id, v_changes);
  end loop;
  update public.club_choice_rounds r set placed_at = now(), placed_by = public.my_staff_id(r.school_id) where r.id = p_round;
end;
$$;
revoke execute on function public.place_club_children(uuid, jsonb) from public, anon, service_role;
grant execute on function public.place_club_children(uuid, jsonb) to authenticated;
comment on function public.place_club_children(uuid, jsonb) is
  'The admin gives the places of a round, once, after its last day is over, all of them or none: a list of {student, club}. A child leaves the other clubs of the round he is in and joins the one named, or none when no club is named; a child not in the list, who may be only one without a turn, keeps what he has.';

-- ─── §4 a family chooses ────────────────────────────────────────────────────

create or replace function public.choose_clubs(p_round uuid, p_student uuid, p_clubs uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.club_choice_rounds;
  v_offered uuid[];
  v_asked_again boolean;
  v_now timestamptz;
  v_who record;
begin
  -- Shared, so families choose side by side while a save of the places waits
  -- for them, or is seen done.
  select r.* into v from public.club_choice_rounds r where r.id = p_round for share;
  -- One answer for a round that is not there and a child who is not theirs.
  if v.id is null or not public.is_guardian_of(v.school_id, p_student) then
    raise exception 'only the child''s family chooses his clubs'
      using errcode = 'insufficient_privilege', hint = 'club_choices_not_yours';
  end if;
  select o.offered, o.clubs is not null and not o.answered into v_offered, v_asked_again
    from public.club_round_offers(p_round, p_student) o;
  if v.stopped_at is not null or v.placed_at is not null or v.last_day < (now() at time zone 'Asia/Kolkata')::date or v_offered is null then
    raise exception 'the choice of clubs is over for this child (round %)', p_round
      using errcode = 'check_violation', hint = 'club_choices_closed';
  end if;
  -- A list may be sent with a numbering of its own ("[5:7]={...}"), and its
  -- first club would then be choice 5.
  if p_clubs is null or array_ndims(p_clubs) > 1 or array_lower(p_clubs, 1) <> 1
     or array_position(p_clubs, null) is not null or not (p_clubs <@ v_offered)
     or cardinality(p_clubs) not in (0, least(3, cardinality(v_offered)))
     or (select count(distinct x) from unnest(p_clubs) as x) <> cardinality(p_clubs) then
    raise exception 'three different clubs on offer, or as many as there are, or none'
      using errcode = 'check_violation', hint = 'club_choices_pick';
  end if;
  -- The same answer again, as when its button is pressed twice.
  if p_clubs = (select a.clubs from public.club_round_answers(p_round, p_student) a) then
    return;
  end if;
  select g.full_name, sg.relation into v_who
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
   where sg.student_id = p_student and sg.school_id = v.school_id
     and g.user_id = (select auth.uid()) and sg.confirmed_by = g.user_id
   order by g.full_name, g.id limit 1;
  v_now := clock_timestamp();
  insert into public.club_choice_answers (school_id, round_id, student_id, clubs, chosen_by, chosen_by_name, chosen_by_relation, chosen_at, turn_since)
  values (v.school_id, p_round, p_student, p_clubs, (select auth.uid()), v_who.full_name, v_who.relation, v_now,
          -- Asked again, the child keeps his turn; of the family's own accord, it starts anew.
          case when v_asked_again then (select a.turn_since from public.club_round_answers(p_round, p_student) a) else v_now end);
end;
$$;
revoke execute on function public.choose_clubs(uuid, uuid, uuid[]) from public, anon, service_role;
grant execute on function public.choose_clubs(uuid, uuid, uuid[]) to authenticated;
comment on function public.choose_clubs(uuid, uuid, uuid[]) is
  'A parent gives their own child''s clubs in order: three different ones on offer to him, or as many as there are when fewer, or none for no club this time. Until the end of the last day it may be given again; the latest counts.';

-- ─── §5 what the screens read ───────────────────────────────────────────────

create or replace function public.club_round_children(p_round uuid)
returns table (
  student_id uuid, full_name text, admission_no text, section_id uuid, roll_no text, on_rahat boolean,
  offered uuid[], clubs uuid[], answered boolean, chosen_at timestamptz, chosen_by_name text, chosen_by_relation text,
  now_in uuid[], placed boolean, place uuid, choice smallint, turn integer
)
language sql stable security definer set search_path = '' as $$
  with round as (
    select r.id, r.school_id, r.last_day, r.stopped_at is null and r.placed_at is null as going, (now() at time zone 'Asia/Kolkata')::date as day
      from public.club_choice_rounds r
     where r.id = p_round and public.is_admin(r.school_id)
  ),
  listed as (
    select o.student_id, o.offered, o.clubs, o.answered, o.chosen_at, o.chosen_by_name, o.chosen_by_relation
      from round r cross join lateral public.club_round_offers(r.id) o
     where r.going
    union all
    -- Once it is over nothing is on offer, and the list is what is on record.
    select coalesce(a.student_id, p.student_id), '{}', a.clubs, a.student_id is not null, a.chosen_at, a.chosen_by_name, a.chosen_by_relation
      from public.club_round_answers(p_round) a
      full join (select x.student_id from public.club_choice_places x where x.round_id = p_round) p on p.student_id = a.student_id
     where exists (select 1 from round r where not r.going)
  ),
  -- Nobody reads whose turn it is while families may still choose.
  turns as (
    select t.student_id, t.turn from round r cross join lateral public.club_round_turns(r.id) t
     where r.going and r.last_day < r.day
  )
  select stu.id, stu.full_name, stu.admission_no, e.section_id, e.roll_no, public.request_family_on_rahat(r.school_id, stu.id),
         l.offered, l.clubs, l.answered, l.chosen_at, l.chosen_by_name, l.chosen_by_relation,
         array(
           select distinct m.group_id
             from public.student_group_members m
             join public.club_choice_round_clubs rc on rc.round_id = r.id and rc.group_id = m.group_id
            where m.student_id = stu.id and coalesce(m.valid_to, r.day) >= r.day
         ),
         p.student_id is not null, p.group_id, p.choice, coalesce(p.turn, t.turn)
    from round r
    cross join listed l
    join public.students stu on stu.id = l.student_id
    left join lateral (
      select en.section_id, en.roll_no, cl.sort_order, sec.name
        from public.enrollments en
        join public.schools sch on sch.id = en.school_id and sch.current_session_id = en.session_id
        join public.sections sec on sec.id = en.section_id
        join public.class_levels cl on cl.id = sec.class_level_id
       where en.student_id = stu.id and en.school_id = r.school_id and r.day between en.valid_from and coalesce(en.valid_to, r.day)
       order by en.valid_from desc limit 1
    ) e on true
    left join public.club_choice_places p on p.round_id = r.id and p.student_id = stu.id
    left join turns t on t.student_id = stu.id
   order by e.sort_order, e.name, stu.full_name, stu.id;
$$;
revoke execute on function public.club_round_children(uuid) from public, anon, service_role;
grant execute on function public.club_round_children(uuid) to authenticated;
comment on function public.club_round_children(uuid) is
  'For the admin: every child a round offers a club today, or, once it is over, every child whose family chose or who was given a place; whether the family has a sign-in, what it chose and who chose it, the clubs of the round he is in now, his turn once the last day is over, and what he was given. In the order of the Classes.';

create or replace function public.parent_club_choices(stu uuid)
returns table (
  round_id uuid, last_day date, group_id uuid, name text, note text, about text, learns text, places integer, in_charge text[],
  is_new boolean, choice integer, answered boolean, chosen_at timestamptz, chosen_by_name text, chosen_by_relation text,
  places_by text, take_turns boolean
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.last_day, sg.id, sg.name, sg.note, sg.about, sg.learns, sg.places,
         array(
           select st.full_name
             from public.responsibility_assignments ra
             join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
            where ra.student_group_id = sg.id and ra.school_id = sg.school_id and st.full_name is not null
              and t.day between ra.valid_from and coalesce(ra.valid_to, t.day)
            order by st.full_name
         ),
         -- New: families of the school chose before, and it was not on offer then.
         -- Only the round running now can be neither stopped nor given.
         exists (select 1 from public.club_choice_rounds b where b.school_id = r.school_id and b.placed_at is not null)
           and not exists (
             select 1 from public.club_choice_rounds b
               join public.club_choice_round_clubs bc on bc.round_id = b.id and bc.group_id = sg.id
              where b.school_id = r.school_id and b.placed_at is not null
           ),
         array_position(o.clubs, sg.id), o.answered, o.chosen_at, o.chosen_by_name, o.chosen_by_relation,
         r.places_by, r.take_turns
    from public.students child
    cross join (select (now() at time zone 'Asia/Kolkata')::date as day) t
    join public.club_choice_rounds r
      on r.school_id = child.school_id and r.stopped_at is null and r.placed_at is null and r.last_day >= t.day
    cross join lateral public.club_round_offers(r.id, child.id) o
    join public.student_groups sg on sg.id = any(o.offered)
   where child.id = stu and public.is_guardian_of(child.school_id, child.id)
   order by lower(sg.name), sg.id;
$$;
revoke execute on function public.parent_club_choices(uuid) from public, anon, service_role;
grant execute on function public.parent_club_choices(uuid) to authenticated;
comment on function public.parent_club_choices(uuid) is
  'A parent''s read of the clubs their own child may choose from while the school asks: what each is, what he will learn, when it meets, who is in charge, whether it is new, what the family chose so far, and how the places will be given; nothing for anyone else.';

create or replace function public.parent_club_places(stu uuid)
returns table (round_id uuid, placed_at timestamptz, group_id uuid, name text, note text, choice smallint)
language sql stable security definer set search_path = '' as $$
  select r.id, r.placed_at, sg.id, sg.name, sg.note, r.choice
    from public.students child
    -- The last one that has something to say of this child: a later choice for
    -- other Classes takes nothing from him.
    join lateral (
      select b.id, b.placed_at, p.group_id, p.choice, a.clubs
        from public.club_choice_rounds b
        left join public.club_choice_places p on p.round_id = b.id and p.student_id = child.id
        left join lateral public.club_round_answers(b.id, child.id) a on true
       where b.school_id = child.school_id and b.placed_at is not null
         and (p.group_id is not null or cardinality(a.clubs) > 0)
       order by b.asked_at desc limit 1
    ) r on true
    cross join lateral (
      select array(
        select m.group_id from public.student_group_members m
         where m.student_id = child.id and coalesce(m.valid_to, 'infinity'::date) >= (now() at time zone 'Asia/Kolkata')::date
      ) as clubs
    ) has
    left join public.student_groups sg on sg.id = r.group_id
   where child.id = stu and public.is_guardian_of(child.school_id, child.id)
     -- The club he was given, while he is in it; or that there was no place in
     -- any the family chose, until he is in one of them, or leaves the school.
     and case when r.group_id is not null then r.group_id = any(has.clubs)
              else not (r.clubs && has.clubs) and public.child_still_at_school(child.school_id, child.id) end;
$$;
revoke execute on function public.parent_club_places(uuid) from public, anon, service_role;
grant execute on function public.parent_club_places(uuid) to authenticated;
comment on function public.parent_club_places(uuid) is
  'A parent''s read of what came of the last choice of clubs for their own child: the club he was given and whether it was their first, second or third choice, or no club when there was no place in any they chose. As it still stands: a club he has left since, or one he was given by hand since, is not told here, nor that there was no place once he has left the school. Nothing for anyone else.';
