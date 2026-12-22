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
--      newest slip for a child not marked a mistake counts
--      (paper_form_standing()), so a slip recorded with the wrong answer is
--      recorded again. Any slip recorded beside the wrong child, the older
--      ones too, is marked a mistake (the coordinator, 22 December 2026, for
--      Harsh to overrule): by whoever recorded it or the admin, and by the
--      admin alone once the recorder's account is gone; the row is kept with
--      who marked it and when, never counts again, and when no slip is left
--      standing the family waits again and may sign on Rahat.
--   2. record_signed_on_paper(), the one way in; mark_paper_form_mistake();
--      paper_form_families() for the families still to sign, on the
--      notice's page and "Your Class"; child_forms_signed_on_paper() for the
--      child's page.
--   3. kept in step: a notice's Done (notice_done_waits()) and a family's
--      upload (give_notice_file()) accept the paper as the family's
--      signature; a parent starts, signs or finishes no signed copy on
--      Rahat once the paper is recorded (start_signed_copy(),
--      signing_code_make(), record_signature(), complete_signed_copy()),
--      even one opened before (a slip marked a mistake counts for none of
--      these); the clock never erases the photo
--      (documents_file_in_use()); a parent's notice says it was signed on
--      paper (family_notice_items(), which gains two columns); a family's
--      Done goes back to waiting only when a slip is marked a mistake and
--      none is left standing (notice_recipients_guard()).
--   4. a notice its sender closed past its deadline (should-have a46,
--      20261223050000, which this follows) takes no new slip, as it takes no
--      new Done, reply, upload or signature, and offers nobody "Signed on
--      paper"; a slip recorded before the closing can still be marked a
--      mistake, since that corrects the school's record rather than answers.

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
  -- Marked as entered by mistake (another child's slip, say), when and by
  -- whom: the row is kept, and nothing reads it as the family's answer.
  mistake_marked_at timestamptz,
  mistake_marked_by uuid references auth.users(id) on delete set null,
  unique (id, school_id),
  unique (file_id),
  foreign key (notice_id, school_id) references public.notices (id, school_id),
  foreign key (issue_id, school_id) references public.issued_documents (id, school_id),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint forms_signed_on_paper_answer_check check (answer in ('consent', 'no_consent')),
  constraint forms_signed_on_paper_mistake_check check (mistake_marked_by is null or mistake_marked_at is not null)
);
comment on table public.forms_signed_on_paper is
  'A family''s form signed on paper (Harsh, 22 December 2026, option a): the notice that asked, its form, the child, the answer ticked in ink, the photo or scan of the slip, and who recorded it and when. The newest row for a child not marked a mistake counts (paper_form_standing()); rows are never deleted, and change only when marked a mistake (mark_paper_form_mistake(): when and by whom), after which they never count again. Written only by record_signed_on_paper(). Read by the child''s confirmed parents only the slip that stands, and by current staff who recorded it, sent or hold the notice, issued the form, may read the child (pupils.details), or are the principal or the admin (paper_form_readable()).';
alter table public.forms_signed_on_paper enable row level security;
create index forms_signed_on_paper_notice_idx on public.forms_signed_on_paper (notice_id, student_id, recorded_at desc);
create index forms_signed_on_paper_student_idx on public.forms_signed_on_paper (student_id, school_id);
create index forms_signed_on_paper_school_idx on public.forms_signed_on_paper (school_id);
create index forms_signed_on_paper_issue_idx on public.forms_signed_on_paper (issue_id);

