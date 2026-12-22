-- Reverse of 20261224110000_a_procedures_steps_become_a_school_skill.sql: a
-- school's skill is read by every member of staff again, as 20261104120000
-- made it, and belongs to no line of School rules; a written-down rule has no
-- name and steps.
--
-- A skill made from a line written for some of the staff only would open to
-- all of them, and one whose line is taken out would come back into use, so
-- both are stopped first (the admin still reads them, and can keep a new one).

set lock_timeout = '10s';

update public.rahat_skills k
   set status = 'stopped', stopped_at = now()
  from public.school_rulebook r
 where r.id = k.rulebook_id and k.status = 'active'
   and (r.removed_at is not null or r.for_kind is not null or r.for_code is not null);

drop policy rahat_skills_read on public.rahat_skills;
create policy rahat_skills_read on public.rahat_skills
  for select to authenticated
  using (
    case scope
      when 'personal' then owner_user_id = (select auth.uid()) and public.memory_side_open(school_id, side)
      else public.is_admin(school_id)
        or (status = 'active' and public.is_school_staff(school_id))
        or (proposed_by = (select auth.uid()) and public.is_school_staff(school_id))
    end
  );
comment on table public.rahat_skills is
  'A skill: steps Rahat follows by name or on a schedule (the agent plan, decision 6; the Rahat bar plan, answer 4). A person''s own, read only by them while they belong to the school on that side; or the school''s, read by its staff once the admin approves it, and by the admin before. Created by Rahat''s server; changed through the functions of migration 20261104120000.';

drop index public.rahat_skills_one_in_use_a_rule_uq;
drop index public.rahat_skills_rulebook_idx;
alter table public.rahat_skills
  drop constraint rahat_skills_rulebook_check,
  drop constraint rahat_skills_rulebook_fkey,
  drop column rulebook_id;

drop trigger case_findings_procedure_resets on public.case_findings;
drop function public.case_findings_procedure_resets();
alter table public.case_findings
  drop constraint case_findings_procedure_check,
  drop column procedure_steps,
  drop column procedure_name;

reset lock_timeout;
