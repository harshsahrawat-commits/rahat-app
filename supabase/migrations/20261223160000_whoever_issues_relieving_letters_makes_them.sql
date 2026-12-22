-- Whoever issues the school's relieving letters makes them too (audit F-062;
-- Harsh, 5 December 2026: "I think this is specific to each school but
-- majorly it would belong to anyone in the office, or maybe the HR
-- department, or maybe even the legal department. Like I said it's very
-- specific to each school and this is more like a responsibility that can be
-- assigned to any type of employee in the school. This should be cleared out
-- when onboarding a school by asking them questions").
--
-- WHY THIS EXISTS. 20261221230000 gave issuing a relieving letter its own
-- tick, documents.issue_relieving ("Issue relieving letters"), which the
-- school gives through a kind or to one person, the admin holding it always.
-- Making the letter stayed the admin's alone (create_staff_letter(),
-- 20261203090000), so Mrs Iyer in the office, given the tick, could issue a
-- letter but never write one: she waited for the admin to make it and share
-- it with her. Now the same responsibility does both: whoever holds the tick
-- makes the letter in her own Workspace, from the Workspace page's
-- "Relieving letters" list, and issues it as before.
--
-- WHAT IT DOES. create_staff_letter() asks documents_may_issue_kind() for a
-- letter about a member of staff, the question start_issue() already asks,
-- in place of is_admin(). Its arguments, grant, refusal hints and the rest
-- of its body are as 20261203090000 left them. The admin still makes it from
-- the leaver's page in School set-up.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: the admin holds the tick in every
-- school (admin_holds()), so every letter the deployed app makes is still
-- made; the deployed app offers "Make letter" to the admin alone.
--
-- REVERSE: supabase/reverse/20261223160000_whoever_issues_relieving_letters_makes_them.sql.

set lock_timeout = '10s';

create or replace function public.create_staff_letter(
  p_school_id uuid, p_staff uuid, p_title text, p_body jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.documents_staff_check(p_school_id);
  if not public.documents_may_issue_kind(p_school_id, null, 'letter', true) then
    raise exception 'only whoever issues the school''s relieving letters makes a letter about a member of staff'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if p_staff is null or not exists (
    select 1 from public.staff st where st.id = p_staff and st.school_id = p_school_id and st.left_on is not null
  ) then
    raise exception 'a relieving letter is for a member of this school''s staff whose last day is saved'
      using errcode = 'check_violation', hint = 'documents_staff_letter';
  end if;
  v_id := public.create_document(p_school_id, 'document', p_title, p_body, null, false);
  update public.workspace_documents d set staff_id = p_staff where d.id = v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_staff_letter(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.create_staff_letter(uuid, uuid, text, jsonb) to authenticated;
comment on function public.create_staff_letter(uuid, uuid, text, jsonb) is
  '"Make letter": a Rahat document in the maker''s own Workspace, about a member of the school''s staff whose last day is saved (workspace_documents.staff_id), made by whoever issues the school''s relieving letters (documents_may_issue_kind(), the admin and the holders of documents.issue_relieving). Returns its id. The leaving plan, L11; audit F-062, 20261223160000.';
