-- The Library: a child who has a book out and a late fee to pay is given
-- another only with the word of whoever keeps the library (docs/library.md,
-- "Part 5").
--
-- WHY THIS EXISTS. "If a child already has a book rented and on top of that has
-- a late fee, the school doesn't allow the child to borrow another book. But I
-- want to still keep an option where the teacher herself can make an exception.
-- And of course, staff pay no late fee" (the owner, 26 December 2026). Until
-- now Rahat showed what a child owes and refused nothing.
--
-- WHAT IT DOES.
--   §1 library_loans.allowed_by: who gave a book in spite of it.
--   §2 library_late_fee_unpaid(): whether a child has a late fee to pay, from a
--      book that came back or one running now on a late book still out.
--   §3 library_issue() refuses such a child who still has a book out, with the
--      hint library_late_fee, unless p_allow says it is given anyway; the loan
--      then keeps who allowed it. A child who has brought every book back may
--      borrow whatever is owed (the owner, the same day), and so may staff.
--      library_give_by_title() and library_give_new_copy(), which end in
--      library_issue(), take p_allow and hand it on.
--
-- SAFE FOR THE APP NOW DEPLOYED. p_allow has a default, so a caller that does
-- not name it asks the same functions as before; it is only told of one more
-- refusal, which it answers with its line for any it does not know.
--
-- WHAT OTHER WORK MUST KEEP. The three functions are 20261223210000's and
-- 20261226180000's with those lines alone added: a later migration that
-- rebuilds one of them starts from here.

set lock_timeout = '10s';

-- ─── §1 who allowed it ──────────────────────────────────────────────────────

alter table public.library_loans add column allowed_by uuid references auth.users(id) on delete set null;
comment on column public.library_loans.allowed_by is
  'Who gave this book although the child had another out and a late fee to pay; empty when nothing stood against it.';

-- ─── §2 a late fee to pay ───────────────────────────────────────────────────

-- Whether a child has a late fee to pay: one the Library or Fees still asks
-- for, or one that has begun on a late book the child still has. One waived,
-- and one the family says it has paid while Accounts has not confirmed it,
-- stand against nobody. A member of staff names no child, so none is ever found.
-- Callable by no one.
create function public.library_late_fee_unpaid(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.library_late_fees_of(s, stu) f where f.standing = 'owed')
    or exists (
      select 1 from public.library_loans l
       where l.school_id = s and l.student_id = stu and l.ended_on is null
         and public.library_late_fee_for(l.late_fee_charged, l.late_fee_amount, l.late_fee_most,
               public.library_days_charged(l.id, (now() at time zone 'Asia/Kolkata')::date)) > 0);
$$;
revoke execute on function public.library_late_fee_unpaid(uuid, uuid) from public, anon, authenticated, service_role;

-- ─── §3 giving a book ───────────────────────────────────────────────────────

-- Dropped and made again, because a function cannot be given one more argument.
drop function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date);
drop function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date);
drop function public.library_issue(uuid, uuid, uuid, date, date);

create function public.library_issue(p_copy uuid, p_student uuid, p_staff uuid, p_on date default null, p_due date default null, p_allow boolean default false)
returns table (loan_id uuid, due_on date)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_on date := coalesce(p_on, v_today);
  v_copy public.library_copies%rowtype;
  v_rule public.library_rules%rowtype;
  v_out integer;
  v_id uuid;
  v_allowed uuid;
