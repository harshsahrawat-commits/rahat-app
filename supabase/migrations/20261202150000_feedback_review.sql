-- Feedback and ideas, F2: the fortnightly review (the owner, 28 November
-- 2026; docs/adapting-plan.md, section 5.8).
--
-- Every two weeks the Rahat team reads together everything staff and parents
-- at every school sent it since the last review, and plans the changes from
-- it. Rahat's server prepares that reading: once a review is due, the hourly
-- clock sends the fortnight's pieces from every school as one Message Batch
-- (lib/feedback/clock.ts, review-batch.ts), and what comes back puts alike
-- pieces together across schools, adds a piece to a group an earlier review
-- left open when it asks the same, and gives each new group a first look
-- (lib/feedback/review.ts). The team answers each group on its review screen:
-- Rahat already does this, it is a setting, build it for this school, build
-- it for every school, it is about the school and not Rahat, or not planned.
-- A group the team chooses to build becomes a GitHub issue, whose address
-- the team keeps beside the group.
--
-- WHO READS IT. The Rahat team, through the team_feedback_ functions, which
-- ask is_rahat_team() first; and Rahat's server, through the
-- feedback_review_ functions, run only as the service role. Nobody at any
-- school, the admin and the principal included: no feedback goes straight to
-- the school (decision 11; the owner, 28 November 2026, 15:06 UTC).
--
-- WHAT IT ADDS.
--   §1 feedback_reviews: one row per review, with what it read exactly as it
--      was sent (the answer names pieces and groups by short names only that
--      copy turns back into rows), its batch, where it stands (sent, saved or
--      failed, with why) and what it cost.
--   §2 feedback_groups: the groups the reviews made, each with its first
--      look and the team's answer.
--   §3 feedback_group_pieces: the group each piece is in, one at most. A
--      piece in none is read again by the next review, so none is ever lost.
--   §4 for the server: feedback_review_fortnight(), what the next review
--      reads, or nothing while none is due; feedback_review_save(), a
--      review's answer saved in one go.
--   §5 for the Rahat team: team_feedback_reviews(), team_feedback_review(),
--      team_feedback_answer(), team_feedback_issue() and
--      team_feedback_place().
--
-- WHEN A REVIEW IS DUE. While no review is in flight, once a piece is waiting
-- that no group holds: fourteen days after the day the last saved review
-- began, or the day after a failed one, or, before the first review,
-- fourteen days after the oldest waiting piece was sent. One review a day at
-- most, and one in flight at a time. After a review the model refused or
-- cut short, or whose answer the tables would not keep, the next reads the
-- older half of what it read, and a piece that made a review fail that way
-- on its own is set aside, so one such piece never stops every later review.
--
-- SAFE FOR THE DEPLOYED APP. Everything here is new; nothing the app on
-- production calls changes, and nothing calls this until the code that
-- comes with it is deployed. It reads rahat_modules (migration
-- 20261128200000) for the library. Its reverse is
-- supabase/reverse/20261202150000_feedback_review.sql.

set lock_timeout = '10s';

-- §1 ─────────────────────────────────────────────────────────────────────────

