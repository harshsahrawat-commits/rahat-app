-- Who was told about a note on record, and Rahat's direct sending that one
-- wrong send switches off (memory's idea B; the owner's answers 6a and 7a of
-- 9 November 2026; docs/communication-plan.md, decision 22; docs/memory.md,
-- section 8).
--
-- WHY THIS EXISTS. A teacher writes on Aarav's page "Aarav will sit in the
-- front row from Monday because he finds the board hard to read". His
-- parents never read the shared file (the memory plan, decision 1), so today
-- they hear of it only if someone remembers to tell them. Decision 22: Rahat
-- judges each note (lib/memory/tell-parent.ts). A step the school takes for
-- the child, in plain facts, goes to the parents directly, "From Rahat, for
-- 4-A's school team"; how the child is doing goes to the writer first as
-- "Tell the parent?"; a counsellor's note, home or family, a concern still
-- being looked into, health beyond what the school will do and anything
-- naming another child never go, not even as a card; one wrong direct send
-- cuts direct sending, and the card stays. A family hearing something too
-- early or in the wrong words cannot be undone, so every telling is kept: who
-- was told, in what words, by whom and on whose judgement.
--
-- WHAT IT DOES.
--   §1 note_tellings: one row per version of a note Rahat judged, with its
--      judgement (direct, writer, never, or the checks failed), who answered
--      and their seven answers, the words for the family, and what became of
--      it: held back, offered to the writer, sent (by Rahat or the writer),
--      dropped by the writer, or lapsed. Read by the staff who may read the
--      note, never by parents; written only through the functions below.
--   §2 The guard: a telling keeps its note, child and judgement, and once
--      decided it stays as it was.
--   §3 tell_parent_direct_open(): false once any direct send at the school
--      was marked "shouldn't have gone".
--   §4 tell_parent_record(), for Rahat's server: records a judgement. A
--      direct one is sent at once only when the server asks and the school's
--      direct sending is open; otherwise it is offered to the writer. A newer
--      version's offer replaces an older one's, and a family is told about a
--      note once.
--   §5 The writer's "Tell the parent?" card: a rahat_cards row with the tool
--      tell_parent, linked to its telling as it is made; declined, the
--      telling is dropped; expired, cancelled or failed, it lapses.
--   §6 send_note_telling(): the writer's Send, with their words.
--   §7 telling_should_not_have_gone(): the staff who may read the note, or
--      the admin, mark a direct send wrong; direct sending stops for the
--      school, and the ledger keeps who marked it.
--   §8 notes_told_to_my_family(): what a parent was told, about their own
--      children.
--
-- LEFT ALONE, on purpose.
--   Nothing calls these yet: the card and the parent's side come next, and
--   the direct send after the bank of notes picks who judges.
--   A note on an admission application is never told: there is no family
--   on Rahat yet.
--   What reached a family stays theirs: removing the note empties the
--   telling's link to it and keeps the words they were sent, and a send
--   marked wrong stays in their list (no Undo, as for notices).
--   Direct sending, once off at a school, stays off; turning it back on is
--   the owner's later call.
--
-- HINTS raised here: telling_about, telling_replaced, telling_verdict,
-- telling_checked_by, telling_words, telling_counsellor, telling_already_told,
-- telling_not_offered, telling_not_yours, telling_decided, telling_note_gone,
-- telling_out_of_reach, telling_not_direct, telling_fixed.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table and new functions that
-- nothing deployed calls, and a trigger on rahat_cards that fires only for
-- the tool tell_parent, which nothing deployed proposes.
--
-- REVERSE: supabase/reverse/20261111040000_who_was_told_about_a_note.sql.

set lock_timeout = '10s';

-- ─── §1 note_tellings ────────────────────────────────────────────────────────

