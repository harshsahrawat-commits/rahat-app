-- Reverse of migration 20261201140000_leavers_work_passes_on.sql: a leaver's
-- signatures and notices no longer pass to her post's next holder, and her
-- working files no longer pass on Rahat's clock.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The record of whose files passed to whom (leaver_files) and
-- the admin's choices. Files that passed stay with their receiver, as the
-- admin's hand_over_documents() would leave them. A signature already given
-- in a leaver's place stays, as every signature does.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop trigger leaver_files_come_back on public.staff;
drop function public.leaver_files_come_back();
drop function public.documents_pass_on_leavers(integer);
drop function public.leaver_files_receiver(uuid, uuid);
drop function public.choose_files_receiver(uuid, uuid, uuid);
drop table public.leaver_files;

drop policy notice_recipients_family_rows_read on public.notice_recipients;
create policy notice_recipients_family_rows_read on public.notice_recipients for select
  to authenticated
  using (
    student_id is not null
    and (
      notice_id in (select public.notices_i_sent())
      or school_id in (select public.schools_i_admin())
      or school_id in (select public.schools_i_principal())
    )
  );

drop policy notices_sender_principal_or_admin_read on public.notices;
create policy notices_sender_principal_or_admin_read on public.notices for select
  to authenticated
  using (
    id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );

create or replace function public.signing_code_make(
  p_code_id uuid, p_user uuid, p_signer uuid, p_copy uuid, p_code_hash text
) returns smallint
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_slot smallint;
  g public.document_signings%rowtype;
  x public.document_signers%rowtype;
  c public.signed_copies%rowtype;
begin
  if p_user is null or p_code_id is null or num_nonnulls(p_signer, p_copy) <> 1
     or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'a code is for one person and one thing to sign'
      using errcode = 'check_violation', hint = 'signing_code';
  end if;
  if p_signer is not null then
    select * into x from public.document_signers s where s.id = p_signer;
    select * into g from public.document_signings s where s.id = x.signing_id;
    if x.id is null or x.user_id is distinct from p_user or not public.signing_staff_today(x.school_id, p_user) then
      raise exception 'that place is not yours to sign'
        using errcode = 'insufficient_privilege', hint = 'signing_turn';
    end if;
    if g.printed_at is null or g.completed_at is not null or g.withdrawn_at is not null then
      raise exception 'that signing is not open'
        using errcode = 'check_violation', hint = 'signing_not_open';
    end if;
    if exists (select 1 from public.document_signatures d where d.signer_id = x.id)
       or exists (select 1 from public.document_signers earlier
                   where earlier.signing_id = x.signing_id and earlier.position < x.position
                     and not exists (select 1 from public.document_signatures d where d.signer_id = earlier.id)) then
      raise exception 'it is not your turn to sign'
        using errcode = 'check_violation', hint = 'signing_turn';
    end if;
    v_school := x.school_id;
  else
    select * into c from public.signed_copies s where s.id = p_copy;
    if c.id is null or not public.signing_guardian_of(c.school_id, c.student_id, p_user) then
      raise exception 'that copy is not your family''s'
        using errcode = 'insufficient_privilege', hint = 'signing_not_family';
    end if;
    if c.completed_at is not null
       or exists (select 1 from public.notices n where n.id = c.notice_id and n.withdrawn_at is not null) then
      raise exception 'that copy is complete, or its notice was withdrawn'
        using errcode = 'check_violation', hint = 'signing_copy';
    end if;
    select coalesce(max(d.copy_slot), 0) + 1 into v_slot from public.document_signatures d where d.copy_id = c.id;
    if v_slot > c.signatures_needed then
      raise exception 'every signature on that copy is in'
        using errcode = 'check_violation', hint = 'signing_copy';
    end if;
    v_school := c.school_id;
  end if;
  if exists (select 1 from public.signing_codes k where k.user_id = p_user and k.sent_at > now() - interval '1 minute')
     or (select count(*) from public.signing_codes k where k.user_id = p_user and k.sent_at > now() - interval '1 hour') >= 5 then
    raise exception 'a new code can be sent once a minute, five times an hour'
      using errcode = 'check_violation', hint = 'signing_code';
  end if;
  insert into public.signing_codes (id, school_id, user_id, signer_id, copy_id, copy_slot, code_hash, expires_at)
  values (p_code_id, v_school, p_user, p_signer, p_copy, v_slot, p_code_hash, now() + interval '10 minutes');
  return v_slot;