-- Write-once, as a signed copy and a file given to a notice are: only the
-- recorder's or the marker's account going away empties who did it, and a
-- record is marked a mistake once, with when and by whom.
create or replace function public.forms_signed_on_paper_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_kept text[] := array['recorded_by', 'mistake_marked_at', 'mistake_marked_by'];
begin
  if tg_op = 'DELETE' then
    raise exception 'a form signed on paper is never deleted'
      using errcode = 'insufficient_privilege', hint = 'paper_record';
  end if;
  if (to_jsonb(new) - v_kept) is distinct from (to_jsonb(old) - v_kept)
     or (new.recorded_by is not null and new.recorded_by is distinct from old.recorded_by)
     or (new.mistake_marked_at is distinct from old.mistake_marked_at
         and not (old.mistake_marked_at is null and new.mistake_marked_at is not null and new.mistake_marked_by is not null))
     or (new.mistake_marked_at is not distinct from old.mistake_marked_at
         and new.mistake_marked_by is not null and new.mistake_marked_by is distinct from old.mistake_marked_by) then
    raise exception 'a form signed on paper is kept as it was recorded (record %)', old.id
      using errcode = 'insufficient_privilege', hint = 'paper_record';
  end if;
  return new;
end;
$$;
revoke execute on function public.forms_signed_on_paper_guard() from public, anon, authenticated, service_role;
create trigger forms_signed_on_paper_guard before update or delete on public.forms_signed_on_paper
  for each row execute function public.forms_signed_on_paper_guard();

-- ─── 2. which slip counts, who follows a family's answer, who reads it ──────