begin
  select c.* into v_copy from public.library_copies c
   where c.id = p_copy and c.school_id in (select public.schools_i_keep_library())
     for update;
  if not found then
    raise exception 'not a copy of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if (p_student is null) = (p_staff is null) then
    raise exception 'one child or one member of staff' using errcode = 'check_violation', hint = 'library_borrower_away';
  end if;
  if v_on > v_today or v_on < (v_today - interval '1 year')::date then
    raise exception 'a book is given today or up to a year back' using errcode = 'check_violation', hint = 'library_day';
  end if;
  if p_due < v_on or p_due > (v_today + interval '1 year')::date then
    raise exception 'a book is wanted back from the day it is given up to a year on' using errcode = 'check_violation', hint = 'library_due';
  end if;
  if exists (select 1 from public.library_loans l where l.copy_id = v_copy.id and l.ended_on is null) then
    raise exception 'this copy is out' using errcode = 'check_violation', hint = 'library_copy_out';
  end if;
  if v_copy.standing <> 'shelf' then
    raise exception 'this copy is lost or withdrawn' using errcode = 'check_violation', hint = 'library_copy_gone';
  end if;
  if v_copy.reference_only then
    raise exception 'a reference copy stays in the library' using errcode = 'check_violation', hint = 'library_reference';
  end if;
  if exists (select 1 from public.library_loans l where l.copy_id = v_copy.id and l.ended_on > v_on) then
    raise exception 'this copy was with someone else on that day' using errcode = 'check_violation', hint = 'library_day';
  end if;
  if not exists (select 1 from public.library_borrower_there(v_copy.school_id, p_student, p_staff, v_on))
     or not exists (select 1 from public.library_borrower_there(v_copy.school_id, p_student, p_staff, v_today)) then
    raise exception 'not at the school on that day' using errcode = 'check_violation', hint = 'library_borrower_away';
  end if;

  select r.* into v_rule from public.library_rule_for(v_copy.school_id, p_student, p_staff, v_today) r;
  if v_rule.id is null and p_due is null then
    raise exception 'the school has typed no loan rules' using errcode = 'check_violation', hint = 'library_no_rules';
  end if;
  -- One book at a time for one borrower, so two given together cannot both
  -- be the last one allowed.
  perform pg_advisory_xact_lock(hashtextextended('library.borrower:' || coalesce(p_student, p_staff)::text, 0));
  select count(*) into v_out from public.library_loans l
   where l.school_id = v_copy.school_id and l.ended_on is null
     and (l.student_id = p_student or l.staff_id = p_staff);
  if v_out >= v_rule.books_at_once then
    raise exception 'as many books as the school allows' using errcode = 'check_violation', hint = 'library_limit';
  end if;
  if v_out > 0 and public.library_late_fee_unpaid(v_copy.school_id, p_student) then
    if not coalesce(p_allow, false) then
      raise exception 'a child with a book out and a late fee to pay needs the word of whoever keeps the library'
        using errcode = 'check_violation', hint = 'library_late_fee';
    end if;
    v_allowed := (select auth.uid());
  end if;

  insert into public.library_loans (school_id, copy_id, student_id, staff_id, issued_on, due_on, issued_by, allowed_by)
  values (v_copy.school_id, v_copy.id, p_student, p_staff, v_on, coalesce(p_due, v_on + v_rule.loan_days), (select auth.uid()), v_allowed)
  returning id into v_id;
  return query select v_id, o.due_on from public.library_loans_out(v_copy.school_id, p_loan => v_id) o;
end;
$$;
revoke execute on function public.library_issue(uuid, uuid, uuid, date, date, boolean) from public, anon;
grant execute on function public.library_issue(uuid, uuid, uuid, date, date, boolean) to authenticated;
comment on function public.library_issue(uuid, uuid, uuid, date, date, boolean) is
  'Gives a copy to one child or one member of staff, for whoever keeps the library, and returns the day it is due: the day given here, or the school''s own days when none is. Never over the school''s limit, never a reference copy, and to a child who has a book out and a late fee to pay only when p_allow says so, which the loan keeps with who allowed it.';

create function public.library_give_by_title(
  p_school uuid, p_title text, p_author text, p_accession_no text, p_student uuid, p_staff uuid,
  p_on date default null, p_due date default null, p_allow boolean default false
)
returns table (loan_id uuid, due_on date)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_title text := public.library_words(p_title);
  v_author text := public.library_words(p_author);
  v_no text := public.library_words(p_accession_no);
  v_on date := coalesce(p_on, (now() at time zone 'Asia/Kolkata')::date);
  v_listed text;
  v_book uuid;
  v_copy uuid;
