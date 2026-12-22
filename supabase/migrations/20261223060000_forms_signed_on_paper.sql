-- A family's form signed on paper (should-have a80; docs/documents.md,
-- section 4, "A form families sign"). Harsh, 22 December 2026, option (a):
-- a family that returns the printed slip signed in ink is recorded on the
-- notice itself. Beside the child under "Families who haven't done it",
-- whoever follows that family's answer (the notice's sender, its holder once
-- the sender has left, the principal, the admin, and the child's Class
-- teacher) presses "Signed on paper", keeps a photo or scan of the slip and
-- says whether the family gave consent; the family then counts as done, and
-- the photo is kept with the child's signed forms.
--
-- What this adds:
--   1. forms_signed_on_paper, write-once: the notice, the form, the child,
--      the answer ticked in ink, the photo, who recorded it and when. The
--      newest row for a child counts, so a slip recorded with the wrong
--      answer is recorded again.
--   2. record_signed_on_paper(), the one way in; paper_form_notices() for
--      "Your Class", where the Class teacher reads no notice's attachments;
--      child_forms_signed_on_paper() for the child's page.
--   3. kept in step: a notice's Done (notice_done_waits()) and a family's
--      upload (give_notice_file()) accept the paper as the family's
--      signature; a parent starts no signed copy on Rahat once the paper is
--      recorded (start_signed_copy()); the clock never erases the photo
--      (documents_file_in_use()); a parent's notice says it was signed on
--      paper (family_notice_items(), which gains two columns).

set lock_timeout = '10s';

-- ─── 1. the record ──────────────────────────────────────────────────────────

create table public.forms_signed_on_paper (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The notice that asked the family to sign, and the issued form it carried.
  notice_id uuid not null,
  issue_id uuid not null,
  student_id uuid not null,
  -- What the family ticked in ink: consent, or no consent (an answer, as on
  -- Rahat, never a refusal to answer).
  answer text not null,
  -- The photo or scan of the signed slip: a JPEG, PNG or PDF the member of
  -- staff uploaded.
  file_id uuid not null,
  recorded_by uuid references auth.users(id) on delete set null,
  -- The moment the row was written, not the start of its transaction, so a
  -- second record made in the same go still reads as the newer one.
  recorded_at timestamptz not null default clock_timestamp(),
  unique (id, school_id),
  unique (file_id),
  foreign key (notice_id, school_id) references public.notices (id, school_id),
  foreign key (issue_id, school_id) references public.issued_documents (id, school_id),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint forms_signed_on_paper_answer_check check (answer in ('consent', 'no_consent'))
);
comment on table public.forms_signed_on_paper is
  'A family''s form signed on paper (Harsh, 22 December 2026, option a): the notice that asked, its form, the child, the answer ticked in ink, the photo or scan of the slip, and who recorded it and when. The newest row for a child counts; rows are never changed or deleted. Written only by record_signed_on_paper(). Read by the child''s confirmed parents, and by current staff who recorded it, sent or hold the notice, issued the form, may read the child (pupils.details), or are the principal or the admin (paper_form_readable()).';
alter table public.forms_signed_on_paper enable row level security;
create index forms_signed_on_paper_notice_idx on public.forms_signed_on_paper (notice_id, student_id, recorded_at desc);
create index forms_signed_on_paper_student_idx on public.forms_signed_on_paper (student_id, school_id);
create index forms_signed_on_paper_school_idx on public.forms_signed_on_paper (school_id);
create index forms_signed_on_paper_issue_idx on public.forms_signed_on_paper (issue_id);

-- Write-once, as a signed copy and a file given to a notice are: only the
-- recorder's account going away empties who recorded it.
create or replace function public.forms_signed_on_paper_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a form signed on paper is never deleted'
      using errcode = 'insufficient_privilege', hint = 'paper_record';
  end if;
  if (to_jsonb(new) - 'recorded_by') is distinct from (to_jsonb(old) - 'recorded_by')
     or (new.recorded_by is not null and new.recorded_by is distinct from old.recorded_by) then
    raise exception 'a form signed on paper is kept as it was recorded (record %)', old.id
      using errcode = 'insufficient_privilege', hint = 'paper_record';
  end if;
  return new;
end;
$$;
revoke execute on function public.forms_signed_on_paper_guard() from public, anon, authenticated, service_role;
create trigger forms_signed_on_paper_guard before update or delete on public.forms_signed_on_paper
  for each row execute function public.forms_signed_on_paper_guard();

-- ─── 2. who follows a family's answer, and who reads the record ─────────────

