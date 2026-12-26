-- A save from an older tab gets its answer: save_document() refuses it with an
-- ordinary error code, no longer with 40001.
--
-- WHY THIS EXISTS. When someone saves a document, sheet or presentation on top
-- of an older version, save_document() refuses with the hint documents_stale
-- and the screen offers Save copy. It raised that refusal with the code 40001
-- (serialization_failure), which means "run this again, it may work now".
-- PostgREST 14, the API server between the app and the database, takes it at
-- its word and runs the call again without end, also after the person has
-- left: they get no answer, and the database repeats a save that can never
-- succeed (#1817; PostgREST stopped this in 16.0). The app reads the version
-- before it saves since #1823, but a save in the same instant can still get
-- here.
--
-- WHAT IT DOES. save_document() as 20261112200000 made it, word for word,
-- except that documents_stale is raised with P0001 (raise_exception), the code
-- of an ordinary refusal, which every version of PostgREST answers at once.
--
-- SAFE FOR THE DEPLOYED APP. The app reads the hint, never the code
-- (refusalFor(), lib/documents/operations.ts), and the hint stays. The
-- function's arguments and result, and who may run it, stay as they are.
--
-- No function here may raise 40001 itself:
-- supabase/rls.integration.test.ts checks every one in public.

create or replace function public.save_document(p_document uuid, p_seen_version integer, p_body jsonb, p_name text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
begin
  if v.kind not in ('document', 'sheet', 'slides') then
    raise exception 'an upload is not edited in Rahat'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if (v.kind = 'sheet') is distinct from public.documents_is_sheet_body(p_body)
     or (v.kind = 'slides') is distinct from public.documents_is_slides_body(p_body) then
    raise exception 'a sheet keeps a sheet''s JSON, a presentation a presentation''s, and a document a document''s'
      using errcode = 'check_violation', hint = 'documents_body';
  end if;
  if v.locked_by is distinct from (select auth.uid()) or v.locked_until <= now() then
    raise exception 'take the lock before saving'
      using errcode = 'lock_not_available', hint = 'documents_not_locked';
  end if;
  if p_seen_version is distinct from v.version_no then
    raise exception 'someone saved this document after you opened it'
      using errcode = 'raise_exception', hint = 'documents_stale';
  end if;
  if p_name is not null and char_length(btrim(p_name)) > 100 then
    raise exception 'a version''s name is at most 100 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if v.kind = 'slides' then
    perform public.documents_keep_deck_pictures(v.id, v.school_id, p_body);
  end if;
  return public.save_document_version_unchecked(v.id, v.school_id, p_body, p_name, (select auth.uid()));
end;
$$;
revoke execute on function public.save_document(uuid, integer, jsonb, text) from public, anon;
grant execute on function public.save_document(uuid, integer, jsonb, text) to authenticated;
comment on function public.save_document(uuid, integer, jsonb, text) is
  'Saves a new version of a document, sheet or presentation the signed-in person may edit, while they hold its lock, on top of the version they saw (hint documents_stale otherwise), with the JSON of its own kind (hint documents_body otherwise; a presentation''s new pictures must be ones the person may read, hint documents_picture). A name makes it a named version. Returns the new version''s number.';
