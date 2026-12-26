-- Reverse of 20261223150000_the_admin_account_handed_on.sql: puts
-- requests_i_see() and request_side_of_me() back as 20261222060000 left
-- them, file_readable() as 20261203090000 left it, my_signature_image() and
-- the policy signature_images_own_read as 20261111060000 left them, the
-- policies staff_leaving_notices_read as 20261130120000 and
-- feedback_to_rahat_own as 20261201180000 left them,
-- staff_role_write_guard() as 20261003120000 left it, requests_guard() as
-- 20261110150000 and request_recipients_guard() as 20261122050000 left
-- them, and
-- staff_patterns_to_check() and the comment on staff_patterns as
-- 20261214040000 left them; drops the trigger
-- document_signatures_image_in_holders_time and its function,
-- hand_on_admin_account(), admin_hand_on_offered(), admin_hand_on_finished(),
-- admin_hand_ons_to_finish(), my_own_pay_from(), pay_names_in_month(),
-- admin_hand_over_months(), in_my_time(), and the trigger
-- admin_handed_on_line_guard and its function; and
-- drops the column staff.held_since; and puts the list of Rahat's lines in a
-- conversation back as 20261110150000 left it. What a hand-over erased (the diary, the
-- chats, what Rahat learned about the person before) stays erased, and an
-- account handed on keeps its next holder's name and address, with no last
-- day, a conversation that stayed open keeps the next holder's name on it,
-- and a notice of leaving the hand-over settled stays settled: nothing
-- here can bring the person before's records back. The ledger keeps its lines.

set lock_timeout = '10s';

-- Rahat's lines as 20261110150000 left them. A conversation a hand-over
-- closed keeps its line 'handed_on' (a message is kept as it was written), so
-- then the check holds for new lines only.
alter table public.request_messages drop constraint request_messages_line_check;
alter table public.request_messages add constraint request_messages_line_check
  check (line is null or line in ('moved', 'expired', 'closed_by_record')) not valid;
do $$
begin
  if not exists (select 1 from public.request_messages where line = 'handed_on') then
    alter table public.request_messages validate constraint request_messages_line_check;
  end if;
end
$$;

-- The two guards as they were: a conversation is kept as it was sent.
create or replace function public.requests_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_empty text[] := array['asker_staff_id', 'sent_by', 'about_section_id', 'closed_by'];
  v_open text[] := array['state', 'closed_at', 'closed_side', 'decline_reason', 'decline_words',
                         'last_message_at', 'last_message_side', 'expires_on'];
begin
  if exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_empty) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
         and not (e.key = 'closed_by' and old.state = 'open' and new.state <> 'open')
     )
     or (to_jsonb(new) - v_empty - v_open) is distinct from (to_jsonb(old) - v_empty - v_open)
     or (old.state <> 'open' and (to_jsonb(new) - v_empty) is distinct from (to_jsonb(old) - v_empty)) then
    raise exception 'a request is kept as it was sent (request %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;

create or replace function public.request_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.request_id, new.school_id, new.kind, new.student_id, new.via, new.name, new.label, new.reached_at,
      new.department_id, new.job_id)
       is distinct from (old.request_id, old.school_id, old.kind, old.student_id, old.via, old.name, old.label, old.reached_at,
      old.department_id, old.job_id)
     or (new.staff_id is not null and new.staff_id is distinct from old.staff_id)
     or (new.via_section_id is not null and new.via_section_id is distinct from old.via_section_id)
     or (new.via_teaching_group_id is not null and new.via_teaching_group_id is distinct from old.via_teaching_group_id)
     or (new.current and not old.current)
     or (old.moved_at is not null and (new.moved_at, new.moved_reason) is distinct from (old.moved_at, old.moved_reason))
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at
         and not (new.accepted_at is null and new.accepted_by is null
                  and new.kind in ('office', 'department')
                  and not exists (
                    select 1 from public.staff st
                    where st.id = new.claimed_by and st.school_id = new.school_id and st.user_id = old.accepted_by
                  )))
     or (old.accepted_by is not null and new.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.first_reply_at is not null and new.first_reply_at is distinct from old.first_reply_at) then
    raise exception 'who a request reached stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;