create table public.note_tellings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The version of the note Rahat judged. Emptied when the admin removes the
  -- note; what a family was sent stays theirs.
  note_id uuid,
  chain_id uuid not null,
  student_id uuid not null,
  -- The note's writer, who is asked "Tell the parent?".
  writer_user_id uuid references auth.users(id) on delete set null,
  -- Rahat's judgement (lib/memory/tell-parent.ts, decide): tell directly, ask
  -- the writer first, never, or the checks could not answer.
  verdict text not null,
  -- Who judged: "code" for a counsellor's note, else the model that answered.
  checked_by text not null,
  -- The seven answers as the checks gave them; empty when code decided or
  -- the checks failed.
  answers jsonb,
  -- What the family is told: Rahat's plain words, or the writer's edit of
  -- them. Never for a note held back.
  words text,
  state text not null,
  -- The writer's "Tell the parent?" card, while it waits and after.
  card_id uuid,
  -- Once sent: by Rahat directly or by the writer, when, and what the family
  -- sees with it (the writer's name, or the child's Section for "From Rahat,
  -- for 4-A's school team").
  sent_as text,
  sent_by uuid references auth.users(id) on delete set null,
  sent_by_name text,
  section_label text,
  sent_at timestamptz,
  -- When it was sent, dropped or lapsed.
  decided_at timestamptz,
  -- "Shouldn't have gone": a direct send marked wrong, when and by whom.
  wrong_at timestamptz,
  wrong_by uuid references auth.users(id) on delete set null,
  judged_at timestamptz not null default now(),
  unique (id, school_id),
  unique (note_id),
  foreign key (note_id, school_id) references public.record_notes (id, school_id) on delete set null (note_id),
  -- A child someone was told about is never deleted, as with the note (#146).
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  constraint note_tellings_verdict_check check (verdict in ('direct', 'writer', 'never', 'failed')),
  constraint note_tellings_checked_by_check check (char_length(checked_by) between 1 and 100 and checked_by = btrim(checked_by)),
  constraint note_tellings_answers_check check (answers is null or jsonb_typeof(answers) = 'object'),
  constraint note_tellings_state_check check (state in ('held', 'offered', 'sent', 'dropped', 'lapsed')),
  constraint note_tellings_held_check check ((state = 'held') = (verdict in ('never', 'failed'))),
  constraint note_tellings_words_check check (
    (state = 'held') = (words is null)
    and (words is null or (char_length(words) between 1 and 2000 and words = btrim(words)))
  ),
  constraint note_tellings_sent_check check (
    (state = 'sent') = (sent_as is not null)
    and (sent_as is null) = (sent_at is null)
    and (sent_as is null or sent_as in ('rahat', 'writer'))
  ),
  constraint note_tellings_sender_check check (
    coalesce(sent_as = 'writer', false) = (sent_by_name is not null)
    and (sent_by is null or coalesce(sent_as = 'writer', false))
    and (sent_by_name is null or char_length(sent_by_name) between 1 and 200)
  ),
  constraint note_tellings_section_check check (
    section_label is null or (state = 'sent' and char_length(section_label) between 1 and 100)
  ),
  constraint note_tellings_decided_check check ((state in ('sent', 'dropped', 'lapsed')) = (decided_at is not null)),
  constraint note_tellings_wrong_check check (
    (wrong_at is null or coalesce(sent_as = 'rahat', false))
    and (wrong_by is null or wrong_at is not null)
  ),
  constraint note_tellings_times_check check (
    (decided_at is null or decided_at >= judged_at)
    and (sent_at is null or sent_at >= judged_at)
    and (wrong_at is null or wrong_at >= sent_at)
  )
);

comment on table public.note_tellings is
  'Who was told about a note on record (memory''s idea B; decision 22, the owner''s answer 6a of 9 November 2026): one row per version of a note Rahat judged, with its judgement, who judged and their answers, the words for the child''s family, and whether they were held back, offered to the writer as "Tell the parent?", sent by Rahat directly or by the writer, dropped or lapsed. Read by the staff who may read the note and by the admin; parents read what they were sent through notes_told_to_my_family(). Written only through the functions of migration 20261111040000.';

alter table public.note_tellings enable row level security;
revoke all on public.note_tellings from anon, authenticated, service_role;
grant select on public.note_tellings to authenticated;

-- The note's own rule for a child (record_notes_read): the admin, and the
-- staff whose details rule reaches the child.
create policy note_tellings_read on public.note_tellings
  for select to authenticated
  using (
    public.is_admin(school_id)
    or student_id in (select public.children_in_scope('pupils.details'))
  );

-- A family is told about a note once, and one question waits on a note at a
-- time.
create unique index note_tellings_sent_once on public.note_tellings (chain_id) where state = 'sent';
create unique index note_tellings_offered_once on public.note_tellings (chain_id) where state = 'offered';
create index note_tellings_student_idx on public.note_tellings (student_id, school_id, judged_at desc);
create index note_tellings_writer_idx on public.note_tellings (writer_user_id, school_id) where state = 'offered';
create index note_tellings_wrong_idx on public.note_tellings (school_id) where wrong_at is not null;
create index note_tellings_card_idx on public.note_tellings (card_id) where card_id is not null;
create index note_tellings_sent_by_idx on public.note_tellings (sent_by) where sent_by is not null;
create index note_tellings_wrong_by_idx on public.note_tellings (wrong_by) where wrong_by is not null;
create index note_tellings_writer_user_idx on public.note_tellings (writer_user_id);

-- ─── §2 the guard ────────────────────────────────────────────────────────────
-- A telling keeps its note, child, writer and Rahat's judgement; a link to a
-- person, a note or a card may still be emptied, as a foreign key does when
-- the row it names is deleted, and the card linked once. Once sent, dropped
-- or lapsed it stays as it was, but for the mark that a direct send was
-- wrong, which is made once.

create or replace function public.note_tellings_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.school_id <> old.school_id or new.chain_id <> old.chain_id or new.student_id <> old.student_id
     or new.verdict <> old.verdict or new.checked_by <> old.checked_by
     or new.answers is distinct from old.answers or new.judged_at <> old.judged_at
     or (new.note_id is not null and new.note_id is distinct from old.note_id)
     or (new.writer_user_id is not null and new.writer_user_id is distinct from old.writer_user_id)
     or (new.sent_by is not null and new.sent_by is distinct from old.sent_by and old.state <> 'offered')
     or (new.wrong_by is not null and new.wrong_by is distinct from old.wrong_by and old.wrong_at is not null)
     or (new.card_id is not null and new.card_id is distinct from old.card_id and old.card_id is not null) then
    raise exception 'a telling keeps its note, its child and Rahat''s judgement (%)', old.id
      using errcode = 'check_violation', hint = 'telling_fixed';
  end if;
  if old.state <> 'offered'
     and (new.state, new.words, new.sent_as, new.sent_by_name, new.section_label, new.sent_at, new.decided_at)
         is distinct from
         (old.state, old.words, old.sent_as, old.sent_by_name, old.section_label, old.sent_at, old.decided_at) then
    raise exception 'a telling once decided stays as it was (%)', old.id
      using errcode = 'check_violation', hint = 'telling_decided';
  end if;
  if old.wrong_at is not null and new.wrong_at is distinct from old.wrong_at then
    raise exception 'a send is marked wrong once (%)', old.id
      using errcode = 'check_violation', hint = 'telling_fixed';
  end if;
  return new;
end;
$$;
revoke execute on function public.note_tellings_guard() from public, anon, authenticated, service_role;
create trigger note_tellings_guard before update on public.note_tellings
  for each row execute function public.note_tellings_guard();

-- ─── §3 whether Rahat may still tell a family directly ──────────────────────

create or replace function public.tell_parent_direct_open(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.note_tellings t where t.school_id = s and t.wrong_at is not null);
$$;
revoke execute on function public.tell_parent_direct_open(uuid) from public, anon, authenticated;
grant execute on function public.tell_parent_direct_open(uuid) to service_role;
comment on function public.tell_parent_direct_open(uuid) is
  'Whether Rahat may still send a note''s words to a family directly at this school: false once any direct send there was marked "shouldn''t have gone" (decision 22: one wrong direct send cuts direct sending; the "Tell the parent?" card stays). For Rahat''s server.';

-- The child's Section today, in the current session, as the family sees it
-- under a direct send ("From Rahat, for 4-A's school team").
create or replace function public.note_telling_section(s uuid, p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select public.section_label(cl.name, cl.short_name, sec.name)
    from public.enrollments e
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
   where e.school_id = s and e.student_id = p_student
     and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
   order by e.valid_from desc
   limit 1;
$$;
revoke execute on function public.note_telling_section(uuid, uuid) from public, anon, authenticated, service_role;

-- ─── §4 recording Rahat's judgement ─────────────────────────────────────────

create or replace function public.tell_parent_record(
  p_note uuid,
  p_verdict text,
  p_checked_by text,
  p_answers jsonb default null,
  p_words text default null,
  p_send boolean default false
) returns table (telling_id uuid, telling_state text)
language plpgsql security definer set search_path = '' as $$
declare
  v public.note_tellings%rowtype;
  v_note public.record_notes%rowtype;
  v_state text;
  v_id uuid;
begin
  select * into v_note from public.record_notes n where n.id = p_note for update;
  select * into v from public.note_tellings t where t.note_id = p_note;
  if v.id is not null then
    return query select v.id, v.state;
    return;
  end if;
  if v_note.id is null or v_note.student_id is null then
    raise exception 'Rahat tells a family only about a note on one of their children'
      using errcode = 'check_violation', hint = 'telling_about';
  end if;
  if v_note.replaced_at is not null then
    raise exception 'a later version replaced this note (%)', v_note.id
      using errcode = 'check_violation', hint = 'telling_replaced';
  end if;
  if p_verdict is null or p_verdict not in ('direct', 'writer', 'never', 'failed') then
    raise exception 'a judgement is direct, writer, never or failed'
      using errcode = 'check_violation', hint = 'telling_verdict';
  end if;
  if p_checked_by is null or char_length(btrim(p_checked_by)) not between 1 and 100
     or (p_answers is not null and jsonb_typeof(p_answers) <> 'object') then
    raise exception 'a judgement names who made it, and its answers are an object'
      using errcode = 'check_violation', hint = 'telling_checked_by';
  end if;
  if p_verdict in ('direct', 'writer') then
    if p_words is null or char_length(btrim(p_words)) not between 1 and 2000 then
      raise exception 'the words for the family are 1 to 2000 characters'
        using errcode = 'check_violation', hint = 'telling_words';
    end if;
    -- A counsellor's note is held back whatever it says, before any model is
    -- asked (decision 22); the database refuses anything else.
    if exists (select 1 from public.staff st where st.id = v_note.writer_staff_id and st.role = 'counselor') then
      raise exception 'a counsellor''s note never reaches a family on Rahat''s word'
        using errcode = 'check_violation', hint = 'telling_counsellor';
    end if;
  elsif p_words is not null then
    raise exception 'a note held back carries no words for the family'
      using errcode = 'check_violation', hint = 'telling_words';
  end if;
  if exists (select 1 from public.note_tellings t where t.chain_id = v_note.chain_id and t.state = 'sent') then
    raise exception 'the family was already told about this note'
      using errcode = 'check_violation', hint = 'telling_already_told';
  end if;

  v_state := case
    when p_verdict = 'direct' and coalesce(p_send, false) and public.tell_parent_direct_open(v_note.school_id) then 'sent'
    when p_verdict in ('direct', 'writer') then 'offered'
    else 'held'
  end;

  -- A newer version's judgement replaces an older version's waiting question.
  update public.rahat_cards c
     set status = 'cancelled', decided_at = now()
   where c.status = 'waiting'
     and c.id in (select t.card_id from public.note_tellings t
                   where t.chain_id = v_note.chain_id and t.state = 'offered' and t.card_id is not null);
  update public.note_tellings t
     set state = 'lapsed', decided_at = now()
   where t.chain_id = v_note.chain_id and t.state = 'offered';

  v_id := gen_random_uuid();
  insert into public.note_tellings (id, school_id, note_id, chain_id, student_id, writer_user_id, verdict, checked_by,
                                    answers, words, state, sent_as, section_label, sent_at, decided_at)
  values (v_id, v_note.school_id, v_note.id, v_note.chain_id, v_note.student_id, v_note.writer_user_id, p_verdict,
          btrim(p_checked_by), p_answers, case when v_state = 'held' then null else btrim(p_words) end, v_state,
          case when v_state = 'sent' then 'rahat' end,
          case when v_state = 'sent' then public.note_telling_section(v_note.school_id, v_note.student_id) end,
          case when v_state = 'sent' then now() end,
          case when v_state = 'sent' then now() end);
  return query select v_id, v_state;
end;
$$;
revoke execute on function public.tell_parent_record(uuid, text, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.tell_parent_record(uuid, text, text, jsonb, text, boolean) to service_role;
comment on function public.tell_parent_record(uuid, text, text, jsonb, text, boolean) is
  'For Rahat''s server: records its judgement of the current version of a note on a child (decision 22). Direct is sent to the family at once only when p_send is true and the school''s direct sending is open (tell_parent_direct_open), else offered to the writer as "Tell the parent?"; writer is offered; never and failed are held back, with no words. A counsellor''s note is refused anything but held, a family is told about a note once, and a newer version''s judgement lapses the older version''s waiting question and cancels its card. The same version answers the same telling. Answers its id and state.';

-- ─── §5 the writer's "Tell the parent?" card ────────────────────────────────
-- Made by Rahat's server as a rahat_cards row with the tool tell_parent and
-- the telling's id in its proposal (proposal.telling), for the note's writer,
-- while the telling waits and has no card. Declined, the telling is dropped;
-- expired, cancelled or failed, it lapses; carried out, send_note_telling()
-- has already sent it.

create or replace function public.note_tellings_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_telling uuid;
begin
  if tg_op = 'INSERT' then
    if new.proposal ->> 'telling' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_telling := (new.proposal ->> 'telling')::uuid;
    end if;
    update public.note_tellings t set card_id = new.id
     where t.id = v_telling and t.school_id = new.school_id and t.writer_user_id = new.user_id
       and t.state = 'offered' and t.card_id is null and new.side = 'staff';
    if not found then
      raise exception 'a "Tell the parent?" card asks the note''s writer about a telling that waits'
        using errcode = 'check_violation', hint = 'telling_not_offered';
    end if;
  elsif old.status = 'waiting' and new.status = 'declined' then
    update public.note_tellings t set state = 'dropped', decided_at = now()
     where t.card_id = new.id and t.state = 'offered';
  elsif (old.status = 'waiting' and new.status in ('expired', 'cancelled'))
        or (old.outcome is null and new.outcome = 'failed') then
    update public.note_tellings t set state = 'lapsed', decided_at = now()
     where t.card_id = new.id and t.state = 'offered';
  end if;
  return null;
end;
$$;
revoke execute on function public.note_tellings_answer() from public, anon, authenticated, service_role;
create trigger note_tellings_answer after insert or update of status, outcome on public.rahat_cards
  for each row when (new.tool = 'tell_parent') execute function public.note_tellings_answer();

-- ─── §6 the writer's Send ───────────────────────────────────────────────────

create or replace function public.send_note_telling(p_telling uuid, p_words text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.note_tellings%rowtype;
  v_note public.record_notes%rowtype;
begin
  select * into v from public.note_tellings t where t.id = p_telling for update;
  if v.id is null or v.writer_user_id is distinct from (select auth.uid()) then
    raise exception 'only the note''s writer tells the family'
      using errcode = 'insufficient_privilege', hint = 'telling_not_yours';
  end if;
  if v.state <> 'offered' then
    raise exception 'this was already sent, dropped or lapsed (%)', v.id
      using errcode = 'check_violation', hint = 'telling_decided';
  end if;
  select * into v_note from public.record_notes n where n.id = v.note_id;
  if v_note.id is null or v_note.replaced_at is not null then
    raise exception 'the note was removed or replaced'
      using errcode = 'check_violation', hint = 'telling_note_gone';
  end if;
  -- Still on the school's staff, not the admin, and still reaching the child.
  perform public.record_note_checks(v.school_id, v.student_id, null);
  if p_words is null or char_length(btrim(p_words)) not between 1 and 2000 then
    raise exception 'the words for the family are 1 to 2000 characters'
      using errcode = 'check_violation', hint = 'telling_words';
  end if;
  update public.note_tellings
     set state = 'sent', sent_as = 'writer', sent_by = (select auth.uid()),
         sent_by_name = coalesce(
           nullif(btrim((select st.full_name from public.staff st where st.id = public.my_staff_id(v.school_id))), ''),
           v_note.writer_name),
         words = btrim(p_words), section_label = public.note_telling_section(v.school_id, v.student_id),
         sent_at = now(), decided_at = now()
   where id = v.id;
end;
$$;
revoke execute on function public.send_note_telling(uuid, text) from public, anon;
grant execute on function public.send_note_telling(uuid, text) to authenticated;
comment on function public.send_note_telling(uuid, text) is
  'The note''s writer sends what Rahat offered as "Tell the parent?", in their words (1 to 2000 characters), while it waits, the note is still current and they still reach the child as staff. The family reads it with the writer''s name (notes_told_to_my_family).';

-- ─── §7 "Shouldn't have gone" ───────────────────────────────────────────────

create or replace function public.telling_should_not_have_gone(p_telling uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.note_tellings%rowtype;
begin
  select * into v from public.note_tellings t where t.id = p_telling for update;
  if v.id is null or not (
       public.is_admin(v.school_id)
       or v.student_id in (select public.children_in_scope('pupils.details'))
     ) then
    raise exception 'only the staff who may read the note, or the admin, mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'telling_out_of_reach';
  end if;
  if v.state <> 'sent' or v.sent_as <> 'rahat' then
    raise exception 'only what Rahat sent on its own can be marked wrong'
      using errcode = 'check_violation', hint = 'telling_not_direct';
  end if;
  if v.wrong_at is not null then
    return;
  end if;
  update public.note_tellings set wrong_at = now(), wrong_by = (select auth.uid()) where id = v.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v.school_id, public.my_staff_id(v.school_id), 'student', v.student_id, 'note_telling.wrong',
          jsonb_build_object('telling_id', v.id, 'chain_id', v.chain_id));
end;
$$;
revoke execute on function public.telling_should_not_have_gone(uuid) from public, anon;
grant execute on function public.telling_should_not_have_gone(uuid) to authenticated;
comment on function public.telling_should_not_have_gone(uuid) is
  'A member of staff who may read the note, or the admin, marks a note''s words that Rahat sent a family on its own as "shouldn''t have gone": from then on Rahat sends nothing directly at the school and asks the writer instead (decision 22). The ledger records note_telling.wrong. Marking it again changes nothing.';

-- ─── §8 what a family was told ──────────────────────────────────────────────

create or replace function public.notes_told_to_my_family(s uuid)
returns table (
  telling_id uuid,
  student_id uuid,
  words text,
  from_rahat boolean,
  sent_by_name text,
  section_label text,
  sent_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.student_id, t.words, t.sent_as = 'rahat', t.sent_by_name, t.section_label, t.sent_at
    from public.note_tellings t
   where t.school_id = s and t.state = 'sent' and public.is_guardian_of(s, t.student_id)
   order by t.sent_at desc, t.id;
$$;
revoke execute on function public.notes_told_to_my_family(uuid) from public, anon;
grant execute on function public.notes_told_to_my_family(uuid) to authenticated;
comment on function public.notes_told_to_my_family(uuid) is
  'What the signed-in parent was told about their own children at a school, newest first: the words, whether Rahat sent them on its own ("From Rahat, for 4-A''s school team", with the child''s Section then) or a teacher did (with their name), and when. Only for children of a link they confirmed (is_guardian_of); never Rahat''s judgement or the note itself.';
