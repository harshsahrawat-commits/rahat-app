-- A progress card for the youngest Classes, in place of tests and marks
-- (audit F-162; Harsh, 22 December 2026).
--
-- WHY THIS EXISTS. Rahat keeps marks for every Class alike, but a school does
-- not test a child in Nursery, LKG or UKG: NCERT's Holistic Progress Card for
-- the foundational stage (ncert.nic.in/parakh/pdf/HPC_foundational.pdf, 2023)
-- rates each area of a young child's growth on three levels, and CBSE's
-- teacher guide calls the same three steps Beginner, Progressing and
-- Proficient. Harsh's answers on F-162: each school is asked at onboarding
-- (E4 c), and "Mrs Das (UKG-A) opens Aarav's progress card, marks a level in
-- each area, writes a remark, and the parents read it at the end of term. She
-- never sees a marks screen." (F5 a). The coordinator settled the rest with
-- him on 22 December 2026: the card is off for every school until onboarding
-- switches it on; it covers Nursery to UKG unless the school takes Classes 1
-- and 2 too; the Class teacher fills one level and a remark for each area
-- each term and shares the cards; and a Class that already has marks keeps
-- them readable.
--
-- Two readings of those words, told to the coordinator on 23 December 2026:
-- a card is finished, and goes to the family, once every area has a level
-- ("marks a level in each area"); a remark is the teacher's choice in each
-- area. And a term's card belongs to the Section the child sat in that term,
-- so a child who moves on before Share (to another Section, into the next
-- session on 1 April, or out of the school) does not leave it unshareable.
--
-- One choice the coordinator made on 23 December 2026, not Harsh's own
-- words, which the coordinator lists for him: once the school year is over,
-- last year's cards stay open the way last year's report cards do (#1649).
-- Whoever was a Section's Class teacher on that year's last day, if still at
-- the school, or the admin, still finishes, reads and shares that year's
-- cards; only the year just before stays open; the Class teacher gets none
-- of last year's other records back; and someone who has left the school
-- gets nothing. So a school whose posts all end on 31 March does not leave
-- the last term's cards stuck, unread by the families.
--
-- WHAT IT DOES.
--   §1 The module "Progress card" in Rahat's library, which only the Rahat
--      team switches on for a school (school_modules, 20261128200000), and
--      the school's setting progress_card_up_to: the highest Class it covers,
--      0 for UKG (unset), 1 for Class 1, 2 for Class 2. progress_card_classes()
--      gives a school's covered Classes, to its staff, and progress_card_groups()
--      the teaching groups in them.
--   §2 progress_cards: one card a child a term, its areas as
--      {"physical": {"level": "progressing", "remark": "..."}, ...} over the
--      six areas of NCERT's foundational stage (physical, socio_emotional,
--      cognitive, language, aesthetic, learning_habits) and the three levels
--      beginner, progressing and proficient; a remark is optional.
--   §3 The guard: a shared card is kept as it was and never deleted, as a
--      shared remark is; a card stays one child's, for one term.
--   §4 progress_card_children(): a Section's children for a term, those
--      placed in it on a day of the term up to today.
--      progress_card_sections(): the Sections whose cards a person keeps,
--      those she is Class teacher of today while their year lasts, and last
--      year's as above, once that year has ended (progress_card_last_year()).
--      write_progress_card() for whoever keeps a Section the child sat in
--      during the term, in a covered Class, for a term that has begun, from
--      a page that read the card as it now stands (progress_card_stale
--      otherwise); share_progress_cards() for whoever keeps the Section, a
--      term at a time, every finished card of its children for the term
--      (progress_card_finished(): a level in all six areas).
--   §5 Reading: the child's Class teacher reads her children's cards, open
--      or shared, and whoever keeps a Section the cards of its children for
--      each term (progress_cards_of_my_sections()); once shared, whoever sees
--      the child's published marks (marks.see_published) reads it, the
--      principal and the admin included. The admin sees no card of the
--      present year before it is shared and writes none, as with marks and
--      remarks (audit F-028, F-073); last year's cards are the one exception
--      (above). parent_child_progress_cards() for a confirmed parent, shared
--      cards only.
--   §6 No new test in a covered Class: Mrs Das never sees a marks screen.
--      Tests already kept there, and their marks, stay as they are and stay
--      readable.
--
-- HINTS raised here: progress_card_not_class_teacher, progress_card_off,
-- progress_card_term, progress_card_areas, progress_card_shared,
-- progress_card_stale, progress_card_fixed, test_progress_card.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new table and new functions that app
-- never reads; one row in rahat_modules, which it never reads; one more
-- setting, which it ignores (settingsFromRows skips a key it does not know);
-- and one more check on a new test, which refuses nothing while no school has
-- the module on (production holds no school).
--
-- REVERSE: supabase/reverse/20261224080000_progress_card_for_the_youngest_classes.sql.