create table public.feedback_reviews (
  id uuid primary key default gen_random_uuid(),
  -- The day in India the review began.
  review_on date not null unique,
  -- What the review read (lib/feedback/review.ts, FeedbackReview), as sent.
  review jsonb not null,
  started_at timestamptz not null default now(),
  -- The Message Batch it is in, and when that batch was sent. Null while the
  -- review is kept but not yet in a batch: it is kept before it is sent, so a
  -- review the table refuses is never sent and paid for, and one whose batch
  -- could not be sent goes in a later hour's.
  batch_id text,
  batch_sent_at timestamptz,
  state text not null default 'sent',
  -- Why it is being sent again, or why it failed, as one word.
  reason text,
  -- How many batches were sent for it, or tried.
  sends smallint not null default 0,
  model text,
  input_tokens integer,
  output_tokens integer,
  -- Once saved: the brief for the team ({"patterns": [...], "urgent": [...]})
  -- and how many of the answer's joins, groups and pieces code's checks left
  -- out ({"joined": n, "groups": n, "pieces": n}).
  brief jsonb,
  dropped jsonb,
  ended_at timestamptz,
  -- When the team sent back the one piece a failed review read on its own
  -- (team_feedback_place() with no group), so later reviews read it again.
  returned_at timestamptz,
  constraint feedback_reviews_review_check check (jsonb_typeof(review) = 'object' and octet_length(review::text) <= 8388608),
  constraint feedback_reviews_batch_check check (batch_id is null or batch_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  constraint feedback_reviews_sent_check check ((batch_id is null) = (batch_sent_at is null)),
  constraint feedback_reviews_state_check check (state in ('sent', 'saved', 'failed')),
  constraint feedback_reviews_reason_check check (reason is null or reason ~ '^[a-z_]{1,40}$'),
  constraint feedback_reviews_saved_check check (
    (state = 'saved') = (brief is not null and dropped is not null)
    and (brief is null or (jsonb_typeof(brief) = 'object' and octet_length(brief::text) <= 65536))
    and (dropped is null or (jsonb_typeof(dropped) = 'object' and octet_length(dropped::text) <= 1024))
  ),
  constraint feedback_reviews_ended_check check ((state in ('saved', 'failed')) = (ended_at is not null)),
  constraint feedback_reviews_sends_check check (sends between 0 and 10),
  constraint feedback_reviews_model_check check (model is null or char_length(model) between 1 and 100),
  constraint feedback_reviews_returned_check check (returned_at is null or state = 'failed'),
  constraint feedback_reviews_tokens_check check (
    (input_tokens is null or input_tokens >= 0) and (output_tokens is null or output_tokens >= 0)
  )
);
comment on table public.feedback_reviews is
  'The fortnightly review of Feedback and ideas (docs/adapting-plan.md, section 5.8, F2): one row per review, with what it read as it was sent, its batch, where it stands (sent, saved or failed, with why) and what it cost. Written only by Rahat''s server; the Rahat team reads it through team_feedback_reviews() and team_feedback_review(). Nobody at any school reads it.';
alter table public.feedback_reviews enable row level security;
-- One review in flight at a time.
create unique index feedback_reviews_open_idx on public.feedback_reviews ((true)) where state = 'sent';

-- The server adds a review and moves it along; what it read is never
-- changed, and only feedback_review_save() marks it saved, as its owner.
revoke all on public.feedback_reviews from anon, authenticated, service_role;
grant select, insert on public.feedback_reviews to service_role;
grant update (batch_id, batch_sent_at, state, reason, sends, model, input_tokens, output_tokens, ended_at)
  on public.feedback_reviews to service_role;

-- §2 ─────────────────────────────────────────────────────────────────────────

create table public.feedback_groups (
  id uuid primary key default gen_random_uuid(),
  -- The review that made it.
  review_id uuid not null references public.feedback_reviews(id) on delete cascade,
  title text not null,
  ask text not null,
  -- The first look the review gave it (lib/feedback/review.ts, LOOKS), where
  -- in Rahat it points, what Rahat would need or what goes wrong, why, and
  -- why the team should look closely before it goes further.
  look text not null,
  place text,
  need text,
  why text,
  unsure text,
  made_at timestamptz not null default now(),
  -- The team's answer; for "build it for this school", which school.
  answer text,
  answer_school_id uuid references public.schools(id) on delete set null,
  answered_by uuid references auth.users(id) on delete set null,
  answered_at timestamptz,
  -- The GitHub issue it became, once the team chose to build it.
  issue_url text,
  constraint feedback_groups_title_check check (title = btrim(title) and char_length(title) between 1 and 120),
  constraint feedback_groups_ask_check check (ask = btrim(ask) and char_length(ask) between 1 and 2000),
  constraint feedback_groups_look_check check (
    look in ('already_does', 'setting', 'module', 'not_working', 'new', 'about_school', 'unclear')
  ),
  constraint feedback_groups_place_check check (place is null or (place = btrim(place) and char_length(place) between 1 and 200)),
  constraint feedback_groups_need_check check (need is null or (need = btrim(need) and char_length(need) between 1 and 2000)),
  constraint feedback_groups_why_check check (why is null or (why = btrim(why) and char_length(why) between 1 and 2000)),
  constraint feedback_groups_unsure_check check (unsure is null or (unsure = btrim(unsure) and char_length(unsure) between 1 and 3000)),
  constraint feedback_groups_answer_check check (
    answer is null or answer in (
      'already_does', 'setting', 'build_for_this_school', 'build_for_every_school', 'about_school', 'not_planned'
    )
  ),
  -- The school goes with "for this school" only; it may later be emptied,
  -- when the school itself is removed.
  constraint feedback_groups_school_check check (answer_school_id is null or answer = 'build_for_this_school'),
  constraint feedback_groups_answered_check check ((answer is null) = (answered_at is null) and (answer is not null or answered_by is null)),
  constraint feedback_groups_issue_check check (
    issue_url is null or issue_url ~ '^https://github\.com/[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}/issues/[0-9]{1,9}$'
  )
);
comment on table public.feedback_groups is
  'The groups of alike feedback the fortnightly reviews made (docs/adapting-plan.md, section 5.8, F2), each with its first look and the Rahat team''s answer, and the GitHub issue one the team chose to build became. Written only by feedback_review_save() and the team''s functions; read only by the Rahat team. Nobody at any school reads it.';
alter table public.feedback_groups enable row level security;
revoke all on public.feedback_groups from anon, authenticated, service_role;
create index feedback_groups_review_idx on public.feedback_groups (review_id);
-- The groups a new piece may join: not answered, or answered with a build.
create index feedback_groups_open_idx on public.feedback_groups (made_at desc)
  where answer is null or answer in ('build_for_this_school', 'build_for_every_school');
create index feedback_groups_school_idx on public.feedback_groups (answer_school_id) where answer_school_id is not null;
create index feedback_groups_answered_by_idx on public.feedback_groups (answered_by) where answered_by is not null;

-- §3 ─────────────────────────────────────────────────────────────────────────

create table public.feedback_group_pieces (
  -- A piece is in one group at most.
  piece_id uuid primary key references public.feedback_to_rahat(id) on delete cascade,
  group_id uuid not null references public.feedback_groups(id) on delete cascade,
  -- The review that put it there, or none when the team placed it by hand.
  review_id uuid references public.feedback_reviews(id) on delete cascade,
  by_hand boolean not null default false,
  placed_by uuid references auth.users(id) on delete set null,
  placed_at timestamptz not null default now(),
  constraint feedback_group_pieces_who_check check (by_hand = (review_id is null) and (by_hand or placed_by is null))
);
comment on table public.feedback_group_pieces is
  'Which group of the fortnightly review holds each piece of feedback (docs/adapting-plan.md, section 5.8, F2): one group at most, put there by a review or by the Rahat team''s hand. A piece in none is read again by the next review. Written only by feedback_review_save() and team_feedback_place(); read only by the Rahat team.';
alter table public.feedback_group_pieces enable row level security;
revoke all on public.feedback_group_pieces from anon, authenticated, service_role;
create index feedback_group_pieces_group_idx on public.feedback_group_pieces (group_id);
create index feedback_group_pieces_review_idx on public.feedback_group_pieces (review_id) where review_id is not null;
create index feedback_group_pieces_placed_by_idx on public.feedback_group_pieces (placed_by) where placed_by is not null;

-- Who sent a piece, as the reviews and the team read it: their name (null
-- when the school has no row left that names them), their kind of account or
-- "Parent", and whether they have since left the school. The same reading as
-- team_feedback() (migration 20261130090000).
create or replace function public.feedback_sender(p_piece uuid)
returns table (name text, role text, gone boolean)
language sql stable security definer set search_path = '' as $$
  select case when f.side = 'parent' then nullif(btrim(g.full_name), '') else nullif(btrim(st.full_name), '') end,
         case when f.side = 'parent' then 'Parent' else coalesce(k.name, 'Staff') end,
         case when f.side = 'parent' then f.guardian_id is null else f.staff_id is null end
    from public.feedback_to_rahat f
    left join public.staff st on st.id = f.staff_id and st.school_id = f.school_id
    left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
    left join public.guardians g on g.id = f.guardian_id and g.school_id = f.school_id
   where f.id = p_piece;
$$;
revoke execute on function public.feedback_sender(uuid) from public, anon, authenticated, service_role;
comment on function public.feedback_sender(uuid) is
  'Inside the review''s functions only: who sent a piece of feedback (their name or null, their kind of account or "Parent", and whether they have left the school). No grant to anyone.';

-- §4 ─────────────────────────────────────────────────────────────────────────

-- What the next review reads, or null while none is due: the pieces no group
-- holds, oldest first and at most five hundred; their schools; the groups a
-- piece may join, newest first and at most three hundred; and the library's
-- modules. The server leaves out the newest pieces when the whole is too long
-- for one call (lib/feedback/clock.ts); they wait for the next review.
-- The one piece a review read, when that review failed in a way the same
-- piece would fail again (the model refused or cut short its answer, or the
-- tables would not keep it) and the team has not sent the piece back: such
-- a piece is set aside, read by no later review until the team places it in
-- a group or sends it back. Null for any other review.
create or replace function public.feedback_review_set_aside(p_review public.feedback_reviews) returns uuid
language sql immutable set search_path = '' as $$
  select case
    when p_review.state = 'failed' and p_review.reason in ('refused', 'too_long', 'not_saved')
     and p_review.returned_at is null
     and jsonb_array_length(coalesce(p_review.review -> 'pieces', '[]'::jsonb)) = 1
    then (p_review.review -> 'pieces' -> 0 ->> 'id')::uuid
  end;
$$;
revoke execute on function public.feedback_review_set_aside(public.feedback_reviews) from public, anon, authenticated, service_role;
comment on function public.feedback_review_set_aside(public.feedback_reviews) is
  'Inside the review functions only: the one piece a review read when that review failed as refused, too_long or not_saved and the team has not sent the piece back; null otherwise. No grant to anyone.';

create or replace function public.feedback_review_fortnight() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_last public.feedback_reviews;
  v_oldest date;
  v_pieces jsonb;
  v_limit integer := 500;
  v_read integer;
begin
  if exists (select 1 from public.feedback_reviews r where r.state = 'sent') then
    return null;
  end if;
  select * into v_last from public.feedback_reviews r order by r.review_on desc limit 1;
  if found then
    if v_last.review_on >= v_today
       or (v_last.state = 'saved' and v_last.review_on > v_today - 14) then
      return null;
    end if;
    -- An answer the model refused or cut short, or one the tables would not
    -- keep, would come back the same from the same pieces: the next review
    -- reads the older half of what that one read, so a piece that causes it
    -- is soon read on its own (and then set aside, below) and the rest go
    -- through.
    v_read := jsonb_array_length(coalesce(v_last.review -> 'pieces', '[]'::jsonb));
    if v_last.state = 'failed' and v_last.reason in ('refused', 'too_long', 'not_saved') and v_read > 1 then
      v_limit := v_read / 2;
    end if;
  else
    select min((f.sent_at at time zone 'Asia/Kolkata')::date) into v_oldest
      from public.feedback_to_rahat f
     where not exists (select 1 from public.feedback_group_pieces gp where gp.piece_id = f.id);
    if v_oldest is null or v_oldest > v_today - 14 then
      return null;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', w.id, 'school_id', w.school_id, 'side', w.side, 'role', w.role, 'words', w.words,
           'sent_at', w.sent_at, 'writer_name', w.name
         ) order by w.sent_at, w.id), '[]'::jsonb)
    into v_pieces
    from (
      select f.id, f.school_id, f.side, s.role, f.words, f.sent_at, s.name
        from public.feedback_to_rahat f
        cross join lateral public.feedback_sender(f.id) s
       where not exists (select 1 from public.feedback_group_pieces gp where gp.piece_id = f.id)
         -- A piece that alone made a review fail that way is set aside: the
         -- team sees it on that review's page, places it in a group or sends
         -- it back (team_feedback_review(), team_feedback_place()).
         and not exists (select 1 from public.feedback_reviews r where public.feedback_review_set_aside(r) = f.id)
       order by f.sent_at, f.id
       limit v_limit
    ) w;
  if jsonb_array_length(v_pieces) = 0 then
    return null;
  end if;

  return jsonb_build_object(
    'review_on', v_today,
    'pieces', v_pieces,
    'schools', coalesce((
      select jsonb_agg(jsonb_build_object('id', sc.id, 'name', sc.name) order by sc.name, sc.id)
        from public.schools sc
       where sc.id in (select (p ->> 'school_id')::uuid from jsonb_array_elements(v_pieces) p)
    ), '[]'::jsonb),
    'open_groups', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'ask', o.ask, 'look', o.look) order by o.made_at desc, o.id)
        from (
          select g.id, g.title, g.ask, g.look, g.made_at
            from public.feedback_groups g
           where g.answer is null or g.answer in ('build_for_this_school', 'build_for_every_school')
           order by g.made_at desc, g.id
           limit 300
        ) o
    ), '[]'::jsonb),
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object('key', m.key, 'name', m.name, 'what', m.what_it_does) order by m.key)
        from public.rahat_modules m
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.feedback_review_fortnight() from public, anon, authenticated;
grant execute on function public.feedback_review_fortnight() to service_role;
comment on function public.feedback_review_fortnight() is
  'For the fortnightly review only: what the next review reads (the day, the pieces no group holds with who sent them and their schools, the groups a piece may join, the library''s modules), or null while none is due or one is in flight.';

