-- Pattern lines reach a child's parents through "Tell the parent" (the memory
-- page plan, task DB4 and check 8; Harsh's answer (b) to question 4, 14
-- December 2026).
--
-- WHY THIS EXISTS. Rahat's nightly checks find patterns with proof in a
-- child's records ("Absent on 4 of the last 6 Mondays"; "Maths fell in each
-- of Aarav's last three tests: 52, 44, 38"; migration 20261214030000). Harsh
-- decided how a family hears of them: a plain fact reaches the parents
-- directly, and a line about how the child is doing first goes to the Class
-- teacher as a "Tell the parents?" card, and reaches the family only after
-- she approves it. Which kind is which is fixed here by the pattern's kind,
-- never by a model: attendance patterns (a weekday the child keeps missing, a
-- long absence, attendance under the Class's rule) are plain facts the family
-- already reads on its own attendance page; marks falling is how the child is
-- doing. A family hearing something wrong cannot be undone, so, as for notes
-- (migration 20261111040000), every telling is kept: in what words, to whom,
-- by Rahat or by the Class teacher, and when.
--
-- WHAT IT DOES.
--   §1 pattern_tellings: one row per pattern line Rahat put to a family, with
--      its route (direct or the Class teacher), the words, the records behind
--      them, and what became of it: offered to the Class teacher, sent (by
--      Rahat or by her), dropped by her, or lapsed. Read by the staff who
--      read every record behind its words, never by parents.
--   §2 The guard: a telling keeps its pattern, child and route, and once
--      decided stays as it was; "shouldn't have gone" is marked once.
--   §3 tell_parent_direct_open() now counts a pattern line marked "shouldn't
--      have gone" as well as a note: one wrong direct send of either kind
--      closes Rahat's direct sending at the school, and the card stays.
--   §4 pattern_tellings_due(), for Rahat's server: the open pattern lines a
--      family has not been told about, for children still at the school with
--      a family on Rahat; a marks line only once every test behind it is
--      shared with families; the same line of a child at most once in 30
--      days, so a pattern that comes and goes does not tell the family again
--      and again. A question that lapsed unanswered does not count: the
--      Class teacher there is then is asked again; a Decline holds for its
--      30 days, after which a line that still holds is put again. A plain
--      fact with no Class teacher to ask is listed only when the server will
--      send it (p_send), so a line nobody can take never holds the list up.
--   §5 pattern_telling_record(), for Rahat's server: a plain fact is sent at
--      once when the server asks and the school's direct sending is open;
--      otherwise, and for every marks line, the child's Class teacher gets a
--      "Tell the parents?" card (rahat_cards, tool tell_parents_pattern), made
--      in the same step.
--   §6 The card: declined, the telling is dropped; expired, cancelled or
--      failed, it lapses. A pattern that ends (the marks rise again) cancels
--      its waiting card, and pattern_tellings_tidy(), run by the server
--      before each night's list, withdraws a card put to someone no longer
--      the child's Class teacher or about a test since taken back from
--      families.
--   §7 send_pattern_telling(): the Class teacher's Send, in her words, while
--      she is still the child's Class teacher, the pattern still holds and
--      every test behind a marks line is still shared with families.
--   §8 pattern_telling_should_not_have_gone(): the staff who read a telling
--      mark a direct send wrong (an update through the table's own rules, so
--      it reaches only those who read every record behind it); direct sending
--      stops for the school, and the ledger keeps who marked it.
--   §9 patterns_told_to_my_family(): what a parent was told, about their own
--      children.
--
-- LEFT ALONE, on purpose.
--   A child with no family on Rahat, or no Class teacher with a sign-in when
--   the card is needed, is not told; the line is put to the family the
--   night it can be.
--   What reached a family stays theirs: a pattern that ends keeps the words
--   they were sent, and a send marked wrong stays in their list (no Undo, as
--   for notes).
--
-- HINTS raised here: pattern_telling_ended, pattern_telling_recent,
-- pattern_telling_words, pattern_telling_title, pattern_telling_not_shared,
-- pattern_telling_no_family, pattern_telling_no_class_teacher,
-- pattern_telling_not_offered, pattern_telling_not_yours,
-- pattern_telling_decided, pattern_telling_out_of_reach,
-- pattern_telling_not_direct, pattern_telling_fixed.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table and new functions that
-- nothing deployed calls, a trigger on rahat_cards that fires only for the
-- tool tell_parents_pattern, which nothing deployed proposes, a trigger on
-- child_patterns that acts only on a telling, and tell_parent_direct_open()
-- answering as before while no pattern line was ever sent.
--
-- REVERSE: supabase/reverse/20261214070000_pattern_lines_reach_parents.sql.

set lock_timeout = '10s';

-- ─── §1 pattern_tellings ─────────────────────────────────────────────────────

create table public.pattern_tellings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The pattern line told; kept while the pattern row lives.
  pattern_id uuid,
  student_id uuid not null,
  kind text not null,
  key text not null,
  -- How it reaches the family, fixed by the kind: directly for a plain fact
  -- about attendance, through the Class teacher for marks.
  route text not null,
  -- What the family reads: Rahat's line, or the Class teacher's edit of it.
  words text not null,
  -- The records the words are built from, as the pattern had them; the read
  -- rule checks the reader sees every one.
  mark_ids uuid[] not null default '{}',
  attendance_ids uuid[] not null default '{}',
  state text not null,
  -- The Class teacher asked on her "Tell the parents?" card, and the card.
  class_teacher_user_id uuid references auth.users(id) on delete set null,
  card_id uuid,
  -- Once sent: by Rahat directly or by the Class teacher, when, and what the
  -- family sees with it (her name, or the child's Section for "From Rahat,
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
  made_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (pattern_id, school_id) references public.child_patterns (id, school_id) on delete set null (pattern_id),
  -- A child someone was told about is never deleted, as with notes (#146).
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  constraint pattern_tellings_kind_check check (kind in ('marks_falling', 'weekday_absence', 'long_absence', 'attendance_below_rule')),
  constraint pattern_tellings_route_check check (
    route in ('direct', 'class_teacher')
    and (route = 'direct') = (kind in ('weekday_absence', 'long_absence', 'attendance_below_rule'))
  ),
  constraint pattern_tellings_words_check check (char_length(words) between 1 and 2000 and words = btrim(words)),
  constraint pattern_tellings_proof_check check (cardinality(mark_ids) + cardinality(attendance_ids) > 0),
  constraint pattern_tellings_state_check check (state in ('offered', 'sent', 'dropped', 'lapsed')),
  constraint pattern_tellings_sent_check check (
    (state = 'sent') = (sent_as is not null)
    and (sent_as is null) = (sent_at is null)
    and (sent_as is null or sent_as in ('rahat', 'class_teacher'))
    and (sent_as is distinct from 'rahat' or route = 'direct')
  ),
  constraint pattern_tellings_sender_check check (
    coalesce(sent_as = 'class_teacher', false) = (sent_by_name is not null)
    and (sent_by is null or coalesce(sent_as = 'class_teacher', false))
    and (sent_by_name is null or char_length(sent_by_name) between 1 and 200)
  ),
  constraint pattern_tellings_section_check check (
    section_label is null or (state = 'sent' and char_length(section_label) between 1 and 100)
  ),
  constraint pattern_tellings_decided_check check ((state in ('sent', 'dropped', 'lapsed')) = (decided_at is not null)),
  constraint pattern_tellings_wrong_check check (
    (wrong_at is null or coalesce(sent_as = 'rahat', false))
    and (wrong_by is null or wrong_at is not null)
  ),
  constraint pattern_tellings_times_check check (
    (decided_at is null or decided_at >= made_at)
    and (sent_at is null or sent_at >= made_at)
    and (wrong_at is null or wrong_at >= sent_at)
  )
);

comment on table public.pattern_tellings is
  'Pattern lines from a child''s memory page put to the child''s family (the memory page plan, DB4; Harsh''s answer (b), 14 December 2026): one row per line, with its route fixed by the pattern''s kind (attendance directly, marks through the Class teacher''s "Tell the parents?" card), the words, the records behind them, and whether it was offered, sent by Rahat or the Class teacher, dropped or lapsed. Read by the staff who read every record behind its words; parents read what they were sent through patterns_told_to_my_family(). Written only through the functions of migration 20261214070000, and "shouldn''t have gone" through its update rule.';

alter table public.pattern_tellings enable row level security;
revoke all on public.pattern_tellings from anon, authenticated, service_role;
grant select on public.pattern_tellings to authenticated;
grant update (wrong_at) on public.pattern_tellings to authenticated;

-- As a pattern line itself (child_patterns_read): a member of staff of the
-- school who reads every mark and attendance row behind the words.
create policy pattern_tellings_read on public.pattern_tellings
  for select to authenticated
  using (
    public.is_school_staff(school_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
  );

-- "Shouldn't have gone" (§8): whoever reads a line Rahat sent on its own may
-- mark it; the guard lets only wrong_at change, once, and fills in who. The
-- read rule is repeated here because Postgres applies a table's select rules
-- to an update only when the update reads a column (a where or a returning):
-- an update with neither would otherwise reach every school's lines.
create policy pattern_tellings_mark_wrong on public.pattern_tellings
  for update to authenticated
  using (
    state = 'sent' and sent_as = 'rahat' and wrong_at is null
    and public.is_school_staff(school_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
  )
  with check (state = 'sent' and sent_as = 'rahat');

-- A family is told about a pattern line once, and one question waits on a
-- line of a child at a time. A question that lapsed (its card expired or was
-- withdrawn) does not count, so the line can be put again, nor does one the
-- Class teacher declined once its 30 days are over (§4).
create unique index pattern_tellings_pattern_once on public.pattern_tellings (pattern_id) where state in ('offered', 'sent');
create unique index pattern_tellings_offered_once on public.pattern_tellings (school_id, student_id, key) where state = 'offered';
create index pattern_tellings_student_idx on public.pattern_tellings (student_id, school_id, made_at desc);
create index pattern_tellings_key_idx on public.pattern_tellings (school_id, student_id, key, made_at desc);
create index pattern_tellings_wrong_idx on public.pattern_tellings (school_id) where wrong_at is not null;
create index pattern_tellings_card_idx on public.pattern_tellings (card_id) where card_id is not null;
create index pattern_tellings_class_teacher_idx on public.pattern_tellings (class_teacher_user_id);
create index pattern_tellings_sent_by_idx on public.pattern_tellings (sent_by) where sent_by is not null;
create index pattern_tellings_wrong_by_idx on public.pattern_tellings (wrong_by) where wrong_by is not null;

-- ─── §2 the guard ────────────────────────────────────────────────────────────
-- A telling keeps its child, kind, route and proof; a link to a pattern, a
-- person or a card may still be emptied, as a foreign key does when the row
-- it names is deleted, and the card linked once. Once sent, dropped or lapsed
-- it stays as it was, but for "shouldn't have gone", which is marked once,
-- now, by whoever marks it (filled in here, whatever the update said).

create or replace function public.pattern_tellings_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.school_id <> old.school_id or new.student_id <> old.student_id or new.kind <> old.kind
     or new.key <> old.key or new.route <> old.route or new.made_at <> old.made_at
     or new.mark_ids <> old.mark_ids or new.attendance_ids <> old.attendance_ids
     or (new.pattern_id is not null and new.pattern_id is distinct from old.pattern_id)
     or (new.class_teacher_user_id is not null and new.class_teacher_user_id is distinct from old.class_teacher_user_id)
     or (new.sent_by is not null and new.sent_by is distinct from old.sent_by and old.state <> 'offered')
     or (new.card_id is not null and new.card_id is distinct from old.card_id and old.card_id is not null) then
    raise exception 'a telling keeps its pattern, its child and its route (%)', old.id
      using errcode = 'check_violation', hint = 'pattern_telling_fixed';
  end if;
  if old.state <> 'offered'
     and (new.state, new.words, new.sent_as, new.sent_by_name, new.section_label, new.sent_at, new.decided_at)
         is distinct from
         (old.state, old.words, old.sent_as, old.sent_by_name, old.section_label, old.sent_at, old.decided_at) then
    raise exception 'a telling once decided stays as it was (%)', old.id
      using errcode = 'check_violation', hint = 'pattern_telling_decided';
  end if;
  if old.wrong_at is not null then
    if new.wrong_at is distinct from old.wrong_at or new.wrong_by is distinct from old.wrong_by and new.wrong_by is not null then
      raise exception 'a send is marked wrong once (%)', old.id
        using errcode = 'check_violation', hint = 'pattern_telling_fixed';
    end if;
  elsif new.wrong_at is not null then
    new.wrong_at := now();
    new.wrong_by := (select auth.uid());
  elsif new.wrong_by is not null then
    raise exception 'who marked a send wrong comes with the mark (%)', old.id
      using errcode = 'check_violation', hint = 'pattern_telling_fixed';
  end if;
  return new;
end;
$$;
revoke execute on function public.pattern_tellings_guard() from public, anon, authenticated, service_role;
create trigger pattern_tellings_guard before update on public.pattern_tellings
  for each row execute function public.pattern_tellings_guard();

-- The ledger line for "shouldn't have gone", after the guard has said who.
create or replace function public.pattern_tellings_wrong_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (new.school_id, public.my_staff_id(new.school_id), 'student', new.student_id, 'pattern_telling.wrong',
          jsonb_build_object('telling_id', new.id, 'kind', new.kind));
  return null;
end;
$$;
revoke execute on function public.pattern_tellings_wrong_ledger() from public, anon, authenticated, service_role;
create trigger pattern_tellings_wrong_ledger after update of wrong_at on public.pattern_tellings
  for each row when (old.wrong_at is null and new.wrong_at is not null)
  execute function public.pattern_tellings_wrong_ledger();

-- ─── §3 whether Rahat may still tell a family directly ──────────────────────

create or replace function public.tell_parent_direct_open(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.note_tellings t where t.school_id = s and t.wrong_at is not null)
     and not exists (select 1 from public.pattern_tellings t where t.school_id = s and t.wrong_at is not null);
$$;
revoke execute on function public.tell_parent_direct_open(uuid) from public, anon, authenticated;
grant execute on function public.tell_parent_direct_open(uuid) to service_role;
comment on function public.tell_parent_direct_open(uuid) is
  'Whether Rahat may still send words to a family directly at this school, a note''s or a pattern line''s: false once any direct send there, of either kind, was marked "shouldn''t have gone" (decision 22; the memory page plan, DB4: one wrong direct send cuts direct sending; the cards stay). For Rahat''s server.';

-- The user the child's Class teacher signs in as today, in the current
-- session: the one asked on a "Tell the parents?" card. Null when the
-- child's Section has no Class teacher with a sign-in who is still at the
-- school.
create or replace function public.pattern_telling_class_teacher(s uuid, p_student uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select st.user_id
    from public.enrollments e
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.responsibility_assignments ra
      on ra.school_id = e.school_id and ra.section_id = e.section_id and ra.code = 'class_teacher'
     and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
   where e.school_id = s and e.student_id = p_student
     and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
     and st.user_id is not null
     and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
   order by ra.valid_from desc, ra.id
   limit 1;
$$;
revoke execute on function public.pattern_telling_class_teacher(uuid, uuid) from public, anon, authenticated, service_role;

-- Whether the child has a family on Rahat: a parent who confirmed the link
-- and did not deny it, as is_guardian_of() reads it for that parent.
create or replace function public.pattern_telling_has_family(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
     where sg.school_id = s and sg.student_id = p_student
       and g.user_id is not null
       and sg.confirmed_at is not null
       and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;
revoke execute on function public.pattern_telling_has_family(uuid, uuid) from public, anon, authenticated, service_role;

-- Whether every test behind a marks line is shared with families, so the
-- family reads each mark on its own results page.
create or replace function public.pattern_telling_marks_shared(p_marks uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1
      from unnest(p_marks) as m(id)
      left join public.marks mk on mk.id = m.id
      left join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
     where a.id is null or a.published_at is null or a.shared_with_parents_at is null or a.archived_at is not null
  );
$$;
revoke execute on function public.pattern_telling_marks_shared(uuid[]) from public, anon, authenticated, service_role;

-- ─── §4 the lines a family is still to be told ───────────────────────────────

create or replace function public.pattern_tellings_due(p_limit integer, p_send boolean)
returns table (pattern_id uuid, school_id uuid, student_id uuid, kind text, facts jsonb, first_name text, full_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.school_id, p.student_id, p.kind, p.facts,
         split_part(btrim(stu.full_name), ' ', 1), stu.full_name
    from public.child_patterns p
    join public.students stu on stu.id = p.student_id and stu.school_id = p.school_id
   where p.ended_at is null
     and stu.archived_at is null
     and coalesce(public.child_recorded_last_day(stu.school_id, stu.id) >= (now() at time zone 'Asia/Kolkata')::date, true)
     and not exists (select 1 from public.pattern_tellings t where t.pattern_id = p.id and t.state in ('offered', 'sent'))
     and not exists (
       select 1 from public.pattern_tellings t
        where t.school_id = p.school_id and t.student_id = p.student_id and t.key = p.key
          and t.state <> 'lapsed' and t.made_at > now() - interval '30 days'
     )
     and (p.kind <> 'marks_falling' or public.pattern_telling_marks_shared(p.mark_ids))
     and public.pattern_telling_has_family(p.school_id, p.student_id)
     and (
       public.pattern_telling_class_teacher(p.school_id, p.student_id) is not null
       or (p.kind <> 'marks_falling' and coalesce(p_send, false) and public.tell_parent_direct_open(p.school_id))
     )
   order by p.found_on, p.id
   limit greatest(least(coalesce(p_limit, 50), 500), 0);
$$;
revoke execute on function public.pattern_tellings_due(integer, boolean) from public, anon, authenticated;
grant execute on function public.pattern_tellings_due(integer, boolean) to service_role;
comment on function public.pattern_tellings_due(integer, boolean) is
  'For Rahat''s server: the open pattern lines on children still at the school with a family on Rahat that the family has not been told about, oldest first: a marks line only once every test behind it is shared with families, and the same line of a child at most once in 30 days (a question that lapsed unanswered does not count, so it is put again; one the Class teacher declined counts for its 30 days). Listed only when a Class teacher can be asked, or the line is a plain fact Rahat may still send directly and p_send says the server will send it (the same p_send it then passes to pattern_telling_record), so a line nobody can take never holds the list up.';

-- ─── §5 recording a telling ─────────────────────────────────────────────────

create or replace function public.pattern_telling_record(p_pattern uuid, p_words text, p_send boolean, p_title text)
returns table (telling_id uuid, telling_state text)
language plpgsql security definer set search_path = '' as $$
declare
  v_pat public.child_patterns%rowtype;
  v public.pattern_tellings%rowtype;
  v_route text;
  v_state text;
  v_ct uuid;
  v_name text;
  v_id uuid;
begin
  select * into v_pat from public.child_patterns p where p.id = p_pattern for update;
  select * into v from public.pattern_tellings t where t.pattern_id = p_pattern and t.state in ('offered', 'sent');
  if v.id is not null then
    return query select v.id, v.state;
    return;
  end if;
  if v_pat.id is null or v_pat.ended_at is not null then
    raise exception 'Rahat tells a family only about a pattern line that still holds'
      using errcode = 'check_violation', hint = 'pattern_telling_ended';
  end if;
  if exists (
    select 1 from public.pattern_tellings t
     where t.school_id = v_pat.school_id and t.student_id = v_pat.student_id and t.key = v_pat.key
       and t.state <> 'lapsed' and t.made_at > now() - interval '30 days'
  ) then
    raise exception 'the family heard of this line in the last 30 days'
      using errcode = 'check_violation', hint = 'pattern_telling_recent';
  end if;
  if p_words is null or char_length(btrim(p_words)) not between 1 and 2000 then
    raise exception 'the words for the family are 1 to 2000 characters'
      using errcode = 'check_violation', hint = 'pattern_telling_words';
  end if;
  if v_pat.kind = 'marks_falling' and not public.pattern_telling_marks_shared(v_pat.mark_ids) then
    raise exception 'a marks line goes to a family only once every test behind it is shared with families'
      using errcode = 'check_violation', hint = 'pattern_telling_not_shared';
  end if;
  if not public.pattern_telling_has_family(v_pat.school_id, v_pat.student_id) then
    raise exception 'the child has no family on Rahat to tell'
      using errcode = 'check_violation', hint = 'pattern_telling_no_family';
  end if;

  v_route := case when v_pat.kind = 'marks_falling' then 'class_teacher' else 'direct' end;
  v_ct := public.pattern_telling_class_teacher(v_pat.school_id, v_pat.student_id);
  v_state := case
    when v_route = 'direct' and coalesce(p_send, false) and public.tell_parent_direct_open(v_pat.school_id) then 'sent'
    when v_ct is not null then 'offered'
  end;
  if v_state is null then
    raise exception 'the child''s Section has no Class teacher to ask'
      using errcode = 'check_violation', hint = 'pattern_telling_no_class_teacher';
  end if;
  if v_state = 'offered' and (p_title is null or char_length(btrim(p_title)) not between 1 and 200) then
    raise exception 'a "Tell the parents?" card has a title of 1 to 200 characters'
      using errcode = 'check_violation', hint = 'pattern_telling_title';
  end if;

  v_id := gen_random_uuid();
  insert into public.pattern_tellings (id, school_id, pattern_id, student_id, kind, key, route, words, mark_ids, attendance_ids,
                                       state, class_teacher_user_id, sent_as, section_label, sent_at, decided_at)
  values (v_id, v_pat.school_id, v_pat.id, v_pat.student_id, v_pat.kind, v_pat.key, v_route, btrim(p_words),
          v_pat.mark_ids, v_pat.attendance_ids, v_state, case when v_state = 'offered' then v_ct end,
          case when v_state = 'sent' then 'rahat' end,
          case when v_state = 'sent' then public.note_telling_section(v_pat.school_id, v_pat.student_id) end,
          case when v_state = 'sent' then now() end,
          case when v_state = 'sent' then now() end);

  if v_state = 'offered' then
    select stu.full_name into v_name from public.students stu where stu.id = v_pat.student_id;
    -- The card links itself to the telling (§6) as it is made.
    insert into public.rahat_cards (school_id, user_id, side, tool, title, proposal, cannot_undo)
    values (v_pat.school_id, v_ct, 'staff', 'tell_parents_pattern', btrim(p_title),
            jsonb_build_object(
              'telling', v_id,
              'child', jsonb_build_object('id', v_pat.student_id, 'name', v_name),
              'line', btrim(p_words),
              'words', btrim(p_words)
            ),
            true);
  end if;
  return query select v_id, v_state;
end;
$$;
revoke execute on function public.pattern_telling_record(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.pattern_telling_record(uuid, text, boolean, text) to service_role;
comment on function public.pattern_telling_record(uuid, text, boolean, text) is
  'For Rahat''s server: puts one open pattern line to the child''s family (the memory page plan, DB4). A plain fact about attendance is sent at once when p_send is true and the school''s direct sending is open (tell_parent_direct_open); otherwise, and always for marks, the child''s Class teacher gets a "Tell the parents?" card titled p_title, made in the same step. Refused for a line that no longer holds, one the family heard of in the last 30 days, a marks line on a test not shared with families, a child with no family on Rahat, or no Class teacher when one is needed. The same pattern answers the same telling. Answers its id and state.';

-- ─── §6 the Class teacher's "Tell the parents?" card ────────────────────────
-- A rahat_cards row with the tool tell_parents_pattern and the telling's id
-- in its proposal, for the Class teacher asked, while the telling waits and
-- has no card. Declined, the telling is dropped; expired, cancelled or
-- failed, it lapses; carried out, send_pattern_telling() has already sent it.

create or replace function public.pattern_tellings_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_telling uuid;
begin
  if tg_op = 'INSERT' then
    if new.proposal ->> 'telling' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_telling := (new.proposal ->> 'telling')::uuid;
    end if;
    update public.pattern_tellings t set card_id = new.id
     where t.id = v_telling and t.school_id = new.school_id and t.class_teacher_user_id = new.user_id
       and t.state = 'offered' and t.card_id is null and new.side = 'staff';
    if not found then
      raise exception 'a "Tell the parents?" card asks the Class teacher about a telling that waits'
        using errcode = 'check_violation', hint = 'pattern_telling_not_offered';
    end if;
  elsif old.status = 'waiting' and new.status = 'declined' then
    update public.pattern_tellings t set state = 'dropped', decided_at = now()
     where t.card_id = new.id and t.state = 'offered';
  elsif (old.status = 'waiting' and new.status in ('expired', 'cancelled'))
        or (old.outcome is null and new.outcome = 'failed') then
    update public.pattern_tellings t set state = 'lapsed', decided_at = now()
     where t.card_id = new.id and t.state = 'offered';
  end if;
  return null;
end;
$$;
revoke execute on function public.pattern_tellings_answer() from public, anon, authenticated, service_role;
create trigger pattern_tellings_answer after insert or update of status, outcome on public.rahat_cards
  for each row when (new.tool = 'tell_parents_pattern') execute function public.pattern_tellings_answer();

-- A pattern that ends (the marks rise again, the child is back) is no longer
-- true, so its waiting card is cancelled and the question lapses.
create or replace function public.pattern_tellings_pattern_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.rahat_cards c
     set status = 'cancelled', decided_at = now()
   where c.status = 'waiting'
     and c.id in (select t.card_id from public.pattern_tellings t
                   where t.pattern_id = new.id and t.state = 'offered' and t.card_id is not null);
  update public.pattern_tellings t
     set state = 'lapsed', decided_at = now()
   where t.pattern_id = new.id and t.state = 'offered';
  return null;
end;
$$;
revoke execute on function public.pattern_tellings_pattern_ended() from public, anon, authenticated, service_role;
create trigger pattern_tellings_pattern_ended after update of ended_at on public.child_patterns
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function public.pattern_tellings_pattern_ended();

-- Before each night's list (§4): a question put to someone who is no longer
-- the child's Class teacher, or on a test since taken back from families, is
-- withdrawn, so the line can be put to the Class teacher there is now, or
-- wait until the test is shared again. A question whose card was deleted
-- lapses too.
create or replace function public.pattern_tellings_tidy() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
  v_m integer;
begin
  -- Cancelling the card lapses the question (§6).
  update public.rahat_cards c
     set status = 'cancelled', decided_at = now()
   where c.status = 'waiting' and c.tool = 'tell_parents_pattern'
     and c.id in (
       select t.card_id from public.pattern_tellings t
        where t.state = 'offered' and t.card_id is not null
          and (
            public.pattern_telling_class_teacher(t.school_id, t.student_id) is distinct from t.class_teacher_user_id
            or (t.kind = 'marks_falling' and not public.pattern_telling_marks_shared(t.mark_ids))
          )
     );
  get diagnostics v_n = row_count;
  -- A card answered or withdrawn already settled its question (§6); one
  -- approved and being carried out is left to send it.
  update public.pattern_tellings t
     set state = 'lapsed', decided_at = now()
   where t.state = 'offered' and t.card_id is null;
  get diagnostics v_m = row_count;
  return v_n + v_m;
end;
$$;
revoke execute on function public.pattern_tellings_tidy() from public, anon, authenticated;
grant execute on function public.pattern_tellings_tidy() to service_role;
comment on function public.pattern_tellings_tidy() is
  'For Rahat''s server, before each night''s pattern_tellings_due(): withdraws a waiting "Tell the parents?" card put to someone who is no longer the child''s Class teacher, or about a test since taken back from families, and lapses any question left without a waiting card. Answers how many it withdrew or lapsed.';

-- ─── §7 the Class teacher's Send ────────────────────────────────────────────

create or replace function public.send_pattern_telling(p_telling uuid, p_words text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.pattern_tellings%rowtype;
begin
  select * into v from public.pattern_tellings t where t.id = p_telling for update;
  if v.id is null or v.class_teacher_user_id is distinct from (select auth.uid()) then
    raise exception 'only the Class teacher asked tells the family'
      using errcode = 'insufficient_privilege', hint = 'pattern_telling_not_yours';
  end if;
  if v.state <> 'offered' then
    raise exception 'this was already sent, dropped or lapsed (%)', v.id
      using errcode = 'check_violation', hint = 'pattern_telling_decided';
  end if;
  if v.pattern_id is null
     or not exists (select 1 from public.child_patterns p where p.id = v.pattern_id and p.ended_at is null) then
    raise exception 'the line no longer holds'
      using errcode = 'check_violation', hint = 'pattern_telling_ended';
  end if;
  -- Still the child's Class teacher, and still at the school.
  if public.pattern_telling_class_teacher(v.school_id, v.student_id) is distinct from (select auth.uid()) then
    raise exception 'only the child''s Class teacher tells the family'
      using errcode = 'insufficient_privilege', hint = 'pattern_telling_out_of_reach';
  end if;
  -- A test taken back from families since the card was made (unpublished or
  -- archived) holds the line back, as it did before the card.
  if v.kind = 'marks_falling' and not public.pattern_telling_marks_shared(v.mark_ids) then
    raise exception 'a marks line goes to a family only once every test behind it is shared with families'
      using errcode = 'check_violation', hint = 'pattern_telling_not_shared';
  end if;
  if p_words is null or char_length(btrim(p_words)) not between 1 and 2000 then
    raise exception 'the words for the family are 1 to 2000 characters'
      using errcode = 'check_violation', hint = 'pattern_telling_words';
  end if;
  update public.pattern_tellings
     set state = 'sent', sent_as = 'class_teacher', sent_by = (select auth.uid()),
         sent_by_name = coalesce(
           nullif(btrim((select st.full_name from public.staff st where st.id = public.my_staff_id(v.school_id))), ''),
           'Class teacher'),
         words = btrim(p_words), section_label = public.note_telling_section(v.school_id, v.student_id),
         sent_at = now(), decided_at = now()
   where id = v.id;
end;
$$;
revoke execute on function public.send_pattern_telling(uuid, text) from public, anon;
grant execute on function public.send_pattern_telling(uuid, text) to authenticated;
comment on function public.send_pattern_telling(uuid, text) is
  'The Class teacher asked sends a pattern line Rahat put to her as "Tell the parents?", in her words (1 to 2000 characters), while it waits, the pattern still holds, every test behind a marks line is still shared with families and she is still the child''s Class teacher. The family reads it with her name (patterns_told_to_my_family).';

-- ─── §8 "Shouldn't have gone" ───────────────────────────────────────────────
-- Run as the person signed in, so it reaches only a telling they read
-- (pattern_tellings_read) and changes it only through the update rule and
-- the guard above, which say who and when and write the ledger line.

create or replace function public.pattern_telling_should_not_have_gone(p_telling uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v record;
begin
  select t.state, t.sent_as, t.wrong_at into v from public.pattern_tellings t where t.id = p_telling;
  if not found then
    raise exception 'only the staff who read the line mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'pattern_telling_out_of_reach';
  end if;
  if v.state <> 'sent' or v.sent_as <> 'rahat' then
    raise exception 'only what Rahat sent on its own can be marked wrong'
      using errcode = 'check_violation', hint = 'pattern_telling_not_direct';
  end if;
  if v.wrong_at is not null then
    return;
  end if;
  update public.pattern_tellings set wrong_at = now() where id = p_telling;
end;
$$;
revoke execute on function public.pattern_telling_should_not_have_gone(uuid) from public, anon;
grant execute on function public.pattern_telling_should_not_have_gone(uuid) to authenticated;
comment on function public.pattern_telling_should_not_have_gone(uuid) is
  'A member of staff who reads every record behind a pattern line Rahat sent a family on its own marks it "shouldn''t have gone": from then on Rahat sends nothing directly at the school, notes included, and asks instead (decision 22; the memory page plan, DB4). The ledger records pattern_telling.wrong. Marking it again changes nothing.';

-- ─── §9 what a family was told ──────────────────────────────────────────────

create or replace function public.patterns_told_to_my_family(s uuid)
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
    from public.pattern_tellings t
   where t.school_id = s and t.state = 'sent' and public.is_guardian_of(s, t.student_id)
   order by t.sent_at desc, t.id;
$$;
revoke execute on function public.patterns_told_to_my_family(uuid) from public, anon;
grant execute on function public.patterns_told_to_my_family(uuid) to authenticated;
comment on function public.patterns_told_to_my_family(uuid) is
  'What the signed-in parent was told about their own children''s pattern lines at a school, newest first: the words, whether Rahat sent them on its own ("From Rahat, for 4-A''s school team", with the child''s Section then) or the Class teacher did (with her name), and when. Only for children of a link they confirmed (is_guardian_of); never the records behind the words.';
