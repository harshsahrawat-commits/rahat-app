-- What a leaving member of staff leaves waiting passes on the day after her
-- last day (L7a of docs/leaving-plan.md, Part 4; #1107, #1108, #1109).
-- Until now a signature waiting on her stuck (signing_staff_today() stops
-- her signing and nothing moved the place), a notice of hers still
-- collecting answers could be reminded or withdrawn by nobody, and her
-- working files stayed in her Workspace, which nobody opens.
--
--   §1 A signature waiting on her is signed, from the day after her last day,
--      by her post's next holder: for a place titled Class teacher, the
--      Class teacher that day of the Section of the document's child, when
--      she was its Class teacher; the principal, when she was the
--      principal; otherwise the admin
--      (signing_place_holder()). Worked out when read: the signer's row stays
--      hers, so moving her last day later gives the place back by itself.
--      The signature records who signed, in the place's role. The issuer
--      can read that the place passed (signings_passed_for_me(), a function
--      of its own) and see it on the signing's page (holder_name).
--   §2 A notice of hers still collecting answers is reminded or withdrawn,
--      from the day after, by the next holder of what it was sent to (a
--      Section's or a child's: the Section's Class teacher; a teaching
--      group's: whoever teaches it; a department's: its head) and by the
--      admin (notice_held_by_me()), who also read what came with it and
--      the files given in answer, and find it among the notices they hold
--      (notices_held_for_me()), never among the notices they sent. Also
--      worked out when read.
--   §3 Her working files pass the day after her last day, when Rahat's clock
--      runs documents_pass_on_leavers() (its step arrives with the code
--      change that follows this migration), to the colleague the admin chose
--      (choose_files_receiver()), else the colleague who took her Class
--      teacher post (notice_plan_changes), else the admin; leaver_files keeps
--      what passed, so a last day moved later gives back what is still with
--      its receiver, and the two read-only days of L10 can find them. Her
--      diary and her chats with Rahat are not files and never pass.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Functions remade with the same
-- signatures and the same answers while nobody's last day has passed with
-- something waiting, and once one has, only rows the deployed app already
-- reads the right way ('sign' for whoever holds the place now); two more keys
-- in a signing page's signers, which it ignores; sent_notices() untouched;
-- a new table and new functions it never calls, signings_passed_for_me()
-- and notices_held_for_me() among them.
--
-- REVERSE: supabase/reverse/20261201140000_leavers_work_passes_on.sql.

set lock_timeout = '10s';

-- ─── §1 signatures ──────────────────────────────────────────────────────────

-- Who holds a signer's place today: the signer, until her last day has
-- passed; then her post's next holder.
create or replace function public.signing_place_holder(p_signer uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  x record;
  v_staff uuid;
  v_left date;
  v_role text;
  v_child uuid;
  v_next uuid;
begin
  select s.id, s.school_id, s.user_id, s.signing_id, s.role_label into x from public.document_signers s where s.id = p_signer;
  if x.id is null or x.user_id is null then
    return x.user_id;
  end if;
  select st.id, st.left_on, st.role into v_staff, v_left, v_role
    from public.staff st where st.user_id = x.user_id and st.school_id = x.school_id;
  if v_staff is null or v_left is null or v_left >= v_today then
    return x.user_id;
  end if;
  -- A place titled "Class teacher", held by the Class teacher on her last day
  -- of a Section the document's child was in: that Section's Class teacher
  -- today. A place under any other title ("Principal", "Vice Principal")
  -- does not follow the Section: a Class teacher who signs a TC as Vice
  -- Principal is followed by the principal or the admin, never by a junior
  -- colleague who took her Section.
  if lower(regexp_replace(btrim(coalesce(x.role_label, '')), '\s+', ' ', 'g')) = 'class teacher' then
    select i.student_id into v_child
      from public.document_signings g
      join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
     where g.id = x.signing_id;
  end if;
  if v_child is not null then
    select nst.user_id into v_next
      from public.responsibility_assignments mine
      join public.enrollments e on e.section_id = mine.section_id and e.school_id = mine.school_id and e.student_id = v_child
      join public.responsibility_assignments now_ct
        on now_ct.section_id = mine.section_id and now_ct.school_id = mine.school_id and now_ct.code = 'class_teacher'
       and now_ct.valid_from <= v_today and (now_ct.valid_to is null or now_ct.valid_to >= v_today)
      join public.staff nst on nst.id = now_ct.staff_id and nst.school_id = now_ct.school_id
     where mine.school_id = x.school_id and mine.staff_id = v_staff and mine.code = 'class_teacher'
       and mine.valid_from <= v_left and (mine.valid_to is null or mine.valid_to >= v_left)
       and nst.user_id is not null and nst.id <> v_staff and (nst.left_on is null or nst.left_on >= v_today)
     order by e.valid_from desc, nst.id
     limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  if v_role = 'principal' then
    select st.user_id into v_next from public.staff st
     where st.school_id = x.school_id and st.role = 'principal' and st.id <> v_staff and st.user_id is not null
       and (st.left_on is null or st.left_on >= v_today)
     order by st.created_at, st.id limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  select st.user_id into v_next from public.staff st
   where st.school_id = x.school_id and st.role = 'admin' and st.user_id is not null
     and (st.left_on is null or st.left_on >= v_today)
   order by st.created_at, st.id limit 1;
  return v_next;
end;
$$;
revoke execute on function public.signing_place_holder(uuid) from public, anon, authenticated, service_role;
comment on function public.signing_place_holder(uuid) is
  'Who signs a signer''s place today: the signer until her last day has passed; then, for a place titled Class teacher, the Class teacher today of the Section of the document''s child, when she was its Class teacher on her last day; else the principal, when she was the principal; else the admin (L7a, #1107). Called only by the signing functions.';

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
revoke execute on function public.signing_code_make(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.signing_code_make(uuid, uuid, uuid, uuid, text) to service_role;
comment on function public.signing_code_make(uuid, uuid, uuid, uuid, text) is
  'For Rahat''s server, before it emails a code: keeps the code''s hash (sha256 of "<id>:<code>") for ten minutes, for whoever holds the place whose turn it is (signing_place_holder()) or the next signature on a family''s copy. At most one code a minute and five an hour for a person. Returns the copy''s signature number (empty for a signer). The service role only.';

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
revoke execute on function public.record_signature(uuid, text, text, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_signature(uuid, text, text, text, text, text, uuid, uuid) to service_role;
comment on function public.record_signature(uuid, text, text, text, text, text, uuid, uuid) is
  'For Rahat''s server, after it appended a stamp to the newest bytes and filed them: records the signature a checked code (used in the last 15 minutes, once) stands for, with the typed name, the exact words agreed, a family''s answer, the IP address, the device, the image placed and the new bytes, in the signing order; a place a leaver held is signed by whoever holds it now (signing_place_holder()), in its role. Answers whether every signature is now in. The service role only.';

create or replace function public.signing_reaches_me(p_signing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.document_signings g
     where g.id = p_signing and public.is_school_staff(g.school_id)
       and (g.sent_by = (select auth.uid())
            or exists (select 1 from public.document_signers x
                        where x.signing_id = g.id and x.user_id = (select auth.uid()))
            -- A place someone signed in a leaver's stead stays readable to them.
            or exists (select 1 from public.document_signatures d
                        join public.document_signers x on x.id = d.signer_id
                        where x.signing_id = g.id and d.user_id = (select auth.uid()))
            -- Whoever holds a leaver's place reaches the signing only while that
            -- place still waits to be signed on an open signing, never what she
            -- signed herself or a signing that is over (L7a).
            or (g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
                and exists (select 1 from public.document_signers x
                             where x.signing_id = g.id
                               and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
                               and public.signing_place_holder(x.id) = (select auth.uid())))
            or public.issued_document_readable(g.issue_id))
  );
$$;
revoke execute on function public.signing_reaches_me(uuid) from public, anon;
grant execute on function public.signing_reaches_me(uuid) to authenticated;
comment on function public.signing_reaches_me(uuid) is
  'Whether the signed-in member of staff may read a signing: its sender, a signer, whoever signed a place on it, whoever holds a leaver''s place still to sign on an open signing (signing_place_holder()), or whoever may read its issue (issued_document_readable()), while current staff of the school.';

create or replace function public.signings_waiting_for_me(p_school_id uuid)
returns table (signing_id uuid, issue_id uuid, number text, title text, waiting_for text, role_label text, sent_by_name text, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, i.id, i.number, i.title, 'sign', x.role_label,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signers x
    join public.document_signings g on g.id = x.signing_id
    join public.issued_documents i on i.id = g.issue_id
   where public.signing_place_holder(x.id) = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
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
  'What waits for the signed-in member of staff at a school: each signing whose turn is theirs (sign), including a place a leaver held that they hold now (signing_place_holder()), and each of their own signings everyone has signed, waiting for their tap or for completion (complete). Oldest first.';

-- On the issuer's own signings, the first place a leaver held that someone
-- else now holds, still to sign. Its own function, not a third kind of row in
-- signings_waiting_for_me(): the app deployed before this migration turns
-- every row that is not 'complete' into "Sign", so a new kind there would ask
-- the issuer to sign a place that is not theirs (expand, then migrate).
create or replace function public.signings_passed_for_me(p_school_id uuid)
returns table (signing_id uuid, issue_id uuid, number text, title text, waiting_for text, role_label text, sent_by_name text, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  -- Their own signing with a place a leaver held still to sign: whoever holds it now signs it (L7a).
  select g.id, i.id, i.number, i.title, 'passed', x.role_label,
         (select st.full_name from public.staff st where st.user_id = g.sent_by and st.school_id = g.school_id limit 1),
         g.sent_at
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id
    join public.document_signers x on x.signing_id = g.id
   where g.sent_by = (select auth.uid()) and g.school_id = p_school_id and public.is_school_staff(p_school_id)
     and g.printed_at is not null and g.completed_at is null and g.withdrawn_at is null
     and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
     and public.signing_place_holder(x.id) is distinct from x.user_id
     and public.signing_place_holder(x.id) is not null
     -- One item a signing: its first such place.
     and not exists (select 1 from public.document_signers y
                      where y.signing_id = g.id and y.position < x.position
                        and not exists (select 1 from public.document_signatures d where d.signer_id = y.id)
                        and public.signing_place_holder(y.id) is distinct from y.user_id
                        and public.signing_place_holder(y.id) is not null)
   order by 8;
$$;
revoke execute on function public.signings_passed_for_me(uuid) from public, anon;
grant execute on function public.signings_passed_for_me(uuid) to authenticated;
comment on function public.signings_passed_for_me(uuid) is
  'On the signed-in member of staff''s own signings at a school, the first place a leaver held that her post''s next holder or the admin now holds, still to sign (passed), so the issuer knows who signs it. Oldest first. L7a, #1107.';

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
                    -- Who signs the place now: a leaver's place passes to her post's next holder (L7a).
                    'holder_id', case when d.id is null then public.signing_place_holder(x.id) else d.user_id end,
                    'holder_name', (select st.full_name from public.staff st
                                     where st.user_id = case when d.id is null then public.signing_place_holder(x.id) else d.user_id end
                                       and st.school_id = x.school_id limit 1),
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
       where x.signing_id = g.id and public.signing_place_holder(x.id) = (select auth.uid())
         and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)
       order by x.position limit 1
    ) me on true
   where g.id = p_signing and public.signing_reaches_me(g.id);
$$;
revoke execute on function public.signing_page(uuid) from public, anon;
grant execute on function public.signing_page(uuid) to authenticated;
comment on function public.signing_page(uuid) is
  'A signing as its sender, a signer or whoever may read its issue sees it: the issue''s number, title, kind and date, who sent it, how it completes, where it stands (printing, waiting, complete, withdrawn), the newest bytes'' path, the signed-in person''s next unsigned place and whether it is their turn, and each signer in order with their name and who holds the place now (holder_id, holder_name: whoever signed it, or for a leaver''s place still to sign her post''s next holder), when they signed and where their stamp goes.';

-- ─── §2 notices still collecting answers ────────────────────────────────────

-- Whether the signed-in person holds a notice whose sender's last day has
-- passed: the admin, or the next holder of what it was sent to.
create or replace function public.notice_held_by_me(p_notice uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  n record;
  v_me uuid;
begin
  select nt.id, nt.school_id, nt.audience, nt.section_id, nt.teaching_group_id, nt.department_id, nt.student_id,
         nt.withdrawn_at, nt.due_on, st.id as sender, st.left_on
    into n
    from public.notices nt
    join public.staff st on st.school_id = nt.school_id
     and (st.id = nt.sender_staff_id or (nt.sender_staff_id is null and st.user_id = nt.sender_user_id))
   where nt.id = p_notice
   limit 1;
  if n.id is null or n.left_on is null or n.left_on >= v_today then
    return false;
  end if;
  -- Only a notice still collecting answers passes; the rest stay as she left them.
  if n.withdrawn_at is not null or n.due_on is null or n.due_on < v_today then
    return false;
  end if;
  v_me := public.my_staff_id(n.school_id);
  if v_me is null or v_me = n.sender then
    return false;
  end if;
  if public.is_admin(n.school_id) then
    return true;
  end if;
  return case
    when n.audience = 'section' or n.audience = 'child' then exists (
      select 1 from public.responsibility_assignments ct
       where ct.school_id = n.school_id and ct.staff_id = v_me and ct.code = 'class_teacher'
         and ct.valid_from <= v_today and (ct.valid_to is null or ct.valid_to >= v_today)
         and ct.section_id in (
           select n.section_id where n.audience = 'section'
           union all
           select e.section_id from public.enrollments e
            where e.school_id = n.school_id and e.student_id = n.student_id and n.audience = 'child'
              and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)))
    when n.audience = 'group' then exists (
      select 1 from public.lessons l
       where l.school_id = n.school_id and l.teaching_group_id = n.teaching_group_id and l.staff_id = v_me
         and l.valid_from <= v_today and (l.valid_to is null or l.valid_to >= v_today))
    when n.audience = 'staff_department' then exists (
      select 1 from public.department_members m
       where m.school_id = n.school_id and m.department_id = n.department_id and m.staff_id = v_me and m.is_head
         and m.head_from <= v_today
         and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_today)
    else false
  end;
end;
$$;
revoke execute on function public.notice_held_by_me(uuid) from public, anon;
grant execute on function public.notice_held_by_me(uuid) to authenticated;
comment on function public.notice_held_by_me(uuid) is
  'Whether the signed-in member of staff holds a notice still collecting answers (not withdrawn, due today or later) whose sender''s last day has passed, to remind about it or withdraw it: the admin, or the next holder of what it was sent to (a Section''s or a child''s: the Section''s Class teacher today; a teaching group''s: whoever teaches it today; a department''s: its head today). L7a, #1109.';

create or replace function public.remind_notice(p_notice_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_left integer;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and (n.id in (select public.notices_i_sent()) or public.notice_held_by_me(n.id))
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
  'The sender, still staff of the school (or, once a sender''s last day has passed, her post''s next holder or the admin: notice_held_by_me()), reminds once a notice with a deadline that still stands: to staff, everyone not done (how many, never who); to parents, the families not done that have a parent on Rahat today. Returns how many it reminded.';

create or replace function public.withdraw_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and (n.id in (select public.notices_i_sent()) or public.notice_held_by_me(n.id));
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
  'The sender, still staff of the school, withdraws their notice, once (once their last day has passed, their post''s next holder or the admin does: notice_held_by_me()); a notice loaded from the school''s history is withdrawn by the member of staff it names.';

create or replace function public.notice_done_count(p_notice_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(r.id)::integer
  from public.notices n
  left join public.notice_recipients r
    on r.notice_id = n.id and r.school_id = n.school_id and r.done_at is not null
  where n.id = p_notice_id
    and (
      n.id in (select public.notices_i_sent())
      or public.notice_held_by_me(n.id)
      or n.school_id in (select public.schools_i_admin())
      or n.school_id in (select public.schools_i_principal())
    )
  group by n.id;
$$;
revoke execute on function public.notice_done_count(uuid) from public, anon;
grant execute on function public.notice_done_count(uuid) to authenticated;
comment on function public.notice_done_count(uuid) is
  'How many of those a notice reached have pressed Done, a family counting once: a number for its sender (or, after a sender''s last day, whoever holds her notice: notice_held_by_me()), the school''s principal and its admin, and null for anyone else. Never who (decision 19; #743).';

-- The notices the signed-in person holds for a sender whose last day has
-- passed, as one list: a policy reads it once (as it reads
-- notices_i_sent()), so every other notice row costs nothing extra. Only a
-- leaver's notices still collecting answers are looked at.
create or replace function public.notices_i_hold() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select nt.id
    from public.notices nt
    join public.staff st on st.school_id = nt.school_id
     and (st.id = nt.sender_staff_id or (nt.sender_staff_id is null and st.user_id = nt.sender_user_id))
   where st.left_on < (now() at time zone 'Asia/Kolkata')::date
     and nt.withdrawn_at is null and nt.due_on >= (now() at time zone 'Asia/Kolkata')::date
     and public.notice_held_by_me(nt.id);
$$;
revoke execute on function public.notices_i_hold() from public, anon;
grant execute on function public.notices_i_hold() to authenticated;
comment on function public.notices_i_hold() is
  'The notices still collecting answers of a sender whose last day has passed that the signed-in person holds (notice_held_by_me()), for the notices policies to read once. L7a, #1109.';

-- The notices the signed-in person holds for colleagues whose last day has
-- passed, for their Notices page, with each one's sender. A function of its
-- own, not more rows of sent_notices(): the app deployed before this
-- migration lists every row of that as "Notices you sent" (expand, then
-- migrate).
create or replace function public.notices_held_for_me(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, title text, sent_at timestamptz,
  due_on date, level text, asks_reply boolean, withdrawn_at timestamptz,
  recipient_count integer, no_sign_in_count integer, done_count integer, reply_count integer,
  sender_name text
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.audience, n.audience_label, n.title, n.sent_at,
         n.due_on, n.level, n.asks_reply, n.withdrawn_at,
         n.recipient_count, n.no_sign_in_count,
         (select count(*) from public.notice_recipients r
           where r.notice_id = n.id and r.school_id = n.school_id and r.done_at is not null)::integer,
         (select count(*) from public.notice_recipients r
           where r.notice_id = n.id and r.school_id = n.school_id and r.reply_text is not null)::integer,
         n.sender_name
  from public.notices n
  where n.school_id = s
    and n.id in (select public.notices_i_hold())
    and public.is_school_staff(s)
  order by n.sent_at desc;
$$;
revoke execute on function public.notices_held_for_me(uuid) from public, anon;
grant execute on function public.notices_held_for_me(uuid) to authenticated;
comment on function public.notices_held_for_me(uuid) is
  'The notices still collecting answers of a sender whose last day has passed that the signed-in member of staff holds in a school (notices_i_hold()), with the counts sent_notices() gives and the sender''s name. Never part of sent_notices(), which lists only the notices they sent. L7a, #1109.';

drop policy notices_sender_principal_or_admin_read on public.notices;
create policy notices_sender_principal_or_admin_read on public.notices for select
  to authenticated
  using (
    id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
    -- A leaver's notice, for her post's next holder (L7a).
    or id in (select public.notices_i_hold())
  );

drop policy notice_recipients_family_rows_read on public.notice_recipients;
create policy notice_recipients_family_rows_read on public.notice_recipients for select
  to authenticated
  using (
    student_id is not null
    and (
      notice_id in (select public.notices_i_sent())
      or school_id in (select public.schools_i_admin())
      or school_id in (select public.schools_i_principal())
      -- A leaver's notice still collecting answers, for her post's next holder (L7a).
      or notice_id in (select public.notices_i_hold())
    )
  );

-- What came with a held notice, and the files colleagues gave in answer to a
-- held department notice: the holder reads them as its sender did, since she
-- reminds about it and withdraws it (L7a).
drop policy notice_attachments_read on public.notice_attachments;
create policy notice_attachments_read on public.notice_attachments for select to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
    or public.notice_reaches_me(notice_id)
    or notice_id in (select public.notices_i_hold())
  );

drop policy notice_files_read on public.notice_files;
create policy notice_files_read on public.notice_files for select to authenticated
  using (
    given_by = (select auth.uid())
    or notice_id in (select public.notices_i_sent())
    or notice_id in (select public.notices_i_hold())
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
          -- A leaver's notice, for whoever holds it now (L7a).
          or nf.notice_id in (select public.notices_i_hold())
          or (nf.student_id is not null and public.is_school_staff(nf.school_id)
              and (public.is_admin(nf.school_id)
                   or nf.school_id in (select public.schools_i_principal())
                   or nf.student_id in (select public.children_in_scope('pupils.details')))))
   order by nf.given_at desc;
$$;
revoke execute on function public.notice_files_given(uuid) from public, anon;
grant execute on function public.notice_files_given(uuid) to authenticated;
comment on function public.notice_files_given(uuid) is
  'The files given to a notice, newest first, with who gave them (the child, or the member of staff), the file''s name and its path: every one for the notice''s sender, and after a sender''s last day for whoever holds her notice (notices_i_hold()); a family''s upload also for the admin, the principal and staff who may read the child. A member of staff''s submission is otherwise the private reply to the sender alone.';

-- ─── §3 working files ───────────────────────────────────────────────────────

create table public.leaver_files (
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The member of staff who is leaving.
  staff_id uuid not null,
  -- The colleague the admin chose to receive her working files, if any.
  chosen_id uuid,
  chosen_by uuid references auth.users(id) on delete set null,
  chosen_at timestamptz,
  -- What passed, to whom, when: the documents' ids, for a last day moved
  -- later (given back) and for her two read-only days (L10).
  passed_to uuid references auth.users(id) on delete set null,
  passed_at timestamptz,
  passed_documents uuid[] not null default '{}',
  primary key (school_id, staff_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (chosen_id, school_id) references public.staff (id, school_id),
  constraint leaver_files_chosen_check check ((chosen_id is null) = (chosen_at is null)),
  constraint leaver_files_passed_check check (passed_at is not null or cardinality(passed_documents) = 0)
);
comment on table public.leaver_files is
  'A leaving member of staff''s working files: the colleague the admin chose to receive them, and what passed to whom on the day after her last day (documents_pass_on_leavers()). Read by the admin; written only by its functions. L7a, #1108.';
alter table public.leaver_files enable row level security;
create index leaver_files_chosen_idx on public.leaver_files (chosen_id);
grant select on public.leaver_files to authenticated;
create policy leaver_files_admin_read on public.leaver_files for select
  to authenticated
  using (school_id in (select public.schools_i_admin()));

-- The admin chooses who receives a member of staff's working files after
-- her last day (null: whoever takes her Class teacher post, else the admin).
create or replace function public.choose_files_receiver(p_school uuid, p_staff uuid, p_receiver uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin chooses who receives a person''s files'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school)
     or (p_receiver is not null and (p_receiver = p_staff or not exists (
          select 1 from public.staff st where st.id = p_receiver and st.school_id = p_school and st.user_id is not null
            and st.role <> 'admin' and st.left_on is null))) then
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
  'The admin chooses the colleague (current staff with no last day, not the admin) who receives a member of staff''s working files the day after her last day, or clears the choice; refused once they have passed. L7a, #1108.';

-- Whom a leaver's files pass to today: the colleague the admin chose, else
-- the colleague who took her Class teacher post with Apply, else the admin.
-- The admin's choice comes first: it is made for these files, so it is never
-- silently overruled by the hand-over of a post.
create or replace function public.leaver_files_receiver(p_school uuid, p_staff uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select coalesce(
    (select st.user_id from public.leaver_files lf
       join public.staff st on st.id = lf.chosen_id and st.school_id = lf.school_id, today
      where lf.school_id = p_school and lf.staff_id = p_staff
        and st.user_id is not null and (st.left_on is null or st.left_on >= today.d)),
    (select st.user_id from public.notice_plan_changes c
       join public.staff st on st.id = c.staff_id and st.school_id = c.school_id, today
      where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher' and c.last_change <> 'given_back'
        and st.user_id is not null and (st.left_on is null or st.left_on >= today.d)
      order by c.applied_at, c.id limit 1),
    (select st.user_id from public.staff st, today
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null
        and (st.left_on is null or st.left_on >= today.d)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver(uuid, uuid) is
  'Who receives a member of staff''s working files after her last day: the colleague the admin chose (leaver_files), else the colleague who took her Class teacher post (notice_plan_changes), else the admin. Called only by the files functions (it names an account, so nobody calls it directly). L7a.';

-- Rahat's clock, each hour: the working files of everyone whose last day has
-- passed move to their receiver, once.
create or replace function public.documents_pass_on_leavers(p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v record;
  v_to uuid;
  v_docs uuid[];
  v_done integer := 0;
begin
  for v in
    select st.id, st.school_id, st.user_id
      from public.staff st
     where st.left_on < v_today and st.user_id is not null
       -- Someone whose files have nobody to go to waits, without holding up the rest.
       and public.leaver_files_receiver(st.school_id, st.id) is distinct from st.user_id
       and public.leaver_files_receiver(st.school_id, st.id) is not null
       and exists (select 1 from public.workspace_documents d where d.school_id = st.school_id and d.owner_id = st.user_id)
       and not exists (select 1 from public.leaver_files lf where lf.school_id = st.school_id and lf.staff_id = st.id and lf.passed_at is not null)
     order by st.left_on, st.id
     limit greatest(coalesce(p_limit, 0), 0)
     -- Her Save of a later last day at this moment is waited for.
     for no key update of st
  loop
    v_to := public.leaver_files_receiver(v.school_id, v.id);
    if v_to is null or v_to = v.user_id then
      continue;
    end if;
    with moved as (
      update public.workspace_documents d set owner_id = v_to, locked_by = null, locked_until = null
       where d.school_id = v.school_id and d.owner_id = v.user_id
      returning d.id
    )
    select coalesce(array_agg(moved.id order by moved.id), '{}') into v_docs from moved;
    -- The receiver's own shares on them stay, so a later last day that gives
    -- the files back leaves the receiver what they could open before.
    insert into public.leaver_files (school_id, staff_id, passed_to, passed_at, passed_documents)
    values (v.school_id, v.id, v_to, now(), v_docs)
    on conflict (school_id, staff_id) do update
      set passed_to = excluded.passed_to, passed_at = excluded.passed_at, passed_documents = excluded.passed_documents;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v.school_id, null, 'staff', v.id, 'staff.files_passed', jsonb_build_object('documents', cardinality(v_docs)));
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
revoke execute on function public.documents_pass_on_leavers(integer) from public, anon, authenticated;
grant execute on function public.documents_pass_on_leavers(integer) to service_role;
comment on function public.documents_pass_on_leavers(integer) is
  'For Rahat''s clock: the working files of each member of staff whose last day has passed (at most p_limit people a call) move to leaver_files_receiver(), once, kept in leaver_files. Returns how many people''s files moved. The service role only. L7a, #1108.';

-- A last day moved later or cleared: the files that passed and are still
-- with their receiver come back, and may pass again after the new day.
create or replace function public.leaver_files_come_back() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lf public.leaver_files%rowtype;
begin
  select * into lf from public.leaver_files f where f.school_id = new.school_id and f.staff_id = new.id and f.passed_at is not null for update;
  if lf.staff_id is null or new.user_id is null
     or (new.left_on is not null and new.left_on < (now() at time zone 'Asia/Kolkata')::date) then
    return null;
  end if;
  update public.workspace_documents d set owner_id = new.user_id, locked_by = null, locked_until = null
   where d.school_id = new.school_id and d.id = any (lf.passed_documents) and d.owner_id = lf.passed_to;
  update public.leaver_files f set passed_to = null, passed_at = null, passed_documents = '{}'
   where f.school_id = new.school_id and f.staff_id = new.id;
  return null;
end;
$$;
revoke execute on function public.leaver_files_come_back() from public, anon, authenticated, service_role;
comment on function public.leaver_files_come_back() is
  'A last day moved later or cleared: her working files that passed and are still with their receiver come back to her (L7a). Fired only by its trigger on staff.';

create trigger leaver_files_come_back
  after update of left_on on public.staff
  for each row
  when (old.left_on is not null and (new.left_on is null or new.left_on > old.left_on))
  execute function public.leaver_files_come_back();
