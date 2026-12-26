-- Someone in the office who is also a parent no longer reads, starts or
-- answers their own family's request for a certificate: the admin or a
-- colleague does. The admin still sees and answers every request, their own
-- family's included, so no request is left with nobody to answer it (issue
-- #1825).
--
-- certificate_request_left_to_others() holds the rule, and the two functions
-- of 20261223100000 ask it: certificate_requests_for_office(), and
-- certificate_request_for_change(), which stands before
-- make_requested_certificate() and answer_certificate_request(). Their own
-- family's is a request about a child they confirmed as theirs, and any
-- request they sent themselves. It does not lapse 90 days after the child
-- leaves, as the parent's side does (is_guardian_of()), because the office's
-- list keeps the open ones after that. Nothing done afterwards hands them the
-- request they sent, neither saying "not my child" nor taking their own parent
-- sign-in off the child's record, which whoever admits children may do: the
-- request keeps the sign-in that sent it (asked_by_user_id), which
-- ask_for_certificate() now writes.
--
-- Until this is live the office's screens leave out such requests themselves;
-- with it they read what this function answers. Issuing is unchanged.
-- The functions' arguments, answers and rights stay as they were, and the one
-- new column is read by them alone, so the app on the live site keeps working.
--
-- REVERSE: supabase/reverse/20261226110000_own_familys_certificate_request_left_to_others.sql.

set lock_timeout = '10s';

-- No foreign key: a sign-in deleted since can no longer be anyone's.
alter table public.certificate_requests add column asked_by_user_id uuid;
comment on column public.certificate_requests.asked_by_user_id is
  'The sign-in that sent the request, kept when the parent''s sign-in is taken away or moved, so its person never answers it as the office. Null when it was not known on the day this column came. 20261226110000.';
update public.certificate_requests r set asked_by_user_id = g.user_id
from public.guardians g
where g.id = r.asked_by_guardian_id and g.school_id = r.school_id and g.user_id is not null;

create or replace function public.ask_for_certificate(
  p_school uuid, p_student uuid, p_certificate text, p_purpose text, p_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_certificate text := nullif(btrim(regexp_replace(coalesce(p_certificate, ''), '\s+', ' ', 'g')), '');
  v_purpose text := nullif(btrim(regexp_replace(coalesce(p_purpose, ''), '\s+', ' ', 'g')), '');
  v_who record;
  v_id uuid;
  v_of uuid;
begin
  select t.* into v_who from public.certificate_request_parent(p_school, p_student) t;
  if not found then
    raise exception 'only the child''s parents ask the school for his certificate'
      using errcode = 'insufficient_privilege', hint = 'certificate_not_yours';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'certificate_key';
  end if;
  if v_certificate is null or char_length(v_certificate) > 100 then
    raise exception 'which certificate, in at most 100 characters'
      using errcode = 'check_violation', hint = 'certificate_name';
  end if;
  if public.transfer_is_tc_title(v_certificate) then
    raise exception 'a transfer certificate starts from telling the school the child is leaving'
      using errcode = 'check_violation', hint = 'certificate_transfer';
  end if;
  if v_purpose is null or char_length(v_purpose) > 200 then
    raise exception 'what it is for, in at most 200 characters'
      using errcode = 'check_violation', hint = 'certificate_purpose';
  end if;

  -- Two askings at once for one child wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.students stu where stu.id = p_student for no key update;
  select r.id, r.student_id into v_id, v_of from public.certificate_requests r
  where r.school_id = p_school and r.request_key = p_key;
  if found then
    if v_of <> p_student then
      raise exception 'that key belongs to another child''s request'
        using errcode = 'check_violation', hint = 'certificate_key';
    end if;
    return v_id;
  end if;
  if exists (
    select 1 from public.certificate_requests r
    where r.student_id = p_student and lower(r.certificate) = lower(v_certificate)
      and r.taken_back_at is null and r.closed_at is null
  ) then
    raise exception 'the school already has the family''s request for this certificate'
      using errcode = 'check_violation', hint = 'certificate_open';
  end if;
  if (
    select count(*) from public.certificate_requests r
    where r.student_id = p_student and r.taken_back_at is null and r.closed_at is null
  ) >= 10 then
    raise exception 'ten requests for this child already wait'
      using errcode = 'check_violation', hint = 'certificate_too_many';
  end if;

  -- The sign-in as well as the parent: it stays when the parent's is taken away.
  insert into public.certificate_requests
    (school_id, student_id, certificate, purpose, asked_by_guardian_id, asked_by_user_id, asked_by_name, request_key)
  values (p_school, p_student, v_certificate, v_purpose, v_who.guardian_id, (select auth.uid()), v_who.name, p_key)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, null, 'certificate_request', v_id, 'certificate_request.asked',
          jsonb_build_object('student_id', p_student, 'guardian_id', v_who.guardian_id));
  return v_id;
