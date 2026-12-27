-- The signed paper form of a parent who never signs in to Rahat (Harsh, 22
-- December 2026, option A: "for a parent who never signs in, the office
-- uploads the signed paper form"; docs/parents-consent.md).
--
-- WHY THIS EXISTS. 20261225030000 records what a parent answers on Rahat.
-- Some parents never sign in, and the school must hold their answer too (the
-- Digital Personal Data Protection Act 2023, section 6(10)). On Friday 14 May
-- 2027 the office prints the same words for Vikram Mehta (father of Kabir,
-- 4-A), who has no sign-in. He writes the date, ticks Agree and signs. On
-- Monday 17 May Mrs Gupta (office) uploads a photo of the form, and Kabir's
-- record says "Vikram Mehta (father) agreed on paper, 14 May 2027", with the
-- photo and that Mrs Gupta uploaded it.
--
-- WHAT IT DOES.
--   §1 family_consent_papers: one row for each signed form: the child, the
--      parent who signed, yes or no, "I am 18 or older", the day written on
--      it, the version, language and revision printed on it, the photo, and
--      who uploaded it and when. Never changed or deleted. A form recorded
--      for the wrong child or parent is marked a mistake by whoever recorded
--      it or the admin, as a family's form signed on paper is
--      (20261223060000), and never counts again.
--   §2 Whose sign-in an answer was given on (family_consent_answers.sign_in_of),
--      so a later answer on that parent's sign-in replaces it whichever email
--      it had. Vikram, who has none, agrees on Sunita's; the office changes her
--      email, and on the new one she presses Don't agree. When the first email
--      is put back, his yes does not come back: she is asked again (#1708).
--   §3 Which answer stands, now with the paper: each parent's newest. A
--      signed form replaces that parent's earlier answer on Rahat, and an
--      answer on Rahat replaces that parent's earlier form. The day counts,
--      not when the office got to it: a form signed on 14 May and uploaded on
--      20 May is older than an answer given on Rahat on 16 May. On the same
--      day the answer given on Rahat counts, but a form that says "Don't
--      agree" counts over an Agree pressed before the office recorded it. The
--      functions that say so are in plpgsql from here on, so a whole school's
--      answers are read quickly.
--   §4 The office's side: consent_paper_form() for what the printed form
--      says, record_consent_paper() and mark_consent_paper_mistake().
--   §5 The readers of 20261225030000 that show it: child_consents() and
--      parent_consents(). families_consent() asks §3 and needs no change.
--   §6 The photo is never erased by the clock (documents_file_in_use()).
--   §7 Whom families ask, once the admin account has been handed on (#1960).
--      Anita (admin) named herself, with her phone; Mrs Kapoor (principal)
--      then hands the account on to Kavita (20261223150000). The same staff
--      row now carries Kavita's name, while the choice still holds Anita's
--      phone and email, so every family would be told to ask Kavita on Anita's
--      phone. A choice made before the account was handed on
--      (staff.held_since) no longer counts: families read the admin's name
--      alone until the new admin chooses. A choice of someone else stays.
--
-- A parent who signed on paper is still asked at their first sign-in, and
-- what they answer there counts from then on: Harsh's words are "the first
-- time any parent signs in".
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: child_consents() and parent_consents()
-- keep every column they had, in the same order, and gain some at the end. Its
-- reverse, supabase/reverse/20261225080000_a_parents_consent_signed_on_paper.sql,
-- puts them back.

set lock_timeout = '10s';

-- ─── §1 the signed forms ─────────────────────────────────────────────────────
create table public.family_consent_papers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The parent who signed, kept as written then so the line still reads right
  -- if the record changes later.
  guardian_id uuid,
  parent_name text not null,
  relation text,
  agreed boolean not null,
  -- "I am 18 or older", ticked in ink. A yes needs it (section 9).
  said_adult boolean not null,
  -- The day the parent wrote beside the signature.
  signed_on date not null,
  -- The words printed on the form, as the code at its foot says.
  version integer not null,
  language text not null,
  revision integer not null,
  -- The photo or scan of the signed form.
  file_id uuid not null unique,
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp(),
  -- Recorded for the wrong child or parent, say: kept, and never counted.
  mistake_marked_at timestamptz,
  mistake_marked_by uuid references auth.users(id) on delete set null,
  constraint family_consent_papers_adult_check check (said_adult or not agreed),
  constraint family_consent_papers_mistake_check check (mistake_marked_by is null or mistake_marked_at is not null),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (guardian_id, school_id) references public.guardians(id, school_id) on delete set null (guardian_id),
  foreign key (version, language, revision) references public.family_consent_words(version, language, revision),
  foreign key (file_id, school_id) references public.files(id, school_id)
);
comment on table public.family_consent_papers is
  'Each consent form a parent signed on paper (Harsh, 22 December 2026, option A): the child, the parent, yes or no, the day written on it, the version, language and revision printed on it, the photo, and who uploaded it and when. Never changed or deleted; one recorded by mistake is marked so (mark_consent_paper_mistake()) and never counts again. Written only by record_consent_paper(); read through child_consents(), parent_consents() and families_consent(); 20261225080000.';
create index family_consent_papers_student_idx on public.family_consent_papers (student_id, signed_on desc);
create index family_consent_papers_school_idx on public.family_consent_papers (school_id);
create index family_consent_papers_guardian_idx on public.family_consent_papers (guardian_id, school_id);
create index family_consent_papers_words_idx on public.family_consent_papers (version, language, revision);
alter table public.family_consent_papers enable row level security;
-- No grant to anyone signed in: the functions below are its only way in.

-- Kept as it was recorded, whoever asks: an account or a parent's record going
-- away empties its own column, and a form is marked a mistake once.
create or replace function public.family_consent_papers_kept() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_may text[] := array['guardian_id', 'recorded_by', 'mistake_marked_at', 'mistake_marked_by'];
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - v_may) = (to_jsonb(old) - v_may)
     and (new.guardian_id is null or new.guardian_id is not distinct from old.guardian_id)
     and (new.recorded_by is null or new.recorded_by is not distinct from old.recorded_by)
     and ((new.mistake_marked_at is not distinct from old.mistake_marked_at
           and (new.mistake_marked_by is null or new.mistake_marked_by is not distinct from old.mistake_marked_by))
          or (old.mistake_marked_at is null and new.mistake_marked_at is not null and new.mistake_marked_by is not null)) then
    return new;
  end if;
  raise exception 'a consent form signed on paper is kept as it was recorded'
    using errcode = 'insufficient_privilege', hint = 'consent_kept';
end;
$$;
revoke execute on function public.family_consent_papers_kept() from public, anon, authenticated, service_role;
create trigger family_consent_papers_kept before update or delete on public.family_consent_papers
  for each row execute function public.family_consent_papers_kept();

-- ─── §2 whose sign-in an answer was given on ─────────────────────────────────
-- The parent the sign-in belonged to when it answered: Sunita, for what Vikram
-- answered on hers. An email the office changes is a new sign-in of the same
-- parent, so the sign-in alone does not say that two answers are of one family
-- side. Nobody has answered yet: no words are in force.
alter table public.family_consent_answers
  add column sign_in_of uuid,
  add foreign key (sign_in_of, school_id) references public.guardians(id, school_id) on delete set null (sign_in_of);
create index family_consent_answers_sign_in_idx on public.family_consent_answers (sign_in_of, school_id);
comment on column public.family_consent_answers.sign_in_of is
  'The parent whose sign-in the answer was given on, who need not be the parent who gave it (guardian_id): a father with no sign-in answers on the mother''s. A later answer on that parent''s sign-in replaces this one, whichever email it had (family_consent_on_rahat()); 20261225080000.';

-- 20261225030000's, and the new column, emptied when that parent's record goes.
create or replace function public.family_consent_kept() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'family_consent_answers' then
    if (to_jsonb(new) - array['user_id', 'guardian_id', 'sign_in_of']) = (to_jsonb(old) - array['user_id', 'guardian_id', 'sign_in_of'])
       and (new.user_id is null or new.user_id is not distinct from old.user_id)
       and (new.guardian_id is null or new.guardian_id is not distinct from old.guardian_id)
       and (new.sign_in_of is null or new.sign_in_of is not distinct from old.sign_in_of) then
      return new;
    end if;
  end if;
  raise exception 'the words of the consent page and the parents'' answers are kept as they were written'
    using errcode = 'insufficient_privilege', hint = 'consent_kept';
end;
$$;

-- 20261225030000's, and whose sign-in it is.
create or replace function public.answer_consent(
  p_students uuid[], p_who uuid, p_agree boolean, p_adult boolean,
  p_version integer, p_language text, p_revision integer, p_shown jsonb
)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_students uuid[];
  v_school uuid;
  v_schools integer;
  v_at timestamptz;
begin
  select array_agg(distinct x.id) into v_students from unnest(p_students) as x(id);
  if v_me is null or v_students is null or cardinality(v_students) > 50 then
    raise exception 'only a child''s own parent answers for him'
      using errcode = 'insufficient_privilege', hint = 'not_yours';
  end if;
  -- One press of a sign-in at a time, and what it reads stays as it is until
  -- its line is written: a second press of the same button waits here for the
  -- first and writes no second line, and a name the office corrects in the
  -- same second is either on the page's check below or after the line.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('family_consent:' || v_me::text, 0));
  -- Whose sign-in it is stays as it is too.
  perform 1
  from public.students s
  join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where s.id = any (v_students) and (g.id = p_who or g.user_id = v_me)
  order by s.id, g.id
  for share of s, sg, g;
  -- array_agg keeps an empty value, whose school is none, so it is refused too.
  if exists (select 1 from unnest(v_students) as x(id) where public.family_consent_school(x.id) is null) then
    raise exception 'only a child''s own parent answers for him'
      using errcode = 'insufficient_privilege', hint = 'not_yours';
  end if;
  select count(distinct s.school_id), min(s.school_id::text)::uuid into v_schools, v_school
  from public.students s where s.id = any (v_students);
  if v_schools <> 1 then
    raise exception 'one answer is for the children of one school'
      using errcode = 'invalid_parameter_value', hint = 'school';
  end if;
  if p_agree is null then
    raise exception 'an answer is yes or no'
      using errcode = 'invalid_parameter_value', hint = 'answer';
  end if;
  if p_version is distinct from public.family_consent_version() then
    raise exception 'the words have changed since this page was opened'
      using errcode = 'invalid_parameter_value', hint = 'words_changed';
  end if;
  if not exists (
    select 1 from public.family_consent_words w
    where w.version = p_version and w.language = p_language and w.revision = p_revision
      and w.starts_on <= (now() at time zone 'Asia/Kolkata')::date
  ) then
    raise exception 'say which words were read'
      using errcode = 'invalid_parameter_value', hint = 'words';
  end if;
  if exists (
    select 1 from unnest(v_students) as x(id)
    where not public.family_consent_speaks_for(x.id, p_who, v_me)
  ) then
    raise exception 'say which of the child''s parents is answering'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;
  if exists (
    select 1
    from public.students s
    join public.schools sc on sc.id = s.school_id
    join public.guardians g on g.id = p_who and g.school_id = s.school_id
    join public.student_guardians sg on sg.student_id = s.id and sg.guardian_id = g.id and sg.school_id = s.school_id
    where s.id = any (v_students)
      and p_shown -> s.id::text is distinct from jsonb_build_object(
        'school', sc.name, 'child', s.full_name, 'contact', public.family_consent_contact(s.school_id),
        'parent', g.full_name, 'relation', sg.relation)
  ) then
    raise exception 'a name on the page has changed since it was opened'
      using errcode = 'invalid_parameter_value', hint = 'words_changed';
  end if;
  if p_agree and p_adult is not true then
    raise exception 'a parent who agrees says they are 18 or older'
      using errcode = 'invalid_parameter_value', hint = 'adult';
  end if;

  -- The same answer to the same words writes no second line while this sign-in
  -- goes by it. Once a form signed later has taken its place there, pressing it
  -- again is a new answer.
  v_at := clock_timestamp();
  insert into public.family_consent_answers
    (school_id, student_id, guardian_id, parent_name, relation, user_id, sign_in_of, agreed, said_adult,
     version, language, revision, shown, answered_at)
  select s.school_id, s.id, g.id, g.full_name, sg.relation, v_me,
         (select h.id from public.guardians h where h.user_id = v_me and h.school_id = s.school_id),
         p_agree, coalesce(p_adult, false),
         p_version, p_language, p_revision, p_shown -> s.id::text, v_at
  from public.students s
  join public.guardians g on g.id = p_who and g.school_id = s.school_id
  join public.student_guardians sg on sg.student_id = s.id and sg.guardian_id = g.id and sg.school_id = s.school_id
  where s.id = any (v_students)
    and not exists (
      select 1
      from public.family_consent_own(s.id, v_me) own
      join public.family_consent_answers a on a.id = own.answer_id
      where a.agreed = p_agree and a.guardian_id = p_who
        and a.version = p_version and a.language = p_language and a.revision = p_revision
    );
  return (
    select max(st.answered_at)
    from unnest(v_students) as x(id)
    cross join lateral public.family_consent_standing(x.id) st
    where st.user_id = v_me
  );
end;
$$;
revoke execute on function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb) from public, anon, service_role;
grant execute on function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb) to authenticated;
comment on function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb) is
  'A parent''s yes or no on keeping their children''s record in Rahat, for the children of one school on the page: naming which parent is answering, that they are 18 or older (a yes needs it), the version, language and revision they read, which must be the version in force, and the names the page showed, which must be today''s. A changed mind is answered the same way, either way. Only the children''s confirmed parent; all or none; returns when the answer was given; 20261225080000 keeps whose sign-in it was given on.';

