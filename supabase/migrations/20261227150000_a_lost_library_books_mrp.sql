-- The Library: a child who loses a book pays its MRP (docs/library.md,
-- "Part 7").
--
-- WHY THIS EXISTS. "As for a book that a child loses, the child then has to pay
-- the MRP of the book" (the owner, 26 December 2026). Until now a lost book
-- ended its loan and cost the family only the late fee up to that day.
--
-- WHAT IT DOES.
--   §1 library_books.mrp: the price printed on the book, typed on Books or
--      given by the school's sheet (library_add_books()).
--   §2 library_lost_charges: what the family of a child who lost a book pays,
--      beside the late fee the book had run up. Staff pay none.
--   §3 One place to pay, as a late fee has: a line of its own in the child's
--      fees, "Lost library book", while the school keeps its fees in Rahat, and
--      the Library where it does not.
--   §4 The child's list, Waive and Paid take both kinds.
--   §5 library_mark_copy() takes the MRP as Lost is pressed, else the book's
--      own. Once the book is found the family is asked for nothing more: only
--      what they have paid for it, or say they have, stays in their fees, for
--      the school to settle with them.
--
-- WHO SEES WHAT. As a late fee: the family, whoever keeps the library, the
-- principal and the child's Class teacher; in Fees, those who see the child's
-- fees.
--
-- HINTS raised here: library_mrp, beside those of 20261224220000.
--
-- SAFE FOR THE APP NOW DEPLOYED. library_mark_copy() has a default for the MRP,
-- and with none typed and none on the book it charges nothing, as before; no
-- book has an MRP until the app that types it is live. library_child_late_fees()
-- answers one more column at its end.
--
-- WHAT OTHER WORK MUST KEEP. fee_months_of() is 20261224220000's with the last
-- lines added: a later migration that rebuilds it starts from here.
--
-- REVERSE: supabase/reverse/20261227150000_a_lost_library_books_mrp.sql.

set lock_timeout = '10s';

-- ─── §1 a book's MRP ────────────────────────────────────────────────────────

alter table public.library_books
  add column mrp numeric(8, 2),
  add constraint library_books_mrp_check check (mrp > 0 and mrp <= 100000);
comment on column public.library_books.mrp is
  'The price printed on the book, in rupees, which a child who loses it pays; empty until the school gives it.';
grant update (mrp) on public.library_books to authenticated;

-- Dropped and made again, because its answer has one more column: the MRP, 0
-- for words that are no amount, which library_add_books() refuses.
drop function public.library_sheet_rows(jsonb);
create type public.library_sheet_row as (
  ord bigint, accession_no text, title text, author text, publisher text, isbn text, subject text, shelf text, reference boolean, mrp numeric);
comment on type public.library_sheet_row is
  'One line of a library''s sheet as library_sheet_rows() reads it, so that library_add_books() can hold the lines it has read.';
create function public.library_sheet_rows(p_rows jsonb)
returns setof public.library_sheet_row
language sql immutable set search_path = '' as $$
  select e.ord,
         public.library_words(e.value ->> 'accession_no'), public.library_words(e.value ->> 'title'),
         public.library_words(e.value ->> 'author'), public.library_words(e.value ->> 'publisher'),
         public.library_words(e.value ->> 'isbn'), public.library_words(e.value ->> 'subject'),
         public.library_words(e.value ->> 'shelf'),
         case when public.library_words(e.value ->> 'reference') is null then false
              when jsonb_typeof(e.value -> 'reference') = 'boolean' then (e.value ->> 'reference')::boolean
         end,
         case when public.library_words(e.value ->> 'mrp') is null then null
              when btrim(e.value ->> 'mrp') ~ '^[0-9]{1,6}([.][0-9]{1,2})?$' then btrim(e.value ->> 'mrp')::numeric
              else 0
         end
    from jsonb_array_elements(p_rows) with ordinality as e(value, ord);
$$;
revoke execute on function public.library_sheet_rows(jsonb) from public, anon, authenticated, service_role;

