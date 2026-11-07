-- Meetings and classes on My calendar: a member of staff's own online or in-
-- person meetings and classes, once or weekly, with a pasted joining link,
-- and the colleagues and families they invite (the My calendar plan, pull
-- request 2; the owner's answers of 7 November 2026, all (a)).
--
-- WHY THIS EXISTS. Since COVID-19 schools hold online meetings and classes,
-- and their links live in WhatsApp groups (the owner, 6 November 2026). My
-- calendar (docs/my-calendar.md) shows each person's own week from what
-- Rahat already keeps; this adds the one thing it does not keep yet. The
-- owner decided:
--   Q1 a  A member of staff invites colleagues freely, by name or as a group
--         (all staff, the teachers of a Class, the teachers of a subject),
--         and families exactly as a notice reaches them: the same audiences
--         within the same reach (notice_audiences(), notice_audience_label()),
--         one child included. Children have no sign-in, so a child is
--         invited through their parents. Parents invite nobody.
--   Q2 a  The organiser pastes a Google Meet, Zoom or Teams link; the screens
--         name the service. Here a link is only ever an https address.
--   Q4 a  Nobody has to answer. An invited person may say "I can't come" for
--         one day, which tells the organiser; the family counts as one.
-- And, taken without asking in the plan: a meeting is once, or weekly on one
-- or more days until a date; the organiser changes it, cancels it, or
-- cancels one day, and nothing is erased (a cancelled day is marked, as
-- calendar days are); a calendar is private, the principal and the admin
-- included, so only the organiser and those invited read a meeting; a
-- holiday does not cancel a class by itself; when the organiser leaves the
-- school, their meetings stop after their last day.
--
-- WHO IS INVITED IS A GROUP, READ EACH TIME. Unlike a notice, which fixes
-- who it reached when sent, an invitation names a group and is read on the
-- day: a child placed in the Olympiad group later gets the next class too
-- (plan, Q1 a), and a colleague who leaves stops seeing what they were
-- invited to. The groups are those notices use (audience_children(),
-- audience_staff()), so a meeting reaches exactly whom a notice would.
--
-- WHAT IT DOES.
--   §1 meetings, meeting_invites, meeting_days_off, meeting_cant_come.
--      Nobody reads or writes them directly: only the functions below do,
--      under the person's own sign-in.
--   §2 The helpers: when a meeting falls, whom its invitations reach, the
--      words for an invitation, and the checks every change makes.
--   §3 add_meeting(), change_meeting(), cancel_meeting(),
--      cancel_meeting_day(), answer_meeting().
--   §4 Reading: staff_meetings() for the organiser and invited staff,
--      parent_meetings() for a family, meeting_audiences() and
--      meeting_reach() for the form.
--
-- HINTS raised here: meeting_not_staff, meeting_key_taken, meeting_card,
-- meeting_title, meeting_note, meeting_link, meeting_place, meeting_minutes,
-- meeting_when, meeting_past, meeting_repeat, meeting_no_days,
-- meeting_invites, meeting_audience_unknown, meeting_out_of_reach,
-- meeting_not_yours, meeting_cancelled, meeting_over, meeting_no_such_day,
-- meeting_not_invited, meeting_yours.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Four new tables and new functions;
-- nothing existing changes, and the deployed application uses none of it.
--
-- REVERSE: supabase/reverse/20261107150000_meetings.sql.

set lock_timeout = '10s';

-- ─── §1 the tables ──────────────────────────────────────────────────────────

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Who set it up, by their staff record in the school.
  organiser_staff_id uuid not null,
  -- The form's own id for one press of Add: a second press finds this row.
  request_key uuid not null,
  -- The Rahat card it came from, if any.
  card_id uuid,
  title text not null,
  note text not null default '',
  -- The pasted joining link, and where it is held in person ("Room 12").
  link text,
  place text,
  -- When, in India's time: the first day, the start, the length in minutes,
  -- and for a weekly one its days of the week (1 Monday to 7 Sunday) and its
  -- last day. A meeting held once has no days and no last day.
  starts_on date not null,
  starts_at time not null,
  minutes smallint not null,
  weekdays smallint[] not null default '{}',
  until_on date,
  created_at timestamptz not null default now(),
  -- When its words, link or times last changed (not who is invited).
  changed_at timestamptz not null default now(),
  -- Cancelled as a whole: every day after this moment is off.
  cancelled_at timestamptz,
  unique (id, school_id),
  unique (school_id, request_key),
  foreign key (organiser_staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  constraint meetings_title_check check (char_length(title) between 1 and 120 and title = btrim(title)),
  constraint meetings_note_check check (char_length(note) <= 1000),
  constraint meetings_link_check check (link is null or (char_length(link) <= 500 and link ~ '^https://[^[:space:]]+$')),
  constraint meetings_place_check check (place is null or char_length(place) between 1 and 120),
  constraint meetings_minutes_check check (minutes between 5 and 480),
  constraint meetings_repeat_check check (
    weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]
    and array_position(weekdays, null) is null
    and (cardinality(weekdays) = 0) = (until_on is null)
    and (until_on is null or until_on between starts_on and starts_on + 400)
  )
);

