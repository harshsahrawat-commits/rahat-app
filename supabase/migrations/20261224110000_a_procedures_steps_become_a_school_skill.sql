-- A school's procedure carries its steps, and applying the plan can keep them
-- as a school skill (docs/adapting-plan.md, section 5.5; Harsh's answer of
-- 28 November 2026: in the document the school reads, each procedure is
-- drawn as a flow diagram with its steps in words beside it).
--
-- Until now a rule the case wrote down ("A late bus is told to the parents")
-- was one sentence in the plan and one line of School rules. Now the Rahat
-- team can give it a name ("Late bus") and its steps, one a line, while
-- writing the week-two plan. The plan draws them, and applying it keeps them
-- as a skill of the school's, so Mrs Sharma (teacher; Class teacher of 3-A)
-- can ask the Rahat bar for "Late bus" and it follows the school's own steps.
--
--   §1 a written-down rule's procedure: its name and steps, on the finding
--   §2 a school skill made from a line of School rules, and who reads it:
--      whoever reads the line. "Cash counting", a line for the office, is a
--      skill Mrs Das (office) can use and Mr Dev (teacher; Maths, Class 6)
--      never sees. While the admin has the line taken out, the skill is the
--      admin's alone to read, as the line is: it keeps its name, so the admin
--      must be able to find it and stop it. It returns to the others when the
--      line is put back in.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Three new columns, empty on every row
-- and read by nothing yet; checks that hold on every row as it stands; a
-- trigger that only empties the new columns; and a read policy that answers
-- as before for every skill with no line, which is every skill there is. Its
-- reverse is in supabase/reverse/.

set lock_timeout = '10s';

-- ─── §1 the procedure of a written-down rule ────────────────────────────────

alter table public.case_findings
  add column procedure_name text,
  add column procedure_steps text,
  add constraint case_findings_procedure_check check (
    (procedure_name is null and procedure_steps is null)
    or (procedure_name is not null and procedure_steps is not null
        and outcome is not distinct from 'written_down'
        and procedure_name = btrim(procedure_name)
        and char_length(procedure_name) between 1 and 80
        and procedure_name !~ '[\n\r\t]'
        and procedure_steps = btrim(procedure_steps, E' \n\r\t')
        and char_length(procedure_steps) between 1 and 8000
        and procedure_steps !~ '\n[ \t\r]*\n')
  );

comment on column public.case_findings.procedure_name is
  'For a rule that is written down and is a procedure: its short name ("Late bus"), which the school''s skill made from it will carry. With procedure_steps or not at all. Typed by the Rahat team while writing the week-two plan (docs/adapting-plan.md, section 5.5); emptied when the finding is sorted as something else.';
comment on column public.case_findings.procedure_steps is
  'For a rule that is written down and is a procedure: its steps in plain words, one a line, drawn as a flow diagram in the plan.';

-- A rule sorted as something else is no longer a procedure, so its name and
-- steps go with the change, whoever sorts it (the team, or the nightly run).
-- Rewording the rule keeps them. Steps given to a finding that is not
-- written down are refused by the check above, never dropped in silence.
create function public.case_findings_procedure_resets() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.outcome is not distinct from 'written_down' and new.outcome is distinct from 'written_down' then
    new.procedure_name := null;
    new.procedure_steps := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.case_findings_procedure_resets() from public, anon, authenticated, service_role;
comment on function public.case_findings_procedure_resets() is
  'Empties a finding''s procedure, its name and steps, when a rule that was written down is sorted as something else (docs/adapting-plan.md, section 5.5). Fired only by its trigger.';
create trigger case_findings_procedure_resets before update on public.case_findings
  for each row execute function public.case_findings_procedure_resets();

-- ─── §2 a school skill made from a line of School rules ─────────────────────

alter table public.rahat_skills
  add column rulebook_id uuid,
  add constraint rahat_skills_rulebook_fkey foreign key (rulebook_id, school_id) references public.school_rulebook (id, school_id),
  add constraint rahat_skills_rulebook_check check (rulebook_id is null or (scope = 'school' and origin = 'onboarding'));
create index rahat_skills_rulebook_idx on public.rahat_skills (rulebook_id) where rulebook_id is not null;
create unique index rahat_skills_one_in_use_a_rule_uq on public.rahat_skills (rulebook_id) where status = 'active';
comment on column public.rahat_skills.rulebook_id is
  'For a school''s skill made by applying the plan: the line of School rules it was made from. Whoever reads the line reads the skill: the staff it is for while both are in use, and the admin always (docs/adapting-plan.md, section 5.5). Empty for every other skill.';

-- Who reads a skill, as 20261104120000 made it, with one more condition for
-- everyone but the admin on a school's skill that belongs to a line: the
-- reader reads the line, by the rulebook's own read rule (school_rulebook_read,
-- rulebook_line_is_mine(), 20261209180000), which shows the staff no line that
-- is taken out. The admin reads every skill of the school, as every line: one
-- whose line is out still holds its name (rahat_skills_school_name_uq), and
-- only the admin can stop it. That Rahat follows no such skill for the admin
-- either is the server's to keep when it reads the skills in use.
drop policy rahat_skills_read on public.rahat_skills;
create policy rahat_skills_read on public.rahat_skills
  for select to authenticated
  using (
    case scope
      when 'personal' then owner_user_id = (select auth.uid()) and public.memory_side_open(school_id, side)
      else public.is_admin(school_id)
        or (
          public.is_school_staff(school_id)
          and (status = 'active' or proposed_by = (select auth.uid()))
          and (rulebook_id is null or exists (select 1 from public.school_rulebook r where r.id = rulebook_id))
        )
    end
  );

comment on table public.rahat_skills is
  'A skill: steps Rahat follows by name or on a schedule (the agent plan, decision 6; the Rahat bar plan, answer 4). A person''s own, read only by them while they belong to the school on that side; or the school''s, read by its staff once the admin approves it, and by the admin before. One made from a line of School rules by applying the plan is read by whoever reads that line: the staff it is for while the line is in use, and the admin always (20261224110000). Created by Rahat''s server; changed through the functions of migration 20261104120000.';

reset lock_timeout;
