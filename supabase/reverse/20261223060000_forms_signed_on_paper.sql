-- Reverse of 20261223060000_forms_signed_on_paper.sql: drops the record of
-- families' forms signed on paper with its functions, and puts
-- family_notice_items(), start_signed_copy(), give_notice_file(),
-- complete_signed_copy() and notice_done_waits() back as 20261111060000 left
-- them, signing_code_make() and record_signature() as 20261201140000 left
-- them, documents_file_in_use() as 20261112200000 left it, and
-- notice_recipients_guard() as 20261029180000 made it. The records, who made
-- them and which were marked a mistake are lost; the photos stay as uploads
-- nothing refers to, which the clock erases 30 days after they arrived, and
-- families recorded as done stay done.

set lock_timeout = '10s';

-- As 20261029180000 made it.
create or replace function public.notice_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_answer text[] := array['done_at', 'done_by', 'reply_text', 'replied_at', 'replied_by'];
begin
  if (to_jsonb(new) - v_answer) is distinct from (to_jsonb(old) - v_answer)
     or (old.done_at is not null and new.done_at is distinct from old.done_at)
     or (old.done_by is not null and new.done_by is not null and new.done_by is distinct from old.done_by)
     or (old.replied_at is not null
         and (new.reply_text, new.replied_at) is distinct from (old.reply_text, old.replied_at))
     or (old.replied_by is not null and new.replied_by is not null and new.replied_by is distinct from old.replied_by) then
    raise exception 'who a notice reached, and what they answered, stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_recipients_guard() from public, anon, authenticated, service_role;
drop function public.paper_form_undone(uuid, uuid);

drop function public.child_forms_signed_on_paper(uuid);
drop function public.paper_form_families(uuid[]);
drop function public.mark_paper_form_mistake(uuid);
drop function public.record_signed_on_paper(uuid, uuid, uuid, text);
drop policy forms_signed_on_paper_read on public.forms_signed_on_paper;

drop function public.family_notice_items();
create function public.family_notice_items()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, title text, due_on date, withdrawn boolean,
  issue_id uuid, issue_number text, issue_title text, issue_path text,
  families_sign smallint, copy_id uuid, signatures_done integer, copy_path text, copy_completed_at timestamptz,
  asks_file text, file_given_at timestamptz, done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.school_id, r.student_id, n.title, n.due_on, n.withdrawn_at is not null,
         i.id, i.number, i.title, fi.storage_path,
         a.families_sign, c.id,
         (select count(*)::integer from public.document_signatures d where d.copy_id = c.id),
         fc.storage_path, c.completed_at,
         a.asks_file,
         (select max(nf.given_at) from public.notice_files nf where nf.notice_id = n.id and nf.student_id = r.student_id),
         r.done_at
    from public.notice_attachments a
    join public.notices n on n.id = a.notice_id
    join public.notice_recipients r on r.notice_id = n.id and r.student_id is not null
    left join public.issued_documents i on i.id = a.issue_id
    left join public.files fi on fi.id = i.pdf_file_id
    left join public.signed_copies c on c.notice_id = n.id and c.student_id = r.student_id
    left join public.files fc on fc.id = c.latest_file_id
   where public.is_guardian_of(r.school_id, r.student_id)
     and n.sent_at > now() - interval '1 year'
   order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.family_notice_items() from public, anon;
grant execute on function public.family_notice_items() to authenticated;
comment on function public.family_notice_items() is
  'A confirmed parent''s notices from the last year that carry something, one row per child of theirs a notice reached: its title, deadline and whether it was withdrawn; the issued document with its PDF''s path; whether the family signs it, their copy, how many signatures are in, the copy''s newest bytes and when it completed; the file asked for and when the family last gave one; and the family''s Done.';