-- Saves one review's answer in one go and marks the review saved. A piece is
-- placed only when the review read it, it still exists and no group holds it
-- yet (the team may have placed it by hand meanwhile); it joins an earlier
-- group only while that group is still one a piece may join. A new group
-- that ends up with no piece is not kept. The server has already checked the
-- answer against the review as it was sent (checkReview in
-- lib/feedback/review.ts) and clipped every text to the limits here, so
-- anything still refused fails the whole review, which the server then
-- records as failed.
create or replace function public.feedback_review_save(
  p_review uuid, p_thought jsonb, p_model text, p_input integer, p_output integer
) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_review public.feedback_reviews;
  v_read uuid[];
  v_item jsonb;
  v_group uuid;
  v_placed integer;
  v_groups integer := 0;
begin
  select * into v_review from public.feedback_reviews r where r.id = p_review for update;
  if not found then
    raise exception 'there is no such review'
      using errcode = 'no_data_found', hint = 'feedback_review_none';
  end if;
  if v_review.state <> 'sent' then
    raise exception 'this review has already ended'
      using errcode = 'check_violation', hint = 'feedback_review_ended';
  end if;
  if p_thought is null or jsonb_typeof(p_thought) <> 'object' then
    raise exception 'a review''s answer is an object'
      using errcode = 'check_violation', hint = 'feedback_review_shape';
  end if;

  -- The pieces this review read: nothing else is ever placed by it.
  select coalesce(array_agg((p ->> 'id')::uuid), '{}') into v_read
    from jsonb_array_elements(coalesce(v_review.review -> 'pieces', '[]'::jsonb)) p;

  -- Pieces joining earlier groups still open.
  for v_item in select e.value from jsonb_array_elements(coalesce(p_thought -> 'joined', '[]'::jsonb)) e(value) loop
    insert into public.feedback_group_pieces (piece_id, group_id, review_id)
    select f.id, g.id, p_review
      from public.feedback_groups g
      join public.feedback_to_rahat f
        on f.id in (select x::uuid from jsonb_array_elements_text(coalesce(v_item -> 'pieceIds', '[]'::jsonb)) x)
     where g.id = (v_item ->> 'groupId')::uuid
       and (g.answer is null or g.answer in ('build_for_this_school', 'build_for_every_school'))
       and f.id = any(v_read)
    on conflict (piece_id) do nothing;
  end loop;

  -- The new groups.
  for v_item in select e.value from jsonb_array_elements(coalesce(p_thought -> 'groups', '[]'::jsonb)) e(value) loop
    insert into public.feedback_groups (review_id, title, ask, look, place, need, why, unsure)
    values (
      p_review, v_item ->> 'title', v_item ->> 'ask', v_item ->> 'look', v_item ->> 'place', v_item ->> 'need',
      nullif(v_item ->> 'why', ''), v_item ->> 'unsure'
    ) returning id into v_group;
    insert into public.feedback_group_pieces (piece_id, group_id, review_id)
    select f.id, v_group, p_review
      from public.feedback_to_rahat f
     where f.id in (select x::uuid from jsonb_array_elements_text(coalesce(v_item -> 'pieceIds', '[]'::jsonb)) x)
       and f.id = any(v_read)
    on conflict (piece_id) do nothing;
    get diagnostics v_placed = row_count;
    if v_placed = 0 then
      delete from public.feedback_groups g where g.id = v_group;
    else
      v_groups := v_groups + 1;
    end if;
  end loop;

  update public.feedback_reviews
     set state = 'saved', reason = null, ended_at = now(),
         brief = coalesce(p_thought -> 'brief', '{"patterns": [], "urgent": []}'::jsonb),
         dropped = coalesce(p_thought -> 'dropped', '{}'::jsonb),
         model = p_model,
         input_tokens = coalesce(v_review.input_tokens, 0) + coalesce(p_input, 0),
         output_tokens = coalesce(v_review.output_tokens, 0) + coalesce(p_output, 0)
   where id = p_review;
  return v_groups;
