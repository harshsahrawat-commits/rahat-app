-- A thank-you to the people whose feedback asked for an update in Rahat
-- (later lane L-D, b68; Harsh's answer F-285 of 5 December 2026;
-- docs/adapting-plan.md, section 5.8, row F3). Once the Rahat team has
-- released an update for a school (migration 20261224130000), it links the
-- groups of feedback the update answers, the groups the fortnightly review
-- made (migration 20261202150000); each person at that school whose feedback
-- is in a linked group then reads "Thank you: your feedback asked for this"
-- on that update. Nobody gets a reply about their own piece: the thank-you
-- sits on the update everyone reads ("a short thank-you to those whose
-- feedback asked for it", Harsh).
--
-- WHO IS THANKED. Only the person who sent a piece in a linked group before
-- the update was released, from the update's school, on the side they sent it
-- from, while they still read that update: a member of the school's staff today, or a parent who has
-- said yes to a child still at the school, and only when the update is for
-- their side (an update for the staff thanks no parent). Someone who has
-- left the school, whose child has left it, or who was removed from it
-- reads no thank-you (the coordinator's check 8, 22 December 2026).
-- Feedback sent from another school thanks nobody here. A group stays open
-- after it is linked, and the next fortnight's review may add new pieces to
-- it; those came after the update and asked for nothing in it. One function
-- holds the rule (§2), so whom the team counts and links for is whom the
-- update thanks.
--
-- WHAT NOBODY ELSE SEES. The thank-you names nobody: a person reads only
-- their own, as a mark on the update, and never who else was thanked or
-- what anyone wrote. The team's list of groups for an update counts the
-- senders at the school and names none; the team reads names and words
-- only where it already did, on its feedback pages (check 9).
--
-- WHAT IT ADDS.
--   §1 rahat_update_thanks: which groups of feedback each update answers,
--      write-once. Nobody holds any right on it.
--   §2 rahat_update_thanks_whom(): whom one update thanks for one group,
--      for the functions below alone. team_thank_for_update(): the Rahat
--      team links one group to one update. Only a group the team chose to
--      build, for that school or for every school, with somebody to thank.
--      Linking twice keeps one link.
--   §3 team_update_feedback(): the Rahat team reads, for one update, the
--      groups it may link and those it linked, each with how many people it
--      thanks at the school.
--   §4 my_rahat_update_thanks(): the updates the signed-in person reads on
--      one side whose feedback they sent there.
--
-- SAFE FOR THE DEPLOYED APP. Everything here is new; nothing the app calls
-- changes, my_rahat_updates() included, and nothing calls this until the
-- code that comes with it is deployed. Its reverse is
-- supabase/reverse/20261224140000_thanks_for_feedback_in_updates.sql.

-- §1 ─────────────────────────────────────────────────────────────────────────

create table public.rahat_update_thanks (
  update_id uuid not null,
  -- The update's school, kept beside it so a link never crosses schools.
  school_id uuid not null,
  -- The group of feedback the update answers.
  group_id uuid not null references public.feedback_groups(id) on delete cascade,
  -- The Rahat team member who linked it; kept if their sign-in is removed.
  linked_by uuid references auth.users(id) on delete set null,
  linked_at timestamptz not null default now(),
  primary key (update_id, group_id),
  foreign key (update_id, school_id) references public.rahat_updates (id, school_id) on delete cascade
);
comment on table public.rahat_update_thanks is
  'Which groups of feedback (feedback_groups) each new update in Rahat answers, so the people at that school whose feedback is in them read a thank-you on it (Harsh''s answer F-285; docs/adapting-plan.md, section 5.8, row F3). Written only by team_thank_for_update(), never changed (only the name of who linked it is emptied when their sign-in is removed); read by the team through team_update_feedback() and by each sender, for their own thank-you only, through my_rahat_update_thanks().';

alter table public.rahat_update_thanks enable row level security;
create index rahat_update_thanks_group_idx on public.rahat_update_thanks (group_id);
create index rahat_update_thanks_linked_by_idx on public.rahat_update_thanks (linked_by) where linked_by is not null;

-- Nobody holds a right on it: every read and write goes through §2 to §4.
revoke all on public.rahat_update_thanks from anon, authenticated, service_role;

-- A link stays as it was made. Its one change is the name of the team member
-- who made it being emptied, which is what removing their sign-in does (on
-- delete set null). Nobody holds the right to delete one either; removing the
-- update's school or the group removes its links with them, which is why the
-- trigger refuses changes only.
create or replace function public.rahat_thanks_stay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.linked_by is null and to_jsonb(new) - 'linked_by' = to_jsonb(old) - 'linked_by' then
    return new;
  end if;
  raise exception 'a thank-you''s link is never changed once made'
    using errcode = 'check_violation', hint = 'rahat_thanks_kept';
end;
$$;
revoke execute on function public.rahat_thanks_stay() from public, anon, authenticated, service_role;
comment on function public.rahat_thanks_stay() is
  'Refuses any change to a link between an update in Rahat and a group of feedback (hint rahat_thanks_kept), except emptying who made it when that sign-in is removed. Fired only by its trigger on rahat_update_thanks, before an update; nobody holds the right to delete a row, and removing the school or the group removes its links with it.';
create trigger rahat_update_thanks_stay before update on public.rahat_update_thanks
  for each row execute function public.rahat_thanks_stay();

-- §2 ─────────────────────────────────────────────────────────────────────────

-- Whom an update thanks for one group of feedback: each sender, on the side
-- they sent it from, who sent it before the update was released and still
-- reads that update there, by the same rules as my_rahat_updates(). They are
-- found by their sign-in, not by the piece's staff_id or guardian_id: removing
-- somebody from the school empties those for good, and whoever is removed and
-- added again reads the update and is thanked like anyone else.
create or replace function public.rahat_update_thanks_whom(p_update uuid, p_group uuid)
returns table (person uuid, side text)
language sql stable security definer set search_path = '' as $$
  select distinct f.written_by, f.side
    from public.rahat_updates u
    join public.feedback_group_pieces gp on gp.group_id = p_group
    join public.feedback_to_rahat f on f.id = gp.piece_id and f.school_id = u.school_id and f.sent_at <= u.released_at
   where u.id = p_update
     and case f.side
       when 'staff' then
         u.for_whom in ('everyone', 'staff')
         and exists (
           select 1
             from public.staff st
            where st.user_id = f.written_by
              and st.school_id = u.school_id
              and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
              and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
         )
       else
         u.for_whom in ('everyone', 'families')
         and exists (
           select 1
             from public.student_guardians sg
             join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
             join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id
            where g.user_id = f.written_by
              and sg.school_id = u.school_id
              and sg.confirmed_at is not null
              and sg.confirmed_by = g.user_id
              and not (sg.denied_at is not null and sg.denied_by = g.user_id)
              and stu.archived_at is null
              and public.child_still_at_school(sg.school_id, sg.student_id)
         )
     end;
$$;
revoke execute on function public.rahat_update_thanks_whom(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.rahat_update_thanks_whom(uuid, uuid) is
  'Whom one update in Rahat thanks for one group of feedback: each person at the update''s school who sent a piece in it before the release and still reads the update on the side they sent it from. For team_thank_for_update(), team_update_feedback() and my_rahat_update_thanks() alone; nobody else may run it, because it names senders.';

create or replace function public.team_thank_for_update(p_update uuid, p_group uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  if not public.is_rahat_team() then
    raise exception 'only the Rahat team links feedback to an update in Rahat'
      using errcode = 'insufficient_privilege', hint = 'rahat_update_not_team';
  end if;
  select u.school_id into v_school from public.rahat_updates u where u.id = p_update;
  if not found then
    raise exception 'no such update in Rahat'
      using errcode = 'check_violation', hint = 'rahat_update_none';
  end if;
  -- A group the team chose to build, for this school or for every school,
  -- that has somebody here to thank.
  if not exists (
    select 1
      from public.feedback_groups g
     where g.id = p_group
       and (g.answer = 'build_for_every_school' or (g.answer = 'build_for_this_school' and g.answer_school_id = v_school))
       and exists (select 1 from public.rahat_update_thanks_whom(p_update, g.id))
  ) then
    raise exception 'an update answers only a group built from its school''s feedback, with somebody to thank'
      using errcode = 'check_violation', hint = 'rahat_thanks_group';
  end if;

  insert into public.rahat_update_thanks (update_id, school_id, group_id, linked_by)
  values (p_update, v_school, p_group, (select auth.uid()))
  on conflict (update_id, group_id) do nothing;
end;
$$;
revoke execute on function public.team_thank_for_update(uuid, uuid) from public, anon, service_role;
grant execute on function public.team_thank_for_update(uuid, uuid) to authenticated;
comment on function public.team_thank_for_update(uuid, uuid) is
  'For the Rahat team: links one group of feedback to one update in Rahat, so the people at the update''s school whose feedback is in it read a thank-you on it. Linking the same group again keeps one link. Refuses anyone else (42501, hint rahat_update_not_team), an unknown update (rahat_update_none), and a group not built for that school or for every school, or with nobody there to thank on this update (rahat_thanks_group).';

-- §3 ─────────────────────────────────────────────────────────────────────────

create or replace function public.team_update_feedback(p_update uuid)
returns table (group_id uuid, title text, answer text, senders integer, linked boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  if not public.is_rahat_team() then
    raise exception 'only the Rahat team reads the feedback an update answers'
      using errcode = 'insufficient_privilege', hint = 'rahat_update_not_team';
  end if;
  select u.school_id into v_school from public.rahat_updates u where u.id = p_update;
  if not found then
    raise exception 'no such update in Rahat'
      using errcode = 'check_violation', hint = 'rahat_update_none';
  end if;
  return query
    select c.id, c.title, c.answer, c.senders, c.linked
      from (
        select g.id, g.title, g.answer,
               -- How many people at the school the update thanks for it; never who.
               (select count(distinct w.person)::integer from public.rahat_update_thanks_whom(p_update, g.id) w) as senders,
               exists (select 1 from public.rahat_update_thanks t where t.update_id = p_update and t.group_id = g.id) as linked
          from public.feedback_groups g
         where exists (select 1 from public.rahat_update_thanks t where t.update_id = p_update and t.group_id = g.id)
            or ((g.answer = 'build_for_every_school' or (g.answer = 'build_for_this_school' and g.answer_school_id = v_school))
                and exists (select 1 from public.rahat_update_thanks_whom(p_update, g.id)))
      ) c
     order by c.linked desc, c.title, c.id;
end;
$$;
revoke execute on function public.team_update_feedback(uuid) from public, anon, service_role;
grant execute on function public.team_update_feedback(uuid) to authenticated;
comment on function public.team_update_feedback(uuid) is
  'For the Rahat team: for one update in Rahat, the groups of feedback it answers and those it may answer (built for its school or for every school, with somebody there to thank), linked ones first, each with how many people at the school it thanks, those who sent feedback in it before the release and read the update; never who they are or what they wrote. Refuses anyone else (42501, hint rahat_update_not_team) and an unknown update (rahat_update_none).';

-- §4 ─────────────────────────────────────────────────────────────────────────

create or replace function public.my_rahat_update_thanks(p_school uuid, p_side text)
returns table (id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or p_school is null then
    return;
  end if;
  -- Only an update the person reads on this side today (my_rahat_updates()
  -- decides that, and refuses an unknown side), and only when a linked group
  -- thanks them on this side.
  return query
    select m.id
      from public.my_rahat_updates(p_school, p_side) m
     where exists (
       select 1
         from public.rahat_update_thanks t
         cross join lateral public.rahat_update_thanks_whom(t.update_id, t.group_id) w
        where t.update_id = m.id
          and w.person = v_me
          and w.side = p_side
     )
     order by m.released_at desc, m.id;
end;
$$;
revoke execute on function public.my_rahat_update_thanks(uuid, text) from public, anon, service_role;
grant execute on function public.my_rahat_update_thanks(uuid, text) to authenticated;
comment on function public.my_rahat_update_thanks(uuid, text) is
  'The updates in Rahat the signed-in person reads at one school on one side (as my_rahat_updates() decides) that answer feedback they sent from that side at that school before the release, newest first: each is shown to them alone with "Thank you: your feedback asked for this". Names nobody and answers only update ids. An unknown side is refused (hint rahat_update_side).';