-- As 20261223210000 made it, with each entry's "mrp", and with the sheet read
-- once and held. Reading it is most of the work and was done four times, a
-- fifth with the MRP: 20,000 copies took near six seconds of the eight a
-- signed-in person's call may take.
create or replace function public.library_add_books(p_school uuid, p_rows jsonb)
returns table (books_added integer, copies_added integer, copies_already integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_rows integer;
  v_given public.library_sheet_row[];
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
  v_given := array(select g from public.library_sheet_rows(p_rows) g);
  if exists (
    select 1 from unnest(v_given) g
     where g.title is null or g.accession_no is null or g.reference is null
        or char_length(g.accession_no) > 30 or char_length(g.title) > 200 or char_length(g.author) > 200
        or char_length(g.publisher) > 200 or char_length(g.isbn) > 20 or char_length(g.subject) > 60
        or char_length(g.shelf) > 40 or not (g.mrp is null or g.mrp between 0.01 and 100000)
  ) then
    raise exception 'every copy has a title and an accession number, no words too long to keep, and an MRP in rupees or none' using errcode = 'check_violation', hint = 'library_sheet';
  end if;
  if (select count(distinct lower(g.accession_no)) from unnest(v_given) g) < v_rows then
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
          from unnest(v_given) g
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
    select g.* from unnest(v_given) g
  ),
  fresh as (
    select g.* from given g
     where not exists (
       select 1 from public.library_copies c
        where c.school_id = p_school and lower(c.accession_no) = lower(g.accession_no))
  ),
  new_books as (
    insert into public.library_books (school_id, title, author, publisher, isbn, subject, shelf, mrp)
    select distinct on (lower(f.title), lower(coalesce(f.author, '')), lower(coalesce(f.isbn, '')))
           p_school, f.title, f.author, f.publisher, f.isbn, f.subject, f.shelf,
           -- Copies bought in different years may name different prices: the highest is the newest.
           max(f.mrp) over (partition by lower(f.title), lower(coalesce(f.author, '')), lower(coalesce(f.isbn, '')))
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

  -- A title the library had already, with no MRP yet, takes the sheet's, so a
  -- list first given without prices can be given again with them.
  update public.library_books b
     set mrp = g.mrp
    from (select c.book_id, lower(r.title) as title, max(r.mrp) as mrp
            from unnest(v_given) r
            join public.library_copies c on c.school_id = p_school and lower(c.accession_no) = lower(r.accession_no)
           where r.mrp is not null
           group by c.book_id, lower(r.title)) g
   where b.id = g.book_id and b.school_id = p_school and b.mrp is null and lower(b.title) = g.title;
end;
$$;

-- ─── §2 what a lost book costs ──────────────────────────────────────────────

create table public.library_lost_charges (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  loan_id uuid not null,
  -- The session whose fees it joins, and the month of it, as a late fee's.
  session_id uuid,
  month date not null,
  amount numeric(8, 2) not null,
  -- Set when the book is found; waived with it unless something was paid.
  found_at timestamptz,
  -- The family's money the book held when it was found, for the school to
  -- settle with them. It only ever falls: nothing paid later is for this book.
  held numeric(8, 2),
  waived_at timestamptz,
  waived_by uuid references auth.users(id) on delete set null,
  waived_reason text,
  -- What the Library itself took, when, and who took it last.
  taken numeric(8, 2) not null default 0,
  paid_at timestamptz,
  paid_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (loan_id),
  -- It holds the child's record, as their late fees do.
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (loan_id) references public.library_loans(id) on delete cascade,
  foreign key (session_id, school_id) references public.academic_sessions(id, school_id),
  constraint library_lost_charges_month_check check (month = date_trunc('month', month)::date),
  constraint library_lost_charges_amount_check check (amount > 0 and amount <= 100000),
  constraint library_lost_charges_held_check check ((found_at is null) = (held is null) and held between 0 and amount),
  constraint library_lost_charges_settled_check check (
    (waived_at is null) = (waived_reason is null)
    and (waived_reason is null or (waived_reason = btrim(waived_reason) and char_length(waived_reason) between 1 and 200))
    and (waived_at is null or paid_at is null)
    and taken between 0 and amount and (taken > 0) = (paid_at is not null)
  )
);
create index library_lost_charges_student_idx on public.library_lost_charges (school_id, student_id, session_id);
create index library_lost_charges_session_idx on public.library_lost_charges (session_id, school_id) where session_id is not null;
comment on table public.library_lost_charges is
  'The MRP a child''s family pays for a library book the child lost, beside its late fee: the amount, and whether the Library waived it (who, when, why), took it back because the book was found, or took the money itself. While the school''s current session has a fee plan it is paid in Fees instead. Written only by the Library''s functions.';
alter table public.library_lost_charges enable row level security;
revoke all on public.library_lost_charges from anon, authenticated, service_role;
grant select on public.library_lost_charges to authenticated;
create policy library_lost_charges_keeper on public.library_lost_charges for select to authenticated
  using (school_id in (select public.schools_i_keep_library()));

-- What each lost book still asks of a child's family, beside what the Library
-- took itself. One still lost asks for its MRP. One found asks for nothing
-- more: of the money it held when it was found, it holds what of its month,
-- paid or said to be paid, the books still lost do not need. Callable by no one.
create function public.library_lost_due(s uuid, stu uuid)
returns table (charge_id uuid, session_id uuid, month date, due numeric)
language sql stable security definer set search_path = '' as $$
  with charges as (
    select x.id, x.session_id, x.month, least(x.amount - x.taken, x.held) as rest, x.found_at is not null as found, x.created_at
      from public.library_lost_charges x
     where x.school_id = s and x.student_id = stu and x.waived_at is null
  ),
  came as (
    select ses.session_id, m.month, sum(m.amount) as amount
      from (select distinct c.session_id from charges c where c.found and c.session_id is not null) ses
      cross join lateral (
        select p.head_id, p.month, p.paid as amount from public.fees_paid_of(s, stu, ses.session_id) p
        union all
        select w.head_id, w.month, w.waiting from public.fees_waiting_of(s, stu, ses.session_id) w
         where exists (select 1 from public.school_modules o where o.school_id = s and o.module_key = 'fees' and o.switched_off_at is null)
      ) m
      join public.fee_heads h on h.id = m.head_id and h.charged_by = 'library_lost'
     group by ses.session_id, m.month
  )
  select c.id, c.session_id, c.month,
         case when c.found
              then least(c.rest, greatest(coalesce(m.amount, 0) - (sum(c.rest) over (partition by c.session_id, c.month order by c.found, c.created_at, c.id) - c.rest), 0))
              else c.rest end
    from charges c
    left join came m on m.session_id = c.session_id and m.month = c.month;
$$;
revoke execute on function public.library_lost_due(uuid, uuid) from public, anon, authenticated, service_role;

-- Lowers what a child's found books hold to what is still theirs, for good:
-- called when money falls through and when another book is lost, which takes
-- it first. Without this a page left open could pay a found book again, since
-- Fees counts a new payment before asking what is due. Callable by no one.
create function public.library_lost_hold(s uuid, stu uuid) returns void
language sql security definer set search_path = '' as $$
  update public.library_lost_charges c
     set held = d.due
    from public.library_lost_due(s, stu) d
   where d.charge_id = c.id and c.held > d.due;
$$;
revoke execute on function public.library_lost_hold(uuid, uuid) from public, anon, authenticated, service_role;

-- A payment returned or cancelled, or one the family said it made and Accounts
-- did not find. Both are saved under the child's lock in Fees.
create function public.library_lost_money_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.library_lost_hold(new.school_id, new.student_id);
  return null;
end;
$$;
revoke execute on function public.library_lost_money_gone() from public, anon, authenticated, service_role;
create trigger fee_payments_library_lost after update of status on public.fee_payments
  for each row when (old.status = 'received' and new.status <> 'received') execute function public.library_lost_money_gone();
create trigger fee_pay_claims_library_lost after update of status on public.fee_pay_claims
  for each row when (old.status = 'waiting' and new.status = 'not_received') execute function public.library_lost_money_gone();

-- ─── §3 its line in the child's fees ────────────────────────────────────────

alter table public.fee_heads drop constraint fee_heads_charged_by_check;
alter table public.fee_heads add constraint fee_heads_charged_by_check check (charged_by in ('class', 'choice', 'library', 'library_lost'));
create unique index fee_heads_library_lost_uq on public.fee_heads (plan_id) where charged_by = 'library_lost';

create or replace function public.fee_heads_library_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated'
     and ((tg_op <> 'INSERT' and old.charged_by in ('library', 'library_lost')) or (tg_op <> 'DELETE' and new.charged_by in ('library', 'library_lost'))) then
    raise exception 'Rahat adds the Library''s heads itself'
      using errcode = 'insufficient_privilege', hint = 'fees_head_library';
  end if;
  return coalesce(new, old);
end;
$$;

-- Adds the Library's heads to a session's plan, each once, when there is
-- something to show under it. Neither counts on the fee certificate for
-- income tax (20261224220000). Callable by no one.
create or replace function public.library_fee_head(s uuid, p_session uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.fee_heads (school_id, plan_id, name, charged_by, months, due_day, sort_order, counts_for_tax)
  select p.school_id, p.id,
         -- A head the school typed itself keeps its name.
         case when exists (select 1 from public.fee_heads h where h.plan_id = p.id and lower(h.name) = lower(k.name))
              then k.name || ' (Rahat)' else k.name end,
         k.charged_by, array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[], 28, k.sort_order, false
    from public.fee_plans p
    cross join (values
      ('Library late fee', 'library', 10000,
       exists (select 1 from public.library_late_fees f where f.school_id = s and f.session_id = p_session)),
      ('Lost library book', 'library_lost', 10001,
       exists (select 1 from public.library_lost_charges f where f.school_id = s and f.session_id = p_session))
    ) k(name, charged_by, sort_order, needed)
   where p.school_id = s and p.session_id = p_session and k.needed
     and not exists (select 1 from public.fee_heads h where h.plan_id = p.id and h.charged_by = k.charged_by)
  on conflict do nothing;
$$;

-- As 20261224220000 wrote it, with the MRP of lost books at the end. The
-- reverse puts that one back.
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
  union all
  -- The MRP of the books lost in a month, together, in the same way.
  select f.month, h.id, h.name, null, sum(f.due), 0, sum(f.due),
         (f.month + interval '1 month' - interval '1 day')::date, h.sort_order
    from public.library_lost_due(s, stu) f
    join plan pl on true
    join public.fee_heads h on h.plan_id = pl.id and h.school_id = s and h.charged_by = 'library_lost'
   where f.session_id = p_session and f.due > 0
   group by f.month, h.id, h.name, h.sort_order
  ) x (month, head_id, head, choice, amount, concession, due, due_on, sort_order)
   order by x.month, x.sort_order, x.head;
$$;

-- ─── §4 what a child owes the library, and settling it ──────────────────────

-- Whether a charge under one of the Library's two heads is paid in Fees, as
-- 20261224220000 has it for a late fee. Callable by no one.
drop function public.library_fee_in_fees(uuid, uuid);
create function public.library_fee_in_fees(s uuid, p_session uuid, p_head text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_modules m where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null)
     and exists (select 1 from public.schools sch where sch.id = s and sch.current_session_id = p_session)
     and exists (select 1 from public.fee_plans p join public.fee_heads h on h.plan_id = p.id and h.charged_by = p_head
                  where p.school_id = s and p.session_id = p_session);
$$;
revoke execute on function public.library_fee_in_fees(uuid, uuid, text) from public, anon, authenticated, service_role;

-- Each late fee ("late") and each lost book's MRP ("lost") of a child, with
-- what is still owed of it. A payment in Fees pays one head of one month
-- together, the oldest first and a found book last; "waiting" is one the family says it has paid and
-- Accounts has not confirmed yet, which nobody can once Fees is switched off,
-- so it then holds nothing up. Callable by no one.
create function public.library_charges_of(s uuid, stu uuid)
returns table (fee_id uuid, loan_id uuid, session_id uuid, month date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text, kind text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with fees as (
    select f.*, sum(f.due) over (partition by f.kind, f.session_id, f.month order by f.found, f.created_at, f.id) as upto
      from (
        select 'late' as kind, 'library' as head, x.id, x.loan_id, x.session_id, x.month, x.days, x.amount, x.taken, x.waived_at, x.waived_reason, x.created_at,
               false as found, case when x.waived_at is null then x.amount - x.taken else 0 end as due
          from public.library_late_fees x where x.school_id = s and x.student_id = stu
        union all
        select 'lost', 'library_lost', x.id, x.loan_id, x.session_id, x.month, null, x.amount, x.taken, x.waived_at, x.waived_reason, x.created_at,
               x.found_at is not null, coalesce(d.due, 0)
          from public.library_lost_charges x left join public.library_lost_due(s, stu) d on d.charge_id = x.id where x.school_id = s and x.student_id = stu
      ) f
  ),
  paid as (
    select ses.session_id, h.charged_by as head, p.month, p.paid
      from (select distinct f.session_id from fees f where f.session_id is not null) ses
      cross join lateral public.fees_paid_of(s, stu, ses.session_id) p
      join public.fee_heads h on h.id = p.head_id and h.charged_by in ('library', 'library_lost')
  ),
  waiting as (
    select ses.session_id, h.charged_by as head, w.month, w.waiting
      from (select distinct f.session_id from fees f where f.session_id is not null) ses
      cross join lateral public.fees_waiting_of(s, stu, ses.session_id) w
      join public.fee_heads h on h.id = w.head_id and h.charged_by in ('library', 'library_lost')
     where exists (select 1 from public.school_modules m where m.school_id = s and m.module_key = 'fees' and m.switched_off_at is null)
  ),
  left_to_pay as (
    select f.*,
           least(f.due, greatest(f.upto - coalesce(p.paid, 0), 0)) as owed,
           least(f.due, greatest(f.upto - coalesce(p.paid, 0) - coalesce(w.waiting, 0), 0)) as unclaimed
      from fees f
      left join paid p on p.session_id = f.session_id and p.month = f.month and p.head = f.head
      left join waiting w on w.session_id = f.session_id and w.month = f.month and w.head = f.head
  )
  select l.id, l.loan_id, l.session_id, l.month, l.days, l.amount, l.owed,
         case when l.waived_at is not null or (l.found and l.due = 0 and l.taken = 0) then 'waived' when l.owed = 0 then 'paid' when l.unclaimed < l.owed then 'waiting' else 'owed' end,
         public.library_fee_in_fees(s, l.session_id, l.head), coalesce(l.waived_reason, case when l.found and l.due = 0 and l.taken = 0 then 'The book was found' end), l.kind, l.created_at
    from left_to_pay l;
$$;
revoke execute on function public.library_charges_of(uuid, uuid) from public, anon, authenticated, service_role;

-- The late fees alone, as before: what library_late_fee_unpaid() asks, because
-- the rule about another book speaks of a late fee and not of a lost book's MRP.
create or replace function public.library_late_fees_of(s uuid, stu uuid)
returns table (fee_id uuid, loan_id uuid, session_id uuid, month date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text)
language sql stable security definer set search_path = '' as $$
  select c.fee_id, c.loan_id, c.session_id, c.month, c.days, c.amount, c.owed, c.standing, c.in_fees, c.waived_reason
    from public.library_charges_of(s, stu) c
   where c.kind = 'late'
   order by c.created_at desc, c.fee_id;
$$;

drop function public.library_child_late_fees(uuid, uuid);
create function public.library_child_late_fees(p_school uuid, p_student uuid)
returns table (fee_id uuid, title text, accession_no text, ended_on date, days integer, amount numeric, owed numeric, standing text, in_fees boolean, waived_reason text, kind text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select f.fee_id, b.title, c.accession_no, l.ended_on, f.days, f.amount, f.owed, f.standing, f.in_fees, f.waived_reason, f.kind
    from public.library_charges_of(p_school, p_student) f
    join public.library_loans l on l.id = f.loan_id
    join public.library_copies c on c.id = l.copy_id
    join public.library_books b on b.id = c.book_id
   order by l.ended_on desc, b.title, f.loan_id, f.kind, f.fee_id;
end;
$$;
revoke execute on function public.library_child_late_fees(uuid, uuid) from public, anon;
grant execute on function public.library_child_late_fees(uuid, uuid) to authenticated;
comment on function public.library_child_late_fees(uuid, uuid) is
  'What a child owes the library, a late fee (kind late) or the MRP of a book they lost (kind lost, with no days), each with what is still owed, whether it is paid in Fees, and why one was waived: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';

create or replace function public.library_waive_late_fee(p_fee uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_student uuid;
  v_reason text := public.library_words(p_reason);
begin
  select f.school_id, f.student_id into v_school, v_student
    from (select x.id, x.school_id, x.student_id from public.library_late_fees x
          union all
          select x.id, x.school_id, x.student_id from public.library_lost_charges x) f
   where f.id = p_fee and f.school_id in (select public.schools_i_keep_library());
  if not found then
    raise exception 'not a late fee of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'a late fee is waived with its reason' using errcode = 'check_violation', hint = 'library_reason';
  end if;
  -- The lock a payment in Fees takes, so one is never paid and waived at once.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_school::text || ':' || v_student::text, 0));
  if not exists (
    select 1 from public.library_charges_of(v_school, v_student) o
     where o.fee_id = p_fee and o.standing = 'owed' and o.owed = o.amount
  ) then
    raise exception 'this late fee is paid, in part or in full, said to be paid, or already waived' using errcode = 'check_violation', hint = 'library_fee_settled';
  end if;
  -- An id is in one of the two tables only.
  update public.library_late_fees set waived_at = now(), waived_by = (select auth.uid()), waived_reason = v_reason where id = p_fee;
  update public.library_lost_charges set waived_at = now(), waived_by = (select auth.uid()), waived_reason = v_reason where id = p_fee;
end;
$$;
comment on function public.library_waive_late_fee(uuid, text) is
  'Whoever keeps the library waives a child''s late fee, or the MRP of a book the child lost, with the reason; never one that is paid, in part or in full, or that the family says it has paid.';

create or replace function public.library_late_fee_paid(p_fee uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_student uuid;
  v_session uuid;
  v_head text;
  v_owed numeric;
begin
  select f.school_id, f.student_id, f.session_id, f.head into v_school, v_student, v_session, v_head
    from (select x.id, x.school_id, x.student_id, x.session_id, 'library' as head from public.library_late_fees x
          union all
          select x.id, x.school_id, x.student_id, x.session_id, 'library_lost' from public.library_lost_charges x) f
   where f.id = p_fee and f.school_id in (select public.schools_i_keep_library());
  if not found then
    raise exception 'not a late fee of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_school::text || ':' || v_student::text, 0));
  if public.library_fee_in_fees(v_school, v_session, v_head) then
    raise exception 'this school takes late fees in Fees' using errcode = 'check_violation', hint = 'library_fee_in_fees';
  end if;
  select o.owed into v_owed from public.library_charges_of(v_school, v_student) o where o.fee_id = p_fee and o.standing = 'owed';
  if v_owed is null then
    raise exception 'this late fee is paid or waived already' using errcode = 'check_violation', hint = 'library_fee_settled';
  end if;
  update public.library_late_fees set taken = taken + v_owed, paid_at = now(), paid_to = (select auth.uid()) where id = p_fee;
  update public.library_lost_charges set taken = taken + v_owed, paid_at = now(), paid_to = (select auth.uid()) where id = p_fee;
end;
$$;
comment on function public.library_late_fee_paid(uuid) is
  'Whoever keeps the library marks what is left of a child''s late fee, or of a lost book''s MRP, paid to it, while Fees does not take it: a school without Fees in Rahat, a session with no fee plan, or a session that is over.';

-- ─── §5 a book lost, and found ──────────────────────────────────────────────

-- The MRP of a book a child has just lost, joined to the fees its late fee
-- would join (library_loan_ended()). Callable by no one.
create function public.library_charge_lost(p_loan public.library_loans, p_mrp numeric, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_last date;
begin
  select ses.id, ses.ends_on into v_session, v_last
    from public.enrollments e
    join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
   where e.school_id = p_loan.school_id and e.student_id = p_loan.student_id and e.status <> 'entered_in_error'
     and ses.starts_on <= p_on
   order by ses.starts_on desc
   limit 1;
  -- The lock a payment in Fees takes: money for a book since found goes to this one.
  perform pg_advisory_xact_lock(hashtextextended('fees.child:' || p_loan.school_id::text || ':' || p_loan.student_id::text, 0));
  insert into public.library_lost_charges (school_id, student_id, loan_id, session_id, month, amount)
  values (p_loan.school_id, p_loan.student_id, p_loan.id, v_session, date_trunc('month', least(p_on, coalesce(v_last, p_on)))::date, p_mrp);
  perform public.library_fee_head(p_loan.school_id, v_session);
  perform public.library_lost_hold(p_loan.school_id, p_loan.student_id);
end;
$$;
revoke execute on function public.library_charge_lost(public.library_loans, numeric, date) from public, anon, authenticated, service_role;

-- Dropped and made again, because a function cannot be given one more argument.
drop function public.library_mark_copy(uuid, text);
create function public.library_mark_copy(p_copy uuid, p_standing text, p_mrp numeric default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_copy public.library_copies%rowtype;
  v_loan public.library_loans%rowtype;
  v_mrp numeric;
  v_charge public.library_lost_charges%rowtype;
begin
  select c.* into v_copy from public.library_copies c
   where c.id = p_copy and c.school_id in (select public.schools_i_keep_library())
     for update;
  if not found then
    raise exception 'not a copy of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if p_mrp < 0 or p_mrp > 100000 or p_mrp <> round(p_mrp, 2) then
    raise exception 'an MRP is an amount in rupees, or 0 to charge nothing' using errcode = 'check_violation', hint = 'library_mrp';
  end if;
  if p_standing = 'lost' then
    -- Held first, so a renewal saved at the same moment is counted once.
    select l.* into v_loan from public.library_loans l where l.copy_id = v_copy.id and l.ended_on is null for update;
    update public.library_loans l
       set ended_on = v_today, outcome = 'lost', ended_by = (select auth.uid()),
           days_kept_late = l.days_kept_late + (select o.days_late from public.library_loans_out(l.school_id, p_loan => l.id) o)
     where l.id = v_loan.id;
    -- Staff pay nothing for a book they lose; a child's family pays its MRP:
    -- the one typed now, else the book's own, and with neither nothing.
    if v_loan.student_id is not null then
      select coalesce(p_mrp, b.mrp) into v_mrp from public.library_books b where b.id = v_copy.book_id;
      if v_mrp > 0 then
        perform public.library_charge_lost(v_loan, v_mrp, v_today);
        update public.library_books set mrp = v_mrp where id = v_copy.book_id and mrp is null;
      end if;
    end if;
  elsif p_standing = 'withdrawn'
        and exists (select 1 from public.library_loans l where l.copy_id = v_copy.id and l.ended_on is null) then
    raise exception 'this copy is out' using errcode = 'check_violation', hint = 'library_copy_out';
  elsif p_standing = 'shelf' then
    -- Found: the family is asked for nothing more. Where none of their money
    -- is for this book the charge ends here; else library_lost_due() holds what
    -- they have paid, or say they have, for the school to settle with them.
    select ch.* into v_charge
      from public.library_lost_charges ch
      join public.library_loans l on l.id = ch.loan_id
     where l.copy_id = v_copy.id and ch.found_at is null and ch.waived_at is null;
    if found then
      -- The lock a payment in Fees takes, so one is never paid and taken away at once.
      perform pg_advisory_xact_lock(hashtextextended('fees.child:' || v_charge.school_id::text || ':' || v_charge.student_id::text, 0));
      -- A Waive saved while this waited for the lock keeps its own reason.
      update public.library_lost_charges set found_at = now(), held = amount where id = v_charge.id and waived_at is null;
      perform public.library_lost_hold(v_charge.school_id, v_charge.student_id);
      update public.library_lost_charges
         set waived_at = now(), waived_by = (select auth.uid()), waived_reason = 'The book was found'
       where id = v_charge.id and waived_at is null and taken = 0 and held = 0;
    end if;
  end if;
  update public.library_copies set standing = p_standing where id = v_copy.id;
end;
$$;
revoke execute on function public.library_mark_copy(uuid, text, numeric) from public, anon;
grant execute on function public.library_mark_copy(uuid, text, numeric) to authenticated;
comment on function public.library_mark_copy(uuid, text, numeric) is
  'Marks a copy lost (ending the loan it is on, as lost, and charging a child''s family the MRP given here or the book''s own) or withdrawn, or puts it back on the shelf, after which the family is asked for no more of its MRP; for whoever keeps the library.';
