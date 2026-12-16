-- An admin who is leaving does not choose who receives her own working files.
--
-- WHY THIS EXISTS. choose_files_receiver() let any admin choose the colleague
-- who receives a leaver's files with no part, her own included. Harsh (16
-- December 2026): an admin leaving is rare, and then the principal names the
-- next admin, who takes that responsibility; she does not choose for herself.
-- So the function now refuses an admin her own staff row (hint files_own);
-- another admin still chooses, and with no choice the files pass to the next
-- Class teacher, else the admin, as before. The reverse is in supabase/reverse/.

create or replace function public.choose_files_receiver(p_school uuid, p_staff uuid, p_receiver uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin chooses who receives a person''s files'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  -- An admin who is leaving does not choose for her own files: the principal
  -- names the next admin, who chooses (Harsh, 16 December 2026).
  if exists (select 1 from public.staff st
              where st.id = p_staff and st.school_id = p_school and st.user_id = (select auth.uid())) then
    raise exception 'another admin chooses who receives an admin''s own files'
      using errcode = 'insufficient_privilege', hint = 'files_own';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school)
     or (p_receiver is not null and p_receiver not in (select public.files_receiver_choices(p_school, p_staff))) then
    raise exception 'files pass to a colleague with no last day'
      using errcode = 'check_violation', hint = 'files_receiver';
  end if;
  if exists (select 1 from public.leaver_files lf where lf.school_id = p_school and lf.staff_id = p_staff and lf.passed_at is not null) then
    raise exception 'her files have passed already'
      using errcode = 'check_violation', hint = 'files_passed';
  end if;
  insert into public.leaver_files (school_id, staff_id, chosen_id, chosen_by, chosen_at)
  values (p_school, p_staff, p_receiver, (select auth.uid()), case when p_receiver is not null then now() end)
  on conflict (school_id, staff_id) do update
    set chosen_id = excluded.chosen_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at;
end;
$$;
revoke execute on function public.choose_files_receiver(uuid, uuid, uuid) from public, anon;
grant execute on function public.choose_files_receiver(uuid, uuid, uuid) to authenticated;
comment on function public.choose_files_receiver(uuid, uuid, uuid) is
  'The admin chooses the colleague who receives a member of staff''s working files the day after her last day (one of files_receiver_choices()), or clears the choice; refused once they have passed, and for her own files to an admin who is leaving herself (Harsh, 16 December 2026). L7a, #1108; L7b.';