begin
  if p_school is null or p_school not in (select public.schools_i_keep_library()) then
    raise exception 'not whoever keeps this library' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_title is null or char_length(v_title) > 200 or char_length(v_author) > 200 or char_length(v_no) > 30 then
    raise exception 'a title, and no words too long to keep' using errcode = 'check_violation', hint = 'library_words';
  end if;

  -- The lock library_add_books() takes, so a book is never added twice.
  perform pg_advisory_xact_lock(hashtextextended('library.books:' || p_school::text, 0));

  -- The author as the list has it: the title's one book, with an author
  -- missing on either side; else as typed here. With books by more than one
  -- it can be none of the others for sure.
  select min(b.author) into v_listed
    from public.library_books b
   where b.school_id = p_school and lower(b.title) = lower(v_title)
  having count(distinct lower(coalesce(b.author, ''))) = 1 and bool_and(b.author is null or v_author is null);
  if not found then
    v_listed := v_author;
  end if;

  if v_no is not null then
    -- The number written in the book and its title name the copy; its author
    -- may be written another way, or be missing on either side.
    select c.id into v_copy
      from public.library_copies c
      join public.library_books b on b.id = c.book_id and b.school_id = c.school_id
     where c.school_id = p_school and lower(c.accession_no) = lower(v_no) and lower(b.title) = lower(v_title);
    if v_copy is null and exists (
      select 1 from public.library_copies c where c.school_id = p_school and lower(c.accession_no) = lower(v_no)
    ) then
      raise exception 'this accession number is on another book' using errcode = 'check_violation', hint = 'library_number_taken';
    end if;
    -- A new number, and the title's one copy has none: that copy, its number
    -- typed only now. With another copy it could be, a new one is added.
    if v_copy is null then
      select c.id into v_copy
        from public.library_copies c
        join public.library_books b on b.id = c.book_id and b.school_id = c.school_id
       where c.school_id = p_school and c.accession_no is null and c.standing = 'shelf'
         and lower(b.title) = lower(v_title) and lower(coalesce(b.author, '')) = lower(coalesce(v_listed, ''))
         and not exists (
           select 1 from public.library_loans l
            where l.copy_id = c.id and (l.ended_on is null or l.ended_on > v_on))
         and not exists (
           select 1
             from public.library_books ob
             join public.library_copies o on o.book_id = ob.id and o.school_id = ob.school_id
            where ob.school_id = p_school and lower(ob.title) = lower(b.title) and o.id <> c.id
              and (o.accession_no is not null or o.standing = 'shelf')
              and (ob.author is null or b.author is null or lower(ob.author) = lower(b.author)));
      update public.library_copies set accession_no = v_no where id = v_copy;
    end if;
  end if;

  if v_no is null then
    select c.id into v_copy
      from public.library_copies c
      join public.library_books b on b.id = c.book_id and b.school_id = c.school_id
     where c.school_id = p_school and c.accession_no is null and c.standing = 'shelf' and not c.reference_only
       and lower(b.title) = lower(v_title) and lower(coalesce(b.author, '')) = lower(coalesce(v_listed, ''))
       and not exists (
         select 1 from public.library_loans l
          where l.copy_id = c.id and (l.ended_on is null or l.ended_on > v_on))
     order by c.created_at, c.id
     limit 1;
    -- A book whose every copy left is a Reference one stays in the library:
    -- the one it is in the list, or all it can be with an author missing.
    if v_copy is null and (
      select bool_and(c.reference_only)
          or bool_and(c.reference_only) filter (where lower(coalesce(b.author, '')) = lower(coalesce(v_listed, '')))
        from public.library_copies c
        join public.library_books b on b.id = c.book_id and b.school_id = c.school_id
       where c.school_id = p_school and c.standing = 'shelf'
         and lower(b.title) = lower(v_title) and (b.author is null or v_author is null or lower(b.author) = lower(v_author))
    ) then
      raise exception 'every copy of this book stays in the library' using errcode = 'check_violation', hint = 'library_reference';
    end if;
  end if;

  if v_copy is null then
    -- The same title and author may be there under two ISBNs: the first kept.
    select b.id into v_book from public.library_books b
     where b.school_id = p_school
       and lower(b.title) = lower(v_title) and lower(coalesce(b.author, '')) = lower(coalesce(v_listed, ''))
     order by b.created_at, b.id
     limit 1;
    if v_book is null then
      insert into public.library_books (school_id, title, author) values (p_school, v_title, v_author) returning id into v_book;
    end if;
    insert into public.library_copies (school_id, book_id, accession_no) values (p_school, v_book, v_no) returning id into v_copy;
  end if;

  -- The list takes the author it lacked, unless that book is there already.
  if v_author is not null then
    update public.library_books b set author = v_author
     where b.id = (select c.book_id from public.library_copies c where c.id = v_copy) and b.author is null
       and not exists (
         select 1 from public.library_books o
          where o.school_id = b.school_id and o.id <> b.id and lower(o.title) = lower(b.title)
            and lower(o.author) = lower(v_author) and lower(coalesce(o.isbn, '')) = lower(coalesce(b.isbn, '')));
  end if;

  return query select i.loan_id, i.due_on from public.library_issue(v_copy, p_student, p_staff, p_on, p_due, p_allow) i;