comment on table public.meetings is
  'A member of staff''s meeting or class on My calendar (docs/my-calendar.md): its title, note, pasted joining link or place, and when (once, or weekly on some days until a date, in India''s time). Read only by its organiser and those invited, through staff_meetings() and parent_meetings(); written only by add_meeting(), change_meeting(), cancel_meeting() and cancel_meeting_day().';

create table public.meeting_invites (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- A group, as a notice names it (the families of the whole school, of
  -- Classes, a Section, a teaching group or one child; all staff, the
  -- teachers of Classes or of a subject), or one colleague. Its targets are
  -- the Classes, Section, group, child, subject or colleague, sorted.
  audience text not null,
  targets uuid[] not null default '{}',
  -- The words the organiser saw for it ("Parents of 4-A", "Mr Rao").
  label text not null,
  created_at timestamptz not null default now(),
  foreign key (meeting_id, school_id) references public.meetings (id, school_id) on delete cascade,
  unique (meeting_id, audience, targets),
  constraint meeting_invites_audience_check check (
    audience in ('school', 'classes', 'section', 'group', 'child', 'staff', 'staff_classes', 'staff_subject', 'colleague')
  ),
  constraint meeting_invites_label_check check (char_length(label) between 1 and 500)
);

comment on table public.meeting_invites is
  'Whom a meeting invites: a group as a notice names it, or one colleague. Read each time, so a child or colleague who joins the group later is invited too, and one who leaves is not. Written only by add_meeting() and change_meeting().';

create table public.meeting_days_off (
  meeting_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  on_date date not null,
  cancelled_at timestamptz not null default now(),
  primary key (meeting_id, on_date),
  foreign key (meeting_id, school_id) references public.meetings (id, school_id) on delete cascade
);

comment on table public.meeting_days_off is
  'One day of a meeting the organiser cancelled ("Cancel Sat 14 Nov only"), kept as a mark. Written only by cancel_meeting_day().';