create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id from public.staff st
    where st.user_id = (select auth.uid())
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kids as (
    select sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      and public.family_window_open(sg.school_id, sg.student_id)
  ),
  depts as (
    select d.department_id, d.school_id from public.my_departments_today() d
  ),
  -- The schools where they read salary questions: they look after salaries
  -- today, or they are the admin (audit F-129).
  pay as (
    select me.school_id from me where public.reads_salary_questions_today(me.school_id, me.id)
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me))
          or (rr.kind in ('office', 'department')
              and (rr.department_id, rr.school_id) in (select depts.department_id, depts.school_id from depts)
              and (rr.school_id in (select pay.school_id from pay)
                   or not exists (select 1 from public.requests rp where rp.id = rr.request_id and rp.about_pay)))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)))
  union
  select l.id from public.leaver_office_requests() l(id);
$$;

create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id))
      or r.id in (select public.leaver_office_requests()) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d)
                  and (not r.about_pay or public.reads_salary_questions_today(r.school_id, public.my_staff_id(r.school_id))))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;

create or replace function public.file_readable(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.files f
     where f.id = p_file and f.erasing_since is null
       and (
         (public.is_school_staff(f.school_id) and (
           f.uploaded_by = (select auth.uid())
           or exists (select 1 from public.workspace_documents d
                       where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.document_layouts l
                       where l.example_file_id = f.id and public.is_admin(l.school_id))
           or exists (select 1 from public.document_settings ds where ds.logo_file_id = f.id)
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and public.issued_document_readable(i.id))
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null)
           or exists (select 1 from public.deck_pictures p
                        join public.document_settings ds on ds.slides_template_id = p.document_id
                       where p.file_id = f.id)
         ))
         or (exists (select 1 from public.my_leaving_days() l where l.school_id = f.school_id) and (
           exists (select 1 from public.workspace_documents d
                    where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null
                         and p.added_at < (select min(l.last_day + 1)::timestamp at time zone 'Asia/Kolkata'
                                             from public.my_leaving_days() l where l.school_id = f.school_id))
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and i.staff_id is not null and public.issued_document_readable(i.id))
         ))
       )
  );
$$;
comment on function public.file_readable(uuid) is
  'Whether the signed-in person may read a file. A member of staff: their own upload, an upload or original in a document they may open, an example card (the admin), the school''s logo, the PDF of an issued document they may read, a picture of a presentation they may open, or a picture of the school''s slide template. In their last days after leaving: the upload of a document of theirs they may view, a picture added to it by the end of their last day, and the PDF of a printed letter about them (their relieving letter), nothing else. Parents read their child''s PDFs through parent_child_documents().';

drop trigger document_signatures_image_in_holders_time on public.document_signatures;
drop function public.signature_image_in_holders_time();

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
comment on function public.my_signature_image(uuid) is
  'The signed-in person''s newest signature image at the school, with its path in workspace-files; nothing when they have none.';

drop policy signature_images_own_read on public.signature_images;
create policy signature_images_own_read on public.signature_images for select to authenticated
  using (user_id = (select auth.uid()));

drop policy staff_leaving_notices_read on public.staff_leaving_notices;
create policy staff_leaving_notices_read on public.staff_leaving_notices for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );

drop policy feedback_to_rahat_own on public.feedback_to_rahat;
create policy feedback_to_rahat_own on public.feedback_to_rahat
  for select to authenticated
  using (written_by = (select auth.uid()));

create or replace function public.staff_role_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removes_admin boolean := false;
begin
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_admin(new.school_id) then
      raise exception 'only an admin may add staff (school %)', new.school_id
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not public.is_admin(old.school_id) then
      raise exception 'only an admin may remove staff (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null;
  else
    if (new.role is distinct from old.role
        or new.kind_id is distinct from old.kind_id
        or new.designation_id is distinct from old.designation_id
        or new.joined_on is distinct from old.joined_on
        or new.left_on is distinct from old.left_on
        or new.user_id is distinct from old.user_id
        or new.school_id is distinct from old.school_id
        or (old.role = 'admin' and old.user_id is distinct from (select auth.uid())))
       and not (public.is_admin(old.school_id) and public.is_admin(new.school_id))
    then
      raise exception 'only an admin may change an account kind or an admin''s account (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    -- On their own row a person may set their email only to the address they
    -- sign in with, which changes after a code sent to the new address.
    if old.user_id = (select auth.uid())
       and new.email is distinct from old.email
       and not public.is_admin(old.school_id)
       and new.email is distinct from (select u.email from auth.users u where u.id = (select auth.uid()))
    then
      raise exception 'your email here follows the address you sign in with (staff %)', old.id
        using errcode = 'check_violation', hint = 'staff_email_not_sign_in';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null
      and (new.role is distinct from 'admin'
           or new.user_id is null
           or new.school_id is distinct from old.school_id);
  end if;

  if v_removes_admin then
    perform 1 from public.schools where id = old.school_id for no key update;
    if not exists (
      select 1 from public.staff st
      where st.school_id = old.school_id and st.role = 'admin'
        and st.user_id is not null and st.id <> old.id
    ) then
      raise exception 'a school''s last admin cannot be removed (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
