-- Documents on the public admission form: the child's photo, birth
-- certificate, latest report card and Transfer Certificate, uploaded from the
-- parent's phone.
--
-- WHY THIS EXISTS. Step 4 of the paperless admissions plan
-- (docs/admissions.md). The owner chose "a few uploads" on 5 October 2026;
-- all are optional, because no child may be refused for lack of age proof or
-- a late Transfer Certificate (Right to Education Act 14(2) and 5(3)), and a
-- family can bring papers to the school instead.
--
-- WHAT IT DOES.
--   storage bucket admission-documents  private, 10 MB a file, JPEG, PNG or
--     PDF only. It needs no policy on storage.objects: a file goes in through
--     a one-time upload link that Rahat's server makes (createSignedUploadUrl,
--     never overwriting) for an application it has just saved, and comes out
--     only through a short-lived link the server makes after the person's own
--     permissions have read the application (step 7). Nobody signed in, and
--     no visitor, reads or writes the bucket directly. Files live at
--     <school_id>/<application_id>/<kind>-<n>.<jpg|png|pdf>.
--   admission_application_documents  one row per stored file: its kind
--     (photo, birth_certificate, report_card, transfer_certificate), which
--     of that kind (a photo once; a birth certificate or TC in up to two
--     pages; a report card in up to three), the path, type and size. Read by
--     the admin and pupils.admit holders; written only by the function below;
--     write-once, like every stored document.
--   admission_upload_target(slug, reference)  the school and application an
--     upload link is made for: only an application sent in the last two
--     hours. Service role only.
--   record_application_documents(slug, reference)  records the files that
--     have arrived in the application's folder and fit the rules, and returns
--     what the application now has. Service role only.
--
-- HINT raised here: application_unknown.
--
-- Safe for the app deployed before it: a new bucket, table and functions.

set lock_timeout = '5s';

-- ─── the bucket ─────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('admission-documents', 'admission-documents', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

-- ─── the documents ──────────────────────────────────────────────────────────

create table public.admission_application_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  application_id uuid not null,
  kind text not null check (kind in ('photo', 'birth_certificate', 'report_card', 'transfer_certificate')),
  -- Which file of its kind: a photo once, a birth certificate or Transfer
  -- Certificate in up to two pages, a report card in up to three.
  n smallint not null check (
    (kind = 'photo' and n = 1)
    or (kind in ('birth_certificate', 'transfer_certificate') and n between 1 and 2)
    or (kind = 'report_card' and n between 1 and 3)
  ),
  storage_path text not null unique,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  uploaded_at timestamptz not null default now(),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade,
  unique (application_id, kind, n)
);
comment on table public.admission_application_documents is
  'A file a parent uploaded with the public admission form, stored in the private bucket admission-documents; write-once. docs/admissions.md, step 4.';

alter table public.admission_application_documents enable row level security;
revoke all on public.admission_application_documents from anon, authenticated, service_role;
grant select on public.admission_application_documents to authenticated;
create policy admission_application_documents_read on public.admission_application_documents
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── where an upload goes ───────────────────────────────────────────────────

create or replace function public.admission_upload_target(p_slug text, p_reference text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('school_id', a.school_id, 'application_id', a.id)
  from public.admission_applications a
  join public.schools s on s.id = a.school_id
  where s.slug = p_slug
    and a.reference = p_reference
    and a.submitted_at > now() - interval '2 hours';
$$;
revoke execute on function public.admission_upload_target(text, text) from public, anon, authenticated;
grant execute on function public.admission_upload_target(text, text) to service_role;
comment on function public.admission_upload_target(text, text) is
  'The school and application an upload link is made for, only for an application sent in the last two hours. Service role only. docs/admissions.md, step 4.';

-- ─── recording what arrived ─────────────────────────────────────────────────

create or replace function public.record_application_documents(p_slug text, p_reference text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_application_id uuid;
  v_folder text;
begin
  select a.school_id, a.id into v_school_id, v_application_id
  from public.admission_applications a
  join public.schools s on s.id = a.school_id
  where s.slug = p_slug and a.reference = p_reference and a.submitted_at > now() - interval '1 day';
  if not found then
    raise exception 'no recent application has that reference' using errcode = 'no_data_found', hint = 'application_unknown';
  end if;
  v_folder := v_school_id::text || '/' || v_application_id::text || '/';

  -- Files the storage service has finished taking in (it writes the size and
  -- type), named as Rahat names them, and within the rules; anything else in
  -- the folder is left unrecorded.
  insert into public.admission_application_documents (school_id, application_id, kind, n, storage_path, content_type, size_bytes)
  select v_school_id, v_application_id, f.kind, f.n, f.name, f.content_type, f.size_bytes
  from (
    select o.name,
           m[1] as kind,
           m[2]::smallint as n,
           o.metadata->>'mimetype' as content_type,
           (o.metadata->>'size')::bigint as size_bytes,
           m[3] as ext
    from storage.objects o
    cross join lateral regexp_match(
      substr(o.name, char_length(v_folder) + 1),
      '^(photo|birth_certificate|report_card|transfer_certificate)-([1-3])\.(jpg|png|pdf)$'
    ) m
    where o.bucket_id = 'admission-documents'
      and left(o.name, char_length(v_folder)) = v_folder
      and m is not null
  ) f
  where f.size_bytes between 1 and 10485760
    and (f.content_type, f.ext) in (('image/jpeg', 'jpg'), ('image/png', 'png'), ('application/pdf', 'pdf'))
    and ((f.kind = 'photo' and f.n = 1)
         or (f.kind in ('birth_certificate', 'transfer_certificate') and f.n <= 2)
         or (f.kind = 'report_card' and f.n <= 3))
  -- Already recorded, or the same page arrived twice as different types (a
  -- retry): the first one stays.
  on conflict do nothing;

  return coalesce((
    select jsonb_agg(jsonb_build_object('kind', d.kind, 'n', d.n) order by d.kind, d.n)
    from public.admission_application_documents d
    where d.application_id = v_application_id
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.record_application_documents(text, text) from public, anon, authenticated;
grant execute on function public.record_application_documents(text, text) to service_role;
comment on function public.record_application_documents(text, text) is
  'Records the files that have arrived in a recent application''s folder of the admission-documents bucket and fit the rules; returns what the application has. Service role only. docs/admissions.md, step 4.';

reset lock_timeout;