end;
$$;
revoke execute on function public.feedback_review_save(uuid, jsonb, text, integer, integer) from public, anon, authenticated;
grant execute on function public.feedback_review_save(uuid, jsonb, text, integer, integer) to service_role;
comment on function public.feedback_review_save(uuid, jsonb, text, integer, integer) is
  'For the fortnightly review only: saves one review''s answer in one go (pieces joining earlier groups still open, the new groups with their pieces, the brief, what the checks left out, what it cost) and marks the review saved; answers how many new groups were kept. Places only pieces the review read that no group holds yet. Refuses a review that has already ended (hint feedback_review_ended).';

-- §5 ─────────────────────────────────────────────────────────────────────────

-- Refuses anyone not on the Rahat team today, before anything is read.
create or replace function public.feedback_team_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_rahat_team() then
    raise exception 'the review of feedback is the Rahat team''s'
      using errcode = 'insufficient_privilege', hint = 'feedback_team_only';
  end if;
end;
$$;
revoke execute on function public.feedback_team_only() from public, anon, authenticated, service_role;
comment on function public.feedback_team_only() is
  'Inside the team''s review functions only: refuses anyone not on the Rahat team today (42501, hint feedback_team_only). No grant to anyone.';

-- One piece as the team's review screen shows it.
create or replace function public.feedback_piece_view(p_piece uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'id', f.id, 'school_id', f.school_id, 'school_name', sc.name, 'side', f.side,
           -- A sender since removed from the school has no row left to name them.
           'writer_name', coalesce(s.name, case
             when f.side = 'parent' then case when s.gone then 'A parent no longer at the school' else 'A parent' end
             else case when s.gone then 'Someone no longer on the staff' else 'A member of staff' end
           end),
           'writer_role', s.role, 'words', f.words, 'sent_at', f.sent_at,
           'review_id', gp.review_id, 'by_hand', coalesce(gp.by_hand, false)
         )
    from public.feedback_to_rahat f
    join public.schools sc on sc.id = f.school_id
    cross join lateral public.feedback_sender(f.id) s
    left join public.feedback_group_pieces gp on gp.piece_id = f.id
   where f.id = p_piece;