create or replace function public.start_signed_copy(p_notice uuid, p_student uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  n public.notices%rowtype;
  a public.notice_attachments%rowtype;
  v_id uuid;
begin
  select * into n from public.notices x where x.id = p_notice;
  select * into a from public.notice_attachments x where x.notice_id = p_notice;
  if n.id is null or p_student is null or not public.is_guardian_of(n.school_id, p_student)
     or not exists (select 1 from public.notice_recipients r where r.notice_id = n.id and r.student_id = p_student) then
    raise exception 'that notice did not reach a child of yours'
      using errcode = 'insufficient_privilege', hint = 'signing_not_family';
  end if;
  if a.families_sign is null or n.withdrawn_at is not null then
    raise exception 'that notice asks for no signature, or was withdrawn'
      using errcode = 'check_violation', hint = 'signing_copy';
  end if;
  insert into public.signed_copies (school_id, issue_id, notice_id, student_id, signatures_needed)
  values (n.school_id, a.issue_id, n.id, p_student, a.families_sign)
  on conflict (notice_id, student_id) do nothing;
  select c.id into v_id from public.signed_copies c where c.notice_id = n.id and c.student_id = p_student;
  return v_id;
end;
$$;
revoke execute on function public.start_signed_copy(uuid, uuid) from public, anon;
grant execute on function public.start_signed_copy(uuid, uuid) to authenticated;
comment on function public.start_signed_copy(uuid, uuid) is
  'A confirmed parent starts their family''s signed copy of the form a notice (not withdrawn) asks them to sign, for a child of theirs it reached. Answers the same copy again. Returns its id.';

create or replace function public.give_notice_file(p_notice uuid, p_student uuid, p_file uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  n public.notices%rowtype;
  a public.notice_attachments%rowtype;
  v_staff uuid;
  v_id uuid;
begin
  select * into n from public.notices x where x.id = p_notice;
  select * into a from public.notice_attachments x where x.notice_id = p_notice;
  if n.id is null or a.notice_id is null or n.withdrawn_at is not null then
    raise exception 'that notice asks for no file, or was withdrawn'
      using errcode = 'check_violation', hint = 'notice_file';
  end if;
  if p_student is not null then
    if a.asks_file is null or not public.is_guardian_of(n.school_id, p_student)
       or not exists (select 1 from public.notice_recipients r where r.notice_id = n.id and r.student_id = p_student) then
      raise exception 'that notice asks no file of your family for that child'
        using errcode = 'insufficient_privilege', hint = 'notice_file';
    end if;
  else
    v_staff := public.my_staff_id(n.school_id);
    if a.template_title is null or v_staff is null or not public.is_school_staff(n.school_id)
       or not exists (select 1 from public.notice_recipients r where r.notice_id = n.id and r.staff_id = v_staff) then
      raise exception 'that notice asks no file of you'
        using errcode = 'insufficient_privilege', hint = 'notice_file';
    end if;
  end if;
  if not exists (
    select 1 from public.files f
     where f.id = p_file and f.school_id = n.school_id and f.uploaded_by = v_me and f.erasing_since is null
       and (p_student is not null or f.content_type = 'application/pdf')
  ) then
    raise exception 'that file is not one you gave this school'
      using errcode = 'check_violation', hint = 'notice_file';
  end if;
  -- One family's or person's submissions on a notice are kept one at a time
  -- (as complete_signed_copy() does), so whichever comes second sees the
  -- first and marks them done.
  perform 1 from public.notice_recipients r
   where r.notice_id = n.id
     and ((p_student is not null and r.student_id = p_student) or (p_student is null and r.staff_id = v_staff))
     for update;
  insert into public.notice_files (notice_id, school_id, student_id, staff_id, file_id, given_by)
  values (n.id, n.school_id, p_student, v_staff, p_file, v_me)
  returning id into v_id;
  -- The upload is kept either way; Done follows only once the notice has
  -- everything it asked: when the family also signs, their completed copy.
  if p_student is null or a.families_sign is null or exists (
    select 1 from public.signed_copies c
     where c.notice_id = n.id and c.student_id = p_student and c.completed_at is not null
  ) then
    update public.notice_recipients r set done_at = now(), done_by = v_me
     where r.notice_id = n.id and r.done_at is null
       and ((p_student is not null and r.student_id = p_student) or (p_student is null and r.staff_id = v_staff));
  end if;
  return v_id;
end;
$$;
revoke execute on function public.give_notice_file(uuid, uuid, uuid) from public, anon;
grant execute on function public.give_notice_file(uuid, uuid, uuid) to authenticated;
comment on function public.give_notice_file(uuid, uuid, uuid) is
  'Gives a file in answer to a notice (not withdrawn): a confirmed parent''s upload for a child of theirs it reached, where it asks for a file; or a member of staff''s PDF of their copy of the template it carried. The file is one the person gave this school; the newest counts, and the notice is marked done for that family or person once it has everything it asked (where the family also signs, once their copy is complete). Returns the row.';

-- As 20261201140000 left them.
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
    if x.id is null or public.signing_place_holder(x.id) is distinct from p_user or not public.signing_staff_today(x.school_id, p_user) then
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
    if public.signing_place_holder(x.id) is distinct from k.user_id or not public.signing_staff_today(v_school, k.user_id)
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

-- As 20261111060000 made it.
create or replace function public.complete_signed_copy(p_copy uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.signed_copies%rowtype;
  v_by uuid;
begin
  select * into c from public.signed_copies x where x.id = p_copy for update;
  if c.id is null or c.completed_at is not null
     or (select count(*) from public.document_signatures d where d.copy_id = c.id) < c.signatures_needed then
    raise exception 'that copy is complete, or still waits for a signature'
      using errcode = 'check_violation', hint = 'signing_not_ready';
  end if;
  if not public.signing_file_fresh(c.school_id, p_file) then
    raise exception 'that is not new bytes Rahat filed for this school'
      using errcode = 'check_violation', hint = 'signing_file';
  end if;
  -- A family's submissions on one notice are kept one at a time (as
  -- give_notice_file() does), so whichever comes second sees the first and
  -- marks the family done.
  perform 1 from public.notice_recipients r where r.notice_id = c.notice_id and r.student_id = c.student_id for update;
  update public.signed_copies x set latest_file_id = p_file, completed_at = now() where x.id = c.id;
  select d.user_id into v_by from public.document_signatures d where d.copy_id = c.id order by d.copy_slot desc limit 1;
  -- Done follows only once the notice has everything it asked of this
  -- family: when it also asks for a file, the upload too.
  update public.notice_recipients r set done_at = now(), done_by = v_by
   where r.notice_id = c.notice_id and r.student_id = c.student_id and r.done_at is null
     and not exists (
       select 1 from public.notice_attachments a
        where a.notice_id = c.notice_id and a.asks_file is not null
          and not exists (select 1 from public.notice_files nf where nf.notice_id = c.notice_id and nf.student_id = c.student_id)
     );
end;
$$;

-- As 20261112200000 left it.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice or a presentation''s picture refers to the file. Called only by the documents functions.';

create or replace function public.notice_done_waits() returns trigger
language plpgsql set search_path = '' as $$
declare
  a public.notice_attachments%rowtype;
  v_hint text;
begin
  if old.done_at is null and new.done_at is not null then
    select * into a from public.notice_attachments x where x.notice_id = new.notice_id;
    if a.notice_id is null then
      return new;
    end if;
    if new.student_id is not null and a.families_sign is not null and not exists (
      select 1 from public.signed_copies c
       where c.notice_id = new.notice_id and c.student_id = new.student_id and c.completed_at is not null
    ) then
      v_hint := 'notice_needs_signing';
    elsif (new.student_id is not null and a.asks_file is not null and not exists (
          select 1 from public.notice_files nf where nf.notice_id = new.notice_id and nf.student_id = new.student_id))
       or (new.staff_id is not null and a.template_title is not null and not exists (
          select 1 from public.notice_files nf where nf.notice_id = new.notice_id and nf.staff_id = new.staff_id)) then
      v_hint := 'notice_needs_file';
    end if;
    if v_hint is not null then
      if old.reply_text is null and new.reply_text is not null then
        new.done_at := null;
        new.done_by := null;
        return new;
      end if;
      if v_hint = 'notice_needs_signing' then
        raise exception 'this notice is done once the family has signed it'
          using errcode = 'check_violation', hint = v_hint;
      end if;
      raise exception 'this notice is done once the file it asks for is given'
        using errcode = 'check_violation', hint = v_hint;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_done_waits() from public, anon, authenticated, service_role;

drop function public.paper_form_standing(uuid, uuid);
drop table public.forms_signed_on_paper;
drop function public.forms_signed_on_paper_guard();
drop function public.paper_form_readable(uuid);
drop function public.paper_form_follower(uuid, uuid);

reset lock_timeout;
