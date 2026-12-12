-- Each member of staff reads only the school's rulebook lines that are for
-- them (audit F-045; Harsh's answer a, 8 December 2026).
--
-- Until now every member of staff read every line in use of
-- school_rulebook (20261128140000). Now each line says who it is for:
-- everyone on staff (both columns empty, which is every line applied so far,
-- so nothing changes for them), one kind of staff account of the school
-- (for_kind: teachers, the office), or whoever holds one responsibility today
-- (for_code: a responsibility code, such as leave_approver). The Rahat team
-- marks it on the finding while writing the week-two plan (case_findings,
-- through case_change() as before), the heads see it in the plan, applying
-- carries it to the line, and the admin may correct it later, stamped like a
-- correction of the words. Mr Dev (teacher; Maths, Class 6) reads "Apply for
-- leave two days ahead", a line for everyone, but not "The office collects
-- fees in the first week", a line for the office; Mrs Das (office) reads it,
-- and Mrs Rao (admin) reads every line, the ones taken out included.
--
--   §1 who a line is for, on the finding and on the line
--   §2 the stamps: a change of who it is for is a correction
--   §3 who reads a line
--   §4 what the Rahat team chooses from: the school's kinds and responsibilities
--
-- Its reverse is supabase/reverse/20261209180000_each_person_reads_the_school_rules_for_them.sql.

-- ─── §1 who a line is for ───────────────────────────────────────────────────

alter table public.case_findings
  add column for_kind uuid,
  add column for_code text,
  add constraint case_findings_for_kind_fkey foreign key (for_kind, school_id) references public.staff_kinds (id, school_id),
  add constraint case_findings_for_check check (
    num_nonnulls(for_kind, for_code) <= 1
    and (for_code is null or for_code ~ '^[a-z][a-z0-9_]{0,39}$')
  );
create index case_findings_for_kind_idx on public.case_findings (for_kind) where for_kind is not null;
comment on column public.case_findings.for_kind is
  'Who the line made from this finding is for, when it is one kind of staff account of the school (teachers, the office); empty with for_code empty means everyone on staff. Marked by the Rahat team while writing the week-two plan (audit F-045).';
comment on column public.case_findings.for_code is
  'Who the line made from this finding is for, when it is whoever holds one responsibility today (a responsibility code, such as leave_approver).';

alter table public.school_rulebook
  add column for_kind uuid,
  add column for_code text,
  add constraint school_rulebook_for_kind_fkey foreign key (for_kind, school_id) references public.staff_kinds (id, school_id),
  add constraint school_rulebook_for_check check (
    num_nonnulls(for_kind, for_code) <= 1
    and (for_code is null or for_code ~ '^[a-z][a-z0-9_]{0,39}$')
  );
create index school_rulebook_for_kind_idx on public.school_rulebook (for_kind) where for_kind is not null;
comment on column public.school_rulebook.for_kind is
  'The kind of staff account the line is for (teachers, the office); empty with for_code empty means everyone on staff. Carried from the plan by applying; the admin may correct it (audit F-045).';
comment on column public.school_rulebook.for_code is
  'The responsibility whose holders today the line is for (a code, such as leave_approver); the admin may correct it.';
grant update (for_kind, for_code) on public.school_rulebook to authenticated;

-- ─── §2 the stamps ──────────────────────────────────────────────────────────
-- As 20261128140000 made it, but a change of who the line is for is a
-- correction like a change of its words: stamped with who and when.

create or replace function public.school_rulebook_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    new.applied_words := new.words;
    new.changed_at := null;
    new.changed_by := null;
    if new.removed_at is null then
      new.removed_by := null;
    end if;
    return new;
  end if;
  if new.id is distinct from old.id or new.school_id is distinct from old.school_id
     or new.place is distinct from old.place or new.applied_words is distinct from old.applied_words
     or new.added_at is distinct from old.added_at then
    raise exception 'a line of the rulebook keeps what it is and where it belongs; only its words and who it is for change'
      using errcode = 'check_violation', hint = 'school_rulebook_fixed';
  end if;
  if new.words is distinct from old.words
     or new.for_kind is distinct from old.for_kind or new.for_code is distinct from old.for_code then
    new.changed_at := now();
    new.changed_by := coalesce(v_me, new.changed_by);
  elsif v_me is not null then
    new.changed_at := old.changed_at;
    new.changed_by := old.changed_by;
  end if;
  if new.removed_at is distinct from old.removed_at then
    -- Taken out now, by whoever is signed in: never on a day of their choosing.
    if v_me is not null and new.removed_at is not null then
      new.removed_at := now();
    end if;
    new.removed_by := case when new.removed_at is null then null else coalesce(v_me, new.removed_by) end;
  elsif v_me is not null then
    new.removed_by := old.removed_by;
  end if;
  return new;
end;
$$;
revoke execute on function public.school_rulebook_guard() from public, anon, authenticated, service_role;
comment on function public.school_rulebook_guard() is
  'The stamps on the school''s rulebook: a line is born uncorrected with its words as applied kept; a correction of the words or of who the line is for, and taking a line out or back in, are stamped with who and when; a line''s place and its words as applied never change (hint school_rulebook_fixed). Fired only by its trigger.';

-- ─── §3 who reads a line ────────────────────────────────────────────────────

-- Whether a line for a kind of staff account or a responsibility is for the
-- person signed in at that school today: everyone's when both are empty;
-- their own kind's; or a responsibility they hold today. Two jobs fall to
-- the principal for anyone no holder reaches (everyone, when nobody is
-- given them, as a school starts; a Leave approver's own leave when no
-- other holder reaches her):
-- answering leave (leave_approvers(), 20261117060000) and arranging
-- substitutions (sections_i_arrange(), 20261115060000). A line for those
-- jobs is for whoever does the job at that school today, as those functions
-- decide it, so with no
-- Leave approver given Mr Verma (principal), who answers everyone's leave,
-- reads "A leave request is answered within a day." (review of #1352).
create function public.rulebook_line_is_mine(p_school uuid, p_kind uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_kind is null and p_code is null then true
    when p_kind is not null then exists (
      select 1 from public.staff st
      where st.id = public.my_staff_id(p_school) and st.school_id = p_school and st.kind_id = p_kind)
    else exists (
      select 1 from public.my_responsibilities() r
      where r.school_id = p_school and r.code = p_code)
    or (p_code = 'leave_approver' and exists (
      select 1 from public.staff_i_approve_leave() a(staff_id)
      join public.staff st on st.id = a.staff_id
      where st.school_id = p_school))
    or (p_code = 'arrangement_in_charge' and exists (
      select 1 from public.sections_i_arrange() a(section_id)
      join public.sections sec on sec.id = a.section_id
      where sec.school_id = p_school))
  end;
$$;
revoke execute on function public.rulebook_line_is_mine(uuid, uuid, text) from public, anon;
grant execute on function public.rulebook_line_is_mine(uuid, uuid, text) to authenticated;
comment on function public.rulebook_line_is_mine(uuid, uuid, text) is
  'Whether a rulebook line for everyone (both empty), for a kind of staff account, or for the holders of a responsibility is for the person signed in at that school today (audit F-045); a line for Leave approver or Substitution in Charge is also for whoever does that job at that school today as leave_approvers() and sections_i_arrange() decide it: the principal for anyone no holder reaches, a Leave approver''s own leave included. Used by the rulebook''s read policy.';

drop policy school_rulebook_read on public.school_rulebook;
create policy school_rulebook_read on public.school_rulebook
  for select to authenticated
  using (
    public.is_admin(school_id)
    or (removed_at is null and public.is_school_staff(school_id)
        and public.rulebook_line_is_mine(school_id, for_kind, for_code))
  );

comment on table public.school_rulebook is
  'The school''s rulebook (docs/adapting-plan.md, section 6): the reasons and the informal who-does-what the heads accepted in the week-two plan, one line a row, with no names of who said what, each for everyone on staff, one kind of staff account or the holders of one responsibility (audit F-045). Each member of staff reads the lines in use that are for them, the admin every line, the ones taken out included; the admin corrects a line''s words or who it is for, or takes it out, and the words as applied are kept beside the correction. Added only by applying the plan. Nothing is deleted.';

-- ─── §4 what the Rahat team chooses from ────────────────────────────────────
-- The team marks who a line is for from the school's own kinds of staff
-- account and the responsibilities Rahat or the school knows, by name. The
-- team reads nothing else of the school's this way: staff_kinds and vocab
-- stay the school's own.

-- One list, read the same way by the team's page and by the applying: a plan
-- made on the page names who a line is for exactly as the applying makes it
-- again.
create function public.school_who_for(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'kinds', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by k.name, k.id)
        from public.staff_kinds k
       where k.school_id = p_school and k.status = 'active'
    ), '[]'::jsonb),
    'responsibilities', coalesce((
      select jsonb_agg(jsonb_build_object('code', r.code, 'name', r.label) order by r.sort_order nulls last, r.label, r.code)
        from (
          -- The school's own word for a responsibility wins over Rahat's; one the school stopped using is left out.
          select distinct on (v.code) v.code, v.label, v.sort_order, v.archived_at
            from public.vocab v
           where v.domain = 'responsibility' and (v.school_id is null or v.school_id = p_school)
           order by v.code, v.school_id nulls last
        ) r
       where r.archived_at is null
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.school_who_for(uuid) from public, anon, authenticated, service_role;
comment on function public.school_who_for(uuid) is
  'The kinds of staff account in use at a school (id and name) and the responsibilities Rahat or the school knows (code and the school''s word for it), that a rulebook line can be for (audit F-045). Read by case_who_for() for the Rahat team and by the applying of the plan on its own connection; nobody else runs it.';

create function public.case_who_for(p_case uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  if not public.is_rahat_team() then
    raise exception 'the case file is the Rahat team''s'
      using errcode = 'insufficient_privilege', hint = 'case_team_only';
  end if;
  select c.school_id into v_school from public.onboarding_cases c where c.id = p_case;
  if v_school is null then
    return jsonb_build_object('kinds', '[]'::jsonb, 'responsibilities', '[]'::jsonb);
  end if;
  return public.school_who_for(v_school);
end;
$$;
revoke execute on function public.case_who_for(uuid) from public, anon;
grant execute on function public.case_who_for(uuid) to authenticated;
comment on function public.case_who_for(uuid) is
  'For the Rahat team: school_who_for() of a case''s school, for marking who a rulebook line is for (audit F-045). Empty lists for a case that does not exist. Refuses anyone else (42501, hint case_team_only).';
