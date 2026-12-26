-- Reverse of 20261225080000_a_parents_consent_signed_on_paper.sql: drops
-- the consent forms signed on paper with their functions, and puts
-- family_consent_speaks_for(), family_consent_kept(), answer_consent(),
-- family_consent_standing(), child_consents(), parent_consents() and
-- family_consent_contact() as 20261225030000 made them,
-- family_word_counts() as 20261222185000 made it and
-- documents_file_in_use() as 20261224210000 left it. Families then read a
-- new admin's name beside the phone and email of the admin before (#1960).
-- The forms are proof of consent: once a real one has been recorded, keep a
-- copy of the table before running this. Their photos stay as uploads
-- nothing refers to, which the clock erases 30 days after they arrived.
-- Whose sign-in each answer was given on (sign_in_of) goes too.

set lock_timeout = '10s';

drop function public.mark_consent_paper_mistake(uuid);
drop function public.record_consent_paper(uuid, uuid, boolean, boolean, date, integer, text, integer, uuid);
drop function public.consent_paper_form(uuid);
drop function public.consent_paper_school(uuid);
drop function public.parent_consents();
drop function public.child_consents(uuid);
drop function public.family_consent_own(uuid, uuid);
drop function public.family_consent_standing(uuid);
drop function public.family_consent_on_rahat(uuid);
drop function public.family_consent_may_sign(uuid, uuid);

alter table public.family_consent_answers drop column sign_in_of;