comment on function public.staff_role_write_guard() is
  'Only an admin gives, changes or removes an account kind, a designation or the joined/left dates, touches another admin''s row, or adds or removes staff; a person may change their own name and phone, and their email only to the address they sign in with; a school''s last admin cannot be removed. No-JWT connections (the Rahat team, the seed, cascades) are exempt. Steps 2 and 4a, and own details (#225).';

-- 20261214040000's, word for word.
create or replace function public.staff_patterns_to_check(p_limit integer)
returns table (school_id uuid, staff_id uuid, substitutions jsonb, registers jsonb, replies jsonb)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.id,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', su.id, 'on', su.on_date, 'groupId', l.teaching_group_id) order by su.on_date)
      from public.substitutions su
      join public.lessons l on l.id = su.lesson_id and l.school_id = su.school_id
      where su.staff_id = st.id and su.school_id = st.school_id and su.cancelled_at is null
        and su.on_date > (now() at time zone 'Asia/Kolkata')::date - 120
        and su.on_date < (now() at time zone 'Asia/Kolkata')::date
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('attendanceId', f.id, 'sectionId', f.section_id, 'day', f.day, 'at', f.marked_at) order by f.day)
      from (
        select distinct on (a.section_id, a.day) a.id, a.section_id, a.day, a.marked_at
        from public.attendance a
        where a.marked_by = st.id and a.school_id = st.school_id
          and a.day > (now() at time zone 'Asia/Kolkata')::date - 120
          and a.day < (now() at time zone 'Asia/Kolkata')::date
          and (a.marked_at at time zone 'Asia/Kolkata')::date = a.day
        order by a.section_id, a.day, a.marked_at
      ) f
      where not exists (
        select 1 from public.attendance o
        where o.section_id = f.section_id and o.day = f.day and o.school_id = st.school_id
          and o.marked_at < f.marked_at and o.marked_by is distinct from st.id
      )
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('requestId', q.id, 'sentAt', q.sent_at, 'answeredAt', q.answered_at) order by q.sent_at)
      from (
        select r.id, r.sent_at, min(m.sent_at) as answered_at
        from public.requests r
        join public.request_messages m on m.request_id = r.id and m.school_id = r.school_id
        where r.school_id = st.school_id and r.asker_kind = 'family'
          and m.side = 'recipient' and m.author_staff_id = st.id
          and r.sent_at > now() - interval '120 days'
        group by r.id, r.sent_at
      ) q
    ), '[]'::jsonb)
  from public.staff st
  left join public.staff_pattern_checks c on c.staff_id = st.id
  where (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (c.checked_on is null or c.checked_on < (now() at time zone 'Asia/Kolkata')::date)
  order by c.checked_on nulls first, st.id
  limit greatest(least(p_limit, 500), 0);
$$;
revoke execute on function public.staff_patterns_to_check(integer) from public, anon, authenticated;
grant execute on function public.staff_patterns_to_check(integer) to service_role;

comment on table public.staff_patterns is
  'Part B of a staff member''s page, what Rahat learned about how she works (the memory page, Harsh 14 December 2026): read by every member of the school''s staff, deleted only by her through staff_pattern_delete(), never a line that counts lateness; written only by staff_patterns_record() from her work records.';

drop function public.admin_hand_on_offered(uuid, uuid);
drop function public.admin_hand_ons_to_finish(interval, integer);
drop function public.admin_hand_on_settle(bigint);
drop function public.admin_hand_on_finished(bigint, text);
drop trigger guardians_handed_on_sign_in on public.guardians;
drop trigger staff_handed_on_sign_in on public.staff;
drop function public.handed_on_sign_in_guard();
drop function public.hand_on_admin_account(uuid, uuid, text, text);
drop function public.admin_hand_on_sign_in(uuid, text);
drop trigger admin_handed_on_line_guard on public.events;
drop function public.admin_handed_on_line_guard();
drop function public.admin_hand_over_months(uuid);
drop function public.pay_names_in_month(uuid, date);
drop function public.my_own_pay_from(uuid);
drop function public.in_my_time(uuid, timestamptz);

alter table public.staff drop column held_since;

reset lock_timeout;
