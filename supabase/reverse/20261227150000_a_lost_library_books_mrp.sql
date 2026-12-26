-- Reverse of migration 20261227150000_a_lost_library_books_mrp.sql: a book has
-- no MRP, and a child who loses one pays only its late fee again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every book's MRP, and every lost book's charge, owed, waived
-- or paid to the Library. One paid in Fees has a receipt, which nothing may
-- orphan: the reverse then stops at the head's own guard (fees_head_paid) and
-- changes nothing.
--
-- HOW TO USE IT: deploy application code that no longer reads or sends an MRP
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

drop function public.library_mark_copy(uuid, text, numeric);
drop function public.library_charge_lost(public.library_loans, numeric, date);
create or replace function public.library_mark_copy(p_copy uuid, p_standing text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_copy public.library_copies%rowtype;
begin
  select c.* into v_copy from public.library_copies c
   where c.id = p_copy and c.school_id in (select public.schools_i_keep_library())
     for update;
  if not found then
    raise exception 'not a copy of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if p_standing = 'lost' then
    -- Held first, so a renewal saved at the same moment is counted once.
    perform 1 from public.library_loans l where l.copy_id = v_copy.id and l.ended_on is null for update;
    update public.library_loans l
       set ended_on = (now() at time zone 'Asia/Kolkata')::date, outcome = 'lost', ended_by = (select auth.uid()),
           days_kept_late = l.days_kept_late + (select o.days_late from public.library_loans_out(l.school_id, p_loan => l.id) o)
     where l.copy_id = v_copy.id and l.ended_on is null;
  elsif p_standing = 'withdrawn'
        and exists (select 1 from public.library_loans l where l.copy_id = v_copy.id and l.ended_on is null) then
    raise exception 'this copy is out' using errcode = 'check_violation', hint = 'library_copy_out';
  end if;
  update public.library_copies set standing = p_standing where id = v_copy.id;
end;
$$;
revoke execute on function public.library_mark_copy(uuid, text) from public, anon;
grant execute on function public.library_mark_copy(uuid, text) to authenticated;
comment on function public.library_mark_copy(uuid, text) is
  'Marks a copy lost (ending the loan it is on, as lost) or withdrawn, or puts it back on the shelf, for whoever keeps the library.';

drop function public.library_child_late_fees(uuid, uuid);
drop function public.library_charges_of(uuid, uuid);
drop function public.library_fee_in_fees(uuid, uuid, text);
create or replace function public.library_fee_in_fees(s uuid, p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_modules m where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null)
     and exists (select 1 from public.schools sch where sch.id = s and sch.current_session_id = p_session)
     and exists (select 1 from public.fee_plans p join public.fee_heads h on h.plan_id = p.id and h.charged_by = 'library'
                  where p.school_id = s and p.session_id = p_session);
$$;
revoke execute on function public.library_fee_in_fees(uuid, uuid) from public, anon, authenticated, service_role;
create or replace function public.library_late_fees_of(s uuid, stu uuid)
returns table (fee_id uuid, loan_id uuid, session_id uuid, month date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text)
language sql stable security definer set search_path = '' as $$
  with fees as (
    select f.*, sum(f.amount - f.taken) filter (where f.waived_at is null)
                  over (partition by f.session_id, f.month order by f.created_at, f.id) as upto
      from public.library_late_fees f
     where f.school_id = s and f.student_id = stu
  ),
  paid as (
    select ses.session_id, p.month, p.paid
      from (select distinct f.session_id from fees f where f.session_id is not null) ses
      cross join lateral public.fees_paid_of(s, stu, ses.session_id) p
      join public.fee_heads h on h.id = p.head_id and h.charged_by = 'library'
  ),
  waiting as (
    select ses.session_id, w.month, w.waiting
      from (select distinct f.session_id from fees f where f.session_id is not null) ses
      cross join lateral public.fees_waiting_of(s, stu, ses.session_id) w
      join public.fee_heads h on h.id = w.head_id and h.charged_by = 'library'
     where exists (select 1 from public.school_modules m where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null)
  ),
  left_to_pay as (
    select f.*,
           case when f.waived_at is not null then 0
                else least(f.amount - f.taken, greatest(f.upto - coalesce(p.paid, 0), 0)) end as owed,
           case when f.waived_at is not null then 0
                else least(f.amount - f.taken, greatest(f.upto - coalesce(p.paid, 0) - coalesce(w.waiting, 0), 0)) end as unclaimed
      from fees f
      left join paid p on p.session_id = f.session_id and p.month = f.month
      left join waiting w on w.session_id = f.session_id and w.month = f.month
  )
  select l.id, l.loan_id, l.session_id, l.month, l.days, l.amount, l.owed,
         case when l.waived_at is not null then 'waived' when l.owed = 0 then 'paid' when l.unclaimed < l.owed then 'waiting' else 'owed' end,
         public.library_fee_in_fees(s, l.session_id), l.waived_reason
    from left_to_pay l
   order by l.created_at desc, l.id;
$$;
revoke execute on function public.library_late_fees_of(uuid, uuid) from public, anon, authenticated, service_role;
create or replace function public.library_child_late_fees(p_school uuid, p_student uuid)
returns table (fee_id uuid, title text, accession_no text, ended_on date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select f.fee_id, b.title, c.accession_no, l.ended_on, f.days, f.amount, f.owed, f.standing, f.in_fees, f.waived_reason
    from public.library_late_fees_of(p_school, p_student) f
    join public.library_loans l on l.id = f.loan_id
    join public.library_copies c on c.id = l.copy_id
    join public.library_books b on b.id = c.book_id
   order by l.ended_on desc, b.title, f.fee_id;
end;
$$;
revoke execute on function public.library_child_late_fees(uuid, uuid) from public, anon;
grant execute on function public.library_child_late_fees(uuid, uuid) to authenticated;
comment on function public.library_child_late_fees(uuid, uuid) is
  'A child''s late fees for library books, each with what is still owed, whether it is paid in Fees, and why one was waived: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';
create or replace function public.library_waive_late_fee(p_fee uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fee public.library_late_fees%rowtype;
  v_reason text := public.library_words(p_reason);
begin
  select f.* into v_fee from public.library_late_fees f
   where f.id = p_fee and f.school_id in (select public.schools_i_keep_library());
  if not found then
    raise exception 'not a late fee of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'a late fee is waived with its reason' using errcode = 'check_violation', hint = 'library_reason';
  end if;
  -- The lock a payment in Fees takes, so one is never paid and waived at once.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_fee.school_id::text || ':' || v_fee.student_id::text, 0));
  if not exists (
    select 1 from public.library_late_fees_of(v_fee.school_id, v_fee.student_id) o
     where o.fee_id = v_fee.id and o.standing = 'owed' and o.owed = o.amount
  ) then
    raise exception 'this late fee is paid, in part or in full, said to be paid, or already waived' using errcode = 'check_violation', hint = 'library_fee_settled';
  end if;
  update public.library_late_fees set waived_at = now(), waived_by = (select auth.uid()), waived_reason = v_reason where id = v_fee.id;
end;
$$;
revoke execute on function public.library_waive_late_fee(uuid, text) from public, anon;
grant execute on function public.library_waive_late_fee(uuid, text) to authenticated;
comment on function public.library_waive_late_fee(uuid, text) is
  'Whoever keeps the library waives a child''s late fee, with the reason; never one that is paid, in part or in full, or that the family says it has paid.';
create or replace function public.library_late_fee_paid(p_fee uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fee public.library_late_fees%rowtype;
  v_owed numeric;
begin
  select f.* into v_fee from public.library_late_fees f
   where f.id = p_fee and f.school_id in (select public.schools_i_keep_library());
  if not found then
    raise exception 'not a late fee of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_fee.school_id::text || ':' || v_fee.student_id::text, 0));
  if public.library_fee_in_fees(v_fee.school_id, v_fee.session_id) then
    raise exception 'this school takes late fees in Fees' using errcode = 'check_violation', hint = 'library_fee_in_fees';
  end if;
  select o.owed into v_owed from public.library_late_fees_of(v_fee.school_id, v_fee.student_id) o where o.fee_id = v_fee.id and o.standing = 'owed';
  if v_owed is null then
    raise exception 'this late fee is paid or waived already' using errcode = 'check_violation', hint = 'library_fee_settled';
  end if;
  update public.library_late_fees set taken = taken + v_owed, paid_at = now(), paid_to = (select auth.uid()) where id = v_fee.id;
end;
$$;
revoke execute on function public.library_late_fee_paid(uuid) from public, anon;
grant execute on function public.library_late_fee_paid(uuid) to authenticated;
comment on function public.library_late_fee_paid(uuid) is
  'Whoever keeps the library marks what is left of a child''s late fee paid to it, while Fees does not take it: a school without Fees in Rahat, a session with no fee plan, or a session that is over.';
create or replace function public.fee_months_of(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date, sort_order integer
)
language sql stable security definer set search_path = '' as $$
  with plan as (
    select p.id, p.concessions_combine, se.starts_on, se.ends_on
      from public.fee_plans p
      join public.academic_sessions se on se.id = p.session_id and se.school_id = p.school_id
     where p.school_id = s and p.session_id = p_session
  ),
  months as (
    select gs::date as m, plan.*
      from plan, generate_series(date_trunc('month', plan.starts_on), date_trunc('month', plan.ends_on), interval '1 month') gs
  ),
  on_roll as (
    -- The months the child is on the school's roll, from admission to the
    -- month of the last day, and the Class of the place held that month.
    select mo.m, mo.id as plan_id, mo.concessions_combine, lvl.class_level_id
      from months mo
      cross join lateral (
        select sec.class_level_id
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
         where e.school_id = s and e.student_id = stu and e.session_id = p_session
           and e.status <> 'entered_in_error'
           and e.valid_from <= (mo.m + interval '1 month' - interval '1 day')::date
           and (e.valid_to is null or e.valid_to >= mo.m)
         order by least(coalesce(e.valid_to, 'infinity'::date), (mo.m + interval '1 month' - interval '1 day')::date) desc,
                  e.valid_from desc, e.id
         limit 1
      ) lvl
     where exists (
       select 1 from public.student_admissions a
        where a.school_id = s and a.student_id = stu and a.entered_in_error_at is null
          and date_trunc('month', a.admitted_on) <= mo.m
          and (a.left_on is null or date_trunc('month', a.left_on) >= mo.m)
     )
  ),
  charged as (
    select r.m, r.plan_id, r.concessions_combine, h.id as head_id, h.name as head, h.due_day, h.sort_order,
           case when h.charged_by = 'class' then null else ch.choice end as choice,
           case when h.charged_by = 'class' then cr.amount else chr.amount end as amount
      from on_roll r
      join public.fee_heads h on h.plan_id = r.plan_id and h.school_id = s
       and extract(month from r.m)::smallint = any(h.months)
      left join public.fee_rates cr
        on h.charged_by = 'class' and cr.head_id = h.id and cr.class_level_id = r.class_level_id
      left join lateral (
        select c.choice from public.fee_child_choices c
         where h.charged_by = 'choice' and c.school_id = s and c.student_id = stu and c.head_id = h.id
           and c.from_month <= r.m and (c.to_month is null or c.to_month >= r.m)
         limit 1
      ) ch on true
      left join lateral (
        select x.amount from public.fee_rates x
         where h.charged_by = 'choice' and ch.choice is not null and x.head_id = h.id
           and lower(x.choice) = lower(ch.choice)
           and (x.class_level_id is null or x.class_level_id = r.class_level_id)
         order by (x.class_level_id is null)
         limit 1
      ) chr on true
  ),
  priced as (
    select c.*,
           coalesce((
             -- least() skips a null, so a child with no concession must
             -- count 0 here, never 100.
             select case when c.concessions_combine = 'larger' then coalesce(max(fc.percent), 0)
                         else least(100, coalesce(sum(fc.percent), 0)) end
               from public.fee_child_concessions cc
               join public.fee_concessions fc on fc.id = cc.concession_id and fc.school_id = cc.school_id
               join public.fee_concession_heads fch on fch.concession_id = fc.id and fch.head_id = c.head_id
              where cc.school_id = s and cc.student_id = stu and fc.plan_id = c.plan_id
                and cc.from_month <= c.m and (cc.to_month is null or cc.to_month >= c.m)
           ), 0) as pct
      from charged c
     where c.amount is not null
  )
  select x.* from (
  select p.m, p.head_id, p.head, p.choice, p.amount,
         round(p.amount * p.pct / 100, 2) as concession,
         p.amount - round(p.amount * p.pct / 100, 2) as due,
         make_date(extract(year from p.m)::int, extract(month from p.m)::int, p.due_day) as due_on,
         p.sort_order
    from priced p
  union all
  -- The Library's late fees of a month, together: not waived, and without what
  -- the Library itself took. Owed whether or not the child is still on the
  -- roll, by the month's last day.
  select f.month, h.id, h.name, null, sum(f.amount - f.taken), 0, sum(f.amount - f.taken),
         (f.month + interval '1 month' - interval '1 day')::date, h.sort_order
    from public.library_late_fees f
    join plan pl on true
    join public.fee_heads h on h.plan_id = pl.id and h.school_id = s and h.charged_by = 'library'
   where f.school_id = s and f.student_id = stu and f.session_id = p_session
     and f.waived_at is null and f.amount > f.taken
   group by f.month, h.id, h.name, h.sort_order
  ) x (month, head_id, head, choice, amount, concession, due, due_on, sort_order)
   order by x.month, x.sort_order, x.head;
$$;
create or replace function public.library_fee_head(s uuid, p_session uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.fee_heads (school_id, plan_id, name, charged_by, months, due_day, sort_order, counts_for_tax)
  select p.school_id, p.id,
         -- A head the school typed itself keeps its name.
         case when exists (select 1 from public.fee_heads h where h.plan_id = p.id and lower(h.name) = 'library late fee')
              then 'Library late fee (Rahat)' else 'Library late fee' end,
         'library', array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[], 28, 10000, false
    from public.fee_plans p
   where p.school_id = s and p.session_id = p_session
     and exists (select 1 from public.library_late_fees f where f.school_id = s and f.session_id = p_session)
  on conflict (plan_id) where charged_by = 'library' do nothing;
$$;
revoke execute on function public.library_fee_head(uuid, uuid) from public, anon, authenticated, service_role;

delete from public.fee_heads where charged_by = 'library_lost';
create or replace function public.fee_heads_library_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated'
     and ((tg_op <> 'INSERT' and old.charged_by = 'library') or (tg_op <> 'DELETE' and new.charged_by = 'library')) then
    raise exception 'Rahat adds the Library''s head itself'
      using errcode = 'insufficient_privilege', hint = 'fees_head_library';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public.fee_heads_library_guard() from public, anon, authenticated, service_role;
drop index public.fee_heads_library_lost_uq;
alter table public.fee_heads drop constraint fee_heads_charged_by_check;
alter table public.fee_heads add constraint fee_heads_charged_by_check check (charged_by in ('class', 'choice', 'library'));
drop trigger fee_payments_library_lost on public.fee_payments;
drop trigger fee_pay_claims_library_lost on public.fee_pay_claims;
drop function public.library_lost_money_gone();
drop function public.library_lost_hold(uuid, uuid);
drop function public.library_lost_due(uuid, uuid);
drop table public.library_lost_charges;

drop function public.library_sheet_rows(jsonb);
drop type public.library_sheet_row;
create or replace function public.library_sheet_rows(p_rows jsonb)
returns table (ord bigint, accession_no text, title text, author text, publisher text, isbn text, subject text, shelf text, reference boolean)
language sql immutable set search_path = '' as $$
  select e.ord,
         public.library_words(e.value ->> 'accession_no'), public.library_words(e.value ->> 'title'),
         public.library_words(e.value ->> 'author'), public.library_words(e.value ->> 'publisher'),
         public.library_words(e.value ->> 'isbn'), public.library_words(e.value ->> 'subject'),
         public.library_words(e.value ->> 'shelf'),
         case when public.library_words(e.value ->> 'reference') is null then false
              when jsonb_typeof(e.value -> 'reference') = 'boolean' then (e.value ->> 'reference')::boolean
         end
    from jsonb_array_elements(p_rows) with ordinality as e(value, ord);
$$;
revoke execute on function public.library_sheet_rows(jsonb) from public, anon, authenticated, service_role;
create or replace function public.library_add_books(p_school uuid, p_rows jsonb)
returns table (books_added integer, copies_added integer, copies_already integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_rows integer;
  v_same record;
begin
  if p_school is null or p_school not in (select public.schools_i_keep_library()) then
    raise exception 'not whoever keeps this library' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 20000 then
    raise exception 'a list of 1 to 20,000 copies' using errcode = 'check_violation', hint = 'library_sheet';
  end if;
  v_rows := jsonb_array_length(p_rows);

  -- One upload at a time in a school, so two never add the same book twice.
  perform pg_advisory_xact_lock(hashtextextended('library.books:' || p_school::text, 0));

  if exists (select 1 from jsonb_array_elements(p_rows) e where jsonb_typeof(e.value) <> 'object') then
    raise exception 'every copy is one entry' using errcode = 'check_violation', hint = 'library_sheet';
  end if;
  if exists (
    select 1 from public.library_sheet_rows(p_rows) g
     where g.title is null or g.accession_no is null or g.reference is null
        or char_length(g.accession_no) > 30 or char_length(g.title) > 200 or char_length(g.author) > 200
        or char_length(g.publisher) > 200 or char_length(g.isbn) > 20 or char_length(g.subject) > 60
        or char_length(g.shelf) > 40
  ) then
    raise exception 'every copy has a title and an accession number, and no words too long to keep' using errcode = 'check_violation', hint = 'library_sheet';
  end if;
  if (select count(distinct lower(g.accession_no)) from public.library_sheet_rows(p_rows) g) < v_rows then
    raise exception 'an accession number is given twice' using errcode = 'check_violation', hint = 'library_accession_twice';
  end if;

  -- A copy given before its number was typed (library_give_by_title()) is the
  -- sheet's copy when the title has that one copy, on the shelf or out with
  -- someone, and the sheet one new line for it: it takes the number, and its
  -- book the words it lacks, its author among them. Where the title has a
  -- numbered copy already, or more than one line or copy it could be, which
  -- is which is not Rahat's to guess, so the sheet's are added and the
  -- Library puts it right on Books.
  for v_same in
    select c.id as copy_id, b.id as book_id, f.accession_no, f.reference, f.author, f.publisher, f.isbn, f.subject, f.shelf,
           -- Unless the same title is there with that author and ISBN already.
           not exists (
             select 1 from public.library_books o
              where o.school_id = b.school_id and o.id <> b.id and lower(o.title) = lower(b.title)
                and lower(coalesce(o.author, '')) = lower(coalesce(b.author, f.author, ''))
                and lower(coalesce(o.isbn, '')) = lower(coalesce(b.isbn, f.isbn, ''))
           ) as takes_words
      from (
        select g.*, count(*) over (partition by lower(g.title)) as title_lines,
               count(*) over (partition by lower(g.title), lower(g.author))
                 + count(*) filter (where g.author is null) over (partition by lower(g.title)) as author_lines
          from public.library_sheet_rows(p_rows) g
         where not exists (
           select 1 from public.library_copies k where k.school_id = p_school and lower(k.accession_no) = lower(g.accession_no))
      ) f
      join public.library_books b on b.school_id = p_school and lower(b.title) = lower(f.title)
       and (b.author is null or f.author is null or lower(b.author) = lower(f.author))
       and (b.isbn is null or f.isbn is null or lower(b.isbn) = lower(f.isbn))
      join public.library_copies c on c.book_id = b.id and c.school_id = b.school_id and c.accession_no is null and c.standing = 'shelf'
     -- A line or a book with no author could be any of that title.
     where case when b.author is null or f.author is null then f.title_lines else f.author_lines end = 1
       and not exists (
         select 1
           from public.library_books ob
           join public.library_copies o on o.book_id = ob.id and o.school_id = ob.school_id
          where ob.school_id = p_school and lower(ob.title) = lower(b.title) and o.id <> c.id
            and (o.accession_no is not null or o.standing = 'shelf')
            and (ob.author is null or b.author is null or f.author is null or lower(ob.author) = lower(b.author))
            and (ob.isbn is null or b.isbn is null or f.isbn is null or lower(ob.isbn) = lower(b.isbn)))
  loop
    update public.library_copies set accession_no = v_same.accession_no, reference_only = reference_only or v_same.reference where id = v_same.copy_id;
    update public.library_books b
       set publisher = coalesce(b.publisher, v_same.publisher), subject = coalesce(b.subject, v_same.subject), shelf = coalesce(b.shelf, v_same.shelf),
           author = case when v_same.takes_words then coalesce(b.author, v_same.author) else b.author end,
           isbn = case when v_same.takes_words then coalesce(b.isbn, v_same.isbn) else b.isbn end
     where b.id = v_same.book_id;
  end loop;

  return query
  with given as (
    select g.* from public.library_sheet_rows(p_rows) g
  ),
  fresh as (
    select g.* from given g
     where not exists (
       select 1 from public.library_copies c
        where c.school_id = p_school and lower(c.accession_no) = lower(g.accession_no))
  ),
  new_books as (
    insert into public.library_books (school_id, title, author, publisher, isbn, subject, shelf)
    select distinct on (lower(f.title), lower(coalesce(f.author, '')), lower(coalesce(f.isbn, '')))
           p_school, f.title, f.author, f.publisher, f.isbn, f.subject, f.shelf
      from fresh f
     order by lower(f.title), lower(coalesce(f.author, '')), lower(coalesce(f.isbn, '')), f.ord
    on conflict (school_id, lower(title), lower(coalesce(author, '')), lower(coalesce(isbn, ''))) do nothing
    returning id, title, author, isbn
  ),
  all_books as (
    select b.id, b.title, b.author, b.isbn from new_books b
    union all
    select b.id, b.title, b.author, b.isbn from public.library_books b where b.school_id = p_school
  ),
  new_copies as (
    insert into public.library_copies (school_id, book_id, accession_no, reference_only)
    select p_school, b.id, f.accession_no, f.reference
      from fresh f
      join all_books b
        on lower(b.title) = lower(f.title)
       and lower(coalesce(b.author, '')) = lower(coalesce(f.author, ''))
       and lower(coalesce(b.isbn, '')) = lower(coalesce(f.isbn, ''))
    returning 1
  )
  select (select count(*) from new_books)::integer,
         (select count(*) from new_copies)::integer,
         v_rows - (select count(*) from new_copies)::integer;
end;
$$;
revoke execute on function public.library_add_books(uuid, jsonb) from public, anon;
grant execute on function public.library_add_books(uuid, jsonb) to authenticated;
comment on function public.library_add_books(uuid, jsonb) is
  'Adds a school''s copies, one list entry each, all or none, for whoever keeps the library: the same title, author and ISBN join one book, and an accession number already kept is left as it is. Returns the books and copies added and the copies already there.';
revoke update (mrp) on public.library_books from authenticated;
alter table public.library_books drop column mrp;
