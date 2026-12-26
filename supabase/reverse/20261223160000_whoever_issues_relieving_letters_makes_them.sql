-- Reverse of 20261223160000_whoever_issues_relieving_letters_makes_them.sql:
-- create_staff_letter() as 20261203090000 left it, the admin's alone;
-- restore_document() as 20261101200000 left it; and no
-- staff_letters_being_written(), staff_letter_being_written(),
-- relieving_letter_issuer_today() or issued_documents_one_relieving_letter()
-- and its trigger. Letters a holder of "Issue relieving letters" made
-- meanwhile stay in her Workspace, and she still issues them.

set lock_timeout = '10s';

drop trigger if exists issued_documents_one_relieving_letter on public.issued_documents;
drop function if exists public.issued_documents_one_relieving_letter();

drop function if exists public.staff_letters_being_written(uuid);

create or replace function public.create_staff_letter(
  p_school_id uuid, p_staff uuid, p_title text, p_body jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.documents_staff_check(p_school_id);
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin makes a letter about a member of staff'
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
  'The admin''s "Make the relieving letter": a Rahat document in the admin''s own Workspace, about a member of the school''s staff whose last day is saved (workspace_documents.staff_id). Returns its id. The leaving plan, L11.';

create or replace function public.restore_document(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'deleted');
begin
  if v.owner_id <> (select auth.uid()) then
    raise exception 'only the owner restores a document'
      using errcode = 'insufficient_privilege', hint = 'documents_no_access';
  end if;
  update public.workspace_documents d set deleted_at = null, deleted_by = null where d.id = v.id;
end;
$$;
revoke execute on function public.restore_document(uuid) from public, anon;
grant execute on function public.restore_document(uuid) to authenticated;
comment on function public.restore_document(uuid) is
  'The owner restores a document from the Deleted list.';

drop function if exists public.staff_letter_being_written(uuid, uuid);
drop function if exists public.relieving_letter_issuer_today(uuid, uuid);