-- As 20261222185000 made it.
create or replace function public.family_word_counts(p_student uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and g.user_id = p_user
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;

-- As 20261225030000 made them.
create or replace function public.family_consent_speaks_for(p_student uuid, p_guardian uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = p_student and sg.guardian_id = p_guardian
      and (g.user_id is null or g.user_id = p_user)
  );
$$;

create or replace function public.family_consent_kept() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'family_consent_answers' then
    if (to_jsonb(new) - array['user_id', 'guardian_id']) = (to_jsonb(old) - array['user_id', 'guardian_id'])
       and (new.user_id is null or new.user_id is not distinct from old.user_id)
       and (new.guardian_id is null or new.guardian_id is not distinct from old.guardian_id) then
      return new;
    end if;
  end if;
  raise exception 'the words of the consent page and the parents'' answers are kept as they were written'
    using errcode = 'insufficient_privilege', hint = 'consent_kept';
end;
$$;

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
  perform 1
  from public.students s
  join public.student_guardians sg on sg.student_id = s.id and sg.school_id = s.school_id and sg.guardian_id = p_who
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where s.id = any (v_students)
  order by s.id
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

  -- The same answer to the same words writes no second line while it stands.
  v_at := clock_timestamp();
  insert into public.family_consent_answers
    (school_id, student_id, guardian_id, parent_name, relation, user_id, agreed, said_adult,
     version, language, revision, shown, answered_at)
  select s.school_id, s.id, g.id, g.full_name, sg.relation, v_me, p_agree, coalesce(p_adult, false),
         p_version, p_language, p_revision, p_shown -> s.id::text, v_at
  from public.students s
  join public.guardians g on g.id = p_who and g.school_id = s.school_id
  join public.student_guardians sg on sg.student_id = s.id and sg.guardian_id = g.id and sg.school_id = s.school_id
  where s.id = any (v_students)
    and not exists (
      select 1
      from public.family_consent_standing(s.id) st
      join public.family_consent_answers a on a.id = st.answer_id
      where st.user_id = v_me and a.agreed = p_agree and a.guardian_id = p_who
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
  'A parent''s yes or no on keeping their children''s record in Rahat, for the children of one school on the page: naming which parent is answering, that they are 18 or older (a yes needs it), the version, language and revision they read, which must be the version in force, and the names the page showed, which must be today''s. A changed mind is answered the same way, either way. Only the children''s confirmed parent; all or none; returns when the answer was given; 20261225030000.';

create or replace function public.family_consent_standing(p_student uuid)
returns table (
  answer_id uuid,
  user_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  version integer,
  answered_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.user_id, a.parent_name, a.relation, a.agreed, a.version, a.answered_at
  from public.family_consent_answers a
  where a.student_id = p_student
    and not exists (
      select 1
      from public.family_consent_answers later
      where later.student_id = a.student_id
        and (later.user_id = a.user_id or later.guardian_id = a.guardian_id)
        and (later.answered_at, later.id) > (a.answered_at, a.id)
    )
    and public.family_word_counts(p_student, a.user_id)
    and public.family_consent_speaks_for(p_student, a.guardian_id, a.user_id);
$$;
revoke execute on function public.family_consent_standing(uuid) from public, anon, authenticated, service_role;
comment on function public.family_consent_standing(uuid) is
  'The answers that stand for a child, at most one for each sign-in still their confirmed parent: neither that sign-in nor the parent who gave it has a later one, and it still speaks for that parent. A replaced answer never comes back. Asks nothing of the caller, so for the consent functions only; 20261225030000.';

create or replace function public.parent_consents()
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
  answered_by_relation text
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
         mine.version is distinct from force.version,
         mine.agreed, mine.answered_at, mine.parent_name, mine.relation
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
    select st.* from public.family_consent_standing(s.id) st where st.user_id = (select auth.uid())
  ) mine on true
  where public.family_consent_school(s.id) is not null
  order by sc.name, s.school_id, s.full_name, s.id;
$$;
revoke execute on function public.parent_consents() from public, anon, service_role;
grant execute on function public.parent_consents() to authenticated;
comment on function public.parent_consents() is
  'For the signed-in parent, each confirmed child their family still reads: whether they have still to answer the consent page in force, their answer that stands, the parents they may be answering as, and whom the school''s families ask. No row while no words are in force. A child whose family pages a "Don''t agree" closed is still here; 20261225030000.';

create or replace function public.child_consents(p_student uuid)
returns table (
  answer_id uuid,
  parent_name text,
  relation text,
  agreed boolean,
  answered_at timestamptz,
  version integer,
  language text,
  revision integer,
  stands boolean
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
  )
  select a.id, a.parent_name, a.relation, a.agreed, a.answered_at, a.version, a.language, a.revision,
         a.id in (select st.answer_id from public.family_consent_standing(p_student) st)
  from public.family_consent_answers a
  cross join staff_reads
  where a.student_id = p_student
    and (staff_reads.ok
         or (a.user_id = (select auth.uid()) and public.family_consent_school(p_student) is not null))
  order by a.answered_at desc, a.id desc;
$$;
revoke execute on function public.child_consents(uuid) from public, anon, service_role;
grant execute on function public.child_consents(uuid) to authenticated;
comment on function public.child_consents(uuid) is
  'One child''s consent answers, newest first: who answered, yes or no, when, which words, and whether it stands. All of them to the admin and to staff whose pupils.family or pupils.admit reach holds the child; to his confirmed parent, their own; 20261225030000.';

-- As 20261225030000 made it.
create or replace function public.family_consent_contact(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('name', st.full_name, 'phone', c.phone, 'email', c.email)
     from public.family_consent_contacts c
     join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
     where c.school_id = p_school and nullif(btrim(st.full_name), '') is not null
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)),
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
  'Whom a school''s families ask about their data: the member of staff the admin chose, with the phone or email given for families, while they work there; otherwise the school''s admin, by name alone; null when the school has neither. For the consent functions only; 20261225030000.';

-- As 20261224210000 left it.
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
      or exists (select 1 from public.notice_added_files af where af.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given or added to a notice, a presentation''s picture, a form signed on paper or a piece of homework or the work a family handed in for it (until 30 days after it was deleted) refers to the file. Called only by the documents functions.';

drop table public.family_consent_papers;
drop function public.family_consent_papers_kept();

reset lock_timeout;