$$;
revoke execute on function public.feedback_piece_view(uuid) from public, anon, authenticated, service_role;
comment on function public.feedback_piece_view(uuid) is
  'Inside the team''s review functions only: one piece of feedback with its school, who sent it, its words and which review placed it (or by hand). No grant to anyone.';

-- Every review, newest first, with where it stands, what it cost and how
-- many of its groups wait for an answer.
create or replace function public.team_feedback_reviews() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.feedback_team_only();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'review_on', r.review_on, 'state', r.state, 'reason', r.reason, 'sends', r.sends,
             'started_at', r.started_at, 'ended_at', r.ended_at, 'model', r.model,
             'input_tokens', r.input_tokens, 'output_tokens', r.output_tokens,
             'pieces', jsonb_array_length(coalesce(r.review -> 'pieces', '[]'::jsonb)),
             'groups', (select count(*) from public.feedback_groups g where g.review_id = r.id),
             'unanswered', (select count(*) from public.feedback_groups g where g.review_id = r.id and g.answer is null)
           ) order by r.review_on desc)
      from public.feedback_reviews r
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.team_feedback_reviews() from public, anon, service_role;
grant execute on function public.team_feedback_reviews() to authenticated;
comment on function public.team_feedback_reviews() is
  'For the Rahat team: every fortnightly review of feedback, newest first, with where it stands, what it cost, how many pieces it read and how many of its groups wait for an answer. Refuses anyone else (42501, hint feedback_team_only) before anything is read.';