-- The slip that stands for a family's answer to a notice: of the slips
-- recorded for the child and not marked a mistake, the newest (the lower id
-- first when two were recorded at the same moment); none when every slip
-- was marked. A slip marked a mistake never counts again, whatever happens
-- to the others (the coordinator, 22 December 2026, for Harsh to
-- overrule). Every reader and every check of this migration asks it.
create or replace function public.paper_form_standing(p_notice uuid, p_student uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id
    from public.forms_signed_on_paper p
   where p.notice_id = p_notice and p.student_id = p_student and p.mistake_marked_at is null
   order by p.recorded_at desc, p.id
   limit 1;
$$;
revoke execute on function public.paper_form_standing(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.paper_form_standing(uuid, uuid) is
  'The form signed on paper that stands for a family''s answer to a notice: of the child''s slips not marked a mistake, the newest (the lower id first at the same moment); none when every slip was marked. Called only by the functions of 20261223060000.';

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
  'Whether the signed-in member of staff follows the family''s answer to a notice: its sender or holder, the principal, the admin, or the Class teacher today of the child''s Section today. Called only by record_signed_on_paper(); paper_form_families() works out the same rule once for many notices.';

-- Whether the signed-in person may read a form signed on paper: the child's
-- confirmed parents, only the slip that stands for their answer (one
-- replaced by a newer slip, or marked a mistake, may be another family's
-- slip); current staff who recorded it, sent or hold the notice,
-- issued the form, may read the child by the details rule, or are the
-- principal or the admin (as signed_copy_readable() and notice_files_read).
create or replace function public.paper_form_readable(p_paper uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forms_signed_on_paper p
      join public.issued_documents i on i.id = p.issue_id
     where p.id = p_paper
       and ((p.id = public.paper_form_standing(p.notice_id, p.student_id) and public.is_guardian_of(p.school_id, p.student_id))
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
  'Whether the signed-in person may read a form signed on paper: the child''s confirmed parents only the slip that stands for their answer (paper_form_standing()), or current staff who recorded it, sent or hold the notice, issued the form, may read the child (pupils.details), or are the principal or the admin.';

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
  -- A closed notice takes no new answer (20261223050000), a slip included,
  -- even from a family that owes only a file, whose Done would not be
  -- written here and so would not reach the closing's own refusal.
  if n.closed_at is not null then
    raise exception 'that notice was closed by its sender (notice %)', n.id
      using errcode = 'check_violation', hint = 'notice_closed';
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
  'A member of staff who follows the family''s answer (paper_form_follower()) records their form signed on paper, for a child a notice (neither withdrawn nor closed) carrying a form families sign reached and whose family has not finished signing it on Rahat: the answer ticked in ink and a photo or PDF of the slip of up to 10 MB they uploaded that nothing else holds. The newest counts, and the family is marked done once any file the notice also asks for is given. Returns the record.';

-- A slip recorded beside the wrong child (Diya's slip beside Aarav, say) is
-- marked a mistake by whoever recorded it, while still staff, or by the
-- admin (the coordinator, 22 December 2026, for Harsh to overrule). The
-- record is kept, with who marked it and when; it never counts as the
-- family's answer again, its parents no longer see it, and when no other
-- slip of theirs is left unmarked and no copy finished on Rahat stands, the
-- family waits again and may sign on Rahat. An older slip, replaced by a
-- newer one, is marked the same way. A recorder whose account was deleted
-- (recorded_by emptied) leaves the mark to the admin.
create or replace function public.mark_paper_form_mistake(p_paper uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  p public.forms_signed_on_paper%rowtype;
begin
  select * into p from public.forms_signed_on_paper x where x.id = p_paper;
  if v_me is null or p.id is null or not public.is_school_staff(p.school_id)
     or not (coalesce(p.recorded_by = v_me, false) or public.is_admin(p.school_id)) then
    raise exception 'only whoever recorded this slip, or the admin, marks it a mistake'
      using errcode = 'insufficient_privilege', hint = 'paper_not_yours';
  end if;
  -- A family's answers on one notice are kept one at a time (as
  -- record_signed_on_paper() does).
  perform 1 from public.notice_recipients r where r.notice_id = p.notice_id and r.student_id = p.student_id for update;
  update public.forms_signed_on_paper x set mistake_marked_at = clock_timestamp(), mistake_marked_by = v_me
   where x.id = p.id and x.mistake_marked_at is null;
  if not found then
    raise exception 'this slip is marked a mistake already'
      using errcode = 'check_violation', hint = 'paper_mistake_marked';
  end if;
  update public.notice_recipients r set done_at = null, done_by = null
   where r.notice_id = p.notice_id and r.student_id = p.student_id and r.done_at is not null
     and public.paper_form_undone(p.notice_id, p.student_id);
end;
$$;
revoke execute on function public.mark_paper_form_mistake(uuid) from public, anon;
grant execute on function public.mark_paper_form_mistake(uuid) to authenticated;
comment on function public.mark_paper_form_mistake(uuid) is
  'Marks a form signed on paper as entered by mistake (another child''s slip, say): whoever recorded it, while still staff, or the admin. The record is kept with when and by whom; it never counts as the family''s answer again and its parents no longer read it; the newest slip not marked stands (paper_form_standing()), and when none is left and no copy finished on Rahat stands, the family waits again. Whoever recorded it, or the admin alone once the recorder''s account is gone.';

-- ─── 4. the readers ─────────────────────────────────────────────────────────

-- The families still waiting on a notice (not withdrawn) carrying a form each
-- family signs, among those whose answer the signed-in member of staff
-- follows, and whether each has signed the form already (on Rahat, or on
-- paper) and owes only the file the notice also asks for: "Signed on paper"
-- shows beside the families who have not, on the notice's page and on
-- "Your Class", where the Class teacher reads no notice's attachments. Who
-- follows is paper_form_follower()'s rule, worked out once for all the
-- notices given (as notice_waiting_families() does): the notices the person
-- follows whole (sender, holder, principal, admin), and the children in the
-- Sections they are Class teacher of today. A closed notice takes no slip,
-- so on one only the families signed already, who owe a file, are listed.
create or replace function public.paper_form_families(p_notices uuid[])
returns table (notice_id uuid, student_id uuid, signed_on text)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  given as materialized (
    select n.id, n.school_id, n.closed_at is not null as closed,
           (n.id in (select public.notices_i_sent())
            or n.id in (select public.notices_i_hold())
            or n.school_id in (select public.schools_i_admin())
            or n.school_id in (select public.schools_i_principal())) as whole
      from public.notices n
      join public.notice_attachments a on a.notice_id = n.id and a.families_sign is not null
     where n.id = any (p_notices) and n.withdrawn_at is null
       and public.is_school_staff(n.school_id)
  ),
  my_children as materialized (
    select distinct e.school_id, e.student_id
      from public.my_responsibilities() mr
      join public.enrollments e on e.school_id = mr.school_id and e.section_id = mr.section_id
      join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
      cross join today
     where mr.code = 'class_teacher'
       and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
       and e.school_id in (select g.school_id from given g where not g.whole)
  ),
  waiting as (
    select g.id, g.closed, r.student_id,
           case
             when public.paper_form_standing(g.id, r.student_id) is not null then 'paper'
             when exists (
               select 1 from public.signed_copies c
                where c.notice_id = g.id and c.student_id = r.student_id and c.completed_at is not null
             ) then 'rahat'
           end as signed_on
      from given g
      join public.notice_recipients r on r.notice_id = g.id and r.student_id is not null and r.done_at is null
     where g.whole
        or exists (select 1 from my_children m where m.school_id = g.school_id and m.student_id = r.student_id)
  )
  select w.id, w.student_id, w.signed_on
    from waiting w
   where not w.closed or w.signed_on is not null;
$$;
revoke execute on function public.paper_form_families(uuid[]) from public, anon;
grant execute on function public.paper_form_families(uuid[]) to authenticated;
comment on function public.paper_form_families(uuid[]) is
  'Of the notices given that carry a form each family signs and are not withdrawn, the families not yet done whose answer the signed-in member of staff follows (paper_form_follower()''s rule, worked out once for all the notices), each with signed_on: paper or rahat where the form is signed already and only a file is still to come, otherwise null; "Signed on paper" shows beside those with null. On a notice closed past its deadline (20261223050000), which takes no slip, only those signed already.';

-- A child's forms signed on paper: for each notice, the slip that stands
-- (paper_form_standing()), shown to whoever may read it
-- (paper_form_readable()), so nobody is shown an older answer the family
-- has since replaced; and to whoever may mark a slip a mistake (whoever
-- recorded it, while still staff, or the admin), the older slips not marked
-- too, as replaced, so a wrong one recorded before the right one can be
-- marked before it could ever count again. Each with the form, its notice,
-- the answer, when, the photo's path and type, whether it was replaced, and
-- whether the signed-in person may mark it a mistake.
create or replace function public.child_forms_signed_on_paper(p_student uuid)
returns table (
  paper_id uuid, notice_id uuid, notice_title text, issue_id uuid, issue_number text, issue_title text,
  answer text, recorded_at timestamptz, storage_path text, content_type text, replaced boolean, can_mark_mistake boolean
)
language sql stable security definer set search_path = '' as $$
  select x.id, x.notice_id, n.title, i.id, i.number, i.title,
         x.answer, x.recorded_at, f.storage_path, f.content_type,
         x.replaced, x.can_mark
    from (
      select p.*,
             p.id is distinct from public.paper_form_standing(p.notice_id, p.student_id) as replaced,
             public.is_school_staff(p.school_id)
               and (coalesce(p.recorded_by = (select auth.uid()), false) or public.is_admin(p.school_id)) as can_mark
        from public.forms_signed_on_paper p
       where p.student_id = p_student and p.mistake_marked_at is null
    ) x
    join public.notices n on n.id = x.notice_id
    join public.issued_documents i on i.id = x.issue_id
    join public.files f on f.id = x.file_id
   where (not x.replaced or x.can_mark) and public.paper_form_readable(x.id)
   order by x.recorded_at desc, x.id;
$$;
revoke execute on function public.child_forms_signed_on_paper(uuid) from public, anon;
grant execute on function public.child_forms_signed_on_paper(uuid) to authenticated;
comment on function public.child_forms_signed_on_paper(uuid) is
  'A child''s forms signed on paper: for each notice the slip that stands (paper_form_standing()), where the signed-in person may read it (paper_form_readable()), and, for whoever may mark a slip a mistake (whoever recorded it, while still staff, or the admin), the older slips not marked, as replaced: the form''s number and title, the notice that asked, the answer ticked in ink, when it was recorded, the photo''s path and type, whether it was replaced, and whether they may mark it a mistake. Newest first.';

-- As 20261111060000 made it, and two more columns: when the school recorded
-- the family's form signed on paper that stands (paper_form_standing()),
-- and the answer it shows.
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
    left join public.forms_signed_on_paper paper on paper.id = public.paper_form_standing(n.id, r.student_id)
   where public.is_guardian_of(r.school_id, r.student_id)
     and n.sent_at > now() - interval '1 year'
   order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.family_notice_items() from public, anon;
grant execute on function public.family_notice_items() to authenticated;
comment on function public.family_notice_items() is
  'A confirmed parent''s notices from the last year that carry something, one row per child of theirs a notice reached: its title, deadline and whether it was withdrawn; the issued document with its PDF''s path; whether the family signs it, their copy, how many signatures are in, the copy''s newest bytes and when it completed; the file asked for and when the family last gave one; the family''s Done; and when the school recorded the form signed on paper, with the answer it shows (the slip that stands, paper_form_standing()).';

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
  if public.paper_form_standing(n.id, p_student) is not null then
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

-- As 20261201140000 left it, and one more refusal: no code for a family's
-- copy once the school recorded the form signed on paper, even a copy the
-- parent had opened before.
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
       or exists (select 1 from public.notices n where n.id = c.notice_id and n.withdrawn_at is not null)
       or public.paper_form_standing(c.notice_id, c.student_id) is not null then
      raise exception 'that copy is complete, its notice was withdrawn, or the school recorded the form signed on paper'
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

-- As 20261201140000 left it, and one more refusal: no signature on a family's
-- copy once the school recorded the form signed on paper, even with a code
-- sent before.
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
       or public.paper_form_standing(c.notice_id, c.student_id) is not null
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

-- As 20261111060000 made it, and one more refusal: a family's copy is not
-- finished once the school recorded the form signed on paper, so a child
-- never has two answers to one form.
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
  -- A form signed on paper, recorded first, is the family's answer
  -- (record_signed_on_paper() takes the same lock, so one of the two waits
  -- for the other and sees it).
  if public.paper_form_standing(c.notice_id, c.student_id) is not null then
    raise exception 'the school recorded this family''s form signed on paper'
      using errcode = 'check_violation', hint = 'signing_copy';
  end if;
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
  ) or public.paper_form_standing(n.id, p_student) is not null then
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
-- on a form they sign waits for their completed copy or for a slip that
-- stands (paper_form_standing()). It now runs as its owner, so it reads the
-- slips whoever presses Done may not, and asks the one rule every other
-- check asks.
create or replace function public.notice_done_waits() returns trigger
language plpgsql security definer set search_path = '' as $$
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
    ) and public.paper_form_standing(new.notice_id, new.student_id) is null then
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

-- Whether a family's Done on a notice rested on a slip since marked a
-- mistake: the notice carries a form the family signs, a slip was recorded
-- for the child but none stands (every slip was marked a mistake), and no
-- copy finished on Rahat stands for the signature. Read by
-- notice_recipients_guard().
create or replace function public.paper_form_undone(p_notice uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.notice_attachments a where a.notice_id = p_notice and a.families_sign is not null)
     and exists (select 1 from public.forms_signed_on_paper p where p.notice_id = p_notice and p.student_id = p_student)
     and public.paper_form_standing(p_notice, p_student) is null
     and not exists (
       select 1 from public.signed_copies c
        where c.notice_id = p_notice and c.student_id = p_student and c.completed_at is not null
     );
$$;
revoke execute on function public.paper_form_undone(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.paper_form_undone(uuid, uuid) is
  'Whether a family''s Done on a notice rested on a form signed on paper since marked a mistake: a slip was recorded but none stands (paper_form_standing()), and no copy finished on Rahat stands for the signature. Called only by notice_recipients_guard().';

-- As 20261029180000 made it, and one way back: a family's Done on a form it
-- signs goes back to waiting when the slip it rested on is marked a mistake
-- (mark_paper_form_mistake(); paper_form_undone()).
create or replace function public.notice_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_answer text[] := array['done_at', 'done_by', 'reply_text', 'replied_at', 'replied_by'];
begin
  if (to_jsonb(new) - v_answer) is distinct from (to_jsonb(old) - v_answer)
     or (old.done_at is not null and new.done_at is distinct from old.done_at
         and not (new.done_at is null and new.done_by is null and old.student_id is not null
                  and public.paper_form_undone(old.notice_id, old.student_id)))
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

reset lock_timeout;