-- ─── §3 which answer stands ──────────────────────────────────────────────────
-- 20261225030000's, and the signed forms. An answer on Rahat is replaced as
-- there, by a later one of the same sign-in or the same parent, and now also
-- by a later one on another email of the parent whose sign-in it was given on,
-- and by its own parent's form of a later day; a form by a later form of the
-- same parent, or by an answer they gave on Rahat that day or after. A form
-- says no hour, so of one day a no counts: what was pressed on Rahat stands,
-- unless the form says "Don't agree" and nothing was pressed since the office
-- recorded it. So no refusal is undone without a word, and an Agree pressed
-- once the form is on the record is the newer answer (the coordinator's choice,
-- 26 December 2026, to be told to Harsh). What replaced an answer or a form
-- need not count itself, so neither comes back once that sign-in no longer
-- counts, because an old yes would then undo a no: that parent is asked again.
-- Only a form marked a mistake gives its place back.
-- The office's page, and a notice to a whole school, ask these once for each
-- child. A function written in SQL that is called from another is planned
-- afresh on every call; one in plpgsql keeps its plan, and the answers of
-- 3,000 families are read in about a second instead of nine. So this section's
-- functions are in plpgsql, and with them the two they ask, whose rules stay
-- as they were (20261222185000 and 20261225030000).
-- "rows" says how few answers a child has, where Postgres would plan for a
-- thousand.
create or replace function public.family_word_counts(p_student uuid, p_user uuid)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and g.user_id = p_user
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
end;
$$;