-- One review as the team reads it: its brief; every group it made or added a
-- piece to, with all of that group's pieces; and the pieces it read that no
-- group holds now.
create or replace function public.team_feedback_review(p_review uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_review public.feedback_reviews;
  v_read integer;
  v_lone uuid;
  v_next text;
begin
  perform public.feedback_team_only();
  select * into v_review from public.feedback_reviews r where r.id = p_review;
  if not found then
    return null;
  end if;
  -- What follows a failed review, for its page: the same pieces again, the
  -- older half of them, or, for one piece read alone, set aside until the
  -- team places it (placed) or sends it back (sent_back).
  v_read := jsonb_array_length(coalesce(v_review.review -> 'pieces', '[]'::jsonb));
  v_lone := case when v_read = 1 then (v_review.review -> 'pieces' -> 0 ->> 'id')::uuid end;
  v_next := case
    when v_review.state <> 'failed' then null
    when v_review.reason not in ('refused', 'too_long', 'not_saved') then 'all'
    when v_read > 1 then 'older_half'
    -- Sent back first: a later review that groups the piece did not make it the team's placing.
    when v_review.returned_at is not null then 'sent_back'
    when exists (select 1 from public.feedback_group_pieces gp where gp.piece_id = v_lone) then 'placed'
    when public.feedback_review_set_aside(v_review) is not null then 'set_aside'
    else 'sent_back'
  end;
  return jsonb_build_object(
    'next', v_next,
    -- The groups a set-aside piece may be placed in, from every review.
    'open_groups', case when v_next = 'set_aside' then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title) order by o.made_at desc, o.id)
        from (
          select g.id, g.title, g.made_at
            from public.feedback_groups g
           where g.answer is null or g.answer in ('build_for_this_school', 'build_for_every_school')
           order by g.made_at desc, g.id
           limit 300
        ) o
    ), '[]'::jsonb) else '[]'::jsonb end,
    'id', v_review.id, 'review_on', v_review.review_on, 'state', v_review.state, 'reason', v_review.reason,
    'sends', v_review.sends, 'started_at', v_review.started_at, 'ended_at', v_review.ended_at,
    'model', v_review.model, 'input_tokens', v_review.input_tokens, 'output_tokens', v_review.output_tokens,
    'brief', v_review.brief, 'dropped', v_review.dropped,
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'review_id', g.review_id, 'review_on', gr.review_on, 'title', g.title, 'ask', g.ask,
               'look', g.look, 'place', g.place, 'need', g.need, 'why', g.why, 'unsure', g.unsure,
               'answer', g.answer, 'answer_school_id', g.answer_school_id, 'answer_school_name', sch.name,
               'answered_at', g.answered_at,
               'answered_by_name', (select m.full_name from public.rahat_team_members m where m.user_id = g.answered_by),
               'issue_url', g.issue_url,
               'pieces', coalesce((
                 select jsonb_agg(public.feedback_piece_view(gp.piece_id) order by f.sent_at, f.id)
                   from public.feedback_group_pieces gp
                   join public.feedback_to_rahat f on f.id = gp.piece_id
                  where gp.group_id = g.id
               ), '[]'::jsonb)
             ) order by (g.review_id = p_review) desc, g.made_at, g.id)
        from public.feedback_groups g
        join public.feedback_reviews gr on gr.id = g.review_id
        left join public.schools sch on sch.id = g.answer_school_id
       where g.review_id = p_review
          or exists (select 1 from public.feedback_group_pieces gp where gp.group_id = g.id and gp.review_id = p_review)
    ), '[]'::jsonb),
    'ungrouped', coalesce((
      select jsonb_agg(public.feedback_piece_view(f.id) order by f.sent_at, f.id)
        from public.feedback_to_rahat f
       where f.id in (select (p ->> 'id')::uuid from jsonb_array_elements(coalesce(v_review.review -> 'pieces', '[]'::jsonb)) p)
         and not exists (select 1 from public.feedback_group_pieces gp where gp.piece_id = f.id)
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.team_feedback_review(uuid) from public, anon, service_role;
grant execute on function public.team_feedback_review(uuid) to authenticated;
comment on function public.team_feedback_review(uuid) is
  'For the Rahat team: one fortnightly review (its brief, where it stands and what it cost, and for a failed one what follows it: all, older_half, set_aside, placed or sent_back, with the open groups a set-aside piece may join), every group it made or added a piece to with all of that group''s pieces, and the pieces it read that no group holds now; null when there is no such review. Refuses anyone else (42501, hint feedback_team_only) before anything is read.';

-- The team's answer for a group, or null to take it back. "Build it for this
-- school" names one of the schools whose people asked it.
create or replace function public.team_feedback_answer(p_group uuid, p_answer text, p_school uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.feedback_team_only();
  if not exists (select 1 from public.feedback_groups g where g.id = p_group) then
    raise exception 'there is no such group'
      using errcode = 'no_data_found', hint = 'feedback_group_none';
  end if;
  if p_answer is not null and p_answer not in (
    'already_does', 'setting', 'build_for_this_school', 'build_for_every_school', 'about_school', 'not_planned'
  ) then
    raise exception 'no such answer' using errcode = 'check_violation', hint = 'feedback_answer';
  end if;
  if p_answer = 'build_for_this_school' then
    if p_school is null or not exists (
      select 1 from public.feedback_group_pieces gp
        join public.feedback_to_rahat f on f.id = gp.piece_id
       where gp.group_id = p_group and f.school_id = p_school
    ) then
      raise exception 'build it for a school whose people asked it'
        using errcode = 'check_violation', hint = 'feedback_answer_school';
    end if;
  elsif p_school is not null then
    raise exception 'only "build it for this school" names a school'
      using errcode = 'check_violation', hint = 'feedback_answer_school';
  end if;
  update public.feedback_groups g
     set answer = p_answer,
         answer_school_id = p_school,
         answered_by = case when p_answer is null then null else (select auth.uid()) end,
         answered_at = case when p_answer is null then null else now() end
   where g.id = p_group;
end;
$$;
revoke execute on function public.team_feedback_answer(uuid, text, uuid) from public, anon, service_role;
grant execute on function public.team_feedback_answer(uuid, text, uuid) to authenticated;
comment on function public.team_feedback_answer(uuid, text, uuid) is
  'For the Rahat team: answers a group of the fortnightly review (Rahat already does this, a setting, build it for this school, build it for every school, about the school, not planned), or takes the answer back with null. "Build it for this school" names one of the schools whose people asked it (hint feedback_answer_school). Refuses anyone else (42501, hint feedback_team_only).';

-- The GitHub issue a group the team chose to build became, or null to clear it.
create or replace function public.team_feedback_issue(p_group uuid, p_url text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.feedback_team_only();
  if not exists (select 1 from public.feedback_groups g where g.id = p_group) then
    raise exception 'there is no such group'
      using errcode = 'no_data_found', hint = 'feedback_group_none';
  end if;
  if v_url is not null and not exists (
    select 1 from public.feedback_groups g
     where g.id = p_group and g.answer in ('build_for_this_school', 'build_for_every_school')
  ) then
    raise exception 'only a group the team chose to build becomes an issue'
      using errcode = 'check_violation', hint = 'feedback_issue_not_build';
  end if;
  if v_url is not null and v_url !~ '^https://github\.com/[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}/issues/[0-9]{1,9}$' then
    raise exception 'an issue''s address on GitHub'
      using errcode = 'check_violation', hint = 'feedback_issue_url';
  end if;
  update public.feedback_groups g set issue_url = v_url where g.id = p_group;
end;
$$;
revoke execute on function public.team_feedback_issue(uuid, text) from public, anon, service_role;
grant execute on function public.team_feedback_issue(uuid, text) to authenticated;
comment on function public.team_feedback_issue(uuid, text) is
  'For the Rahat team: keeps the address of the GitHub issue a group the team chose to build became (hint feedback_issue_not_build otherwise, feedback_issue_url for an address that is not an issue''s), or clears it with null. Refuses anyone else (42501, hint feedback_team_only).';

-- Places a piece in a group by hand, moving it from the group it was in, or
-- takes it out of every group with a null group, so the next review reads it
-- again. A piece joins only a group a piece may join.
create or replace function public.team_feedback_place(p_piece uuid, p_group uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.feedback_team_only();
  if not exists (select 1 from public.feedback_to_rahat f where f.id = p_piece) then
    raise exception 'there is no such piece'
      using errcode = 'no_data_found', hint = 'feedback_piece_none';
  end if;
  if p_group is null then
    delete from public.feedback_group_pieces gp where gp.piece_id = p_piece;
    -- A set-aside piece taken out, or sent back from its review's page, is
    -- read by the next review again like any other.
    update public.feedback_reviews r set returned_at = now()
     where public.feedback_review_set_aside(r) = p_piece;
    return;
  end if;
  if not exists (
    select 1 from public.feedback_groups g
     where g.id = p_group and (g.answer is null or g.answer in ('build_for_this_school', 'build_for_every_school'))
  ) then
    raise exception 'a piece joins only a group not yet answered, or one the team chose to build'
      using errcode = 'check_violation', hint = 'feedback_group_closed';
  end if;
  insert into public.feedback_group_pieces (piece_id, group_id, review_id, by_hand, placed_by)
  values (p_piece, p_group, null, true, (select auth.uid()))
  on conflict (piece_id) do update
     set group_id = excluded.group_id, review_id = null, by_hand = true,
         placed_by = excluded.placed_by, placed_at = now();
end;
$$;
revoke execute on function public.team_feedback_place(uuid, uuid) from public, anon, service_role;
grant execute on function public.team_feedback_place(uuid, uuid) to authenticated;
comment on function public.team_feedback_place(uuid, uuid) is
  'For the Rahat team: places a piece of feedback in a group by hand (moving it from the group it was in), or takes it out of every group with a null group so the next review reads it again, a piece a failed review set aside included. A piece joins only a group not yet answered or one the team chose to build (hint feedback_group_closed). Refuses anyone else (42501, hint feedback_team_only).';