end;
$$;
revoke execute on function public.signing_code_make(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.signing_code_make(uuid, uuid, uuid, uuid, text) to service_role;
comment on function public.signing_code_make(uuid, uuid, uuid, uuid, text) is
  'For Rahat''s server, before it emails a code: keeps the code''s hash (sha256 of "<id>:<code>") for ten minutes, for the signer whose turn it is or the next signature on a family''s copy. At most one code a minute and five an hour for a person. Returns the copy''s signature number (empty for a signer). The service role only.';

create or replace function public.record_signature(
  p_code_id uuid, p_typed_name text, p_agreed_words text, p_answer text,
  p_ip text, p_device text, p_image_file uuid, p_file uuid
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  k public.signing_codes%rowtype;
  x public.document_signers%rowtype;
  g public.document_signings%rowtype;
  c public.signed_copies%rowtype;
  v_school uuid;
  v_role text;
  v_sha text;
  v_all boolean;
begin
  select * into k from public.signing_codes s where s.id = p_code_id for update;
  if k.id is null or k.used_at is null or k.used_at < now() - interval '15 minutes'
     or exists (select 1 from public.document_signatures d where d.code_id = k.id) then
    raise exception 'sign with a code checked in the last 15 minutes, once'
      using errcode = 'check_violation', hint = 'signing_code';
  end if;
  v_school := k.school_id;
  if k.signer_id is not null then
    select * into x from public.document_signers s where s.id = k.signer_id;
    select * into g from public.document_signings s where s.id = x.signing_id for update;
    if x.user_id is distinct from k.user_id or not public.signing_staff_today(v_school, k.user_id)
       or g.printed_at is null or g.completed_at is not null or g.withdrawn_at is not null then
      raise exception 'that signing is not open to them'
        using errcode = 'check_violation', hint = 'signing_not_open';
    end if;
    if exists (select 1 from public.document_signatures d where d.signer_id = x.id)
       or exists (select 1 from public.document_signers earlier
                   where earlier.signing_id = x.signing_id and earlier.position < x.position
                     and not exists (select 1 from public.document_signatures d where d.signer_id = earlier.id)) then
      raise exception 'it is not their turn to sign'
        using errcode = 'check_violation', hint = 'signing_turn';
    end if;
    if p_answer is not null then
      raise exception 'a staff signature carries no consent answer'
        using errcode = 'check_violation', hint = 'signing_record';
    end if;
    v_role := x.role_label;
  else
    select * into c from public.signed_copies s where s.id = k.copy_id for update;
    if not public.signing_guardian_of(v_school, c.student_id, k.user_id) or c.completed_at is not null
       or exists (select 1 from public.notices n where n.id = c.notice_id and n.withdrawn_at is not null)
       or exists (select 1 from public.document_signatures d where d.copy_id = c.id and d.copy_slot = k.copy_slot)
       or (k.copy_slot = 2 and not exists (select 1 from public.document_signatures d where d.copy_id = c.id and d.copy_slot = 1))
       or k.copy_slot > c.signatures_needed then
      raise exception 'that copy is not open to them for this signature'
        using errcode = 'check_violation', hint = 'signing_copy';
    end if;
    if p_answer is null or p_answer not in ('consent', 'no_consent') then
      raise exception 'a family''s signature answers consent or no consent'
        using errcode = 'check_violation', hint = 'signing_record';
    end if;
    v_role := 'Parent or guardian';
  end if;
  if not public.signing_file_fresh(v_school, p_file) then
    raise exception 'that is not new bytes Rahat filed for this school'
      using errcode = 'check_violation', hint = 'signing_file';
  end if;
  if p_image_file is not null and not exists (
    select 1 from public.signature_images si where si.file_id = p_image_file and si.user_id = k.user_id and si.school_id = v_school
  ) then
    raise exception 'that signature image is not theirs'
      using errcode = 'check_violation', hint = 'signing_image';
  end if;
  select f.sha256 into v_sha from public.files f where f.id = p_file;
  insert into public.document_signatures (school_id, signer_id, copy_id, copy_slot, user_id, typed_name, role_label,
                                          code_id, agreed_words, answer, ip, device, image_file_id, file_id, sha256)
  values (v_school, k.signer_id, k.copy_id, k.copy_slot, k.user_id, btrim(p_typed_name), v_role,
          k.id, btrim(p_agreed_words), p_answer, nullif(btrim(coalesce(p_ip, '')), ''),
          nullif(left(btrim(coalesce(p_device, '')), 300), ''), p_image_file, p_file, v_sha);
  if k.signer_id is not null then
    update public.document_signings s set latest_file_id = p_file where s.id = g.id;
    select not exists (select 1 from public.document_signers y
                        where y.signing_id = g.id
                          and not exists (select 1 from public.document_signatures d where d.signer_id = y.id))
      into v_all;
  else
    update public.signed_copies s set latest_file_id = p_file where s.id = c.id;
    v_all := k.copy_slot >= c.signatures_needed;
  end if;
  return v_all;
end;
$$;
revoke execute on function public.record_signature(uuid, text, text, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_signature(uuid, text, text, text, text, text, uuid, uuid) to service_role;
comment on function public.record_signature(uuid, text, text, text, text, text, uuid, uuid) is
  'For Rahat''s server, after it appended a stamp to the newest bytes and filed them: records the signature a checked code (used in the last 15 minutes, once) stands for, with the typed name, the exact words agreed, a family''s answer, the IP address, the device, the image placed and the new bytes, in the signing order. Answers whether every signature is now in. The service role only.';

create or replace function public.signing_reaches_me(p_signing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.document_signings g
     where g.id = p_signing and public.is_school_staff(g.school_id)
       and (g.sent_by = (select auth.uid())
            or exists (select 1 from public.document_signers x
                        where x.signing_id = g.id and x.user_id = (select auth.uid()))
            or public.issued_document_readable(g.issue_id))
  );
$$;
revoke execute on function public.signing_reaches_me(uuid) from public, anon;
grant execute on function public.signing_reaches_me(uuid) to authenticated;
comment on function public.signing_reaches_me(uuid) is
  'Whether the signed-in member of staff may read a signing: its sender, a signer, or whoever may read its issue (issued_document_readable()), while current staff of the school.';

create or replace function public.signings_waiting_for_me(p_school_id uuid)
returns table (signing_id uuid, issue_id uuid, number text, title text, waiting_for text, role_label text, sent_by_name text, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, i.id, i.number, i.title, 'sign', x.role_label,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signers x
    join public.document_signings g on g.id = x.signing_id
    join public.issued_documents i on i.id = g.issue_id
   where x.user_id = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
     and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
     and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
     and not exists (select 1 from public.document_signers earlier
                      where earlier.signing_id = x.signing_id and earlier.position < x.position
                        and not exists (select 1 from public.document_signatures d where d.signer_id = earlier.id))
  union all
  select g.id, i.id, i.number, i.title, 'complete', null,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id
   where g.sent_by = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
     and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
     and not exists (select 1 from public.document_signers x
                      where x.signing_id = g.id and not exists (select 1 from public.document_signatures d where d.signer_id = x.id))
   order by 8;
$$;
revoke execute on function public.signings_waiting_for_me(uuid) from public, anon;
grant execute on function public.signings_waiting_for_me(uuid) to authenticated;
comment on function public.signings_waiting_for_me(uuid) is
  'What waits for the signed-in member of staff at a school: each signing whose turn is theirs (sign), and each of their own signings everyone has signed, waiting for their tap or for completion (complete). Oldest first.';

create or replace function public.signing_page(p_signing uuid)
returns table (
  signing_id uuid, school_id uuid, issue_id uuid, number text, title text, kind text, issued_on date,
  sent_by uuid, sent_by_name text, sent_at timestamptz, completes text, status text,
  latest_path text, my_signer_id uuid, my_turn boolean, signers jsonb
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.school_id, i.id, i.number, i.title, i.kind, i.issued_on,
         g.sent_by,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at, g.completes,
         case when g.withdrawn_at is not null then 'withdrawn'
              when g.completed_at is not null then 'complete'
              when g.printed_at is null then 'printing'
              else 'waiting' end,
         f.storage_path,
         me.id,
         coalesce(me.id is not null and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
                  and not exists (select 1 from public.document_signatures d where d.signer_id = me.id)
                  and not exists (select 1 from public.document_signers earlier
                                   where earlier.signing_id = g.id and earlier.position < me.position
                                     and not exists (select 1 from public.document_signatures d where d.signer_id = earlier.id)), false),
         (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', x.id, 'position', x.position, 'role', x.role_label, 'user_id', x.user_id,
                    'name', (select st.full_name from public.staff st where st.user_id = x.user_id and st.school_id = x.school_id limit 1),
                    'signed_at', d.signed_at, 'typed_name', d.typed_name,
                    'box', case when x.box_page is null then null
                                else jsonb_build_object('page', x.box_page, 'x', x.box_x, 'y', x.box_y, 'w', x.box_w, 'h', x.box_h) end
                  ) order by x.position), '[]'::jsonb)
            from public.document_signers x
            left join public.document_signatures d on d.signer_id = x.id
           where x.signing_id = g.id)
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id
    left join public.files f on f.id = g.latest_file_id
    left join lateral (
      select x.id, x.position from public.document_signers x
       where x.signing_id = g.id and x.user_id = (select auth.uid())
         and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
       order by x.position limit 1
    ) me on true
   where g.id = p_signing and public.signing_reaches_me(g.id);
$$;
revoke execute on function public.signing_page(uuid) from public, anon;
grant execute on function public.signing_page(uuid) to authenticated;
comment on function public.signing_page(uuid) is
  'A signing as its sender, a signer or whoever may read its issue sees it: the issue''s number, title, kind and date, who sent it, how it completes, where it stands (printing, waiting, complete, withdrawn), the newest bytes'' path, the signed-in person''s next unsigned place and whether it is their turn, and each signer in order with their name, when they signed and where their stamp goes.';

create or replace function public.remind_notice(p_notice_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_left integer;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and n.id in (select public.notices_i_sent())
   for update;
  if not found then
    raise exception 'only its sender reminds about a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if v_notice.due_on is null or v_notice.level = 'information' then
    raise exception 'that notice asks for nothing by a day' using errcode = 'check_violation', hint = 'notice_no_deadline';
  end if;
  if v_notice.reminded_at is not null then
    raise exception 'that notice was already reminded' using errcode = 'check_violation', hint = 'notice_reminded';
  end if;
  select count(*)::integer into v_left
    from public.notice_recipients r
   where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null;
  if v_left = 0 then
    raise exception 'everyone has done it' using errcode = 'check_violation', hint = 'notice_all_done';
  end if;
  if v_notice.audience not in ('staff', 'staff_classes', 'staff_subject', 'staff_department') then
    -- A family with no parent on Rahat today would never see the reminder.
    select count(*)::integer into v_left
      from public.notice_recipients r
     where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null
       and r.student_id is not null and public.request_family_on_rahat(r.school_id, r.student_id);
    if v_left = 0 then
      raise exception 'no family left to do it has a parent on Rahat' using errcode = 'check_violation', hint = 'notice_none_on_rahat';
    end if;
  end if;
  update public.notices set reminded_at = now() where id = v_notice.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', v_notice.id, 'notice.reminded',
          jsonb_build_object('reminded', v_left));
  return v_left;
end;
$$;
revoke execute on function public.remind_notice(uuid) from public, anon;
grant execute on function public.remind_notice(uuid) to authenticated;
comment on function public.remind_notice(uuid) is
  'The sender, still staff of the school, reminds once a notice with a deadline that still stands: to staff, everyone not done (how many, never who); to parents, the families not done that have a parent on Rahat today. Returns how many it reminded.';

create or replace function public.withdraw_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and n.id in (select public.notices_i_sent());
  if not found then
    raise exception 'only its sender withdraws a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is already withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  update public.notices set withdrawn_at = now() where id = p_notice_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', p_notice_id, 'notice.withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_notice(uuid) from public, anon;
grant execute on function public.withdraw_notice(uuid) to authenticated;
comment on function public.withdraw_notice(uuid) is
  'The sender, still staff of the school, withdraws their notice, once; a notice loaded from the school''s history is withdrawn by the member of staff it names.';

create or replace function public.notice_done_count(p_notice_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(r.id)::integer
  from public.notices n
  left join public.notice_recipients r
    on r.notice_id = n.id and r.school_id = n.school_id and r.done_at is not null
  where n.id = p_notice_id
    and (
      n.id in (select public.notices_i_sent())
      or n.school_id in (select public.schools_i_admin())
      or n.school_id in (select public.schools_i_principal())
    )
  group by n.id;
$$;
revoke execute on function public.notice_done_count(uuid) from public, anon;
grant execute on function public.notice_done_count(uuid) to authenticated;
comment on function public.notice_done_count(uuid) is
  'How many of those a notice reached have pressed Done, a family counting once: a number for its sender, the school''s principal and its admin, and null for anyone else. Never who (decision 19; #743).';

drop function public.notices_held_for_me(uuid);

drop policy notice_attachments_read on public.notice_attachments;
create policy notice_attachments_read on public.notice_attachments for select to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
    or public.notice_reaches_me(notice_id)
  );

drop policy notice_files_read on public.notice_files;
create policy notice_files_read on public.notice_files for select to authenticated
  using (
    given_by = (select auth.uid())
    or notice_id in (select public.notices_i_sent())
    or (student_id is not null and (
          public.is_guardian_of(school_id, student_id)
          or (public.is_school_staff(school_id)
              and (public.is_admin(school_id)
                   or school_id in (select public.schools_i_principal())
                   or student_id in (select public.children_in_scope('pupils.details'))))))
  );

create or replace function public.notice_files_given(p_notice uuid)
returns table (file_row_id uuid, student_id uuid, staff_id uuid, name text, file_id uuid, original_name text, storage_path text, given_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select nf.id, nf.student_id, nf.staff_id,
         coalesce((select stu.full_name from public.students stu where stu.id = nf.student_id),
                  (select st.full_name from public.staff st where st.id = nf.staff_id)),
         f.id, f.original_name, f.storage_path, nf.given_at
    from public.notice_files nf
    join public.files f on f.id = nf.file_id and f.erasing_since is null
   where nf.notice_id = p_notice
     and (nf.notice_id in (select public.notices_i_sent())
          or (nf.student_id is not null and public.is_school_staff(nf.school_id)
              and (public.is_admin(nf.school_id)
                   or nf.school_id in (select public.schools_i_principal())
                   or nf.student_id in (select public.children_in_scope('pupils.details')))))
   order by nf.given_at desc;
$$;
revoke execute on function public.notice_files_given(uuid) from public, anon;
grant execute on function public.notice_files_given(uuid) to authenticated;
comment on function public.notice_files_given(uuid) is
  'The files given to a notice, newest first, with who gave them (the child, or the member of staff), the file''s name and its path: every one for the notice''s sender; a family''s upload also for the admin, the principal and staff who may read the child. A member of staff''s submission is the private reply to the sender alone.';

drop function public.signings_passed_for_me(uuid);
drop function public.notices_i_hold();
drop function public.notice_held_by_me(uuid);
drop function public.signing_place_holder(uuid);