create or replace function public.family_consent_speaks_for(p_student uuid, p_guardian uuid, p_user uuid)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and sg.guardian_id = p_guardian
      and (g.user_id is null or g.user_id = p_user)
  );
end;
$$;

-- Whom a form may be signed by: a parent on the child's record, unless their
-- own sign-in has said the child is not theirs. One an earlier sign-in left on
-- the link is not theirs (family_word_counts()).
create or replace function public.family_consent_may_sign(p_student uuid, p_guardian uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and sg.guardian_id = p_guardian
      and not coalesce(sg.denied_at is not null and sg.denied_by = g.user_id, false)
  );
end;
$$;
revoke execute on function public.family_consent_may_sign(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_may_sign(uuid, uuid) is
  'Whether a consent form signed on paper may be a parent''s for a child: they are on the child''s record and their own sign-in has not said the child is not theirs. For the consent functions only; 20261225080000.';

create or replace function public.family_consent_on_rahat(p_student uuid)
returns setof public.family_consent_answers
language plpgsql stable security definer rows 2 set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  select a.*
  from public.family_consent_answers a
  where a.student_id = p_student
    and not exists (
      select 1
      from public.family_consent_answers later
      where later.student_id = a.student_id
        -- Whose sign-in it was counts while it is still theirs: one the office
        -- has moved to Vikram's name keeps his answer when Sunita, on a sign-in
        -- of her own, gives hers.
        and (later.user_id = a.user_id or later.guardian_id = a.guardian_id
             or (later.sign_in_of = a.sign_in_of
                 and exists (select 1 from public.guardians g where g.id = a.sign_in_of and g.user_id = a.user_id)))
        and (later.answered_at, later.id) > (a.answered_at, a.id)
    )
    and public.family_word_counts(p_student, a.user_id)
    and public.family_consent_speaks_for(p_student, a.guardian_id, a.user_id);
end;
$$;
revoke execute on function public.family_consent_on_rahat(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_on_rahat(uuid) is
  'A child''s answers given on Rahat that no later one there has replaced, at most one for each sign-in still their confirmed parent, whatever was signed on paper: what family_consent_standing() gave before the paper forms. It decides whether a parent is still asked. Asks nothing of the caller, so for the consent functions only; 20261225080000.';

drop function public.family_consent_standing(uuid);
create function public.family_consent_standing(p_student uuid)
returns table (
  answer_id uuid,
  user_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  version integer,
  answered_at timestamptz,
  guardian_id uuid,
  signed_on date
)
language plpgsql stable security definer rows 2 set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  -- Each parent's newest form: an older one replaces nothing any more.
  with papers as materialized (
    select distinct on (p.guardian_id) p.*
    from public.family_consent_papers p
    where p.student_id = p_student and p.mistake_marked_at is null
    order by p.guardian_id, p.signed_on desc, p.recorded_at desc, p.id desc
  )
  select o.id, o.user_id, o.parent_name, o.relation, o.agreed, o.version, o.answered_at, o.guardian_id, null::date
  from public.family_consent_on_rahat(p_student) o
  where not exists (
    select 1 from papers p
    where p.guardian_id = o.guardian_id
      and (p.signed_on > (o.answered_at at time zone 'Asia/Kolkata')::date
           or (p.signed_on = (o.answered_at at time zone 'Asia/Kolkata')::date
               and not p.agreed and p.recorded_at >= o.answered_at))
  )
  union all
  select p.id, null::uuid, p.parent_name, p.relation, p.agreed, p.version, p.recorded_at, p.guardian_id, p.signed_on
  from papers p
  where not exists (
      select 1 from public.family_consent_answers a
      where a.student_id = p_student and a.guardian_id = p.guardian_id
        and ((a.answered_at at time zone 'Asia/Kolkata')::date > p.signed_on
             or ((a.answered_at at time zone 'Asia/Kolkata')::date = p.signed_on
                 and (p.agreed or a.answered_at > p.recorded_at)))
    )
    and public.family_consent_may_sign(p_student, p.guardian_id);
end;
$$;
revoke execute on function public.family_consent_standing(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_standing(uuid) is
  'The answers that stand for a child: those given on Rahat (family_consent_on_rahat()) that no form of a later day by the same parent has replaced, and each parent''s newest form signed on paper (signed_on set, user_id empty), not marked a mistake, that no answer they gave on Rahat that day or after has replaced; of one day, a form that says "Don''t agree" counts until they press again after it was recorded. Asks nothing of the caller, so for the consent functions only; 20261225080000.';

-- Of the answers that stand, the one a sign-in goes by: the newest of what was
-- answered on it, the form its own parent signed, and the form that took the
-- place of what was answered on it (Vikram answers on Sunita's sign-in, then
-- signs one); of one day what was pressed, but a form that says "Don't agree"
-- until something is pressed after it was recorded, and of two forms the one of
-- the sign-in's own parent. Any other parent's form
-- is that parent's own: Vikram's signed yes never answers for Sunita, who is
-- asked and has said nothing yet.
create or replace function public.family_consent_own(p_student uuid, p_user uuid)
returns table (
  answer_id uuid,
  user_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  version integer,
  answered_at timestamptz,
  guardian_id uuid,
  signed_on date
)
language plpgsql stable security definer rows 1 set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  select st.answer_id, st.user_id, st.parent_name, st.relation, st.agreed, st.version, st.answered_at, st.guardian_id, st.signed_on
  from (
    select x.*, max(x.answered_at) filter (where x.user_id = p_user) over () as pressed_at
    from public.family_consent_standing(p_student) x
  ) st
  where st.user_id = p_user
     or (st.signed_on is not null
         and (exists (
                select 1 from public.guardians g where g.id = st.guardian_id and g.user_id = p_user
              )
              or exists (
                select 1 from public.family_consent_on_rahat(p_student) o
                where o.user_id = p_user and o.guardian_id = st.guardian_id
              )))
  order by coalesce(st.signed_on, (st.answered_at at time zone 'Asia/Kolkata')::date) desc,
           (st.signed_on is not null and st.pressed_at is not null and (st.agreed or st.answered_at < st.pressed_at)),
           (not exists (select 1 from public.guardians g where g.id = st.guardian_id and g.user_id = p_user)),
           st.answered_at desc, st.answer_id desc
  limit 1;
end;
$$;
revoke execute on function public.family_consent_own(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_own(uuid, uuid) is
  'The one answer a sign-in goes by for a child, of those that stand (family_consent_standing()): the newest of the answer given on it, the form its own parent signed, and the form by which the parent who answered on it replaced that answer; none when neither has been given, whatever another parent signed. Asks nothing of the caller, so for the consent functions only; 20261225080000.';

-- ─── §4 the office's side ────────────────────────────────────────────────────
-- The school of a child whose signed form the signed-in person records: the
-- admin, or staff who admit the child.
create or replace function public.consent_paper_school(p_student uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.school_id
  from public.students s
  where s.id = p_student and s.archived_at is null
    and (s.school_id in (select public.schools_i_admin())
         or s.id in (select public.children_in_scope('pupils.admit')));
$$;
revoke execute on function public.consent_paper_school(uuid) from public, anon, authenticated, service_role;
comment on function public.consent_paper_school(uuid) is
  'The school of a child, not archived, whose consent form signed on paper the signed-in person prints and records: the admin, or staff whose pupils.admit reach holds the child; null otherwise. For the consent functions only; 20261225080000.';

create or replace function public.consent_paper_form(p_student uuid)
returns table (school_name text, student_name text, people jsonb, contact jsonb)
language sql stable security definer set search_path = '' as $$
  select sc.name, s.full_name,
         (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.full_name, 'relation', sg.relation)
                                    order by sg.created_at, g.id), '[]'::jsonb)
          from public.student_guardians sg
          join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
          where sg.student_id = s.id and sg.school_id = s.school_id
            and public.family_consent_may_sign(s.id, g.id)),
         public.family_consent_contact(s.school_id)
  from public.students s
  join public.schools sc on sc.id = s.school_id
  where s.id = p_student and public.consent_paper_school(p_student) is not null;
$$;
revoke execute on function public.consent_paper_form(uuid) from public, anon, service_role;
grant execute on function public.consent_paper_form(uuid) to authenticated;
comment on function public.consent_paper_form(uuid) is
  'What the consent form printed for one child says beside the words in force (consent_words()): the school, the child, the parents on the record, one of whom signs, and whom families ask. For the admin and staff whose pupils.admit reach holds the child; 20261225080000.';

create or replace function public.record_consent_paper(
  p_student uuid, p_who uuid, p_agree boolean, p_adult boolean, p_signed_on date,
  p_version integer, p_language text, p_revision integer, p_file uuid
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_school uuid := public.consent_paper_school(p_student);
  v_first date;
  v_id uuid;
begin
  if v_me is null or v_school is null then
    raise exception 'only the office that admits this child, or the admin, records a signed form'
      using errcode = 'insufficient_privilege', hint = 'not_yours';
  end if;
  if p_agree is null then
    raise exception 'an answer is yes or no'
      using errcode = 'invalid_parameter_value', hint = 'answer';
  end if;
  select w.starts_on into v_first from public.family_consent_words w
  where w.version = p_version and w.language = p_language and w.revision = p_revision
    and w.starts_on <= (now() at time zone 'Asia/Kolkata')::date;
  if v_first is null then
    raise exception 'say which words were printed on the form'
      using errcode = 'invalid_parameter_value', hint = 'words';
  end if;
  -- Only words that were once in force can have changed: any other code is a slip in typing it.
  if p_version is distinct from public.family_consent_version() then
    raise exception 'the words have changed since this form was printed'
      using errcode = 'invalid_parameter_value', hint = 'words_changed';
  end if;
  if not public.family_consent_may_sign(p_student, p_who) then
    raise exception 'say which of the child''s parents signed'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;
  if p_agree and p_adult is not true then
    raise exception 'a parent who agrees says they are 18 or older'
      using errcode = 'invalid_parameter_value', hint = 'adult';
  end if;
  -- Nobody signed these words before their first day, or signs tomorrow.
  if p_signed_on is null or p_signed_on < v_first or p_signed_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'give the day written on the form'
      using errcode = 'invalid_parameter_value', hint = 'signed_on';
  end if;
  if not exists (
    select 1 from public.files f
    where f.id = p_file and f.school_id = v_school and f.uploaded_by = v_me and f.erasing_since is null
      and split_part(f.storage_path, '/', 2) = 'uploads'
      and f.content_type in ('image/jpeg', 'image/png', 'application/pdf') and f.size_bytes <= 10485760
  ) or public.documents_file_in_use(p_file) then
    raise exception 'the signed form is a photo or PDF of up to 10 MB that you uploaded'
      using errcode = 'invalid_parameter_value', hint = 'file';
  end if;
  insert into public.family_consent_papers
    (school_id, student_id, guardian_id, parent_name, relation, agreed, said_adult, signed_on,
     version, language, revision, file_id, recorded_by)
  select v_school, p_student, g.id, g.full_name, sg.relation, p_agree, coalesce(p_adult, false), p_signed_on,
         p_version, p_language, p_revision, p_file, v_me
  from public.guardians g
  join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id and sg.student_id = p_student
  where g.id = p_who and g.school_id = v_school
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.record_consent_paper(uuid, uuid, boolean, boolean, date, integer, text, integer, uuid) from public, anon, service_role;
grant execute on function public.record_consent_paper(uuid, uuid, boolean, boolean, date, integer, text, integer, uuid) to authenticated;
comment on function public.record_consent_paper(uuid, uuid, boolean, boolean, date, integer, text, integer, uuid) is
  'The office records a parent''s consent form signed on paper: the child, which parent on the record signed, yes or no, "I am 18 or older" (a yes needs it), the day written on it (never before those words'' first day, nor after today), the words printed on it, which must be of the version in force, and a photo or PDF of up to 10 MB they uploaded that nothing else holds. For the admin and staff whose pupils.admit reach holds the child. Returns the record; 20261225080000.';

create or replace function public.mark_consent_paper_mistake(p_paper uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  p public.family_consent_papers%rowtype;
begin
  select * into p from public.family_consent_papers x where x.id = p_paper;
  if v_me is null or p.id is null or not public.is_school_staff(p.school_id)
     or not (coalesce(p.recorded_by = v_me, false) or public.is_admin(p.school_id)) then
    raise exception 'only whoever recorded this form, or the admin, marks it a mistake'
      using errcode = 'insufficient_privilege', hint = 'not_yours';
  end if;
  update public.family_consent_papers x set mistake_marked_at = clock_timestamp(), mistake_marked_by = v_me
  where x.id = p.id and x.mistake_marked_at is null;
  if not found then
    raise exception 'this form is marked a mistake already'
      using errcode = 'invalid_parameter_value', hint = 'marked';
  end if;
end;
$$;
revoke execute on function public.mark_consent_paper_mistake(uuid) from public, anon, service_role;
grant execute on function public.mark_consent_paper_mistake(uuid) to authenticated;
comment on function public.mark_consent_paper_mistake(uuid) is
  'Marks a consent form signed on paper as recorded by mistake (another child''s form, say): whoever recorded it, while still staff, or the admin. The record and its photo are kept with who marked it and when; it never counts again, and what the parent answered before it stands again; 20261225080000.';

-- ─── §5 the readers ──────────────────────────────────────────────────────────
-- 20261225030000's, and the signed forms not marked a mistake. The photo's
-- place is given to staff only; a parent sees the line of a form signed by
-- someone their sign-in speaks for.
drop function public.child_consents(uuid);
create function public.child_consents(p_student uuid)
returns table (
  answer_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  answered_at timestamptz,
  version integer,
  language text,
  revision integer,
  stands boolean,
  signed_on date,
  recorded_by_name text,
  storage_path text,
  content_type text,
  can_mark_mistake boolean
)
language sql stable security definer set search_path = '' as $$
  with staff_reads as materialized (
    select exists (
      select 1 from public.students s
      where s.id = p_student
        and (s.school_id in (select public.schools_i_admin())
             or s.id in (select public.children_in_scope('pupils.family'))
             or s.id in (select public.children_in_scope('pupils.admit')))
    ) as ok
  ),
  parent_reads as materialized (
    select public.family_consent_school(p_student) is not null as ok
  ),
  standing as materialized (
    select st.answer_id from public.family_consent_standing(p_student) st
  ),
  lines as (
    select a.id, a.parent_name, a.relation, a.agreed, a.answered_at, a.version, a.language, a.revision,
           null::date as signed_on, null::text as recorded_by_name, null::text as storage_path, null::text as content_type,
           false as can_mark, (a.answered_at at time zone 'Asia/Kolkata')::date as day
    from public.family_consent_answers a
    cross join staff_reads
    cross join parent_reads
    where a.student_id = p_student
      and (staff_reads.ok or (a.user_id = (select auth.uid()) and parent_reads.ok))
    union all
    select p.id, p.parent_name, p.relation, p.agreed, p.recorded_at, p.version, p.language, p.revision,
           p.signed_on,
           case when staff_reads.ok then (
             select st.full_name from public.staff st
             where st.school_id = p.school_id and st.user_id = p.recorded_by
             order by st.created_at desc limit 1
           ) end,
           case when staff_reads.ok then f.storage_path end,
           case when staff_reads.ok then f.content_type end,
           public.is_school_staff(p.school_id)
             and (coalesce(p.recorded_by = (select auth.uid()), false) or public.is_admin(p.school_id)),
           p.signed_on
    from public.family_consent_papers p
    join public.files f on f.id = p.file_id
    cross join staff_reads
    cross join parent_reads
    where p.student_id = p_student and p.mistake_marked_at is null
      and (staff_reads.ok or (parent_reads.ok and public.family_consent_speaks_for(p_student, p.guardian_id, (select auth.uid()))))
  )
  select l.id, l.parent_name, l.relation, l.agreed, l.answered_at, l.version, l.language, l.revision,
         l.id in (select s.answer_id from standing s),
         l.signed_on, l.recorded_by_name, l.storage_path, l.content_type, l.can_mark
  from lines l
  order by l.day desc, l.answered_at desc, l.id desc;
$$;
revoke execute on function public.child_consents(uuid) from public, anon, service_role;
grant execute on function public.child_consents(uuid) to authenticated;
comment on function public.child_consents(uuid) is
  'One child''s consent answers, newest first: who answered, yes or no, when, which words, and whether it stands; for a form signed on paper (signed_on set) also the day written on it, who uploaded it, its photo and whether the caller may mark it a mistake. All of them to the admin and to staff whose pupils.family or pupils.admit reach holds the child; to his confirmed parent, their own answers and the forms of those their sign-in speaks for, without the photo; 20261225080000.';

drop function public.parent_consents();
create function public.parent_consents()
returns table (
  school_id uuid,
  school_name text,
  student_id uuid,
  student_name text,
  people jsonb,
  contact jsonb,
  needs_answer boolean,
  agreed boolean,
  answered_at timestamptz,
  answered_by_name text,
  answered_by_relation text,
  signed_on date
)
language sql stable security definer set search_path = '' as $$
  with force as (select public.family_consent_version() as version)
  select s.school_id, sc.name, s.id, s.full_name,
         -- Who may be answering: the child's parents this sign-in speaks for.
         (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.full_name, 'relation', sg.relation)
                                    order by (g.user_id is null), sg.created_at, g.id), '[]'::jsonb)
          from public.student_guardians sg
          join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
          where sg.student_id = s.id and sg.school_id = s.school_id
            and public.family_consent_speaks_for(s.id, g.id, (select auth.uid()))),
         public.family_consent_contact(s.school_id),
         -- Asked until they answer on Rahat, whatever was signed on paper.
         not exists (
           select 1 from public.family_consent_on_rahat(s.id) o
           where o.user_id = (select auth.uid()) and o.version = force.version
         ),
         mine.agreed, mine.answered_at, mine.parent_name, mine.relation, mine.signed_on
  from force
  join (
    select distinct sg.student_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
  ) linked on force.version is not null
  join public.students s on s.id = linked.student_id
  join public.schools sc on sc.id = s.school_id
  left join lateral (
    select own.* from public.family_consent_own(s.id, (select auth.uid())) own
  ) mine on true
  where public.family_consent_school(s.id) is not null
  order by sc.name, s.school_id, s.full_name, s.id;
$$;
revoke execute on function public.parent_consents() from public, anon, service_role;
grant execute on function public.parent_consents() to authenticated;
comment on function public.parent_consents() is
  'For the signed-in parent, each confirmed child their family still reads: whether they have still to answer the consent page in force on Rahat, the answer their sign-in goes by (family_consent_own(): given there, or on a signed form, with signed_on), the parents they may be answering as, and whom the school''s families ask. No row while no words are in force. A child whose family pages a "Don''t agree" closed is still here; 20261225080000.';

-- ─── §6 the photo is kept ────────────────────────────────────────────────────
-- 20261224210000's, and the photo of a consent form.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file)
      or exists (select 1 from public.forms_signed_on_paper fp where fp.file_id = p_file)
      or exists (select 1 from public.homework_files hf
                   join public.homework h on h.id = hf.homework_id and h.school_id = hf.school_id
                  where hf.file_id = p_file
                    and coalesce(least(hf.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days')
      or exists (select 1 from public.homework_handed_in_files hif
                   join public.homework h on h.id = hif.homework_id and h.school_id = hif.school_id
                  where hif.file_id = p_file
                    and coalesce(least(hif.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days')
      or exists (select 1 from public.notice_added_files af where af.file_id = p_file)
      or exists (select 1 from public.family_consent_papers cp where cp.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given or added to a notice, a presentation''s picture, a form signed on paper, a piece of homework or the work a family handed in for it (until 30 days after it was deleted) or a parent''s consent form refers to the file. Called only by the documents and consent functions.';

-- ─── §7 whom families ask, after the admin account is handed on ──────────────
-- 20261225030000's, and a choice made before the row was handed on is left out.
create or replace function public.family_consent_contact(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('name', st.full_name, 'phone', c.phone, 'email', c.email)
     from public.family_consent_contacts c
     join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
     where c.school_id = p_school and nullif(btrim(st.full_name), '') is not null
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
       -- The row was handed on since: the phone and email are the person's before.
       and (st.held_since is null or c.set_at >= st.held_since)),
    (select jsonb_build_object('name', st.full_name, 'phone', null, 'email', null)
     from public.staff st
     where st.school_id = p_school and st.role = 'admin' and nullif(btrim(st.full_name), '') is not null
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
     order by st.created_at, st.id
     limit 1)
  );
$$;
revoke execute on function public.family_consent_contact(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_contact(uuid) is
  'Whom a school''s families ask about their data: the member of staff the admin chose, with the phone or email given for families, while they work there and their account was not handed on since; otherwise the school''s admin, by name alone; null when the school has neither. For the consent functions only; 20261225030000, 20261225080000.';

reset lock_timeout;