-- Whether the signed-in member of staff follows this family's answer to a
-- notice: those notice_waiting_families() shows the families waiting to (its
-- sender, the principal and the admin every family; the Class teacher today
-- of the Section the child is in today, that child's), and the notice's
-- holder once the sender has left (L7a), as the sender (that list does not
-- show the holder yet, #1545).
create or replace function public.paper_form_follower(p_notice uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.notices n
     where n.id = p_notice and public.is_school_staff(n.school_id)
       and (n.id in (select public.notices_i_sent())
            or n.id in (select public.notices_i_hold())
            or n.school_id in (select public.schools_i_admin())
            or n.school_id in (select public.schools_i_principal())
            or exists (
              select 1
                from public.enrollments e
                join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
                join public.my_responsibilities() mr
                  on mr.school_id = e.school_id and mr.code = 'class_teacher' and mr.section_id = e.section_id
               where e.school_id = n.school_id and e.student_id = p_student
                 and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
                 and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)))
  );
$$;
revoke execute on function public.paper_form_follower(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.paper_form_follower(uuid, uuid) is
  'Whether the signed-in member of staff follows the family''s answer to a notice: its sender or holder, the principal, the admin, or the Class teacher today of the child''s Section today. Called only by the paper-form functions.';

-- Whether the signed-in person may read a form signed on paper: the child's
-- confirmed parents; current staff who recorded it, sent or hold the notice,
-- issued the form, may read the child by the details rule, or are the
-- principal or the admin (as signed_copy_readable() and notice_files_read).
create or replace function public.paper_form_readable(p_paper uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forms_signed_on_paper p
      join public.issued_documents i on i.id = p.issue_id
     where p.id = p_paper
       and (public.is_guardian_of(p.school_id, p.student_id)
            or (public.is_school_staff(p.school_id)
                and (p.recorded_by = (select auth.uid())
                     or public.is_admin(p.school_id)
                     or p.school_id in (select public.schools_i_principal())
                     or i.issued_by = (select auth.uid())
                     or p.notice_id in (select public.notices_i_sent())
                     or p.notice_id in (select public.notices_i_hold())
                     or p.student_id in (select public.children_in_scope('pupils.details')))))
  );
$$;
revoke execute on function public.paper_form_readable(uuid) from public, anon;
grant execute on function public.paper_form_readable(uuid) to authenticated;
comment on function public.paper_form_readable(uuid) is
  'Whether the signed-in person may read a form signed on paper: the child''s confirmed parents, or current staff who recorded it, sent or hold the notice, issued the form, may read the child (pupils.details), or are the principal or the admin.';

grant select on public.forms_signed_on_paper to authenticated;
create policy forms_signed_on_paper_read on public.forms_signed_on_paper for select to authenticated
  using (public.paper_form_readable(id));

-- ─── 3. the write ───────────────────────────────────────────────────────────

-- A member of staff who follows the family records their form signed on
-- paper: the notice (not withdrawn) carries a form each family signs and
-- reached the child; the family has not finished signing it on Rahat; the
-- photo is a JPEG, PNG or PDF of up to 10 MB they uploaded to this school
-- (record_upload()) that nothing else holds. The family is then done, once
-- any file the notice also asks for is given.
create or replace function public.record_signed_on_paper(p_notice uuid, p_student uuid, p_file uuid, p_answer text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  n public.notices%rowtype;
  a public.notice_attachments%rowtype;
  v_id uuid;
begin
  select * into n from public.notices x where x.id = p_notice;
  select * into a from public.notice_attachments x where x.notice_id = p_notice;
  if v_me is null or n.id is null or p_student is null
     or not exists (select 1 from public.notice_recipients r where r.notice_id = n.id and r.student_id = p_student)
     or not public.paper_form_follower(n.id, p_student) then
    raise exception 'you do not follow that family''s answer to this notice'
      using errcode = 'insufficient_privilege', hint = 'paper_not_yours';
  end if;
  if a.families_sign is null or n.withdrawn_at is not null then
    raise exception 'that notice asks for no signature, or was withdrawn'
      using errcode = 'check_violation', hint = 'paper_no_form';
  end if;
  if p_answer is null or p_answer not in ('consent', 'no_consent') then
    raise exception 'a family''s answer is consent or no consent'
      using errcode = 'check_violation', hint = 'paper_answer';
  end if;
  -- A family's answers on one notice are kept one at a time (as
  -- give_notice_file() and complete_signed_copy() do), so a signing that
  -- finishes on Rahat at the same moment is seen here.
  perform 1 from public.notice_recipients r where r.notice_id = n.id and r.student_id = p_student for update;
  if exists (
    select 1 from public.signed_copies c
     where c.notice_id = n.id and c.student_id = p_student and c.completed_at is not null
  ) then
    raise exception 'this family has signed the form on Rahat'
      using errcode = 'check_violation', hint = 'paper_signed_on_rahat';
  end if;
  if not exists (
    select 1 from public.files f
     where f.id = p_file and f.school_id = n.school_id and f.uploaded_by = v_me and f.erasing_since is null
       and split_part(f.storage_path, '/', 2) = 'uploads'
       and f.content_type in ('image/jpeg', 'image/png', 'application/pdf') and f.size_bytes <= 10485760
  ) or public.documents_file_in_use(p_file) then
    raise exception 'the signed slip is a photo or PDF of up to 10 MB that you uploaded'
      using errcode = 'check_violation', hint = 'paper_file';
  end if;
  insert into public.forms_signed_on_paper (school_id, notice_id, issue_id, student_id, answer, file_id, recorded_by)
  values (n.school_id, n.id, a.issue_id, p_student, p_answer, p_file, v_me)
  returning id into v_id;
  -- Done follows once the notice has everything it asked of this family:
  -- when it also asks for a file, the upload too.
  update public.notice_recipients r set done_at = now(), done_by = v_me
   where r.notice_id = n.id and r.student_id = p_student and r.done_at is null
     and (a.asks_file is null or exists (
       select 1 from public.notice_files nf where nf.notice_id = n.id and nf.student_id = p_student
     ));
  return v_id;
end;
$$;
revoke execute on function public.record_signed_on_paper(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.record_signed_on_paper(uuid, uuid, uuid, text) to authenticated;
comment on function public.record_signed_on_paper(uuid, uuid, uuid, text) is
  'A member of staff who follows the family''s answer (paper_form_follower()) records their form signed on paper, for a child a notice (not withdrawn) carrying a form families sign reached and whose family has not finished signing it on Rahat: the answer ticked in ink and a photo or PDF of the slip of up to 10 MB they uploaded that nothing else holds. The newest counts, and the family is marked done once any file the notice also asks for is given. Returns the record.';

-- ─── 4. the readers ─────────────────────────────────────────────────────────

-- For "Your Class": which of these notices carry a form each family signs,
-- not withdrawn, and reached a family the signed-in member of staff follows,
-- so "Signed on paper" is offered beside those families.
create or replace function public.paper_form_notices(p_notices uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select n.id
    from public.notices n
    join public.notice_attachments a on a.notice_id = n.id and a.families_sign is not null
   where n.id = any (p_notices) and n.withdrawn_at is null
     and exists (
       select 1 from public.notice_recipients r
        where r.notice_id = n.id and r.student_id is not null
          and public.paper_form_follower(n.id, r.student_id)
     );
$$;
revoke execute on function public.paper_form_notices(uuid[]) from public, anon;
grant execute on function public.paper_form_notices(uuid[]) to authenticated;
comment on function public.paper_form_notices(uuid[]) is
  'Which of the notices given carry a form each family signs, are not withdrawn, and reached a family whose answer the signed-in member of staff follows (paper_form_follower()), for "Signed on paper" on "Your Class".';

-- A child's forms signed on paper, the newest for each notice, for whoever may
-- read them (paper_form_readable()): the form, its notice, the answer, when
-- and the photo's path and type.
create or replace function public.child_forms_signed_on_paper(p_student uuid)
returns table (
  paper_id uuid, notice_id uuid, notice_title text, issue_id uuid, issue_number text, issue_title text,
  answer text, recorded_at timestamptz, storage_path text, content_type text
)
language sql stable security definer set search_path = '' as $$
  select x.id, x.notice_id, x.notice_title, x.issue_id, x.issue_number, x.issue_title,
         x.answer, x.recorded_at, x.storage_path, x.content_type
    from (
      select distinct on (p.notice_id)
             p.id, p.notice_id, n.title as notice_title, i.id as issue_id, i.number as issue_number, i.title as issue_title,
             p.answer, p.recorded_at, f.storage_path, f.content_type
        from public.forms_signed_on_paper p
        join public.notices n on n.id = p.notice_id
        join public.issued_documents i on i.id = p.issue_id
        join public.files f on f.id = p.file_id
       where p.student_id = p_student and public.paper_form_readable(p.id)
       order by p.notice_id, p.recorded_at desc, p.id
    ) x
   order by x.recorded_at desc, x.id;
$$;
revoke execute on function public.child_forms_signed_on_paper(uuid) from public, anon;
grant execute on function public.child_forms_signed_on_paper(uuid) to authenticated;
comment on function public.child_forms_signed_on_paper(uuid) is
  'A child''s forms signed on paper, the newest for each notice, for whoever may read them (paper_form_readable()): the form''s number and title, the notice that asked, the answer ticked in ink, when it was recorded and the photo''s path and type. Newest first.';

-- As 20261111060000 made it, and two more columns: when the school recorded
-- the family's form signed on paper, newest, and the answer it shows.
drop function public.family_notice_items();
create function public.family_notice_items()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, title text, due_on date, withdrawn boolean,
  issue_id uuid, issue_number text, issue_title text, issue_path text,
  families_sign smallint, copy_id uuid, signatures_done integer, copy_path text, copy_completed_at timestamptz,
  asks_file text, file_given_at timestamptz, done_at timestamptz,
  paper_at timestamptz, paper_answer text
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.school_id, r.student_id, n.title, n.due_on, n.withdrawn_at is not null,
         i.id, i.number, i.title, fi.storage_path,
         a.families_sign, c.id,
         (select count(*)::integer from public.document_signatures d where d.copy_id = c.id),
         fc.storage_path, c.completed_at,
         a.asks_file,
         (select max(nf.given_at) from public.notice_files nf where nf.notice_id = n.id and nf.student_id = r.student_id),
         r.done_at,
         paper.recorded_at, paper.answer
    from public.notice_attachments a
    join public.notices n on n.id = a.notice_id
    join public.notice_recipients r on r.notice_id = n.id and r.student_id is not null
    left join public.issued_documents i on i.id = a.issue_id
    left join public.files fi on fi.id = i.pdf_file_id
    left join public.signed_copies c on c.notice_id = n.id and c.student_id = r.student_id
    left join public.files fc on fc.id = c.latest_file_id
    left join lateral (
      select p.recorded_at, p.answer from public.forms_signed_on_paper p
       where p.notice_id = n.id and p.student_id = r.student_id
       order by p.recorded_at desc, p.id
       limit 1
    ) paper on true
   where public.is_guardian_of(r.school_id, r.student_id)
     and n.sent_at > now() - interval '1 year'
   order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.family_notice_items() from public, anon;
grant execute on function public.family_notice_items() to authenticated;
comment on function public.family_notice_items() is
  'A confirmed parent''s notices from the last year that carry something, one row per child of theirs a notice reached: its title, deadline and whether it was withdrawn; the issued document with its PDF''s path; whether the family signs it, their copy, how many signatures are in, the copy''s newest bytes and when it completed; the file asked for and when the family last gave one; the family''s Done; and when the school recorded the form signed on paper, with the answer it shows (the newest).';

-- ─── 5. kept in step ────────────────────────────────────────────────────────

-- As 20261111060000 made it, and one more refusal: once the school recorded
-- the family's form signed on paper, the family starts no copy on Rahat.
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
  if exists (select 1 from public.forms_signed_on_paper p where p.notice_id = n.id and p.student_id = p_student) then
    raise exception 'the school recorded this family''s form signed on paper'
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
  'A confirmed parent starts their family''s signed copy of the form a notice (not withdrawn) asks them to sign, for a child of theirs it reached, unless the school recorded the form signed on paper. Answers the same copy again. Returns its id.';

-- As 20261111060000 made it, and the form signed on paper counts as the
-- family's signature when Done follows an upload.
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
  -- everything it asked: when the family also signs, their completed copy,
  -- or their form signed on paper.
  if p_student is null or a.families_sign is null or exists (
    select 1 from public.signed_copies c
     where c.notice_id = n.id and c.student_id = p_student and c.completed_at is not null
  ) or exists (
    select 1 from public.forms_signed_on_paper p where p.notice_id = n.id and p.student_id = p_student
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
  'Gives a file in answer to a notice (not withdrawn): a confirmed parent''s upload for a child of theirs it reached, where it asks for a file; or a member of staff''s PDF of their copy of the template it carried. The file is one the person gave this school; the newest counts, and the notice is marked done for that family or person once it has everything it asked (where the family also signs, once their copy is complete or the school recorded their form signed on paper). Returns the row.';

-- As 20261112200000 made it, and a form signed on paper: the clock never
-- erases the photo of the slip.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file)
      or exists (select 1 from public.forms_signed_on_paper fp where fp.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice, a presentation''s picture or a form signed on paper refers to the file. Called only by the documents functions.';

-- As 20261111060000 made it, and the form signed on paper: a family's Done
-- on a form they sign waits for their completed copy or for the school to
-- record the form signed on paper.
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
    ) and not exists (
      select 1 from public.forms_signed_on_paper p
       where p.notice_id = new.notice_id and p.student_id = new.student_id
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

reset lock_timeout;