set lock_timeout = '10s';

-- ─── §1 the module and the Classes it covers ────────────────────────────────

insert into public.rahat_modules (key, name, what_it_does) values (
  'progress_card', 'Progress card',
  'A progress card in place of tests and marks for the youngest Classes, Nursery to UKG or up to Class 2: each term the Class teacher marks each child Beginner (Stream), Progressing (Mountain) or Proficient (Sky) in six areas of growth, with a remark, and shares the cards with the families.'
);

-- As 20261224040000 left it, with progress_card_up_to.
create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'private_visits_from_age' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 10 and 18 and value::numeric = trunc(value::numeric)
      end
    when 'bus_handover_class' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 12 and value::numeric = trunc(value::numeric)
      end
    when 'bus_phone' then jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{10,15}$'
    when 'progress_card_up_to' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 2 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, and by 20261224080000 with progress_card_up_to.';

-- The Classes a school keeps progress cards for today: none while the module
-- is off; with it on, every Class at or below the school's progress_card_up_to
-- on the usual list (UKG when unset). A Class with no place on the usual list
-- is never covered. It answers only the school's own staff; to anyone else
-- every school has none.
create or replace function public.progress_card_classes(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select cl.id
    from public.class_levels cl
   where cl.school_id = s
     and cl.standard_level is not null
     and cl.standard_level <= coalesce(
       -- Through numeric: a whole number stored as 1.0 passes
       -- school_setting_is_valid() but is no integer literal (#1358).
       (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
         where ss.school_id = s and ss.key = 'progress_card_up_to'),
       0)
     and exists (
       select 1 from public.school_modules m
        where m.school_id = s and m.module_key = 'progress_card' and m.switched_off_at is null
     )
     and public.is_school_staff(s);
$$;
revoke execute on function public.progress_card_classes(uuid) from public, anon;
grant execute on function public.progress_card_classes(uuid) to authenticated;
comment on function public.progress_card_classes(uuid) is
  'The Classes of a school that keep a progress card in place of tests (audit F-162): none unless the Rahat team has switched the progress_card module on for it; then every Class up to the school''s progress_card_up_to on the usual list (Nursery -2 to UKG 0 when unset). Answers the school''s own staff only.';

-- The teaching groups a school keeps on progress cards: every group with a
-- Section in a covered Class. No new test is added for one (§6), and the side
-- menu leaves Marks out for a teacher whose groups are all such groups with
-- no test kept (app/[school]/menu-reach.ts), so both ask this one question.
create or replace function public.progress_card_groups(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct gs.teaching_group_id
    from public.teaching_group_sections gs
    join public.sections sec on sec.id = gs.section_id and sec.school_id = gs.school_id
   where gs.school_id = s
     and sec.class_level_id in (select public.progress_card_classes(s));
$$;
revoke execute on function public.progress_card_groups(uuid) from public, anon;
grant execute on function public.progress_card_groups(uuid) to authenticated;
comment on function public.progress_card_groups(uuid) is
  'The teaching groups of a school that keep progress cards (audit F-162): every group with a Section in a Class progress_card_classes() names. No new test may be added for one, and the side menu leaves Marks out for a teacher whose groups are all such groups with no test. Answers the school''s own staff only, as progress_card_classes() does.';

-- ─── §2 progress_cards: one card a child a term ─────────────────────────────

-- Whether a card's areas are well formed: only the six areas, each with one
-- of the three levels and, if any, a remark of 1 to 1000 characters with no
-- spaces at either end. An area not yet marked is simply absent. Each step
-- is a case, so nothing reads a value as an object before it is one.
create or replace function public.progress_card_areas_ok(a jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when a is null or jsonb_typeof(a) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(a) e
       where case
         when e.key not in ('physical', 'socio_emotional', 'cognitive', 'language', 'aesthetic', 'learning_habits') then true
         when jsonb_typeof(e.value) <> 'object' then true
         when (e.value - 'level' - 'remark') <> '{}'::jsonb then true
         when not coalesce(e.value -> 'level' in ('"beginner"'::jsonb, '"progressing"'::jsonb, '"proficient"'::jsonb), false) then true
         when not (e.value ? 'remark') then false
         when jsonb_typeof(e.value -> 'remark') <> 'string' then true
         else not (char_length(e.value ->> 'remark') between 1 and 1000
                   and (e.value ->> 'remark') = btrim(e.value ->> 'remark'))
       end
    )
  end;
$$;
revoke execute on function public.progress_card_areas_ok(jsonb) from public, anon;
grant execute on function public.progress_card_areas_ok(jsonb) to authenticated;
comment on function public.progress_card_areas_ok(jsonb) is
  'Whether a progress card''s areas are well formed: keys among physical, socio_emotional, cognitive, language, aesthetic and learning_habits, each {"level": beginner | progressing | proficient, "remark": optional text of 1 to 1000 characters}.';

create table public.progress_cards (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  term_id uuid not null,
  -- The Section the child was placed in when the card was last written.
  section_id uuid not null,
  areas jsonb not null default '{}'::jsonb,
  -- Who wrote it last: their staff row, their sign-in, and their name as the
  -- family saw it on the day it was shared.
  writer_staff_id uuid,
  writer_user_id uuid references auth.users(id) on delete set null,
  writer_name text not null,
  written_at timestamptz not null default now(),
  changed_at timestamptz,
  -- Empty until the term's cards are shared; set once, by
  -- share_progress_cards(), and never again.
  shared_at timestamptz,
  shared_by uuid references auth.users(id) on delete set null,
  unique (id, school_id),
  unique (school_id, student_id, term_id),
  -- A child is never deleted once anything holds their records (#146), and
  -- a term or a Section a card names is kept too.
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (term_id, school_id)
    references public.session_terms (id, school_id) on delete restrict,
  foreign key (section_id, school_id)
    references public.sections (id, school_id) on delete restrict,
  foreign key (writer_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (writer_staff_id),
  constraint progress_cards_areas_check check (public.progress_card_areas_ok(areas)),
  constraint progress_cards_writer_name_check check (char_length(writer_name) between 1 and 200),
  constraint progress_cards_changed_check check (changed_at is null or changed_at >= written_at),
  constraint progress_cards_shared_check check (shared_at is null or shared_at >= written_at),
  constraint progress_cards_shared_by_check check (shared_at is not null or shared_by is null)
);
comment on table public.progress_cards is
  'One child''s progress card for one term (audit F-162): a level, and a remark if any, in each of six areas of growth, in a Class that keeps a progress card in place of tests (progress_card_classes()). Open, read and changed by the child''s Class teacher, and after the school year by last year''s Class teacher or the admin (progress_card_sections()), until the term''s cards are shared (share_progress_cards()); then kept as it was, never edited, withdrawn or deleted, and read by whoever sees the child''s published marks. Parents read it through parent_child_progress_cards(). Written only through the functions of migration 20261224080000.';
alter table public.progress_cards enable row level security;
create index progress_cards_student_idx on public.progress_cards (student_id, school_id);
create index progress_cards_term_idx on public.progress_cards (term_id, school_id);
create index progress_cards_section_idx on public.progress_cards (section_id, school_id);
create index progress_cards_writer_staff_idx on public.progress_cards (writer_staff_id, school_id);
create index progress_cards_writer_user_idx on public.progress_cards (writer_user_id);
create index progress_cards_shared_by_idx on public.progress_cards (shared_by);

-- ─── §3 the guard ───────────────────────────────────────────────────────────
-- A card stays one child's, for one term, written first when it was. An open
-- card changes its areas, its Section and its writer (a new Class teacher
-- carries on), and is shared once; a shared card changes for nobody and is
-- never deleted. A reference to a person may still be emptied, as a foreign
-- key does when the row it names is deleted.
create or replace function public.progress_cards_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.shared_at is not null then
      raise exception 'a shared progress card is kept as it was (card %)', old.id
        using errcode = 'check_violation', hint = 'progress_card_shared';
    end if;
    return old;
  end if;
  if new.id is distinct from old.id or new.school_id is distinct from old.school_id
     or new.student_id is distinct from old.student_id or new.term_id is distinct from old.term_id
     or new.written_at is distinct from old.written_at then
    raise exception 'a progress card is one child''s, for one term (card %)', old.id
      using errcode = 'check_violation', hint = 'progress_card_fixed';
  end if;
  if old.shared_at is not null and (
       (to_jsonb(new) - 'writer_staff_id' - 'writer_user_id' - 'shared_by')
         is distinct from (to_jsonb(old) - 'writer_staff_id' - 'writer_user_id' - 'shared_by')
       or (new.writer_staff_id is not null and new.writer_staff_id is distinct from old.writer_staff_id)
       or (new.writer_user_id is not null and new.writer_user_id is distinct from old.writer_user_id)
       or (new.shared_by is not null and new.shared_by is distinct from old.shared_by)
     ) then
    raise exception 'a shared progress card is kept as it was (card %)', old.id
      using errcode = 'check_violation', hint = 'progress_card_shared';
  end if;
  return new;
end;
$$;
revoke execute on function public.progress_cards_guard() from public, anon, authenticated, service_role;
create trigger progress_cards_guard before update or delete on public.progress_cards
  for each row execute function public.progress_cards_guard();

-- ─── §4 writing and sharing ─────────────────────────────────────────────────

-- A Section's children for a term: every child placed in it on some day of
-- the term up to today, for a term of the Section's session. A term's card
-- belongs to the Section the child sat in that term, so its Class teacher
-- still finishes and shares the card of a child who has moved on: to
-- another Section in the term, into the next session on 1 April, or out of
-- the school. A place entered in error (it ends the day before it began)
-- counts for no day. Answers the school's own staff only.
create or replace function public.progress_card_children(p_section uuid, p_term uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct e.student_id
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.session_terms t on t.id = p_term and t.school_id = sec.school_id and t.session_id = sec.session_id
   where e.section_id = p_section
     and e.status <> 'entered_in_error'
     and (e.valid_to is null or e.valid_to >= e.valid_from)
     and e.valid_from <= least(t.ends_on, (now() at time zone 'Asia/Kolkata')::date)
     and (e.valid_to is null or e.valid_to >= t.starts_on)
     and public.is_school_staff(sec.school_id);
$$;
revoke execute on function public.progress_card_children(uuid, uuid) from public, anon;
grant execute on function public.progress_card_children(uuid, uuid) to authenticated;
comment on function public.progress_card_children(uuid, uuid) is
  'A Section''s children for a term of its session (audit F-162): every child placed in it on some day of the term up to today, so a child who moved on still has that term''s card with the Section. The cards whoever keeps the Section writes, reads and shares for the term. Answers the school''s own staff only.';

-- Whether a card is finished: a level in every one of the six areas (Harsh:
-- "marks a level in each area"). Only a finished card is shared.
create or replace function public.progress_card_finished(a jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    public.progress_card_areas_ok(a)
    and a ?& array['physical', 'socio_emotional', 'cognitive', 'language', 'aesthetic', 'learning_habits'],
    false);
$$;
revoke execute on function public.progress_card_finished(jsonb) from public, anon;
grant execute on function public.progress_card_finished(jsonb) to authenticated;
comment on function public.progress_card_finished(jsonb) is
  'Whether a progress card is finished (audit F-162): well formed, with a level in each of the six areas. Only a finished card is shared with the family.';

-- The school year whose cards stay open after it, the same year #1649's
-- report_card_last_year() names for report cards: the one just before the
-- current session, or the current session itself once it has ended and
-- nobody has started the next. Only that year, and only once it has ended
-- and while it is not archived: a card of an earlier year is closed to
-- everyone, and so is the present year's while it lasts, even when the next
-- year has been made current early (#1798 review).
create or replace function public.progress_card_last_year(p_school uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select ses.id
    from public.schools sch
    join public.academic_sessions cur on cur.id = sch.current_session_id and cur.school_id = sch.id
    join lateral (
      select s.id, s.ends_on, s.archived_at
        from public.academic_sessions s
       where s.school_id = sch.id
         and case when cur.ends_on < (now() at time zone 'Asia/Kolkata')::date then s.id = cur.id
                  else s.ends_on < cur.starts_on end
       order by s.ends_on desc, s.id
       limit 1
    ) ses on true
   where sch.id = p_school
     and ses.archived_at is null
     and ses.ends_on < (now() at time zone 'Asia/Kolkata')::date;
$$;
revoke execute on function public.progress_card_last_year(uuid) from public, anon, authenticated, service_role;
comment on function public.progress_card_last_year(uuid) is
  'Internal: the school year whose progress cards stay open after it (audit F-162; the coordinator, 23 December 2026, as #1649 keeps last year''s report cards open): the one just before the current session, or the current session once it has ended; none while that year has not ended or once it is archived.';

-- The Sections whose cards the signed-in person keeps: she writes their
-- children's cards, shares them and reads them open. Each Section she is
-- Class teacher of today, while its school year lasts. And each Section of
-- last year (progress_card_last_year()) she was Class teacher of on that
-- year's last day, if she is still at the school, or every one of them for
-- the admin (the coordinator's choice, in the header). Nothing of an
-- earlier year, and nothing for someone who has left the school.
create or replace function public.progress_card_sections() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sec.id
    from public.my_responsibilities() r
    join public.sections sec on sec.id = r.section_id and sec.school_id = r.school_id
    join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
   where r.code = 'class_teacher'
     and ses.ends_on >= (now() at time zone 'Asia/Kolkata')::date
  union
  select sec.id
    from public.my_staffing() me
    join public.sections sec on sec.school_id = me.school_id
    join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
   where ses.id = public.progress_card_last_year(me.school_id)
     and (me.is_admin
          or exists (select 1 from public.responsibility_assignments ra
                      where ra.school_id = sec.school_id and ra.staff_id = me.staff_id
                        and ra.section_id = sec.id and ra.code = 'class_teacher'
                        and ra.valid_from <= ses.ends_on
                        and (ra.valid_to is null or ra.valid_to >= ses.ends_on)));
$$;
revoke execute on function public.progress_card_sections() from public, anon;
grant execute on function public.progress_card_sections() to authenticated;
comment on function public.progress_card_sections() is
  'The Sections whose progress cards the signed-in person keeps, writes, shares and reads open (audit F-162): each one she is Class teacher of today, while its school year lasts; and each of last year''s (progress_card_last_year()) she was Class teacher of on that year''s last day, still at the school, or all of them for the admin (the coordinator, 23 December 2026, as #1649 does for report cards).';

-- Whoever keeps a Section the child sat in during the term
-- (progress_card_sections()), in a Class that keeps a progress card, saves
-- the child's card for that term: the whole set of areas as it now stands,
-- replacing what was there. Of several such Sections, the latest place. The
-- term has begun and the card is not shared yet. And the page saving it
-- read it as it now stands: p_seen is the moment the card was last saved
-- when the page read it (written_at, or changed_at once it has changed), or
-- null for a card not written yet. Otherwise the save is refused, so a page
-- opened earlier never wipes what another Class teacher, or another tab,
-- saved since; and of two first saves at once, the second waits for the
-- first and is refused the same way. Returns the card and the moment it was
-- saved, which the page keeps for its next save.
create or replace function public.write_progress_card(p_student uuid, p_term uuid, p_areas jsonb, p_seen timestamptz)
returns table (card_id uuid, saved_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_section uuid;
  v_staff public.staff%rowtype;
  v_id uuid;
  v_shared timestamptz;
  v_saved timestamptz;
begin
  select stu.school_id into v_school from public.students stu where stu.id = p_student;
  if v_school is null or public.my_staff_id(v_school) is null then
    raise exception 'only the child''s Class teacher writes their progress card'
      using errcode = 'insufficient_privilege', hint = 'progress_card_not_class_teacher';
  end if;
  if not exists (
    select 1 from public.session_terms t
     where t.id = p_term and t.school_id = v_school and t.starts_on <= v_today
  ) then
    raise exception 'a progress card is for a term of the child''s session that has begun'
      using errcode = 'check_violation', hint = 'progress_card_term';
  end if;
  -- A Section the person keeps, in a Class that keeps a card, that the child
  -- sat in during the term: the latest place first.
  select e.section_id into v_section
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
   where e.school_id = v_school and e.student_id = p_student
     and e.status <> 'entered_in_error'
     and e.section_id in (select public.progress_card_sections())
     and sec.class_level_id in (select public.progress_card_classes(v_school))
     and e.student_id in (select public.progress_card_children(e.section_id, p_term))
   order by e.valid_from desc
   limit 1;
  if v_section is null then
    -- Why not, in plain words: each Section of hers he sat in that term is
    -- in a Class that keeps no card; he is her child today but the term is
    -- not one of his Section's; or he is not hers.
    if exists (
      select 1 from public.enrollments e
       where e.school_id = v_school and e.student_id = p_student
         and e.section_id in (select public.progress_card_sections())
         and e.student_id in (select public.progress_card_children(e.section_id, p_term))
    ) then
      raise exception 'this child''s Class keeps no progress card'
        using errcode = 'check_violation', hint = 'progress_card_off';
    end if;
    if p_student in (select public.children_i_class_teach()) then
      raise exception 'a progress card is for a term of the child''s session that has begun'
        using errcode = 'check_violation', hint = 'progress_card_term';
    end if;
    raise exception 'only the child''s Class teacher writes their progress card'
      using errcode = 'insufficient_privilege', hint = 'progress_card_not_class_teacher';
  end if;
  if p_areas is null or not public.progress_card_areas_ok(p_areas) then
    raise exception 'each area takes one of the three levels and, if any, a remark of up to 1000 characters'
      using errcode = 'check_violation', hint = 'progress_card_areas';
  end if;
  select * into v_staff from public.staff st where st.id = public.my_staff_id(v_school) and st.school_id = v_school;
  select c.id, c.shared_at, coalesce(c.changed_at, c.written_at) into v_id, v_shared, v_saved
    from public.progress_cards c
   where c.school_id = v_school and c.student_id = p_student and c.term_id = p_term
   for update;
  if v_shared is not null then
    raise exception 'a shared progress card is kept as it was'
      using errcode = 'check_violation', hint = 'progress_card_shared';
  end if;
  if v_saved is distinct from p_seen then
    raise exception 'this progress card was saved again after the page read it'
      using errcode = 'check_violation', hint = 'progress_card_stale';
  end if;
  if v_id is null then
    insert into public.progress_cards
      (school_id, student_id, term_id, section_id, areas, writer_staff_id, writer_user_id, writer_name)
    values
      (v_school, p_student, p_term, v_section, p_areas, v_staff.id, (select auth.uid()), v_staff.full_name)
    on conflict (school_id, student_id, term_id) do nothing
    returning id, written_at into v_id, v_saved;
    -- Another first save got there while this one waited for it.
    if v_id is null then
      raise exception 'this progress card was saved again after the page read it'
        using errcode = 'check_violation', hint = 'progress_card_stale';
    end if;
  else
    -- The time of the save itself, not of its transaction, so two saves
    -- never share a moment.
    update public.progress_cards c
       set areas = p_areas,
           section_id = v_section,
           writer_staff_id = v_staff.id,
           writer_user_id = (select auth.uid()),
           writer_name = v_staff.full_name,
           changed_at = clock_timestamp()
     where c.id = v_id
    returning c.changed_at into v_saved;
  end if;
  card_id := v_id;
  saved_at := v_saved;
  return next;
end;
$$;
revoke execute on function public.write_progress_card(uuid, uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.write_progress_card(uuid, uuid, jsonb, timestamptz) to authenticated;
comment on function public.write_progress_card(uuid, uuid, jsonb, timestamptz) is
  'Whoever keeps a Section the child sat in during the term (progress_card_sections()) saves the child''s progress card for that term (audit F-162): the whole set of areas as it now stands, from a page that read the card as it now stands (p_seen: written_at, or changed_at once changed; null for no card). Refuses a child who is not theirs for the term (progress_card_not_class_teacher), a term not begun or not one of a Section the child sat in (progress_card_term), a Class that keeps no card (progress_card_off), areas out of shape (progress_card_areas), a card already shared (progress_card_shared) and a card saved since the page read it (progress_card_stale). Returns the card and the moment it was saved.';

-- Whoever keeps a Section (progress_card_sections()) shares the term's
-- finished cards of its children for the term (progress_card_children()),
-- a level in every area; they are then kept as they were and the families
-- read them, each with its writer's name as it is that day. A card not
-- finished stays open. Records progress_cards.shared in the ledger. Returns
-- how many were shared.
create or replace function public.share_progress_cards(p_section uuid, p_term uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_count integer;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.progress_card_sections() as m(section_id) where m.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section shares its progress cards'
      using errcode = 'insufficient_privilege', hint = 'progress_card_not_class_teacher';
  end if;
  if not exists (
    select 1 from public.sections sec
     where sec.id = p_section and sec.class_level_id in (select public.progress_card_classes(v_school))
  ) then
    raise exception 'this Class keeps no progress card'
      using errcode = 'check_violation', hint = 'progress_card_off';
  end if;
  if not exists (
    select 1 from public.session_terms t
      join public.sections sec on sec.session_id = t.session_id and sec.school_id = t.school_id
     where t.id = p_term and t.school_id = v_school and sec.id = p_section and t.starts_on <= v_today
  ) then
    raise exception 'a progress card is for a term of the Section''s session that has begun'
      using errcode = 'check_violation', hint = 'progress_card_term';
  end if;
  with shared as (
    update public.progress_cards c
       set shared_at = now(),
           shared_by = (select auth.uid()),
           writer_name = coalesce((select st.full_name from public.staff st
                                    where st.id = c.writer_staff_id and st.school_id = c.school_id),
                                  c.writer_name)
     where c.school_id = v_school
       and c.term_id = p_term
       and c.shared_at is null
       and public.progress_card_finished(c.areas)
       and c.student_id in (select public.progress_card_children(p_section, p_term))
    returning c.id
  )
  select count(*) into v_count from shared;
  if v_count > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, public.my_staff_id(v_school), 'section', p_section, 'progress_cards.shared',
            jsonb_build_object('term_id', p_term, 'count', v_count));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.share_progress_cards(uuid, uuid) from public, anon;
grant execute on function public.share_progress_cards(uuid, uuid) to authenticated;
comment on function public.share_progress_cards(uuid, uuid) is
  'Whoever keeps a Section (progress_card_sections(): its Class teacher; for last year''s, its Class teacher on that year''s last day or the admin) shares a term''s finished progress cards, a level in every area, of the children placed in it during the term (audit F-162); they are then kept as they were and the families read them. Records progress_cards.shared in the ledger. Returns how many were shared.';

-- ─── §5 reading ─────────────────────────────────────────────────────────────

-- Staff: the child's Class teacher reads her children's cards, open or
-- shared, and whoever keeps a Section (progress_card_sections()) reads the
-- cards of its children for each term, a child who has moved on included,
-- so she sees what she shares; a shared card is read by whoever the
-- published-marks rule reaches the child for, the principal and the
-- school's admin included. Nobody writes the table directly.
create or replace function public.progress_cards_of_my_sections() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id
    from public.progress_card_sections() as m(section_id)
    join public.sections sec on sec.id = m.section_id
    join public.session_terms t on t.session_id = sec.session_id and t.school_id = sec.school_id
    -- From the children, not from every card of the term: the admin keeps
    -- every Section of last year, and a card-by-card test took seconds.
    cross join lateral public.progress_card_children(sec.id, t.id) as k(student_id)
    join public.progress_cards c on c.term_id = t.id and c.school_id = sec.school_id and c.student_id = k.student_id;
$$;
revoke execute on function public.progress_cards_of_my_sections() from public, anon;
grant execute on function public.progress_cards_of_my_sections() to authenticated;
comment on function public.progress_cards_of_my_sections() is
  'The progress cards a person reads for the Sections she keeps (progress_card_sections(), audit F-162): each card of a child placed in such a Section during the card''s term, a child who has moved on since included.';

revoke all on public.progress_cards from anon, authenticated, service_role;
grant select on public.progress_cards to authenticated;

create policy progress_cards_read on public.progress_cards for select to authenticated
  using (
    student_id in (select public.children_i_class_teach())
    or id in (select public.progress_cards_of_my_sections())
    or (shared_at is not null and student_id in (select public.children_in_scope('marks.see_published')))
  );

-- A confirmed parent: the cards shared about their child, the latest term
-- first, each with its writer's name as it was when shared.
create or replace function public.parent_child_progress_cards(stu uuid)
returns table (
  card_id uuid,
  term text,
  term_starts_on date,
  areas jsonb,
  written_by text,
  shared_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id, t.name, t.starts_on, c.areas, c.writer_name, c.shared_at
  from public.progress_cards c
  join public.session_terms t on t.id = c.term_id and t.school_id = c.school_id
  where c.student_id = stu
    and c.shared_at is not null
    and public.is_guardian_of(c.school_id, stu)
  order by t.starts_on desc, c.id;
$$;
revoke execute on function public.parent_child_progress_cards(uuid) from public, anon;
grant execute on function public.parent_child_progress_cards(uuid) to authenticated;
comment on function public.parent_child_progress_cards(uuid) is
  'A confirmed parent''s view of the progress cards shared about one child (audit F-162): never an open one; the latest term first, with the writer''s name as it was when shared.';

-- ─── §6 no new test in a Class that keeps a progress card ───────────────────

create or replace function public.assessments_progress_card_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and new.teaching_group_id in (select public.progress_card_groups(new.school_id)) then
    raise exception 'this Class keeps a progress card in place of tests'
      using errcode = 'check_violation', hint = 'test_progress_card';
  end if;
  return new;
end;
$$;
revoke execute on function public.assessments_progress_card_guard() from public, anon, authenticated, service_role;
comment on function public.assessments_progress_card_guard() is
  'Refuses a new test, added by anyone signed in, for a teaching group in a Class that keeps a progress card (progress_card_classes(), audit F-162; hint test_progress_card). Tests already kept there are untouched. Fired only by its trigger.';
create trigger assessments_progress_card before insert on public.assessments
  for each row execute function public.assessments_progress_card_guard();