create table public.meeting_cant_come (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  on_date date not null,
  -- A child, for the family (it counts as one), or a member of staff.
  student_id uuid,
  staff_id uuid,
  answered_by uuid references auth.users(id) on delete set null,
  answered_at timestamptz not null default now(),
  foreign key (meeting_id, school_id) references public.meetings (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  unique (meeting_id, on_date, student_id),
  unique (meeting_id, on_date, staff_id),
  constraint meeting_cant_come_one_check check (num_nonnulls(student_id, staff_id) = 1)
);

comment on table public.meeting_cant_come is
  '"I can''t come" for one day of a meeting, from a family (for a child) or a member of staff, which tells the organiser. Nobody has to answer (the owner, 7 November 2026). Written only by answer_meeting().';

alter table public.meetings enable row level security;
alter table public.meeting_invites enable row level security;
alter table public.meeting_days_off enable row level security;
alter table public.meeting_cant_come enable row level security;
revoke all on public.meetings, public.meeting_invites, public.meeting_days_off, public.meeting_cant_come
  from anon, authenticated, service_role;

create index meetings_school_idx on public.meetings (school_id, starts_on);
create index meetings_organiser_idx on public.meetings (organiser_staff_id, school_id);
create index meetings_card_idx on public.meetings (card_id) where card_id is not null;
create index meeting_invites_school_idx on public.meeting_invites (school_id);
create index meeting_days_off_school_idx on public.meeting_days_off (school_id);
create index meeting_cant_come_meeting_idx on public.meeting_cant_come (meeting_id, on_date);
create index meeting_cant_come_school_idx on public.meeting_cant_come (school_id);
create index meeting_cant_come_student_idx on public.meeting_cant_come (student_id, school_id) where student_id is not null;
create index meeting_cant_come_staff_idx on public.meeting_cant_come (staff_id, school_id) where staff_id is not null;

-- ─── §2 the helpers ─────────────────────────────────────────────────────────
-- Called only by the functions below.

-- Whether a meeting falls on a day by its own rule, before any day off: a
-- meeting held once on its day; a weekly one on its days of the week from its
-- first day to its last.
create or replace function public.meeting_falls_on(p_starts_on date, p_weekdays smallint[], p_until_on date, p_on date)
returns boolean
language sql immutable set search_path = '' as $$
  select case
    when cardinality(p_weekdays) = 0 then p_on = p_starts_on
    else p_on between p_starts_on and p_until_on and extract(isodow from p_on)::smallint = any(p_weekdays)
  end;
$$;
revoke execute on function public.meeting_falls_on(date, smallint[], date, date) from public, anon, authenticated, service_role;

-- Whether a meeting's invitations reach a member of staff today, by name or
-- by a staff group: when the first of those invitations was made, or null.
create or replace function public.meeting_reaches_staff(p_meeting uuid, s uuid, p_staff uuid)
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select min(i.created_at)
    from public.meeting_invites i
   where i.meeting_id = p_meeting and i.school_id = s
     and ((i.audience = 'colleague' and i.targets[1] = p_staff
           and p_staff in (select public.audience_staff(s, 'staff', '{}')))
          or (i.audience in ('staff', 'staff_classes', 'staff_subject')
              and p_staff in (select public.audience_staff(s, i.audience, i.targets))));
$$;
revoke execute on function public.meeting_reaches_staff(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Whether a meeting's invitations reach a child's family today, by a family
-- group or the child alone: when the first of those invitations was made, or
-- null.
create or replace function public.meeting_reaches_child(p_meeting uuid, s uuid, p_child uuid)
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select min(i.created_at)
    from public.meeting_invites i
   where i.meeting_id = p_meeting and i.school_id = s
     and i.audience in ('school', 'classes', 'section', 'group', 'child')
     and p_child in (select public.audience_children(s, i.audience, i.targets));
$$;
revoke execute on function public.meeting_reaches_child(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- The words for one invitation, once it is checked to be one the organiser
-- may make. Families: exactly a notice's reach, through
-- notice_audience_label(). Colleagues: any of the school's staff today with a
-- sign-in, other than the organiser; any of its Classes or subjects.
create or replace function public.meeting_invite_label(s uuid, p_audience text, p_targets uuid[], p_me uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_targets uuid[] := coalesce(p_targets, '{}');
  v_n integer := cardinality(coalesce(p_targets, '{}'));
  v_found integer;
  v_names text;
begin
  if p_audience in ('school', 'classes', 'section', 'group', 'child') then
    begin
      return public.notice_audience_label(s, p_audience, v_targets);
    exception when insufficient_privilege then
      raise exception 'those families are not within your reach'
        using errcode = 'insufficient_privilege', hint = 'meeting_out_of_reach';
    end;
  elsif p_audience = 'staff' then
    if v_n <> 0 then
      raise exception 'all staff names no one in particular'
        using errcode = 'check_violation', hint = 'meeting_invites';
    end if;
    return 'All staff';
  elsif p_audience = 'staff_classes' then
    select count(*), string_agg(cl.name, ', ' order by cl.sort_order, cl.name) into v_found, v_names
      from public.class_levels cl
     where cl.school_id = s and cl.id = any(v_targets);
    if v_n = 0 or v_found <> v_n then
      raise exception 'those Classes are not this school''s'
        using errcode = 'insufficient_privilege', hint = 'meeting_out_of_reach';
    end if;
    return 'Teachers of ' || v_names;
  elsif p_audience = 'staff_subject' then
    select subj.name into v_names
      from public.subjects subj
     where subj.school_id = s and subj.id = v_targets[1] and subj.archived_at is null;
    if v_n <> 1 or v_names is null then
      raise exception 'that subject is not this school''s'
        using errcode = 'insufficient_privilege', hint = 'meeting_out_of_reach';
    end if;
    return v_names || ' teachers';
  elsif p_audience = 'colleague' then
    select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_names
      from public.staff st
     where st.school_id = s and st.id = v_targets[1] and st.id is distinct from p_me
       and st.user_id is not null
       and (st.joined_on is null or st.joined_on <= v_today)
       and (st.left_on is null or st.left_on >= v_today);
    if v_n <> 1 or v_names is null then
      raise exception 'that colleague is not on the school''s staff in Rahat'
        using errcode = 'insufficient_privilege', hint = 'meeting_out_of_reach';
    end if;
    return v_names;
  end if;
  raise exception 'no such invitation'
    using errcode = 'check_violation', hint = 'meeting_audience_unknown';
end;
$$;
revoke execute on function public.meeting_invite_label(uuid, text, uuid[], uuid) from public, anon, authenticated, service_role;

-- A form's invitations, checked: a JSON list of 1 to 30 objects, each with an
-- audience and its targets (a list of ids), each within the organiser's
-- reach. Targets are sorted and repeats dropped, so the same group named
-- twice is one invitation.
create or replace function public.meeting_invites_checked(s uuid, p_invites jsonb, p_me uuid)
returns table (audience text, targets uuid[], label text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_e jsonb;
  v_audience text;
  v_targets uuid[];
  v_seen text[] := '{}';
begin
  if p_invites is null or jsonb_typeof(p_invites) <> 'array' or jsonb_array_length(p_invites) not between 1 and 30 then
    raise exception 'a meeting invites someone, in up to 30 groups or people'
      using errcode = 'check_violation', hint = 'meeting_invites';
  end if;
  for v_e in select e.value from jsonb_array_elements(p_invites) e loop
    if jsonb_typeof(v_e) is distinct from 'object'
       or jsonb_typeof(v_e -> 'audience') is distinct from 'string'
       or coalesce(jsonb_typeof(v_e -> 'targets'), 'array') <> 'array' then
      raise exception 'each invitation names an audience and its targets'
        using errcode = 'check_violation', hint = 'meeting_invites';
    end if;
    v_audience := v_e ->> 'audience';
    begin
      select coalesce(array_agg(distinct t.txt::uuid order by t.txt::uuid), '{}') into v_targets
        from jsonb_array_elements_text(coalesce(v_e -> 'targets', '[]'::jsonb)) as t(txt);
    exception when invalid_text_representation then
      raise exception 'an invitation''s targets are ids'
        using errcode = 'check_violation', hint = 'meeting_invites';
    end;
    if array_position(v_targets, null) is not null then
      raise exception 'an invitation''s targets are ids'
        using errcode = 'check_violation', hint = 'meeting_invites';
    end if;
    continue when (v_audience || ':' || array_to_string(v_targets, ',')) = any(v_seen);
    v_seen := v_seen || (v_audience || ':' || array_to_string(v_targets, ','));
    audience := v_audience;
    targets := v_targets;
    label := public.meeting_invite_label(s, v_audience, v_targets, p_me);
    return next;
  end loop;
end;
$$;
revoke execute on function public.meeting_invites_checked(uuid, jsonb, uuid) from public, anon, authenticated, service_role;

-- A meeting's words and times, checked and tidied (spaces trimmed, days of
-- the week sorted), as a meetings row with only those columns filled.
create or replace function public.meeting_fields_checked(
  p_title text, p_starts_on date, p_starts_at time, p_minutes integer,
  p_weekdays smallint[], p_until_on date, p_link text, p_place text, p_note text
) returns public.meetings
language plpgsql stable set search_path = '' as $$
declare
  v public.meetings;
begin
  v.title := btrim(coalesce(p_title, ''));
  if char_length(v.title) not between 1 and 120 then
    raise exception 'a meeting needs a name of up to 120 characters'
      using errcode = 'check_violation', hint = 'meeting_title';
  end if;
  v.note := btrim(coalesce(p_note, ''));
  if char_length(v.note) > 1000 then
    raise exception 'a meeting''s note holds up to 1000 characters'
      using errcode = 'check_violation', hint = 'meeting_note';
  end if;
  v.link := nullif(btrim(coalesce(p_link, '')), '');
  if v.link is not null and (char_length(v.link) > 500 or v.link !~ '^https://[^[:space:]]+$') then
    raise exception 'a joining link is a web address that starts with https://'
      using errcode = 'check_violation', hint = 'meeting_link';
  end if;
  v.place := nullif(btrim(coalesce(p_place, '')), '');
  if char_length(v.place) > 120 then
    raise exception 'a meeting''s place holds up to 120 characters'
      using errcode = 'check_violation', hint = 'meeting_place';
  end if;
  if p_minutes is null or p_minutes not between 5 and 480 then
    raise exception 'a meeting lasts from 5 minutes to 8 hours'
      using errcode = 'check_violation', hint = 'meeting_minutes';
  end if;
  v.minutes := p_minutes;
  if p_starts_on is null or p_starts_at is null then
    raise exception 'a meeting needs a day and a start time'
      using errcode = 'check_violation', hint = 'meeting_when';
  end if;
  v.starts_on := p_starts_on;
  v.starts_at := p_starts_at;
  select coalesce(array_agg(distinct d order by d), '{}') into v.weekdays from unnest(coalesce(p_weekdays, '{}')) d;
  if array_position(v.weekdays, null) is not null or not (v.weekdays <@ '{1,2,3,4,5,6,7}'::smallint[])
     or (cardinality(v.weekdays) = 0 and p_until_on is not null)
     or (cardinality(v.weekdays) > 0
         and (p_until_on is null or p_until_on < p_starts_on or p_until_on > p_starts_on + 400)) then
    raise exception 'a meeting is held once, or weekly on some days until a date within 400 days'
      using errcode = 'check_violation', hint = 'meeting_repeat';
  end if;
  v.until_on := p_until_on;
  if cardinality(v.weekdays) > 0 and not exists (
       select 1 from generate_series(p_starts_on::timestamp, p_until_on::timestamp, interval '1 day') g(d)
        where extract(isodow from g.d)::smallint = any(v.weekdays)
     ) then
    raise exception 'none of those days falls between the first day and the last'
      using errcode = 'check_violation', hint = 'meeting_no_days';
  end if;
  return v;
end;
$$;
revoke execute on function public.meeting_fields_checked(text, date, time, integer, smallint[], date, text, text, text) from public, anon, authenticated, service_role;

-- The signed-in organiser's own meeting, locked, while they are on the
-- school's staff; refused otherwise, the principal and the admin included.
create or replace function public.meeting_of_mine(p_meeting_id uuid) returns public.meetings
language plpgsql security definer set search_path = '' as $$
declare
  v public.meetings;
begin
  select m.* into v from public.meetings m
   where m.id = p_meeting_id
     and m.organiser_staff_id = public.my_staff_id(m.school_id)
     and public.is_school_staff(m.school_id)
   for update;
  if v.id is null then
    raise exception 'only its organiser changes a meeting'
      using errcode = 'insufficient_privilege', hint = 'meeting_not_yours';
  end if;
  return v;
end;
$$;
revoke execute on function public.meeting_of_mine(uuid) from public, anon, authenticated, service_role;

-- ─── §3 adding, changing, cancelling, answering ─────────────────────────────

-- A new meeting or class, set up by the signed-in member of staff, with its
-- invitations. The same request key adds it once. Answers its id.
create or replace function public.add_meeting(
  p_school_id uuid, p_request_key uuid, p_title text,
  p_starts_on date, p_starts_at time, p_minutes integer,
  p_weekdays smallint[] default '{}', p_until_on date default null,
  p_link text default null, p_place text default null, p_note text default '',
  p_invites jsonb default '[]', p_card uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_staff uuid := public.my_staff_id(p_school_id);
  v_existing public.meetings;
  v public.meetings;
  v_id uuid := gen_random_uuid();
begin
  if v_staff is null or not public.is_school_staff(p_school_id) then
    raise exception 'only the school''s staff set up meetings and classes'
      using errcode = 'insufficient_privilege', hint = 'meeting_not_staff';
  end if;
  if p_request_key is null then
    raise exception 'a meeting needs the form''s key'
      using errcode = 'check_violation', hint = 'meeting_key_taken';
  end if;
  select m.* into v_existing from public.meetings m
   where m.school_id = p_school_id and m.request_key = p_request_key;
  if v_existing.id is not null then
    if v_existing.organiser_staff_id <> v_staff then
      raise exception 'that key belongs to another meeting'
        using errcode = 'check_violation', hint = 'meeting_key_taken';
    end if;
    return v_existing.id;
  end if;
  v := public.meeting_fields_checked(p_title, p_starts_on, p_starts_at, p_minutes, p_weekdays, p_until_on, p_link, p_place, p_note);
  if v.starts_on < v_today then
    raise exception 'that day has passed'
      using errcode = 'check_violation', hint = 'meeting_past';
  end if;
  if p_card is not null and not exists (
       select 1 from public.rahat_cards c
        where c.id = p_card and c.school_id = p_school_id and c.user_id = (select auth.uid())
     ) then
    raise exception 'that card is not yours'
      using errcode = 'insufficient_privilege', hint = 'meeting_card';
  end if;
  insert into public.meetings (
    id, school_id, organiser_staff_id, request_key, card_id,
    title, note, link, place, starts_on, starts_at, minutes, weekdays, until_on
  ) values (
    v_id, p_school_id, v_staff, p_request_key, p_card,
    v.title, v.note, v.link, v.place, v.starts_on, v.starts_at, v.minutes, v.weekdays, v.until_on
  );
  insert into public.meeting_invites (meeting_id, school_id, audience, targets, label)
  select v_id, p_school_id, c.audience, c.targets, c.label
    from public.meeting_invites_checked(p_school_id, p_invites, v_staff) c;
  return v_id;
end;
$$;
revoke execute on function public.add_meeting(uuid, uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb, uuid) from public, anon;
grant execute on function public.add_meeting(uuid, uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb, uuid) to authenticated;
comment on function public.add_meeting(uuid, uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb, uuid) is
  'Sets up a meeting or class as the signed-in member of staff: a name, a first day from today, a start time and length (5 to 480 minutes), once or weekly on some days (1 Monday to 7 Sunday) until a date, an https joining link or a place, a note, and 1 to 30 invitations ([{audience, targets}]: families exactly as a notice reaches them, any colleague or staff group), from one of their own Rahat cards or none. The same key adds it once. Answers its id.';

-- The organiser changes their meeting: its words, link, times and who is
-- invited, all of it at once. Not once it is over or cancelled. The first day
-- may stay as it was; moved, it is from today. An invitation kept keeps its
-- time; changed_at moves only when the words, link or times change.
create or replace function public.change_meeting(
  p_meeting_id uuid, p_title text,
  p_starts_on date, p_starts_at time, p_minutes integer,
  p_weekdays smallint[] default '{}', p_until_on date default null,
  p_link text default null, p_place text default null, p_note text default '',
  p_invites jsonb default '[]'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_old public.meetings := public.meeting_of_mine(p_meeting_id);
  v public.meetings;
  v_audiences text[];
  v_targets text[];
  v_labels text[];
begin
  if v_old.cancelled_at is not null then
    raise exception 'that meeting is cancelled'
      using errcode = 'check_violation', hint = 'meeting_cancelled';
  end if;
  if ((coalesce(v_old.until_on, v_old.starts_on) + v_old.starts_at) at time zone 'Asia/Kolkata')
       + make_interval(mins => v_old.minutes) <= now() then
    raise exception 'that meeting is over'
      using errcode = 'check_violation', hint = 'meeting_over';
  end if;
  v := public.meeting_fields_checked(p_title, p_starts_on, p_starts_at, p_minutes, p_weekdays, p_until_on, p_link, p_place, p_note);
  if v.starts_on <> v_old.starts_on and v.starts_on < v_today then
    raise exception 'that day has passed'
      using errcode = 'check_violation', hint = 'meeting_past';
  end if;
  select coalesce(array_agg(c.audience), '{}'), coalesce(array_agg(array_to_string(c.targets, ',')), '{}'), coalesce(array_agg(c.label), '{}')
    into v_audiences, v_targets, v_labels
    from public.meeting_invites_checked(v_old.school_id, p_invites, v_old.organiser_staff_id) c;
  delete from public.meeting_invites i
   where i.meeting_id = v_old.id
     and not exists (
       select 1 from unnest(v_audiences, v_targets) x(a, t)
        where x.a = i.audience and string_to_array(x.t, ',')::uuid[] = i.targets
     );
  insert into public.meeting_invites (meeting_id, school_id, audience, targets, label)
  select v_old.id, v_old.school_id, x.a, string_to_array(x.t, ',')::uuid[], x.l
    from unnest(v_audiences, v_targets, v_labels) x(a, t, l)
  on conflict (meeting_id, audience, targets) do update set label = excluded.label;
  if (v.title, v.note, v.link, v.place, v.starts_on, v.starts_at, v.minutes, v.weekdays, v.until_on)
     is distinct from
     (v_old.title, v_old.note, v_old.link, v_old.place, v_old.starts_on, v_old.starts_at, v_old.minutes, v_old.weekdays, v_old.until_on) then
    update public.meetings
       set title = v.title, note = v.note, link = v.link, place = v.place,
           starts_on = v.starts_on, starts_at = v.starts_at, minutes = v.minutes,
           weekdays = v.weekdays, until_on = v.until_on, changed_at = clock_timestamp()
     where id = v_old.id;
  end if;
end;
$$;
revoke execute on function public.change_meeting(uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb) from public, anon;
grant execute on function public.change_meeting(uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb) to authenticated;
comment on function public.change_meeting(uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb) is
  'The organiser changes their meeting or class: everything add_meeting() takes, at once, with the same checks; a first day that moves is from today. Not once it is over or cancelled. An invitation kept keeps its time.';

-- The organiser cancels the whole meeting: every day after now is off, and
-- the days before stay as they were. Again changes nothing; not once over.
create or replace function public.cancel_meeting(p_meeting_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.meetings := public.meeting_of_mine(p_meeting_id);
begin
  if v.cancelled_at is not null then
    return;
  end if;
  if ((coalesce(v.until_on, v.starts_on) + v.starts_at) at time zone 'Asia/Kolkata')
       + make_interval(mins => v.minutes) <= now() then
    raise exception 'that meeting is over'
      using errcode = 'check_violation', hint = 'meeting_over';
  end if;
  update public.meetings set cancelled_at = clock_timestamp() where id = v.id;
end;
$$;
revoke execute on function public.cancel_meeting(uuid) from public, anon;
grant execute on function public.cancel_meeting(uuid) to authenticated;
comment on function public.cancel_meeting(uuid) is
  'The organiser cancels their whole meeting or class: every day after now is off. Not once it is over.';

-- The organiser cancels one day ("Cancel Sat 14 Nov only"): a day the
-- meeting falls on, not yet over. Again changes nothing.
create or replace function public.cancel_meeting_day(p_meeting_id uuid, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.meetings := public.meeting_of_mine(p_meeting_id);
begin
  if v.cancelled_at is not null then
    raise exception 'that meeting is cancelled'
      using errcode = 'check_violation', hint = 'meeting_cancelled';
  end if;
  if p_on is null or not public.meeting_falls_on(v.starts_on, v.weekdays, v.until_on, p_on) then
    raise exception 'the meeting does not fall on that day'
      using errcode = 'check_violation', hint = 'meeting_no_such_day';
  end if;
  if ((p_on + v.starts_at) at time zone 'Asia/Kolkata') + make_interval(mins => v.minutes) <= now() then
    raise exception 'that day''s meeting is over'
      using errcode = 'check_violation', hint = 'meeting_over';
  end if;
  insert into public.meeting_days_off (meeting_id, school_id, on_date)
  values (v.id, v.school_id, p_on)
  on conflict do nothing;
end;
$$;
revoke execute on function public.cancel_meeting_day(uuid, date) from public, anon;
grant execute on function public.cancel_meeting_day(uuid, date) to authenticated;
comment on function public.cancel_meeting_day(uuid, date) is
  'The organiser cancels one day of their meeting or class: a day it falls on, not yet over, while the meeting is not cancelled.';

-- "I can't come" for one day, or taken back: a member of staff the meeting
-- invites (no child named), or a parent for a child of theirs it invites
-- (the family counts as one). Only for a day the meeting falls on, not off,
-- not after the organiser's last day, and not yet over. The organiser does
-- not answer their own.
create or replace function public.answer_meeting(
  p_meeting_id uuid, p_on date, p_cant_come boolean default true, p_student uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.meetings;
  v_staff uuid;
  v_left date;
  v_start timestamptz;
begin
  select m.* into v from public.meetings m where m.id = p_meeting_id;
  if v.id is not null and p_student is null then
    v_staff := public.my_staff_id(v.school_id);
    if v_staff = v.organiser_staff_id and public.is_school_staff(v.school_id) then
      raise exception 'the organiser does not answer their own meeting'
        using errcode = 'check_violation', hint = 'meeting_yours';
    end if;
  end if;
  if v.id is null
     or (p_student is null
         and (v_staff is null or not public.is_school_staff(v.school_id)
              or public.meeting_reaches_staff(v.id, v.school_id, v_staff) is null))
     or (p_student is not null
         and (not public.is_guardian_of(v.school_id, p_student)
              or public.meeting_reaches_child(v.id, v.school_id, p_student) is null)) then
    raise exception 'that meeting does not invite you'
      using errcode = 'insufficient_privilege', hint = 'meeting_not_invited';
  end if;
  select st.left_on into v_left from public.staff st where st.id = v.organiser_staff_id and st.school_id = v.school_id;
  if p_on is null or not public.meeting_falls_on(v.starts_on, v.weekdays, v.until_on, p_on)
     or (v_left is not null and p_on > v_left) then
    raise exception 'the meeting does not fall on that day'
      using errcode = 'check_violation', hint = 'meeting_no_such_day';
  end if;
  v_start := (p_on + v.starts_at) at time zone 'Asia/Kolkata';
  if (v.cancelled_at is not null and v_start > v.cancelled_at)
     or exists (select 1 from public.meeting_days_off d where d.meeting_id = v.id and d.on_date = p_on) then
    raise exception 'that day is cancelled'
      using errcode = 'check_violation', hint = 'meeting_cancelled';
  end if;
  if v_start + make_interval(mins => v.minutes) <= now() then
    raise exception 'that day''s meeting is over'
      using errcode = 'check_violation', hint = 'meeting_over';
  end if;
  if coalesce(p_cant_come, true) then
    insert into public.meeting_cant_come (meeting_id, school_id, on_date, student_id, staff_id, answered_by)
    values (v.id, v.school_id, p_on, p_student, v_staff, (select auth.uid()))
    on conflict do nothing;
  else
    delete from public.meeting_cant_come c
     where c.meeting_id = v.id and c.on_date = p_on
       and (c.student_id = p_student or c.staff_id = v_staff);
  end if;
end;
$$;
revoke execute on function public.answer_meeting(uuid, date, boolean, uuid) from public, anon;
grant execute on function public.answer_meeting(uuid, date, boolean, uuid) to authenticated;
comment on function public.answer_meeting(uuid, date, boolean, uuid) is
  '"I can''t come" for one day of a meeting (p_cant_come false takes it back): a member of staff it invites, or a parent for a child of theirs it invites, the family counting as one. Only on a day it falls on, not cancelled, not after the organiser''s last day and not yet over; never the organiser.';

-- ─── §4 reading ─────────────────────────────────────────────────────────────
-- A meeting comes back once, as a series, with its days off and the answers,
-- and the screens work out its days, as My calendar does for reminders
-- (lib/my-calendar/times.ts). Meetings whose last day is within the past
-- year. The organiser sees whom they invited and who can't come; those
-- invited see the organiser's name and their own answers.

create or replace function public.staff_meetings(s uuid)
returns table (
  meeting_id uuid, title text, note text, link text, place text,
  starts_on date, starts_at time, minutes integer, weekdays smallint[], until_on date,
  organiser_name text, mine boolean, organiser_left_on date,
  invited_at timestamptz, changed_at timestamptz, cancelled_at timestamptz,
  days_off jsonb, my_cant_come date[], invited jsonb, cant_come jsonb
)
language sql stable security definer set search_path = '' as $$
  with me as (select public.my_staff_id(s) as id where public.is_school_staff(s)),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  seen as (
    select m.*, m.organiser_staff_id = me.id as is_mine, me.id as my_id,
           case when m.organiser_staff_id = me.id then m.created_at
                else public.meeting_reaches_staff(m.id, s, me.id) end as reached_at
      from me
      cross join today
      join public.meetings m on m.school_id = s
     where me.id is not null
       and coalesce(m.until_on, m.starts_on) >= today.d - 365
  )
  select v.id, v.title, v.note, v.link, v.place,
         v.starts_on, v.starts_at, v.minutes::integer, v.weekdays, v.until_on,
         coalesce(nullif(btrim(org.full_name), ''), 'A member of staff'), v.is_mine, org.left_on,
         v.reached_at, v.changed_at, v.cancelled_at,
         coalesce((select jsonb_agg(jsonb_build_object('on', d.on_date, 'at', d.cancelled_at) order by d.on_date)
                     from public.meeting_days_off d where d.meeting_id = v.id), '[]'::jsonb),
         coalesce((select array_agg(c.on_date order by c.on_date)
                     from public.meeting_cant_come c where c.meeting_id = v.id and c.staff_id = v.my_id), '{}'),
         case when v.is_mine then
           coalesce((select jsonb_agg(jsonb_build_object('audience', i.audience, 'targets', to_jsonb(i.targets), 'label', i.label)
                                      order by i.created_at, i.label)
                       from public.meeting_invites i where i.meeting_id = v.id), '[]'::jsonb)
         end,
         case when v.is_mine then
           coalesce((select jsonb_agg(jsonb_build_object(
                                        'on', c.on_date,
                                        'name', coalesce(stu.full_name, st.full_name, ''),
                                        'family', c.student_id is not null,
                                        'at', c.answered_at)
                                      order by c.on_date, coalesce(stu.full_name, st.full_name, ''))
                       from public.meeting_cant_come c
                       left join public.students stu on stu.id = c.student_id and stu.school_id = c.school_id
                       left join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
                      where c.meeting_id = v.id), '[]'::jsonb)
         end
    from seen v
    join public.staff org on org.id = v.organiser_staff_id and org.school_id = v.school_id
   where v.reached_at is not null
   order by v.starts_on, v.starts_at, v.id;
$$;
revoke execute on function public.staff_meetings(uuid) from public, anon;
grant execute on function public.staff_meetings(uuid) to authenticated;
comment on function public.staff_meetings(uuid) is
  'The signed-in member of staff''s meetings and classes in a school, from the past year on: those they organise (mine, with whom they invited and who can''t come, by day) and those that invite them today, by name or by a staff group (invited_at: the first such invitation), with the organiser''s name and last day, the days off and their own "I can''t come" days. Nobody else''s, the principal and the admin included.';

create or replace function public.parent_meetings()
returns table (
  school_id uuid, student_id uuid, meeting_id uuid, title text, note text, link text, place text,
  starts_on date, starts_at time, minutes integer, weekdays smallint[], until_on date,
  organiser_name text, organiser_left_on date,
  invited_at timestamptz, changed_at timestamptz, cancelled_at timestamptz,
  days_off jsonb, family_cant_come date[]
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id and stu.archived_at is null
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  seen as (
    select m.*, mine.student_id as child_id, public.meeting_reaches_child(m.id, m.school_id, mine.student_id) as reached_at
      from mine
      cross join today
      join public.meetings m on m.school_id = mine.school_id
     where coalesce(m.until_on, m.starts_on) >= today.d - 365
  )
  select v.school_id, v.child_id, v.id, v.title, v.note, v.link, v.place,
         v.starts_on, v.starts_at, v.minutes::integer, v.weekdays, v.until_on,
         coalesce(nullif(btrim(org.full_name), ''), 'A member of staff'), org.left_on,
         v.reached_at, v.changed_at, v.cancelled_at,
         coalesce((select jsonb_agg(jsonb_build_object('on', d.on_date, 'at', d.cancelled_at) order by d.on_date)
                     from public.meeting_days_off d where d.meeting_id = v.id), '[]'::jsonb),
         coalesce((select array_agg(c.on_date order by c.on_date)
                     from public.meeting_cant_come c where c.meeting_id = v.id and c.student_id = v.child_id), '{}')
    from seen v
    join public.staff org on org.id = v.organiser_staff_id and org.school_id = v.school_id
   where v.reached_at is not null
   order by v.starts_on, v.starts_at, v.id, v.child_id;
$$;
revoke execute on function public.parent_meetings() from public, anon;
grant execute on function public.parent_meetings() to authenticated;
comment on function public.parent_meetings() is
  'A parent''s meetings and classes, from the past year on: one row for each of their confirmed children a meeting invites today, with the organiser''s name and last day, the days off and the family''s "I can''t come" days. Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

-- Every group the signed-in member of staff may invite, for the form: the
-- families a notice of theirs may reach (notice_audiences(); one child is
-- found with notice_children()), and every staff group of the school. One
-- colleague is chosen from the school's staff list.
create or replace function public.meeting_audiences(s uuid)
returns table (audience text, target_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with cur as (
    select distinct cl.id, cl.name, cl.sort_order
      from public.sections sec
      join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
      join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
     where sec.school_id = s
  )
  select a.audience, a.target_id, a.label, a.sort_order
    from public.notice_audiences(s) a
   where public.is_school_staff(s) and a.audience in ('school', 'classes', 'section', 'group')
  union all
  select 'staff', null::uuid, 'All staff', 0 where public.is_school_staff(s)
  union all
  select 'staff_classes', cur.id, cur.name, cur.sort_order from cur where public.is_school_staff(s)
  union all
  select 'staff_subject', subj.id, subj.name, 0
    from public.subjects subj
   where subj.school_id = s and subj.archived_at is null and public.is_school_staff(s)
  order by 1, 4, 3;
$$;
revoke execute on function public.meeting_audiences(uuid) from public, anon;
grant execute on function public.meeting_audiences(uuid) to authenticated;
comment on function public.meeting_audiences(uuid) is
  'Every group the signed-in member of staff may invite to a meeting in a school, with its words and order: the families of the whole school, a Class, a Section or a teaching group exactly as notice_audiences() offers them, and all staff, the teachers of each current Class and of each subject.';

-- How many a meeting's invitations reach today, for the form to say before
-- Add ("Reaches 12 families"): families (and how many have no parent on
-- Rahat yet) and colleagues, each counted once, the organiser never. The
-- same checks as adding.
create or replace function public.meeting_reach(p_school_id uuid, p_invites jsonb)
returns table (family_count integer, no_sign_in_count integer, staff_count integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff uuid := public.my_staff_id(p_school_id);
begin
  if v_staff is null or not public.is_school_staff(p_school_id) then
    raise exception 'only the school''s staff set up meetings and classes'
      using errcode = 'insufficient_privilege', hint = 'meeting_not_staff';
  end if;
  return query
    with inv as (select * from public.meeting_invites_checked(p_school_id, p_invites, v_staff)),
    people as (
      select np.student_id, np.staff_id, np.on_rahat
        from inv
        cross join lateral public.notice_people(p_school_id, inv.audience, inv.targets, v_staff) np
       where inv.audience <> 'colleague'
      union
      select null::uuid, inv.targets[1], true from inv where inv.audience = 'colleague'
    )
    select (count(distinct p.student_id))::integer,
           (count(distinct p.student_id) filter (where not p.on_rahat))::integer,
           (count(distinct p.staff_id))::integer
      from people p;
end;
$$;
revoke execute on function public.meeting_reach(uuid, jsonb) from public, anon;
grant execute on function public.meeting_reach(uuid, jsonb) to authenticated;
comment on function public.meeting_reach(uuid, jsonb) is
  'How many families (and of those, how many have no parent on Rahat yet) and colleagues a meeting''s invitations reach today, each once and never the organiser, for the signed-in member of staff, with the same checks as add_meeting(). Nothing is added.';

reset lock_timeout;