end;
$$;
revoke execute on function public.ask_for_certificate(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.ask_for_certificate(uuid, uuid, text, text, uuid) to authenticated;
comment on function public.ask_for_certificate(uuid, uuid, text, text, uuid) is
  'A parent of the child asks the school for a certificate: which one and what it is for. One open request for the same certificate at a time, at most ten open for a child. A transfer certificate is refused (certificate_transfer): it starts from telling the school the child is leaving. A second press with the same key returns the same request; recorded in the ledger. 20261226110000.';

create or replace function public.certificate_request_left_to_others(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.certificate_requests r
    where r.id = p_request
      and not public.is_admin(r.school_id)
      and (r.asked_by_user_id = (select auth.uid())
           or exists (
             select 1
             from public.student_guardians sg
             join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
             where sg.school_id = r.school_id and sg.student_id = r.student_id and g.user_id = (select auth.uid())
               and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
               and not (sg.denied_at is not null and sg.denied_by = g.user_id)
           ))
  );
$$;
revoke execute on function public.certificate_request_left_to_others(uuid) from public, anon, authenticated, service_role;
comment on function public.certificate_request_left_to_others(uuid) is
  'Whether a certificate request is the signed-in person''s own family''s, for the admin or a colleague to answer: about a child they confirmed as theirs, however long ago the child left, or one they sent themselves. Never for the admin, who answers every request. For the certificate request functions only; 20261226110000.';

create or replace function public.certificate_requests_for_office(p_school uuid, p_student uuid default null)
returns table (
  id uuid, student_id uuid, child_name text, certificate text, purpose text, asked_by_name text, asked_at timestamptz,
  document_id uuid, document_state text, document_opens boolean, made_by_name text, made_at timestamptz,
  taken_back_at timestamptz, closed_at timestamptz, closed_by_name text, outcome text, reply text, issued_document_id uuid
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.student_id, st.full_name, r.certificate, r.purpose, r.asked_by_name, r.asked_at,
         r.document_id, public.certificate_request_document_state(r.document_id, r.replaced_document_ids),
         r.document_id is not null and public.document_access(r.document_id) is not null,
         m.full_name, r.made_at, r.taken_back_at, r.closed_at, c.full_name, r.outcome, r.reply,
         public.certificate_request_copy(r.issued_document_id, false)
  from public.certificate_requests r
  join public.students st on st.id = r.student_id and st.school_id = r.school_id
  left join public.staff m on m.id = r.made_by_staff_id and m.school_id = r.school_id
  left join public.staff c on c.id = r.closed_by_staff_id and c.school_id = r.school_id
  where r.school_id = p_school
    and st.archived_at is null
    and r.student_id in (select public.children_in_scope('pupils.admit'))
    and not public.certificate_request_left_to_others(r.id)
    and case when p_student is null then r.closed_at is null and r.taken_back_at is null else r.student_id = p_student end
  order by r.asked_at, r.id;
$$;

comment on function public.certificate_requests_for_office(uuid, uuid) is
  'The office''s read of the certificates families asked for: the school''s open ones, or every one of one child, the oldest first, with where the document started for each stands and the copy that stands of an issued one, its corrections followed. A child whose admission was entered in error is left out. For whoever admits children (pupils.admit: the office, and the admin), of the children they hold it for; nothing for anyone else, and not their own family''s requests, unless they are the admin. 20261226110000.';

create or replace function public.certificate_request_for_change(p_request uuid) returns public.certificate_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.certificate_requests%rowtype;
begin
  select r.* into v_r from public.certificate_requests r where r.id = p_request for update;
  if v_r.id is null or v_r.student_id not in (select public.children_in_scope('pupils.admit'))
     or public.certificate_request_left_to_others(v_r.id) then
    raise exception 'only the office answers a family''s request for a certificate'
      using errcode = 'insufficient_privilege', hint = 'certificate_not_office';
  end if;
  -- A child whose admission was entered in error is hidden from the whole
  -- school (enter_admission_in_error()), and so are their requests.
  if v_r.closed_at is not null or v_r.taken_back_at is not null
     or exists (select 1 from public.students st where st.id = v_r.student_id and st.archived_at is not null) then
    raise exception 'this request is no longer open'
      using errcode = 'check_violation', hint = 'certificate_closed';
  end if;
  return v_r;
end;
$$;

comment on function public.certificate_request_for_change(uuid) is
  'A certificate request, locked for the office to act on, or a refusal: not someone who admits children for this child, or their own family''s request unless they are the admin (certificate_not_office), or no longer open, a child entered in error included (certificate_closed). For the certificate request functions only; 20261226110000.';

reset lock_timeout;