end;
$$;
revoke execute on function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date, boolean) from public, anon;
grant execute on function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date, boolean) to authenticated;
comment on function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date, boolean) is
  'Gives a book by its title and author, with or without an accession number, for whoever keeps the library: a book or copy the school''s list does not have yet is added first. Everything library_issue() refuses is refused here, and then nothing is added.';

create function public.library_give_new_copy(
  p_school uuid, p_title text, p_author text, p_student uuid, p_staff uuid,
  p_on date default null, p_due date default null, p_allow boolean default false
)
returns table (loan_id uuid, due_on date)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_title text := public.library_words(p_title);
  v_author text := public.library_words(p_author);
  v_listed text;
  v_book uuid;
  v_copy uuid;
begin
  if p_school is null or p_school not in (select public.schools_i_keep_library()) then
    raise exception 'not whoever keeps this library' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_title is null or char_length(v_title) > 200 or char_length(v_author) > 200 then
    raise exception 'a title, and no words too long to keep' using errcode = 'check_violation', hint = 'library_words';
  end if;

  -- The lock library_add_books() and library_give_by_title() take, so a book is never added twice.
  perform pg_advisory_xact_lock(hashtextextended('library.books:' || p_school::text, 0));

  -- The author as the list has it, by the rule of library_give_by_title().
  select min(b.author) into v_listed
    from public.library_books b
   where b.school_id = p_school and lower(b.title) = lower(v_title)
  having count(distinct lower(coalesce(b.author, ''))) = 1 and bool_and(b.author is null or v_author is null);
  if not found then
    v_listed := v_author;
  end if;

  select b.id into v_book from public.library_books b
   where b.school_id = p_school
     and lower(b.title) = lower(v_title) and lower(coalesce(b.author, '')) = lower(coalesce(v_listed, ''))
   order by b.created_at, b.id
   limit 1;
  if v_book is null then
    insert into public.library_books (school_id, title, author) values (p_school, v_title, v_author) returning id into v_book;
  elsif v_author is not null then
    -- The list takes the author it lacked. No other book of this title and
    -- author can be there: it would have been the one found.
    update public.library_books set author = v_author where id = v_book and author is null;
  end if;
  insert into public.library_copies (school_id, book_id) values (p_school, v_book) returning id into v_copy;

  -- A refusal here (too many books out, the person not at the school) takes the new copy back with it.
  return query select i.loan_id, i.due_on from public.library_issue(v_copy, p_student, p_staff, p_on, p_due, p_allow) i;
end;
$$;
revoke execute on function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date, boolean) from public, anon;
grant execute on function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date, boolean) to authenticated;
comment on function public.library_give_new_copy(uuid, text, text, uuid, uuid, date, date, boolean) is
  'Adds one more copy of a title, with no accession number yet, and gives that copy: the answer "New copy" when the Library page asks which copy is being given. Never takes a copy already in the list. For whoever keeps the library; every rule of the loan is library_issue()''s.';
