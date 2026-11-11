-- Signing documents (capability 5's signing tail, S1 of six): the records for
-- Rahat's own click-to-sign, for staff and for families, and what a notice
-- may carry for it (an issued form to sign, a template to fill, a file to
-- upload).
--
-- WHY THIS EXISTS. A transfer certificate needs three people's signatures
-- (the Class teacher, the checker, the principal) before it is valid, and a
-- trip consent needs each family's. Today a school prints them, collects ink
-- and files paper nobody can check. The documents plan (docs/documents-plan.md,
-- "Signing", "Parents", "An instruction with a template", decisions 8, 9, 11,
-- 17 and 20, agreed with the owner on 20 and 21 October 2026) and the
-- requests plan (answers 3a and 6a of 9 November 2026) put signing inside
-- Rahat, the DocuSign way: the person is signed in, reads the document, sees
-- the exact words they agree to, types their name and a fresh six-digit code
-- Rahat emails them; there is a signing order; every signer signs the final
-- headed, numbered PDF, each signature appended to its bytes; a certificate
-- of completion is kept as rows and appended at the end; an issued PDF never
-- changes, so a family's signature makes a signed copy of it. This is the
-- signing tail's one database change; the five pull requests after it
-- (/mnt/project-files/step-5/t63/signing-plan.md) only call it.
--
-- WHAT IT DOES.
--   §1 signature_images: a person's photo of their handwritten signature, per
--      school, the newest row in use, never deleted (My details).
--   §2 document_signings, document_signers: an issue the issuer sent for
--      signing, who signs in what order and role, and where each stamp goes.
--      THE ISSUE STAYS UNPRINTED WHILE SIGNATURES ARE COLLECTED: its
--      pdf_file_id is filled by finish_issue() only when the signing
--      completes, with the final bytes. Every reader that treats "printed" as
--      valid (the child's Documents, the family's list, corrections, Show it
--      to the family, the issued PDF route) therefore never shows a document
--      still being signed, or a withdrawn one, as valid, without being
--      rewritten. The bytes printed at sending, and each signature's bytes,
--      are files of their own on the signing.
--   §3 signed_copies: a family's signed copy of an issued form for one child,
--      made by the first signature, complete after one or two (decision 17).
--   §4 document_signatures, signing_codes: the certificate of completion,
--      one write-once row per signature, staff and families alike; and the
--      emailed codes, kept only as hashes, for Rahat's server alone.
--   §5 notice_attachments, notice_copies, notice_files: what a notice
--      carries (an issued document, "Each family signs this", a template
--      copied into each member of staff's Workspace, a file families are
--      asked for) and the files given in answer (a family's upload, a member
--      of staff's submitted PDF). A notice's Done waits for them (§9); a
--      family's reply is kept meanwhile.
--   §6 Who reads what: the rules and their helpers.
--   §7 The writes: sending for signing, the printing, the codes, each
--      signature, completing, withdrawing, a family's copy, a notice that
--      carries something, a file given, a signature image, a family's upload.
--   §8 The readers: what waits for a signer, a signing's page, a family's
--      notice items, a child's signed copies, the files given to a notice,
--      the certificate for Rahat's server, and verify_document() remade to
--      answer "waiting" and "withdrawn" and to list the signed copies.
--   §9 Kept in step: the clock never erases a signature image or a file
--      given to a notice; a working document is not edited while its issue
--      collects signatures; a notice's Done waits for what it asked.
--
-- HINTS raised here: signing_not_issuer, signing_issue, signing_signers,
-- signing_not_found, signing_not_open, signing_turn, signing_code,
-- signing_file, signing_not_ready, signing_image, signing_not_family,
-- signing_copy, signing_record, notice_attachment, notice_file,
-- notice_needs_signing, notice_needs_file, documents_signing.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and new functions; three
-- functions remade with the same signatures (documents_file_in_use() and
-- documents_for_change() refuse nothing they allowed before while no signing
-- exists), verify_document() remade with one more column at the end, which
-- Rahat's check page reads by name and so ignores, and a trigger on
-- notice_recipients that refuses nothing for a notice carrying nothing. The
-- deployed app calls none of the new functions.
--
-- REVERSE: supabase/reverse/20261111060000_signing_documents.sql.

set lock_timeout = '10s';

-- ─── shared checks ──────────────────────────────────────────────────────────

-- Whether a person is current staff of a school today, for the functions
-- Rahat's server calls on a person's behalf (is_school_staff() asks about the
-- signed-in person).
create or replace function public.signing_staff_today(s uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u is not null and exists (
    select 1 from public.staff st
     where st.user_id = u and st.school_id = s
       and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
revoke execute on function public.signing_staff_today(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.signing_staff_today(uuid, uuid) is
  'Whether a person is current staff of the school today, as is_school_staff() asks it of the signed-in person. Called only by the signing functions.';

-- Whether a person is a confirmed parent of a child, as is_guardian_of() asks
-- it of the signed-in person.
create or replace function public.signing_guardian_of(s uuid, stu uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u is not null and exists (
    select 1
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
     where g.user_id = u and sg.school_id = s and sg.student_id = stu
       and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;
revoke execute on function public.signing_guardian_of(uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.signing_guardian_of(uuid, uuid, uuid) is
  'Whether a person is a confirmed parent of the child, as is_guardian_of() asks it of the signed-in person. Called only by the signing functions.';

-- A PDF Rahat's server made and filed itself for this school (never a
-- person's upload).
create or replace function public.signing_server_pdf(s uuid, p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.files f
     where f.id = p_file and f.school_id = s and f.content_type = 'application/pdf'
       and split_part(f.storage_path, '/', 2) in ('issued', 'signing') and f.erasing_since is null
  );
$$;
revoke execute on function public.signing_server_pdf(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.signing_server_pdf(uuid, uuid) is
  'Whether the file is a PDF Rahat''s server stored for the school in its issued or signing folder. Called only by the signing functions.';

-- ─── §1 a person's signature image ──────────────────────────────────────────

create table public.signature_images (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  file_id uuid not null,
  saved_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (file_id, school_id) references public.files (id, school_id)
);
comment on table public.signature_images is
  'A person''s photo of their handwritten signature, uploaded once under My details (docs/documents-plan.md, "Signing"): the newest row for a person and school is the one Rahat places, resized, with the date and time under it; without one, the typed name stands in. Rows are never changed or deleted. Read by the person alone; written by save_signature_image().';
alter table public.signature_images enable row level security;
create index signature_images_user_idx on public.signature_images (user_id, school_id, saved_at desc);
create index signature_images_school_idx on public.signature_images (school_id);
create index signature_images_file_idx on public.signature_images (file_id);

-- ─── §2 an issue sent for signing ───────────────────────────────────────────

create table public.document_signings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The issue, numbered and dated by start_issue(); unprinted until this
  -- signing completes. One signing an issue: a changed document is
  -- withdrawn and sent as a new issue, whose signing starts again.
  issue_id uuid not null unique,
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  -- How it completes: the issuer's own signature as the last signer, or the
  -- issuer's tap once everyone has signed (decision 8).
  completes text not null,
  -- "Show it to <child>'s family on Rahat", done when it completes.
  show_family boolean not null default false,
  -- The bytes printed once at sending (with the header, number, date and
  -- check strip), and the newest bytes, each signature appended to them.
  first_file_id uuid,
  latest_file_id uuid,
  printed_at timestamptz,
  tapped_at timestamptz,
  tapped_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users(id) on delete set null,
  unique (id, school_id),
  foreign key (issue_id, school_id) references public.issued_documents (id, school_id),
  foreign key (first_file_id, school_id) references public.files (id, school_id),
  foreign key (latest_file_id, school_id) references public.files (id, school_id),
  constraint document_signings_completes_check check (completes in ('issuer_signs', 'issuer_taps')),
  constraint document_signings_printed_check check (
    (first_file_id is null) = (printed_at is null) and (first_file_id is null) = (latest_file_id is null)
  ),
  constraint document_signings_end_check check (completed_at is null or withdrawn_at is null),
  constraint document_signings_completed_check check (completed_at is null or printed_at is not null),
  constraint document_signings_tapped_check check (tapped_at is not null or tapped_by is null),
  constraint document_signings_withdrawn_check check (withdrawn_at is not null or withdrawn_by is null)
);
comment on table public.document_signings is
  'An issued document its issuer sent for signing (decisions 8 and 9): how it completes, whether the family sees it then, the bytes printed once at sending and the newest bytes with each signature appended, the issuer''s tap, and when it completed or was withdrawn. While it is open or withdrawn, its issue stays unprinted and so is never valid; completing files the final bytes as the issue''s PDF (finish_issue()). Never deleted. Read by its sender, its signers and whoever may read the issue (signing_reaches_me()).';
alter table public.document_signings enable row level security;
create index document_signings_school_idx on public.document_signings (school_id, sent_at desc);
create index document_signings_sent_by_idx on public.document_signings (sent_by);

create table public.document_signers (
  id uuid primary key default gen_random_uuid(),
  signing_id uuid not null,
  school_id uuid not null,
  -- The signing order: position n signs only after every lower position.
  position smallint not null,
  -- The role in which they sign ("Class teacher", "Checked by", "Principal").
  role_label text not null,
  user_id uuid references auth.users(id) on delete set null,
  -- Where their stamp goes on the printed PDF, in PDF points from the page's
  -- bottom left; empty for the signatures page added once at the end.
  box_page smallint,
  box_x real,
  box_y real,
  box_w real,
  box_h real,
  unique (id, school_id),
  unique (signing_id, position),
  foreign key (signing_id, school_id) references public.document_signings (id, school_id),
  constraint document_signers_position_check check (position between 1 and 10),
  constraint document_signers_role_check check (role_label = btrim(role_label) and char_length(role_label) between 1 and 60),
  constraint document_signers_box_check check (
    num_nonnulls(box_page, box_x, box_y, box_w, box_h) in (0, 5)
    and (box_page is null or (box_page >= 1 and box_x >= 0 and box_y >= 0 and box_w > 0 and box_h > 0))
  )
);
comment on table public.document_signers is
  'Who signs a signing, in what order and role, and where their stamp goes on the printed PDF (empty: the signatures page at the end). Fixed when sent; only the stamp''s place is filled in once, after printing. Read like its signing.';
alter table public.document_signers enable row level security;
create index document_signers_signing_idx on public.document_signers (signing_id, school_id);
create index document_signers_user_idx on public.document_signers (user_id);
create index document_signers_school_idx on public.document_signers (school_id);

-- A signing keeps its record: each step is taken once, the bytes grow only
-- while it is open, and nothing else changes. A person's reference may still
-- be emptied, as a foreign key does when the account is deleted.
create or replace function public.document_signings_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_moving text[] := array['sent_by', 'tapped_by', 'withdrawn_by', 'first_file_id', 'latest_file_id',
                           'printed_at', 'tapped_at', 'completed_at', 'withdrawn_at'];
begin
  if tg_op = 'DELETE' then
    raise exception 'a signing is never deleted'
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  if (to_jsonb(new) - v_moving) is distinct from (to_jsonb(old) - v_moving)
     or (new.sent_by is not null and new.sent_by is distinct from old.sent_by)
     or (new.tapped_by is not null and new.tapped_by is distinct from old.tapped_by and old.tapped_at is not null)
     or (new.withdrawn_by is not null and new.withdrawn_by is distinct from old.withdrawn_by and old.withdrawn_at is not null)
     or (old.first_file_id is not null and new.first_file_id is distinct from old.first_file_id)
     or (old.printed_at is not null and new.printed_at is distinct from old.printed_at)
     or (old.tapped_at is not null and new.tapped_at is distinct from old.tapped_at)
     or (old.completed_at is not null and new.completed_at is distinct from old.completed_at)
     or (old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at)
     or (new.latest_file_id is distinct from old.latest_file_id
         and (old.completed_at is not null or old.withdrawn_at is not null)) then
    raise exception 'a signing keeps its record (signing %)', old.id
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  return new;
end;
$$;
revoke execute on function public.document_signings_guard() from public, anon, authenticated, service_role;
create trigger document_signings_guard before update or delete on public.document_signings
  for each row execute function public.document_signings_guard();

create or replace function public.document_signers_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_moving text[] := array['user_id', 'box_page', 'box_x', 'box_y', 'box_w', 'box_h'];
begin
  if tg_op = 'DELETE' then
    raise exception 'a signer is never removed'
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  if (to_jsonb(new) - v_moving) is distinct from (to_jsonb(old) - v_moving)
     or (new.user_id is not null and new.user_id is distinct from old.user_id)
     or (old.box_page is not null
         and (new.box_page, new.box_x, new.box_y, new.box_w, new.box_h)
             is distinct from (old.box_page, old.box_x, old.box_y, old.box_w, old.box_h)) then
    raise exception 'a signer keeps their place (signer %)', old.id
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  return new;
end;
$$;
revoke execute on function public.document_signers_guard() from public, anon, authenticated, service_role;
create trigger document_signers_guard before update or delete on public.document_signers
  for each row execute function public.document_signers_guard();

-- ─── §3 a family's signed copy ──────────────────────────────────────────────

create table public.signed_copies (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The issued form (printed, never changed) and the notice that asked the
  -- child's family to sign it.
  issue_id uuid not null,
  notice_id uuid not null,
  student_id uuid not null,
  -- One signature or two (decision 17), as the notice asked.
  signatures_needed smallint not null,
  -- The newest bytes: the issued PDF with each signature appended, then the
  -- certificate page.
  latest_file_id uuid,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, school_id),
  unique (notice_id, student_id),
  foreign key (issue_id, school_id) references public.issued_documents (id, school_id),
  foreign key (notice_id, school_id) references public.notices (id, school_id),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (latest_file_id, school_id) references public.files (id, school_id),
  constraint signed_copies_needed_check check (signatures_needed in (1, 2)),
  constraint signed_copies_completed_check check (completed_at is null or latest_file_id is not null)
);
comment on table public.signed_copies is
  'A family''s signed copy of an issued form for one child (decision 9: an issued PDF never changes, so each signature after issue makes a write-once copy with its own fingerprint): the form, the notice that asked, the child, one or two signatures needed (decision 17), the newest bytes and when it completed. Never deleted. Read by the child''s confirmed parents and by staff who may read the child, the notice''s sender, the form''s issuer and the admin (signed_copy_readable()); listed by verify_document() beside the original.';
alter table public.signed_copies enable row level security;
create index signed_copies_issue_idx on public.signed_copies (issue_id);
create index signed_copies_student_idx on public.signed_copies (student_id, school_id);
create index signed_copies_school_idx on public.signed_copies (school_id);

create or replace function public.signed_copies_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a signed copy is never deleted'
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  if (to_jsonb(new) - 'latest_file_id' - 'completed_at') is distinct from (to_jsonb(old) - 'latest_file_id' - 'completed_at')
     or old.completed_at is not null
     or (old.latest_file_id is not null and new.latest_file_id is null) then
    raise exception 'a signed copy keeps its record (copy %)', old.id
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  return new;
end;
$$;
revoke execute on function public.signed_copies_guard() from public, anon, authenticated, service_role;
create trigger signed_copies_guard before update or delete on public.signed_copies
  for each row execute function public.signed_copies_guard();

-- ─── §4 the codes and the certificate of completion ─────────────────────────

create table public.signing_codes (
  -- Made by Rahat's server, which keeps the code only as
  -- sha256('<id>:<code>') in hex and emails the code itself.
  id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- What it signs: a signer's place, or one signature on a family's copy.
  signer_id uuid,
  copy_id uuid,
  copy_slot smallint,
  code_hash text not null,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  tries smallint not null default 0,
  used_at timestamptz,
  foreign key (signer_id, school_id) references public.document_signers (id, school_id),
  foreign key (copy_id, school_id) references public.signed_copies (id, school_id),
  constraint signing_codes_target_check check (num_nonnulls(signer_id, copy_id) = 1),
  constraint signing_codes_slot_check check ((copy_id is null) = (copy_slot is null) and (copy_slot is null or copy_slot in (1, 2))),
  constraint signing_codes_hash_check check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint signing_codes_tries_check check (tries between 0 and 5),
  constraint signing_codes_expiry_check check (expires_at > sent_at)
);
comment on table public.signing_codes is
  'The six-digit codes Rahat emails a signer, one for each signature: who, what it signs, the code only as a hash (as admissions keep theirs, 20261008140000), when it was sent, ten minutes to use it, five tries, and when it was used. No person reads or writes it: only the signing functions, for Rahat''s server.';
alter table public.signing_codes enable row level security;
create index signing_codes_user_idx on public.signing_codes (user_id, sent_at desc);
create index signing_codes_signer_idx on public.signing_codes (signer_id);
create index signing_codes_copy_idx on public.signing_codes (copy_id, copy_slot);
create index signing_codes_school_idx on public.signing_codes (school_id);

create table public.document_signatures (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- A staff signer's place, or the first or second signature on a family's
  -- signed copy.
  signer_id uuid unique,
  copy_id uuid,
  copy_slot smallint,
  user_id uuid references auth.users(id) on delete set null,
  typed_name text not null,
  role_label text not null,
  -- How the signer was checked: signed in, with a fresh emailed code.
  checked_by text not null default 'emailed_code',
  code_id uuid unique references public.signing_codes(id) on delete set null,
  -- The exact words they agreed to, and their answer on a consent.
  agreed_words text not null,
  answer text,
  ip text,
  device text,
  signed_at timestamptz not null default now(),
  -- The signature image placed; empty when the typed name stood in.
  image_file_id uuid,
  -- The bytes after this signature, and their fingerprint.
  file_id uuid not null,
  sha256 text not null,
  unique (id, school_id),
  unique (copy_id, copy_slot),
  foreign key (signer_id, school_id) references public.document_signers (id, school_id),
  foreign key (copy_id, school_id) references public.signed_copies (id, school_id),
  foreign key (image_file_id, school_id) references public.files (id, school_id),
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint document_signatures_target_check check (num_nonnulls(signer_id, copy_id) = 1),
  constraint document_signatures_slot_check check ((copy_id is null) = (copy_slot is null) and (copy_slot is null or copy_slot in (1, 2))),
  constraint document_signatures_name_check check (typed_name = btrim(typed_name) and char_length(typed_name) between 1 and 100),
  constraint document_signatures_role_check check (role_label = btrim(role_label) and char_length(role_label) between 1 and 60),
  constraint document_signatures_checked_check check (checked_by in ('emailed_code')),
  constraint document_signatures_words_check check (agreed_words = btrim(agreed_words) and char_length(agreed_words) between 1 and 1000),
  constraint document_signatures_answer_check check (answer is null or answer in ('consent', 'no_consent')),
  constraint document_signatures_answer_family_check check (answer is null or copy_id is not null),
  constraint document_signatures_ip_check check (ip is null or char_length(ip) between 1 and 64),
  constraint document_signatures_device_check check (device is null or char_length(device) between 1 and 300),
  constraint document_signatures_sha256_check check (sha256 ~ '^[0-9a-f]{64}$')
);
comment on table public.document_signatures is
  'The certificate of completion (decision 9), one write-once row per signature, staff and families alike: who, the name they typed, in what role, how they were checked (signed in, with a fresh emailed code), the exact words agreed, the answer on a consent ("I do not give consent" is an answer, never a decline), the IP address and device, when (shown in Indian time), the signature image placed, and the bytes after it with their fingerprint. Never changed or deleted. Read like the signing or copy it belongs to.';
alter table public.document_signatures enable row level security;
create index document_signatures_school_idx on public.document_signatures (school_id);
create index document_signatures_copy_idx on public.document_signatures (copy_id);

create or replace function public.document_signatures_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a signature is never deleted'
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  if (to_jsonb(new) - 'user_id' - 'code_id') is distinct from (to_jsonb(old) - 'user_id' - 'code_id')
     or (new.user_id is not null and new.user_id is distinct from old.user_id)
     or (new.code_id is not null and new.code_id is distinct from old.code_id) then
    raise exception 'a signature is kept as it was made (signature %)', old.id
      using errcode = 'insufficient_privilege', hint = 'signing_record';
  end if;
  return new;
end;
$$;
revoke execute on function public.document_signatures_guard() from public, anon, authenticated, service_role;
create trigger document_signatures_guard before update or delete on public.document_signatures
  for each row execute function public.document_signatures_guard();

-- ─── §5 what a notice carries ───────────────────────────────────────────────

create table public.notice_attachments (
  notice_id uuid primary key,
  school_id uuid not null,
  -- An issued document the notice carries to families: printed, valid, and
  -- either the school's or the one child's the notice is for.
  issue_id uuid,
  -- "Each family signs this": one signature or two (decision 17); needs the
  -- issued document, families and a deadline.
  families_sign smallint,
  -- The working template whose copy landed in each member of staff's
  -- Workspace (the copy is made at sending; this only names where it came
  -- from, and is emptied if the template is later removed).
  template_document_id uuid,
  template_title text,
  -- The file families are asked to upload ("A photo of the Aadhaar card").
  asks_file text,
  foreign key (notice_id, school_id) references public.notices (id, school_id) on delete cascade,
  foreign key (issue_id, school_id) references public.issued_documents (id, school_id),
  foreign key (template_document_id, school_id)
    references public.workspace_documents (id, school_id) on delete set null (template_document_id),
  constraint notice_attachments_some_check check (issue_id is not null or template_title is not null or asks_file is not null),
  constraint notice_attachments_sign_check check (
    families_sign is null or (families_sign in (1, 2) and issue_id is not null)
  ),
  constraint notice_attachments_template_check check (
    template_title is null or (template_title = btrim(template_title) and char_length(template_title) between 1 and 200)
  ),
  constraint notice_attachments_template_only_check check (template_title is null or (issue_id is null and asks_file is null)),
  constraint notice_attachments_template_named_check check (template_document_id is null or template_title is not null),
  constraint notice_attachments_file_check check (
    asks_file is null or (asks_file = btrim(asks_file) and char_length(asks_file) between 1 and 120)
  )
);
comment on table public.notice_attachments is
  'What a notice carries beyond its words (docs/documents-plan.md, "Parents" and "An instruction with a template"): an issued document for families to read, and whether each family signs it once or twice; a template copied into each member of staff''s Workspace; or a file families are asked to upload (decision 20). Written once by send_notice_carrying(), with the notice. Read by whoever may read the notice or was reached by it.';
alter table public.notice_attachments enable row level security;
create index notice_attachments_school_idx on public.notice_attachments (school_id);
create index notice_attachments_issue_idx on public.notice_attachments (issue_id);
create index notice_attachments_template_idx on public.notice_attachments (template_document_id);

create or replace function public.notice_attachments_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - 'template_document_id') is distinct from (to_jsonb(old) - 'template_document_id')
     or (new.template_document_id is not null and new.template_document_id is distinct from old.template_document_id) then
    raise exception 'what a notice carries is kept as it was sent (notice %)', old.notice_id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_attachments_guard() from public, anon, authenticated, service_role;
create trigger notice_attachments_guard before update on public.notice_attachments
  for each row execute function public.notice_attachments_guard();

create table public.notice_copies (
  notice_id uuid not null,
  school_id uuid not null,
  staff_id uuid not null,
  -- The member of staff's own copy of the template, in their Workspace.
  document_id uuid not null,
  primary key (notice_id, staff_id),
  foreign key (notice_id, school_id) references public.notices (id, school_id) on delete cascade,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade
);
comment on table public.notice_copies is
  'For a notice to staff carrying a template: each member of staff''s own copy, made in their Workspace when the notice was sent. Read by that member of staff.';
alter table public.notice_copies enable row level security;
create index notice_copies_school_idx on public.notice_copies (school_id);
create index notice_copies_staff_idx on public.notice_copies (staff_id, school_id);
create index notice_copies_document_idx on public.notice_copies (document_id, school_id);

create table public.notice_files (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null,
  school_id uuid not null,
  -- A family's upload, for one child; or a member of staff's submission.
  student_id uuid,
  staff_id uuid,
  file_id uuid not null,
  given_by uuid references auth.users(id) on delete set null,
  given_at timestamptz not null default now(),
  foreign key (notice_id, school_id) references public.notices (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint notice_files_one_check check (num_nonnulls(student_id, staff_id) = 1)
);
comment on table public.notice_files is
  'A file given in answer to a notice: a family''s upload for one child, where the notice named the file (decision 20; on the child''s record, from the family), or a member of staff''s submission, the PDF of their copy of the template, as the private reply to the sender. The newest row for a child or member of staff is the one that counts; rows are never changed. Read by whoever gave it, the notice''s sender, and for a family''s upload the child''s parents, the admin, the principal and staff who may read the child.';
alter table public.notice_files enable row level security;
create index notice_files_notice_idx on public.notice_files (notice_id, school_id);
create index notice_files_student_idx on public.notice_files (student_id, school_id);
create index notice_files_staff_idx on public.notice_files (staff_id, school_id);
create index notice_files_school_idx on public.notice_files (school_id);
create index notice_files_file_idx on public.notice_files (file_id);

create or replace function public.notice_files_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - 'given_by') is distinct from (to_jsonb(old) - 'given_by')
     or (new.given_by is not null and new.given_by is distinct from old.given_by) then
    raise exception 'a file given to a notice is kept as it was given'
      using errcode = 'check_violation', hint = 'notice_file';
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_files_guard() from public, anon, authenticated, service_role;
create trigger notice_files_guard before update on public.notice_files
  for each row execute function public.notice_files_guard();

-- ─── §6 who reads what ──────────────────────────────────────────────────────

-- Whether the signed-in member of staff may read a signing: its sender, one
-- of its signers, or whoever may read its issue, while current staff.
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

-- Whether the signed-in person may read a family's signed copy: the child's
-- confirmed parents; staff who may read the child by the details rule, the
-- notice's sender, the form's issuer and the admin, while current staff.
create or replace function public.signed_copy_readable(p_copy uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.signed_copies c
      join public.issued_documents i on i.id = c.issue_id
     where c.id = p_copy
       and (public.is_guardian_of(c.school_id, c.student_id)
            or (public.is_school_staff(c.school_id)
                and (public.is_admin(c.school_id)
                     or i.issued_by = (select auth.uid())
                     or c.notice_id in (select public.notices_i_sent())
                     or c.student_id in (select public.children_in_scope('pupils.details')))))
  );
$$;
revoke execute on function public.signed_copy_readable(uuid) from public, anon;
grant execute on function public.signed_copy_readable(uuid) to authenticated;
comment on function public.signed_copy_readable(uuid) is
  'Whether the signed-in person may read a family''s signed copy: the child''s confirmed parents, or current staff who may read the child (pupils.details), sent the notice, issued the form, or are the admin.';

-- Whether a notice reached the signed-in person: their own staff row, or one
-- of their confirmed children.
create or replace function public.notice_reaches_me(p_notice uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.notice_recipients r
     where r.notice_id = p_notice
       and ((r.staff_id is not null and r.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
            or (r.student_id is not null and public.is_guardian_of(r.school_id, r.student_id)))
  );
$$;
revoke execute on function public.notice_reaches_me(uuid) from public, anon;
grant execute on function public.notice_reaches_me(uuid) to authenticated;
comment on function public.notice_reaches_me(uuid) is
  'Whether a notice reached the signed-in person: their own staff row (while current staff), or a child of theirs whose link they confirmed.';

grant select on public.signature_images to authenticated;
create policy signature_images_own_read on public.signature_images for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.document_signings to authenticated;
create policy document_signings_read on public.document_signings for select to authenticated
  using (public.signing_reaches_me(id));

grant select on public.document_signers to authenticated;
create policy document_signers_read on public.document_signers for select to authenticated
  using (public.signing_reaches_me(signing_id));

grant select on public.signed_copies to authenticated;
create policy signed_copies_read on public.signed_copies for select to authenticated
  using (public.signed_copy_readable(id));

grant select on public.document_signatures to authenticated;
create policy document_signatures_read on public.document_signatures for select to authenticated
  using (
    (signer_id is not null and public.signing_reaches_me(
       (select x.signing_id from public.document_signers x where x.id = signer_id)))
    or (copy_id is not null and public.signed_copy_readable(copy_id))
  );

grant select on public.notice_attachments to authenticated;
create policy notice_attachments_read on public.notice_attachments for select to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or public.notice_reaches_me(notice_id)
  );

grant select on public.notice_copies to authenticated;
create policy notice_copies_own_read on public.notice_copies for select to authenticated
  using (staff_id = public.my_staff_id(school_id) and public.is_school_staff(school_id));

grant select on public.notice_files to authenticated;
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

-- ─── §7 the writes ──────────────────────────────────────────────────────────

-- New bytes for a signing or a signed copy: a PDF Rahat's server filed for
-- the school that no signing, signature, copy or issue holds yet.
create or replace function public.signing_file_fresh(s uuid, p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.signing_server_pdf(s, p_file)
     and not exists (select 1 from public.document_signings g where g.first_file_id = p_file or g.latest_file_id = p_file)
     and not exists (select 1 from public.document_signatures d where d.file_id = p_file)
     and not exists (select 1 from public.signed_copies c where c.latest_file_id = p_file)
     and not exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file);
$$;
revoke execute on function public.signing_file_fresh(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.signing_file_fresh(uuid, uuid) is
  'Whether the file is new bytes for a signing or signed copy: a PDF Rahat''s server filed for the school in its issued or signing folder that no signing, signature, signed copy or issue holds yet. Called only by the signing functions.';

-- A person keeps a photo of their handwritten signature (My details): an
-- image they uploaded to this school's file store themselves. The newest one
-- is placed from then on.
create or replace function public.save_signature_image(p_school_id uuid, p_file_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid;
begin
  if v_me is null or not (
    public.is_school_staff(p_school_id)
    or exists (select 1 from public.student_guardians sg
                where sg.school_id = p_school_id and public.is_guardian_of(p_school_id, sg.student_id))
  ) then
    raise exception 'only the school''s staff and parents keep a signature here'
      using errcode = 'insufficient_privilege', hint = 'signing_image';
  end if;
  if not exists (
    select 1 from public.files f
     where f.id = p_file_id and f.school_id = p_school_id and f.uploaded_by = v_me and f.erasing_since is null
       and split_part(f.storage_path, '/', 2) = 'uploads'
       and f.content_type in ('image/png', 'image/jpeg') and f.size_bytes <= 5242880
  ) then
    raise exception 'a signature is a PNG or JPEG photo of up to 5 MB that you uploaded'
      using errcode = 'check_violation', hint = 'signing_image';
  end if;
  insert into public.signature_images (school_id, user_id, file_id) values (p_school_id, v_me, p_file_id)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.save_signature_image(uuid, uuid) from public, anon;
grant execute on function public.save_signature_image(uuid, uuid) to authenticated;
comment on function public.save_signature_image(uuid, uuid) is
  'The signed-in member of staff or confirmed parent keeps a photo of their handwritten signature at this school: a PNG or JPEG of up to 5 MB they uploaded there themselves. The newest one is placed from then on. Returns its id.';

-- A family's upload, recorded once the storage service has it, as staff's
-- record_upload() does: <school_id>/uploads/<user_id>/<file_id>.<ext>. Rahat's
-- server makes the one-time link only for a file the school asked for or a
-- signature image.
create or replace function public.record_family_upload(p_school_id uuid, p_file_id uuid, p_original_name text, p_sha256 text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_prefix text := p_school_id::text || '/uploads/' || coalesce(v_me::text, '-') || '/' || p_file_id::text || '.';
  o record;
begin
  if v_me is null or not exists (
    select 1 from public.student_guardians sg
     where sg.school_id = p_school_id and public.is_guardian_of(p_school_id, sg.student_id)
  ) then
    raise exception 'only a parent of a child at this school uploads here'
      using errcode = 'insufficient_privilege', hint = 'signing_not_family';
  end if;
  if p_original_name is null or btrim(p_original_name) = '' or char_length(btrim(p_original_name)) > 200 then
    raise exception 'a file''s name is one to 200 characters'
      using errcode = 'check_violation', hint = 'notice_file';
  end if;
  select so.name, so.metadata ->> 'mimetype' as content_type, (so.metadata ->> 'size')::bigint as size_bytes
    into o
    from storage.objects so
   where so.bucket_id = 'workspace-files' and left(so.name, char_length(v_prefix)) = v_prefix
     and substr(so.name, char_length(v_prefix) + 1) ~ '^[a-z0-9]{1,5}$'
   limit 1;
  if o.name is null or o.size_bytes is null or o.size_bytes not between 1 and 26214400 then
    raise exception 'this upload has not arrived, or is larger than 25 MB'
      using errcode = 'no_data_found', hint = 'notice_file';
  end if;
  insert into public.files (id, school_id, storage_path, content_type, size_bytes, sha256, original_name, uploaded_by)
  values (p_file_id, p_school_id, o.name, o.content_type, o.size_bytes, p_sha256, btrim(p_original_name), v_me)
  on conflict (id) do nothing;
  if not exists (select 1 from public.files f where f.id = p_file_id and f.uploaded_by = v_me) then
    raise exception 'this file is not yours'
      using errcode = 'insufficient_privilege', hint = 'notice_file';
  end if;
  return p_file_id;
end;
$$;
revoke execute on function public.record_family_upload(uuid, uuid, text, text) from public, anon;
grant execute on function public.record_family_upload(uuid, uuid, text, text) to authenticated;
comment on function public.record_family_upload(uuid, uuid, text, text) is
  'Records a file a confirmed parent uploaded to workspace-files at <school>/uploads/<user>/<file>.<ext>, once the storage service has it, with the fingerprint Rahat''s server computed. Recording it again answers the same id. Returns the file''s id.';

-- Send for signing, after start_issue() numbered and dated the issue and
-- before Rahat's server prints it: the issuer names who signs, in order and
-- in what role, and how it completes. p_signers is a JSON array of
-- {"user_id": ..., "role": ...}, first signer first.
create or replace function public.send_for_signing(
  p_issue uuid, p_signers jsonb, p_completes text, p_show_family boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  r public.issued_documents%rowtype;
  v_id uuid;
  v_count integer;
  s record;
begin
  select i.* into r from public.issued_documents i where i.id = p_issue;
  if r.id is null or r.issued_by is distinct from v_me or v_me is null
     or not public.documents_may_issue(r.school_id, r.student_id) then
    raise exception 'only the issuer sends their issue for signing'
      using errcode = 'insufficient_privilege', hint = 'signing_not_issuer';
  end if;
  if r.pdf_file_id is not null or r.kind = 'report_card' or r.issued_at < now() - interval '15 minutes'
     or exists (select 1 from public.document_signings g where g.issue_id = r.id) then
    raise exception 'only an issue just numbered, not printed and not a report card, is sent for signing, once'
      using errcode = 'check_violation', hint = 'signing_issue';
  end if;
  if r.replaces_id is not null and exists (
    select 1 from public.document_signings g join public.issued_documents o on o.id = g.issue_id
     where o.replaces_id = r.replaces_id and g.completed_at is null and g.withdrawn_at is null
  ) then
    raise exception 'another correction of that document is already collecting signatures'
      using errcode = 'check_violation', hint = 'signing_issue';
  end if;
  if p_completes is null or p_completes not in ('issuer_signs', 'issuer_taps') then
    raise exception 'a signing completes by the issuer''s signature or tap'
      using errcode = 'check_violation', hint = 'signing_signers';
  end if;
  v_count := case when jsonb_typeof(p_signers) = 'array' then jsonb_array_length(p_signers) else 0 end;
  if v_count not between 1 and 10 then
    raise exception 'one to ten people sign'
      using errcode = 'check_violation', hint = 'signing_signers';
  end if;
  for s in
    select e.ordinality as pos, e.value ->> 'user_id' as user_text, e.value ->> 'role' as role
      from jsonb_array_elements(p_signers) with ordinality e
  loop
    if s.user_text is null or s.user_text !~ '^[0-9a-fA-F-]{36}$'
       or not public.signing_staff_today(r.school_id, s.user_text::uuid)
       or s.role is null or btrim(s.role) = '' or char_length(btrim(s.role)) > 60 then
      raise exception 'each signer is current staff of the school, with a role of up to 60 characters'
        using errcode = 'check_violation', hint = 'signing_signers';
    end if;
    if p_completes = 'issuer_signs' and s.pos = v_count and s.user_text::uuid <> v_me then
      raise exception 'when the issuer''s signature completes it, the issuer signs last'
        using errcode = 'check_violation', hint = 'signing_signers';
    end if;
  end loop;
  insert into public.document_signings (school_id, issue_id, sent_by, completes, show_family)
  values (r.school_id, r.id, v_me, p_completes, coalesce(p_show_family, false) and r.student_id is not null)
  returning id into v_id;
  insert into public.document_signers (signing_id, school_id, position, role_label, user_id)
  select v_id, r.school_id, e.ordinality, btrim(e.value ->> 'role'), (e.value ->> 'user_id')::uuid
    from jsonb_array_elements(p_signers) with ordinality e;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (r.school_id, public.my_staff_id(r.school_id), 'issued_document', r.id, 'document.sent_for_signing',
          jsonb_build_object('number', r.number, 'signers', v_count, 'completes', p_completes));
  return v_id;
end;
$$;
revoke execute on function public.send_for_signing(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.send_for_signing(uuid, jsonb, text, boolean) to authenticated;
comment on function public.send_for_signing(uuid, jsonb, text, boolean) is
  'The issuer sends an issue they numbered in the last 15 minutes, not yet printed and not a report card, for signing: one to ten current staff in order, each with a role, completed by the issuer''s own signature as the last signer (issuer_signs) or by their tap (issuer_taps); show_family shows a child''s document to the family when it completes. Once an issue; one correction of a document collecting signatures at a time. Returns the signing.';

-- Rahat's server printed the issue once and filed the PDF: the bytes every
-- signer signs, and where each signer's stamp goes (a JSON array of
-- {"position", "page", "x", "y", "w", "h"}; a signer left out signs on the
-- signatures page at the end).
create or replace function public.signing_printed(p_signing uuid, p_file uuid, p_boxes jsonb default '[]'::jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.document_signings%rowtype;
begin
  select * into g from public.document_signings x where x.id = p_signing for update;
  if g.id is null or g.printed_at is not null or g.withdrawn_at is not null then
    raise exception 'that signing is already printed, or withdrawn'
      using errcode = 'check_violation', hint = 'signing_not_open';
  end if;
  if not public.signing_file_fresh(g.school_id, p_file) then
    raise exception 'that is not a PDF Rahat printed for this school'
      using errcode = 'check_violation', hint = 'signing_file';
  end if;
  if jsonb_typeof(coalesce(p_boxes, '[]'::jsonb)) <> 'array' then
    raise exception 'the stamps'' places are a list'
      using errcode = 'check_violation', hint = 'signing_file';
  end if;
  update public.document_signings x set first_file_id = p_file, latest_file_id = p_file, printed_at = now()
   where x.id = g.id;
  update public.document_signers x
     set box_page = (b.value ->> 'page')::smallint, box_x = (b.value ->> 'x')::real, box_y = (b.value ->> 'y')::real,
         box_w = (b.value ->> 'w')::real, box_h = (b.value ->> 'h')::real
    from jsonb_array_elements(coalesce(p_boxes, '[]'::jsonb)) b
   where x.signing_id = g.id and x.position = (b.value ->> 'position')::smallint;
end;
$$;
revoke execute on function public.signing_printed(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.signing_printed(uuid, uuid, jsonb) to service_role;
comment on function public.signing_printed(uuid, uuid, jsonb) is
  'For Rahat''s server, once: files the PDF printed at sending (with the header, number, date and check strip) as the bytes every signer signs, and the place of each signer''s stamp on it. The service role only.';

-- The issuer withdraws a signing that has not completed: its issue is never
-- valid ("withdrawn" on the check page), and a changed document is sent again
-- as a new issue.
create or replace function public.withdraw_signing(p_signing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.document_signings%rowtype;
begin
  select * into g from public.document_signings x where x.id = p_signing for update;
  if g.id is null or g.sent_by is distinct from (select auth.uid()) or not public.is_school_staff(g.school_id) then
    raise exception 'only its sender withdraws a signing'
      using errcode = 'insufficient_privilege', hint = 'signing_not_issuer';
  end if;
  if g.completed_at is not null or g.withdrawn_at is not null then
    raise exception 'that signing is already complete or withdrawn'
      using errcode = 'check_violation', hint = 'signing_not_open';
  end if;
  update public.document_signings x set withdrawn_at = now(), withdrawn_by = (select auth.uid()) where x.id = g.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (g.school_id, public.my_staff_id(g.school_id), 'issued_document', g.issue_id, 'document.signing_withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_signing(uuid) from public, anon;
grant execute on function public.withdraw_signing(uuid) to authenticated;
comment on function public.withdraw_signing(uuid) is
  'Its sender, still staff, withdraws a signing that has not completed; its issue then never checks as valid.';

-- The issuer's final tap, once everyone has signed: Rahat's server then
-- appends the certificate page and completes the issue. Tapping again after a
-- failed completion is answered as done; so is the issuer's own signature
-- whose completion failed.
create or replace function public.tap_to_complete(p_signing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.document_signings%rowtype;
begin
  select * into g from public.document_signings x where x.id = p_signing for update;
  if g.id is null or g.sent_by is distinct from (select auth.uid()) or not public.is_school_staff(g.school_id) then
    raise exception 'only its sender completes a signing'
      using errcode = 'insufficient_privilege', hint = 'signing_not_issuer';
  end if;
  if g.completed_at is not null or g.withdrawn_at is not null or g.printed_at is null then
    raise exception 'that signing is not open'
      using errcode = 'check_violation', hint = 'signing_not_open';
  end if;
  if exists (select 1 from public.document_signers x
              where x.signing_id = g.id and not exists (select 1 from public.document_signatures d where d.signer_id = x.id)) then
    raise exception 'not everyone has signed yet'
      using errcode = 'check_violation', hint = 'signing_not_ready';
  end if;
  if g.tapped_at is null then
    update public.document_signings x set tapped_at = now(), tapped_by = (select auth.uid()) where x.id = g.id;
  end if;
end;
$$;
revoke execute on function public.tap_to_complete(uuid) from public, anon;
grant execute on function public.tap_to_complete(uuid) to authenticated;
comment on function public.tap_to_complete(uuid) is
  'Its sender, still staff, taps to complete a signing once everyone has signed; Rahat''s server then appends the certificate page and calls complete_signing(). Again after a failed completion, nothing more changes.';

-- A confirmed parent starts their family's signed copy of a form a notice
-- asks them to sign, for one child. Answers the same copy again.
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

-- Rahat's server keeps a fresh code it is about to email: for the signer
-- whose turn it is, or for the next signature on a family's copy. At most one
-- code a minute and five an hour for a person.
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

-- Rahat's server checks the code a person typed against their newest code for
-- that thing to sign. A wrong code spends one of its five tries; the answer
-- says what happened rather than raising, so the try is kept.
create or replace function public.signing_code_check(p_user uuid, p_signer uuid, p_copy uuid, p_code text)
returns table (code_id uuid, outcome text)
language plpgsql security definer set search_path = '' as $$
declare
  k public.signing_codes%rowtype;
begin
  select * into k from public.signing_codes s
   where s.user_id = p_user
     and ((p_signer is not null and s.signer_id = p_signer) or (p_copy is not null and s.copy_id = p_copy))
   order by s.sent_at desc
   limit 1
   for update;
  if k.id is null then
    return query select null::uuid, 'none'::text;
  elsif k.used_at is not null then
    return query select null::uuid, 'used'::text;
  elsif k.expires_at <= now() then
    return query select null::uuid, 'expired'::text;
  elsif k.tries >= 5 then
    return query select null::uuid, 'tries'::text;
  elsif p_code is null or p_code !~ '^[0-9]{6}$'
        or encode(sha256(convert_to(k.id::text || ':' || p_code, 'UTF8')), 'hex') <> k.code_hash then
    update public.signing_codes s set tries = s.tries + 1 where s.id = k.id;
    return query select null::uuid, case when k.tries + 1 >= 5 then 'tries' else 'wrong' end;
  else
    update public.signing_codes s set used_at = now() where s.id = k.id;
    return query select k.id, 'ok'::text;
  end if;
end;
$$;
revoke execute on function public.signing_code_check(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.signing_code_check(uuid, uuid, uuid, text) to service_role;
comment on function public.signing_code_check(uuid, uuid, uuid, text) is
  'For Rahat''s server: checks the six digits a person typed against their newest code for a signer''s place or a family''s copy. Answers ok with the code (now used), or none, used, expired, tries (five wrong tries) or wrong (one try spent). The service role only.';

-- Rahat's server records a signature once it has appended the stamp to the
-- newest bytes and filed them: the code it checked says who signs what. The
-- answer says whether every signature is now in.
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

-- Rahat's server completes a signing once every signature is in and, where
-- the issuer taps, they tapped: the certificate page appended, those bytes
-- become the issue's PDF (finish_issue()), and a child's document is shown to
-- the family when the issuer asked.
create or replace function public.complete_signing(p_signing uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.document_signings%rowtype;
  r public.issued_documents%rowtype;
begin
  select * into g from public.document_signings x where x.id = p_signing for update;
  if g.id is null or g.printed_at is null or g.completed_at is not null or g.withdrawn_at is not null then
    raise exception 'that signing is not open'
      using errcode = 'check_violation', hint = 'signing_not_open';
  end if;
  if exists (select 1 from public.document_signers x
              where x.signing_id = g.id and not exists (select 1 from public.document_signatures d where d.signer_id = x.id))
     or (g.completes = 'issuer_taps' and g.tapped_at is null) then
    raise exception 'not every signature is in, or the issuer has not tapped'
      using errcode = 'check_violation', hint = 'signing_not_ready';
  end if;
  if not public.signing_file_fresh(g.school_id, p_file) then
    raise exception 'that is not new bytes Rahat filed for this school'
      using errcode = 'check_violation', hint = 'signing_file';
  end if;
  select * into r from public.issued_documents i where i.id = g.issue_id;
  if r.replaces_id is not null and exists (
    select 1 from public.issued_documents n where n.replaces_id = r.replaces_id and n.pdf_file_id is not null
  ) then
    raise exception 'the document this corrects was replaced meanwhile; withdraw this signing'
      using errcode = 'check_violation', hint = 'signing_issue';
  end if;
  update public.document_signings x set latest_file_id = p_file, completed_at = now() where x.id = g.id;
  perform public.finish_issue(g.issue_id, p_file);
  if g.show_family and r.student_id is not null and r.kind <> 'report_card' then
    update public.issued_documents i set family_visible_from = now()
     where i.id = r.id and i.family_visible_from is null;
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (g.school_id, null, 'issued_document', g.issue_id, 'document.signed',
          jsonb_build_object('number', r.number, 'shown_to_family', g.show_family and r.student_id is not null));
end;
$$;
revoke execute on function public.complete_signing(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_signing(uuid, uuid) to service_role;
comment on function public.complete_signing(uuid, uuid) is
  'For Rahat''s server, once every signature is in (and the issuer tapped, where the issuer taps): files the bytes with the certificate page appended as the issue''s PDF (finish_issue()), so it checks as valid from now on, and shows a child''s document to the family when the issuer asked. The service role only.';

-- Rahat's server completes a family's signed copy once its signatures are
-- in, with the certificate page appended; the notice's Done follows.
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
revoke execute on function public.complete_signed_copy(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_signed_copy(uuid, uuid) to service_role;
comment on function public.complete_signed_copy(uuid, uuid) is
  'For Rahat''s server, once a family''s copy has its one or two signatures: files the bytes with the certificate page appended and completes the copy, and marks the family done on the notice that asked, once any file it also asks for is given. The service role only.';

-- A notice that carries something, sent as send_notice() sends any notice, in
-- the same transaction: an issued document for families (and whether each
-- family signs it), a template copied into each member of staff's Workspace,
-- or a file families are asked to upload.
create or replace function public.send_notice_carrying(
  p_school_id uuid,
  p_request_key uuid,
  p_audience text,
  p_targets uuid[],
  p_title text,
  p_body text default '',
  p_due_on date default null,
  p_lead_days integer default null,
  p_urgent boolean default false,
  p_asks_reply boolean default false,
  p_issue_id uuid default null,
  p_families_sign smallint default null,
  p_template_id uuid default null,
  p_asks_file text default null
) returns table (notice_id uuid, recipient_count integer, no_sign_in_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_to_families boolean := p_audience in ('school', 'classes', 'section', 'group', 'child');
  v_issue public.issued_documents%rowtype;
  v_template public.workspace_documents%rowtype;
  v_body jsonb;
  v_ask text := nullif(btrim(coalesce(p_asks_file, '')), '');
  v_sent record;
  v_existed boolean;
  v_doc uuid;
  t record;
begin
  if p_issue_id is null and p_template_id is null and v_ask is null then
    raise exception 'a notice carrying nothing is sent with send_notice'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if p_template_id is not null and (p_issue_id is not null or v_ask is not null) then
    raise exception 'a template goes to staff; a document to sign or a file to upload goes to families'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if p_issue_id is not null then
    select i.* into v_issue from public.issued_documents i where i.id = p_issue_id;
    if v_issue.id is null or v_issue.school_id <> p_school_id or v_issue.pdf_file_id is null
       or not public.issued_document_readable(v_issue.id)
       or exists (select 1 from public.issued_documents n where n.replaces_id = v_issue.id and n.pdf_file_id is not null)
       or not v_to_families
       or (v_issue.student_id is not null and (p_audience <> 'child' or coalesce(p_targets, '{}') <> array[v_issue.student_id])) then
      raise exception 'a notice to families carries a valid issued document you may read: the school''s, or the one child''s it is for'
        using errcode = 'check_violation', hint = 'notice_attachment';
    end if;
  end if;
  if p_families_sign is not null and (p_families_sign not in (1, 2) or p_issue_id is null or p_due_on is null) then
    raise exception 'families sign an issued document, once or twice, by a deadline'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if v_ask is not null and (not v_to_families or p_due_on is null or char_length(v_ask) > 120) then
    raise exception 'families are asked for a file of up to 120 characters'' description, by a deadline'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if p_template_id is not null then
    select d.* into v_template from public.workspace_documents d where d.id = p_template_id;
    if v_template.id is null or v_template.school_id <> p_school_id or v_template.kind <> 'document'
       or v_template.deleted_at is not null or public.document_access(v_template.id) is null
       or p_audience not in ('staff', 'staff_classes', 'staff_subject') then
      raise exception 'a notice to staff carries a Rahat document you may open as its template'
        using errcode = 'check_violation', hint = 'notice_attachment';
    end if;
    select v.body into v_body from public.document_versions v
     where v.document_id = v_template.id and v.version_no = v_template.version_no;
  end if;

  v_existed := exists (select 1 from public.notices n where n.school_id = p_school_id and n.request_key = p_request_key);
  select s.* into v_sent from public.send_notice(
    p_school_id, p_request_key, p_audience, p_targets, p_title, p_body, p_due_on, p_lead_days, p_urgent, p_asks_reply
  ) s;

  -- A second press of the same Send finds the notice, and what it carries,
  -- as the first press made them. A notice already sent carrying nothing
  -- never gains anything: its audience was not checked against what it
  -- would carry, so a child's document could reach every family.
  if v_existed then
    if not exists (select 1 from public.notice_attachments a where a.notice_id = v_sent.notice_id) then
      raise exception 'that key belongs to a notice sent carrying nothing'
        using errcode = 'check_violation', hint = 'notice_key_taken';
    end if;
    return query select v_sent.notice_id, v_sent.recipient_count, v_sent.no_sign_in_count;
    return;
  end if;
  insert into public.notice_attachments (notice_id, school_id, issue_id, families_sign, template_document_id, template_title, asks_file)
  values (v_sent.notice_id, p_school_id, p_issue_id, p_families_sign, v_template.id, v_template.title, v_ask);

  -- Each member of staff it reached gets their own copy of the template.
  if p_template_id is not null then
    for t in
      select r.staff_id, st.user_id
        from public.notice_recipients r
        join public.staff st on st.id = r.staff_id and st.school_id = r.school_id
       where r.notice_id = v_sent.notice_id and st.user_id is not null
    loop
      insert into public.workspace_documents (school_id, owner_id, kind, title)
      values (p_school_id, t.user_id, 'document', v_template.title)
      returning id into v_doc;
      perform public.save_document_version_unchecked(v_doc, p_school_id,
        coalesce(v_body, '{"type": "doc", "content": []}'::jsonb), null, (select auth.uid()));
      insert into public.notice_copies (notice_id, school_id, staff_id, document_id)
      values (v_sent.notice_id, p_school_id, t.staff_id, v_doc);
    end loop;
  end if;
  return query select v_sent.notice_id, v_sent.recipient_count, v_sent.no_sign_in_count;
end;
$$;
revoke execute on function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text) from public, anon;
grant execute on function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text) to authenticated;
comment on function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text) is
  'Sends a notice as send_notice() does, in the same transaction, carrying either, to families, a valid issued document the sender may read (the school''s, or the one child''s the notice is for), which each family signs once or twice by the deadline when families_sign is set, a file families are asked to upload by the deadline, or both; or, to staff, a Rahat document the sender may open, as a template copied into the Workspace of each member of staff it reached. The same request key sends once, and never adds anything to a notice it already sent carrying nothing.';

-- A file given in answer to a notice: a confirmed parent's upload for one
-- child, where the notice asks for a file; or a member of staff's submission
-- of their copy of the template (the PDF Rahat's server made of it). The
-- notice's Done follows.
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

-- ─── §8 the readers ─────────────────────────────────────────────────────────

-- What waits for the signed-in member of staff: a signature whose turn it is,
-- or a signing of theirs everyone has signed that waits for their tap.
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

-- A signing's page, for its sender, its signers and whoever may read its
-- issue: where it stands, who signs, and the newest bytes' path for a
-- short-lived link Rahat's server makes.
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

-- The signed-in person's signature image at a school: the newest, with its
-- path for Rahat's server to place it.
create or replace function public.my_signature_image(p_school_id uuid)
returns table (file_id uuid, storage_path text, saved_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select si.file_id, f.storage_path, si.saved_at
    from public.signature_images si
    join public.files f on f.id = si.file_id and f.erasing_since is null
   where si.user_id = (select auth.uid()) and si.school_id = p_school_id
   order by si.saved_at desc
   limit 1;
$$;
revoke execute on function public.my_signature_image(uuid) from public, anon;
grant execute on function public.my_signature_image(uuid) to authenticated;
comment on function public.my_signature_image(uuid) is
  'The signed-in person''s newest signature image at the school, with its path in workspace-files; nothing when they have none.';

-- A confirmed parent's notices that carry something, one row for each of
-- their children a notice reached: the document and its path, whether the
-- family signs it and how far they are, and the file asked and given.
create or replace function public.family_notice_items()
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

-- A child's signed copies, for their confirmed parents and for staff who may
-- read the copy: each form, its notice, the signatures and the newest bytes'
-- path.
create or replace function public.child_signed_copies(p_student uuid)
returns table (
  copy_id uuid, issue_id uuid, issue_number text, issue_title text, notice_id uuid, notice_title text,
  signatures_needed smallint, signatures_done integer, answers text[], completed_at timestamptz, storage_path text
)
language sql stable security definer set search_path = '' as $$
  select c.id, i.id, i.number, i.title, n.id, n.title, c.signatures_needed,
         (select count(*)::integer from public.document_signatures d where d.copy_id = c.id),
         (select array_agg(d.answer order by d.copy_slot) from public.document_signatures d where d.copy_id = c.id),
         c.completed_at, f.storage_path
    from public.signed_copies c
    join public.issued_documents i on i.id = c.issue_id
    join public.notices n on n.id = c.notice_id
    left join public.files f on f.id = c.latest_file_id
   where c.student_id = p_student and public.signed_copy_readable(c.id)
   order by c.started_at desc;
$$;
revoke execute on function public.child_signed_copies(uuid) from public, anon;
grant execute on function public.child_signed_copies(uuid) to authenticated;
comment on function public.child_signed_copies(uuid) is
  'A child''s signed copies, for whoever may read each (signed_copy_readable()): the form''s number and title, the notice that asked, signatures needed and in, the answers given, when it completed and the newest bytes'' path. Newest first.';

-- The files given to a notice, for its sender and, for families' uploads,
-- whoever may read the child: who gave what, newest first, with the path for
-- a short-lived link.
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

-- For Rahat's server, to draw the certificate page: every signature on a
-- signing or a family's copy, in order.
create or replace function public.signing_certificate(p_signing uuid, p_copy uuid)
returns table (
  place smallint, role_label text, typed_name text, account_email text, checked_by text, agreed_words text,
  answer text, ip text, device text, signed_at timestamptz, image_used boolean, sha256 text
)
language sql stable security definer set search_path = '' as $$
  select coalesce(x.position, d.copy_slot), d.role_label, d.typed_name,
         (select u.email from auth.users u where u.id = d.user_id),
         d.checked_by, d.agreed_words, d.answer, d.ip, d.device, d.signed_at, d.image_file_id is not null, d.sha256
    from public.document_signatures d
    left join public.document_signers x on x.id = d.signer_id
   where (p_signing is not null and x.signing_id = p_signing)
      or (p_copy is not null and d.copy_id = p_copy)
   order by 1;
$$;
revoke execute on function public.signing_certificate(uuid, uuid) from public, anon, authenticated;
grant execute on function public.signing_certificate(uuid, uuid) to service_role;
comment on function public.signing_certificate(uuid, uuid) is
  'For Rahat''s server, to draw the certificate of completion: each signature on a signing or a family''s copy in order, with the role, typed name, the account''s email, how they were checked, the exact words, the answer, IP address, device, when, whether an image was placed and the fingerprint of the bytes after it. The service role only.';

-- The public verification page, as 20261101200000 made it, and now also for
-- an issue collecting signatures ("waiting") or whose signing was withdrawn,
-- and with the family's signed copies of a form beside it (when each
-- completed and its fingerprint). Nothing about a child.
drop function public.verify_document(text);
create function public.verify_document(p_code text)
returns table (school_name text, kind text, number text, issued_on date, status text, replaced_by text, signed_copies jsonb)
language sql stable security definer set search_path = '' as $$
  select sch.name, i.kind, i.number, i.issued_on,
         case when i.pdf_file_id is null and g.withdrawn_at is not null then 'withdrawn'
              when i.pdf_file_id is null then 'waiting'
              when nxt.id is null then 'valid'
              else 'replaced' end,
         nxt.number,
         (select coalesce(jsonb_agg(jsonb_build_object(
                    'completed_on', (c.completed_at at time zone 'Asia/Kolkata')::date, 'sha256', f.sha256)
                  order by c.completed_at), '[]'::jsonb)
            from public.signed_copies c join public.files f on f.id = c.latest_file_id
           where c.issue_id = i.id and c.completed_at is not null)
  from public.issued_documents i
  join public.schools sch on sch.id = i.school_id
  left join public.document_signings g on g.issue_id = i.id and g.printed_at is not null
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  where p_code is not null and char_length(p_code) between 8 and 64
    and i.verification_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
    and (i.pdf_file_id is not null or g.id is not null);
$$;
revoke execute on function public.verify_document(text) from public, anon, authenticated;
grant execute on function public.verify_document(text) to service_role;
comment on function public.verify_document(text) is
  'The public verification page: for a code from an issued document''s QR, the school''s name, the kind, the number, the date, and valid or replaced (with the number that replaced it), or waiting (collecting signatures) or withdrawn for an issue sent for signing; and the family''s signed copies of it, each with the day it completed and its fingerprint. Nothing about a child. Answers nothing for an issue neither printed nor sent for signing. For Rahat''s server (the service role) alone, which serves the public page.';

-- ─── §9 kept in step ────────────────────────────────────────────────────────

-- As 20261101200000 made it, and a signature image or a file given to a
-- notice: the clock never erases what they refer to.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image or a file given to a notice refers to the file. Called only by the documents functions.';

-- As 20261103140000 made it, and one more refusal: while an issue made from
-- the document collects signatures, nobody edits it; a change means
-- withdrawing that signing and sending a new version.
create or replace function public.documents_for_change(p_document uuid, p_need text) returns public.workspace_documents
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype;
  v_access text := public.document_access(p_document);
begin
  select d.* into v from public.workspace_documents d where d.id = p_document;
  if v.id is null or v_access is null then
    raise exception 'no such document in your Workspace'
      using errcode = 'insufficient_privilege', hint = 'documents_not_found';
  end if;
  if (p_need = 'own' and v_access <> 'own') or (p_need = 'edit' and v_access = 'view') then
    raise exception 'you may not do this to this document'
      using errcode = 'insufficient_privilege', hint = 'documents_no_access';
  end if;
  if v.deleted_at is not null and p_need <> 'deleted' then
    raise exception 'this document is in the Deleted list'
      using errcode = 'check_violation', hint = 'documents_deleted';
  end if;
  if p_need = 'edit' and exists (
    select 1 from public.document_issue_requests r where r.document_id = v.id and r.closed_at is null
  ) then
    raise exception 'this document is waiting to be issued; take it back to change it'
      using errcode = 'check_violation', hint = 'documents_waiting';
  end if;
  if p_need = 'edit' and exists (
    select 1 from public.document_signings g join public.issued_documents i on i.id = g.issue_id
     where i.source_document_id = v.id and g.completed_at is null and g.withdrawn_at is null
  ) then
    raise exception 'this document is collecting signatures; withdraw that signing to change it'
      using errcode = 'check_violation', hint = 'documents_signing';
  end if;
  return v;
end;
$$;
revoke execute on function public.documents_for_change(uuid, text) from public, anon, authenticated, service_role;
comment on function public.documents_for_change(uuid, text) is
  'The working document, if the signed-in person may: own (the owner), edit (owner or editor, and not while it waits to be issued or an issue made from it collects signatures), view (anyone it is shared with), deleted (the owner, in the Deleted list too). Called only by the documents functions.';

-- A notice's Done waits for what it asked: a family's signed copy, complete;
-- a family's upload; a member of staff's submission of their copy. A family's
-- reply (reply_to_notice() marks Done with it) is kept on its own: the reply
-- stays and Done waits, so a parent can still write, even to say why they
-- cannot sign or upload, and Done follows when the last thing asked is in.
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
create trigger notice_done_waits before update on public.notice_recipients
  for each row execute function public.notice_done_waits();

reset lock_timeout;
