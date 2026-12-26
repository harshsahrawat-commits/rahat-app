-- The Library, part 1: the school's books, their copies, the school's own
-- loan rules, and who has which copy until when (docs/library.md).
--
-- WHY THIS EXISTS. Mrs Joshi, the Librarian, keeps an accession register of
-- every copy and a second book of who took what. A family learns that a book
-- is still at home only when the school asks for it. Rahat held nothing about
-- books: the tick "library.manage" was reserved as "Not in Rahat yet". The
-- owner chose to build the Library on 22 December 2026, in its first size:
-- books and copies from the school's own sheet; issue, return and renew; an
-- overdue list; parents see what is out; books still due show when a child
-- leaves. The same day the owner said how giving a book works: the library
-- teacher looks the child up, sees the books they have and any that came back
-- late, keeps the book from a photo of it, and sets the day it is wanted back.
-- So a book need not be in the school's list first, and the day is theirs.
--
-- WHAT IT DOES.
--   §1 The module "library" in the library of modules, library_on() and
--      schools_i_keep_library(); "Keep the library" given for the whole
--      school only.
--   §2 library_books (a title) and library_copies (one physical copy, by the
--      accession number the school wrote in it, or with none until someone
--      types it); library_add_books(), which takes the school's sheet in one
--      go and adds each copy once.
--   §3 library_rules: for how many days, how many books at once and how many
--      renewals, for children (a Class may have its own) and for staff. The
--      school types them; Rahat fills in none, as it never invents a fee.
--      Without them a book is given with a return date set by hand.
--   §4 library_loans, and what the Library does with them: library_issue(),
--      library_give_by_title() (a book that need not be in the list),
--      library_renew(), library_return(), library_mark_copy() (lost, found,
--      withdrawn). A loan keeps how many days late the book was.
--   §5 library_out() for the Library, every copy that is out and how late it
--      is; library_borrower() for the Library, one person before a book is
--      given: their days, their limit and how often a book was late; library_child_books() for whoever may see one child's books;
--      library_leaving_books() for the list before a last day is saved.
--
-- WHO SEES WHAT. Books, copies, rules and loans are read and written by
-- whoever keeps the library: the Library and laboratory kind, anyone given
-- the ability, and the admin. One child's books are also seen by the child's
-- family, the principal and the child's Class teacher today, as the child's
-- fees are (the owner, 2 December 2026). Nothing at all while the module is
-- off.
--
-- WHEN A BOOK IS DUE. The day the Library sets, or the day it was given plus
-- the school's days when it sets none, moved to
-- the next day the child's own Class is open (for staff, the school). For
-- someone with a last day it is never later than that day. The loan keeps only
-- the day set or given by the rule; the rest is worked out when it is read
-- (library_loans_out()), so a holiday added, or a last day moved or cleared,
-- after the book was given needs no repair. How many days late a book was is
-- kept as it stood when the book was renewed or came back, and stays so: it is
-- what the family was told and, later, what the late fee counts.
--
-- MONEY. None in this part: a school's late fee is a part of its own, built on
-- the days a loan keeps. Rahat counts no price of a lost book.
--
-- HINTS raised here, put into words by the screens: library_not_yours,
-- library_no_rules, library_limit, library_reference, library_copy_out,
-- library_copy_gone, library_borrower_away, library_day, library_renewals,
-- library_renew_early, library_ended, library_sheet, library_accession_twice,
-- library_due, library_words, library_number_taken.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions that app
-- never reads; one row in rahat_modules, which it never reads by key; two new
-- checks on staff_abilities and staff_kinds. The Kinds screen has let an admin
-- tick "Keep the library" ("Not in Rahat yet") on any kind, so §1 first takes
-- it off a kind that reaches only its own children; it did nothing there.
-- Nothing else existing changes.
--
-- REVERSE: supabase/reverse/20261223210000_library_books_and_who_has_them.sql.

set lock_timeout = '10s';

-- ─── §1 the module and who keeps the library ────────────────────────────────

insert into public.rahat_modules (key, name, what_it_does) values (
  'library', 'Library',
  'The school''s books and copies from its own sheet, who has which book until when, which books are late, and each family sees its own child''s books.'
);

-- Whether the Library is switched on for a school today, told only to the
-- school's own staff and families, as fees_on() does.
create or replace function public.library_on(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_modules m
     where m.school_id = s and m.module_key = 'library' and m.switched_off_at is null
  ) and (
    public.is_school_staff(s)
    or exists (
      select 1 from public.guardians g
       where g.school_id = s and g.user_id = (select auth.uid())
    )
  );
$$;
revoke execute on function public.library_on(uuid) from public, anon;
grant execute on function public.library_on(uuid) to authenticated;
comment on function public.library_on(uuid) is
  'Whether the library module is switched on for the school (docs/library.md): while it is off, nobody reads or writes any book or loan.';

-- The schools where the signed-in person keeps the library today, by the rule
-- has_ability() keeps, from their joining day, and only where the module is
-- on. A helper, so a table's rule asks once per request.
create or replace function public.schools_i_keep_library() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  where (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and public.has_ability(me.school_id, 'library.manage')
    and public.library_on(me.school_id);
$$;
revoke execute on function public.schools_i_keep_library() from public, anon;
grant execute on function public.schools_i_keep_library() to authenticated;
comment on function public.schools_i_keep_library() is
  'The schools where the signed-in person keeps the library today (the Library and laboratory kind, anyone given "Keep the library", the admin), with the library module on.';

-- The library is the whole school's, as fees are: has_ability() reads the
-- tick as the whole school's, so one given "for 4-A", or held by a kind that
-- reaches only its own children, would show every child's books. Any such tick
-- given before the library existed meant nothing yet, and is taken off first.
update public.staff_kinds set codes = array_remove(codes, 'library.manage')
 where reach <> 'school' and 'library.manage' = any(codes);
delete from public.staff_abilities where code = 'library.manage' and scope <> 'school';
alter table public.staff_abilities
  add constraint staff_abilities_library_whole_school check (code <> 'library.manage' or scope = 'school');
alter table public.staff_kinds
  add constraint staff_kinds_library_whole_school check (reach = 'school' or not ('library.manage' = any(codes)));

-- Whether the signed-in person may see one child's books: the child's family,
-- whoever keeps the library, the principal and the child's Class teacher
-- today (fees_class_teacher_today() is that rule, and says nothing about
-- fees), with the module on.
create or replace function public.library_child_readable(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.library_on(s) and (
       public.is_guardian_of(s, stu)
    or s in (select public.schools_i_keep_library())
    or s in (select public.schools_i_principal())
    or public.fees_class_teacher_today(s, stu)
  );
$$;
revoke execute on function public.library_child_readable(uuid, uuid) from public, anon;
grant execute on function public.library_child_readable(uuid, uuid) to authenticated;
comment on function public.library_child_readable(uuid, uuid) is
  'Whether the signed-in person may see a child''s library books: the family, whoever keeps the library, the principal and the child''s Class teacher today; nobody while the library module is off.';

-- ─── §2 books and copies ────────────────────────────────────────────────────

-- Words as the library keeps them: trimmed, white space inside one space,
-- blank is null. White space is every kind a sheet or a web page brings (tab,
-- line break, no-break space), as normalize_admission_no() counts it, so
-- "1041" with one after it is still copy 1041.
create or replace function public.library_words(raw text) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(raw,
    '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')), '');
$$;
revoke execute on function public.library_words(text) from public, anon;
grant execute on function public.library_words(text) to authenticated;
comment on function public.library_words(text) is
  'A book''s words or an accession number as the library keeps them: trimmed, any white space inside one space; blank is null. The checks on library_books and library_copies hold it.';

-- A title the library holds, once however many copies there are.
create table public.library_books (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null,
  author text,
  publisher text,
  isbn text,
  subject text,
  shelf text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint library_books_title_check check (title is not distinct from public.library_words(title) and char_length(title) <= 200),
  constraint library_books_author_check check (author is not distinct from public.library_words(author) and char_length(author) <= 200),
  constraint library_books_publisher_check check (publisher is not distinct from public.library_words(publisher) and char_length(publisher) <= 200),
  constraint library_books_isbn_check check (isbn is not distinct from public.library_words(isbn) and char_length(isbn) <= 20),
  constraint library_books_subject_check check (subject is not distinct from public.library_words(subject) and char_length(subject) <= 60),
  constraint library_books_shelf_check check (shelf is not distinct from public.library_words(shelf) and char_length(shelf) <= 40)
);
create unique index library_books_same_uq on public.library_books
  (school_id, lower(title), lower(coalesce(author, '')), lower(coalesce(isbn, '')));
comment on table public.library_books is
  'A title a school''s library holds (docs/library.md), once for all its copies: the same title, author and ISBN is the same book.';

-- One physical copy, named by the accession number the school wrote in it; a
-- copy given before anyone typed its number has none yet.
-- "shelf": the library's to give (or out, while a loan is open); "lost";
-- "withdrawn": no longer used, torn or given away. The last two are never
-- given out until the Library puts the copy back on the shelf. A "Reference"
-- copy is read in the library and never given out, while other copies of the
-- same title may be.
create table public.library_copies (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  book_id uuid not null,
  accession_no text,
  reference_only boolean not null default false,
  standing text not null default 'shelf',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (book_id, school_id) references public.library_books(id, school_id) on delete cascade,
  constraint library_copies_accession_check check (accession_no is not distinct from public.library_words(accession_no) and char_length(accession_no) <= 30),
  constraint library_copies_standing_check check (standing in ('shelf', 'lost', 'withdrawn'))
);
create unique index library_copies_accession_uq on public.library_copies (school_id, lower(accession_no));
create index library_copies_book_idx on public.library_copies (book_id, school_id);
comment on table public.library_copies is
  'One physical copy of a library book, by the school''s own accession number (none until someone types it, for a copy added by library_give_by_title()). standing: shelf (or out, while a loan is open), lost, or withdrawn. A reference_only copy is never given out. A copy that was ever lent is never deleted (library_loans holds it).';

-- ─── §3 the school's loan rules ─────────────────────────────────────────────

-- For children, one row for every Class and, where the school wants it, a row
-- for one Class that wins over it; for staff, one row. No defaults: until the
-- school has typed them, whoever gives a book sets the day it is wanted back,
-- and there is no limit.
create table public.library_rules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  borrower text not null,
  class_level_id uuid,
  loan_days smallint not null,
  books_at_once smallint not null,
  renewals smallint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (class_level_id, school_id) references public.class_levels(id, school_id) on delete cascade,
  constraint library_rules_borrower_check check (borrower in ('child', 'staff')),
  constraint library_rules_class_check check (class_level_id is null or borrower = 'child'),
  constraint library_rules_days_check check (loan_days between 1 and 365),
  constraint library_rules_books_check check (books_at_once between 0 and 50),
  constraint library_rules_renewals_check check (renewals between 0 and 20)
);
create unique index library_rules_uq on public.library_rules (school_id, borrower, class_level_id) nulls not distinct;
create index library_rules_class_idx on public.library_rules (class_level_id, school_id) where class_level_id is not null;
comment on table public.library_rules is
  'A school''s own loan rules: how many days, how many books at once (0: does not borrow) and how many renewals, for children (one Class''s row wins over the row for every Class) and for staff. Rahat fills in none.';

-- ─── §4 loans ───────────────────────────────────────────────────────────────

-- One copy with one child or one member of staff. It is open until the copy
-- comes back or is marked lost; then it is kept as it ended.
create table public.library_loans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  copy_id uuid not null,
  student_id uuid,
  staff_id uuid,
  issued_on date not null,
  due_on date not null,
  renewals smallint not null default 0,
  -- Days past its due day the book was kept, added up at each renewal of a
  -- late book and when the loan ends; for an open loan library_loans_out()
  -- says how late it is now.
  days_kept_late integer not null default 0,
  -- The day of each renewal and, beside it, the day the book was due before
  -- it, so a book typed later as back before a renewal is as late as it was on
  -- the day it came back.
  renewed_on date[] not null default '{}',
  due_before date[] not null default '{}',
  issued_by uuid references auth.users(id) on delete set null,
  ended_on date,
  outcome text,
  ended_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (copy_id, school_id) references public.library_copies(id, school_id),
  -- A loan holds the child's record, as their fee payments do.
  foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  foreign key (staff_id, school_id) references public.staff(id, school_id),
  constraint library_loans_borrower_check check ((student_id is null) <> (staff_id is null)),
  constraint library_loans_due_check check (due_on >= issued_on),
  constraint library_loans_late_check check (days_kept_late >= 0),
  constraint library_loans_renewed_check check (cardinality(renewed_on) = cardinality(due_before)),
  constraint library_loans_ended_check check (
    (ended_on is null) = (outcome is null)
    and (ended_on is null or ended_on >= issued_on)
    and (outcome is null or outcome in ('returned', 'lost'))
  )
);
create unique index library_loans_open_uq on public.library_loans (copy_id) where ended_on is null;
create index library_loans_copy_idx on public.library_loans (copy_id, school_id);
create index library_loans_student_idx on public.library_loans (student_id, school_id) where student_id is not null;
create index library_loans_staff_idx on public.library_loans (staff_id, school_id) where staff_id is not null;
create index library_loans_school_open_idx on public.library_loans (school_id, due_on) where ended_on is null;
comment on table public.library_loans is
  'One copy lent to one child or one member of staff, open until it comes back (returned) or is marked lost, then kept, with the days it was late (days_kept_late). due_on is the day the Library set or the rule gives, before closed days and any last day are counted: library_loans_out() gives the day it is really due. Written only by library_issue(), library_give_by_title(), library_renew(), library_return() and library_mark_copy().';

create trigger library_books_updated_at before update on public.library_books
  for each row execute function public.set_updated_at();
create trigger library_copies_updated_at before update on public.library_copies
  for each row execute function public.set_updated_at();
create trigger library_rules_updated_at before update on public.library_rules
  for each row execute function public.set_updated_at();
create trigger library_loans_updated_at before update on public.library_loans
  for each row execute function public.set_updated_at();

alter table public.library_books enable row level security;
alter table public.library_copies enable row level security;
alter table public.library_rules enable row level security;
alter table public.library_loans enable row level security;
revoke all on public.library_books, public.library_copies, public.library_rules, public.library_loans
  from anon, authenticated, service_role;

-- Whoever keeps the library reads it all, corrects a book's words or a copy's
-- number, and removes a book or copy typed by mistake (one that was ever lent
-- stays: its loans hold it). Adding, lending and standing go through the
-- functions below.
grant select, delete on public.library_books, public.library_copies to authenticated;
grant update (title, author, publisher, isbn, subject, shelf) on public.library_books to authenticated;
grant update (accession_no, reference_only) on public.library_copies to authenticated;
grant select, insert, update, delete on public.library_rules to authenticated;
grant select on public.library_loans to authenticated;

create policy library_books_keeper on public.library_books for all to authenticated
  using (school_id in (select public.schools_i_keep_library()))
  with check (school_id in (select public.schools_i_keep_library()));
create policy library_copies_keeper on public.library_copies for all to authenticated
  using (school_id in (select public.schools_i_keep_library()))
  with check (school_id in (select public.schools_i_keep_library()));
create policy library_rules_keeper on public.library_rules for all to authenticated
  using (school_id in (select public.schools_i_keep_library()))
  with check (school_id in (select public.schools_i_keep_library()));
create policy library_loans_keeper on public.library_loans for select to authenticated
  using (school_id in (select public.schools_i_keep_library()));

-- The rows of a school's sheet with their words cleaned, in order. "reference"
-- is true or false, or blank for a copy that may be given out; anything else
-- is null here, and the sheet is refused. Callable by no one.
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

-- Adds copies from the school's sheet, or a few typed by hand, all or none.
-- p_rows is a list of 1 to 20,000 {"accession_no", "title", "author",
-- "publisher", "isbn", "subject", "shelf", "reference"}, one for each copy.
-- An accession number the library already has is left exactly as it is, so the
-- same sheet can be given again. Copies of the same title, author and ISBN
-- join one book, and a copy given before its number was typed takes its number.
-- A sheet never takes a Reference mark away.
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

-- The admission a child is under on a day: the newest that has begun by then,
-- so one already recorded for after a last day waits for its own first day.
-- No row before the first (a book is only ever given to a child who is there,
-- library_borrower_there()); one entered in error never counts. Callable by
-- no one.
create or replace function public.library_admission_on(s uuid, p_student uuid, p_day date) returns setof public.student_admissions
language sql stable security definer set search_path = '' as $$
  select a.*
    from public.student_admissions a
   where a.school_id = s and a.student_id = p_student and a.entered_in_error_at is null
     and a.admitted_on <= p_day
   order by a.admitted_on desc, a.created_at desc
   limit 1;
$$;
revoke execute on function public.library_admission_on(uuid, uuid, date) from public, anon, authenticated, service_role;

-- The Class a child is in on a day: of their latest Section by then under
-- that day's admission (still that one between two Sections), or the Class
-- they were admitted into while they have no Section. A place is entered in
-- error only together with its admission (enter_admission_in_error()), so
-- leaving that admission out leaves the place out. Callable by no one.
create or replace function public.library_class_on(s uuid, p_student uuid, p_day date) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
           (select sec.class_level_id
              from public.enrollments e
              join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
             where e.school_id = s and e.admission_id = a.id and e.valid_from <= p_day
             order by e.valid_from desc
             limit 1),
           a.class_level_id)
    from public.library_admission_on(s, p_student, p_day) a;
$$;
revoke execute on function public.library_class_on(uuid, uuid, date) from public, anon, authenticated, service_role;

-- For each pair of a borrower and a day, the first day from it on which the
-- borrower can bring a book back: for a child the first day the Class they
-- are in on that day is open (a Class may have its own Saturdays and
-- holidays, and a child may move Class in a break); for staff (no child) the
-- first day the school is open. The day itself when a whole year on is
-- closed. ord is the pair's place in the lists. Before a long holiday most of
-- a school's books are due on the same few days, so what one Class's calendar
-- says about a day is worked out once for all of them. Callable by no one.
create or replace function public.library_open_days(s uuid, p_students uuid[], p_days date[])
returns table (ord bigint, open_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_pair record;
  v_from date;
  v_moves date;
  v_class uuid;
  v_day date;
  v_open date;
  v_key text;
  -- "Class day" to the first open day from it, null where a year on is closed.
  v_known jsonb := '{}';
begin
  -- The latest day first, so an earlier one stops at what is known already.
  for v_pair in
    select u.student, u.day, u.ord from unnest(p_students, p_days) with ordinality as u(student, day, ord) order by u.day desc
  loop
    open_on := null;
    v_from := v_pair.day;
    while v_from <= v_pair.day + 366 loop
      v_class := public.library_class_on(s, v_pair.student, v_from);
      -- The next day the child may be in another Class.
      select min(m.day) into v_moves
        from (select a.admitted_on as day from public.student_admissions a
               where a.school_id = s and a.student_id = v_pair.student and a.admitted_on > v_from
              union all
              select e.valid_from from public.enrollments e
               where e.school_id = s and e.student_id = v_pair.student and e.valid_from > v_from) m;

      v_key := coalesce(v_class::text, 'school') || ' ' || v_from;
      if not v_known ? v_key then
        v_open := null;
        v_day := v_from;
        while v_day <= v_from + 366 loop
          if v_known ? (coalesce(v_class::text, 'school') || ' ' || v_day) then
            v_open := (v_known ->> (coalesce(v_class::text, 'school') || ' ' || v_day))::date;
            exit;
          end if;
          if (v_class is null and public.school_open_on(s, v_day))
             or (v_class is not null and public.class_open_on(s, v_class, v_day)) then
            v_open := v_day;
            exit;
          end if;
          v_day := v_day + 1;
        end loop;
        v_known := v_known || jsonb_build_object(v_key, v_open);
      end if;

      v_open := (v_known ->> v_key)::date;
      if v_open <= v_pair.day + 366 and (v_moves is null or v_open < v_moves) then
        open_on := v_open;
        exit;
      end if;
      exit when v_moves is null;
      v_from := v_moves;
    end loop;
    ord := v_pair.ord;
    open_on := coalesce(open_on, v_pair.day);
    return next;
  end loop;
end;
$$;
revoke execute on function public.library_open_days(uuid, uuid[], date[]) from public, anon, authenticated, service_role;

-- The school's rule for one borrower on a day: a child's own Class before the
-- row for every Class; the staff row for a member of staff. No row when the
-- school has typed none. Callable by no one.
create or replace function public.library_rule_for(s uuid, p_student uuid, p_staff uuid, p_day date)
returns setof public.library_rules
language sql stable security definer set search_path = '' as $$
  select r.*
    from public.library_rules r
   where r.school_id = s
     and r.borrower = case when p_staff is null then 'child' else 'staff' end
     and (r.class_level_id is null or r.class_level_id = public.library_class_on(s, p_student, p_day))
   order by r.class_level_id nulls last
   limit 1;
$$;
revoke execute on function public.library_rule_for(uuid, uuid, uuid, date) from public, anon, authenticated, service_role;

-- A borrower's last day, when one is typed; no row when the person is not at
-- the school at all on the day. A child is there from their admission to
-- their last day, a member of staff from their joining day. Callable by no
-- one.
create or replace function public.library_borrower_there(s uuid, p_student uuid, p_staff uuid, p_day date)
returns table (left_on date)
language sql stable security definer set search_path = '' as $$
  select a.left_on
    from public.student_admissions a
   where p_student is not null and a.school_id = s and a.student_id = p_student
     and a.entered_in_error_at is null
     and a.admitted_on <= p_day and (a.left_on is null or a.left_on >= p_day)
  union all
  select st.left_on
    from public.staff st
   where p_staff is not null and st.school_id = s and st.id = p_staff
     and (st.joined_on is null or st.joined_on <= p_day) and (st.left_on is null or st.left_on >= p_day)
  limit 1;
$$;
revoke execute on function public.library_borrower_there(uuid, uuid, uuid, date) from public, anon, authenticated, service_role;

-- Gives a copy to one child or one member of staff. The day is today, or up
-- to a year back for a book that was already out when the school began using
-- Rahat; the copy was not with someone else on it. Refused: a reference copy,
-- a copy that is out, lost or withdrawn, someone not at the school, and a
-- book over the school's limit. p_due is the day the Library wants it back,
-- from the day it is given to a year on; without it the school's rule says,
-- so a school with no rule must give the day.
create or replace function public.library_issue(p_copy uuid, p_student uuid, p_staff uuid, p_on date default null, p_due date default null)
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

  insert into public.library_loans (school_id, copy_id, student_id, staff_id, issued_on, due_on, issued_by)
  values (v_copy.school_id, v_copy.id, p_student, p_staff, v_on, coalesce(p_due, v_on + v_rule.loan_days), (select auth.uid()))
  returning id into v_id;
  return query select v_id, o.due_on from public.library_loans_out(v_copy.school_id, p_loan => v_id) o;
end;
$$;

-- Every open loan of a school, or only one loan, one child's or one member of
-- staff's, with the day it is really due (moved on past closed days, never
-- after the borrower's last day) and how many days late it is today. A child
-- admitted again after a last day is at the school from the new admission's
-- first day; until then the last day stands (library_admission_on()). Callable by no one: the functions below read it.
create or replace function public.library_loans_out(s uuid, p_loan uuid default null, p_student uuid default null, p_staff uuid default null)
returns table (
  loan_id uuid, copy_id uuid, accession_no text, book_id uuid, title text, author text,
  student_id uuid, staff_id uuid, issued_on date, due_on date, renewals smallint, left_on date, days_late integer
)
language sql stable security definer set search_path = '' as $$
  with open_loans as materialized (
    select l.*, row_number() over (order by l.id) as ord
      from public.library_loans l
     where l.school_id = s and l.ended_on is null
       and (p_loan is null or l.id = p_loan)
       and (p_student is null or l.student_id = p_student)
       and (p_staff is null or l.staff_id = p_staff)
  ),
  -- Asked once for every book together (library_open_days()).
  open_days as materialized (
    select o.ord, o.open_on
      from public.library_open_days(
             s,
             (select array_agg(l.student_id order by l.ord) from open_loans l),
             (select array_agg(l.due_on order by l.ord) from open_loans l)) o
  )
  select l.id, c.id, c.accession_no, b.id, b.title, b.author,
         l.student_id, l.staff_id, l.issued_on, d.due, l.renewals, d.left_on,
         greatest((now() at time zone 'Asia/Kolkata')::date - d.due, 0)
    from open_loans l
    join open_days o on o.ord = l.ord
    join public.library_copies c on c.id = l.copy_id and c.school_id = l.school_id
    join public.library_books b on b.id = c.book_id and b.school_id = c.school_id
    left join public.staff st on st.id = l.staff_id and st.school_id = l.school_id
    left join lateral public.library_admission_on(l.school_id, l.student_id, (now() at time zone 'Asia/Kolkata')::date) adm on true
    cross join lateral (
      select coalesce(st.left_on, adm.left_on) as left_on,
             least(o.open_on, coalesce(st.left_on, adm.left_on)) as due
    ) d;
$$;
revoke execute on function public.library_loans_out(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;

revoke execute on function public.library_issue(uuid, uuid, uuid, date, date) from public, anon;
grant execute on function public.library_issue(uuid, uuid, uuid, date, date) to authenticated;
comment on function public.library_issue(uuid, uuid, uuid, date, date) is
  'Gives a copy to one child or one member of staff, for whoever keeps the library, and returns the day it is due: the day given here, or the school''s own days when none is. Never over the school''s limit, never a reference copy.';

-- Gives a book by its words, whether or not the school's list has it: the
-- photo of a cover, or a title typed by hand. The same title and author, in
-- any letters, is a book already in the list; so is the same title when its
-- author is missing here or in the list, as long as only one author's book can
-- be meant, and the list then takes the author. With an accession number, that
-- copy of the book is given; a number that is on another book is refused; a
-- new number goes on the title's one copy when that has none yet and is on the
-- shelf, or else on a new copy. Without one, a copy of the book that has
-- no number and is on the shelf is given, so a book lent again and again stays
-- one copy, or a new copy is added. Then library_issue() decides everything
-- else, and when it refuses nothing is added. A book whose every copy is a
-- Reference one is refused without a number too.
create or replace function public.library_give_by_title(
  p_school uuid, p_title text, p_author text, p_accession_no text, p_student uuid, p_staff uuid,
  p_on date default null, p_due date default null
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

  return query select i.loan_id, i.due_on from public.library_issue(v_copy, p_student, p_staff, p_on, p_due) i;
end;
$$;
revoke execute on function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date) from public, anon;
grant execute on function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date) to authenticated;
comment on function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date) is
  'Gives a book by its title and author, with or without an accession number, for whoever keeps the library: a book or copy the school''s list does not have yet is added first. Everything library_issue() refuses is refused here, and then nothing is added.';

-- Renews an open loan to the day the Library sets (p_due), or from today by the
-- school's rule when it sets none, as many times as the school allows; without
-- a rule there is no limit, and the day must be set. The days a late book was
-- late so far stay on the loan. Refused once the borrower has left, and when it would give
-- no extra day (pressed on the day the book was given, or after the school
-- shortened its days), so a renewal is never used up for nothing. A day
-- sooner than the present one, set by hand, puts right a day set too far: it
-- is never before today, and it is no renewal.
create or replace function public.library_renew(p_loan uuid, p_due date default null)
returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_loan public.library_loans%rowtype;
  v_rule public.library_rules%rowtype;
  v_was date;
  v_late integer;
  v_due date;
begin
  select l.* into v_loan from public.library_loans l
   where l.id = p_loan and l.school_id in (select public.schools_i_keep_library())
     for update;
  if not found then
    raise exception 'not a loan of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_loan.ended_on is not null then
    raise exception 'this book is no longer out' using errcode = 'check_violation', hint = 'library_ended';
  end if;
  if not exists (select 1 from public.library_borrower_there(v_loan.school_id, v_loan.student_id, v_loan.staff_id, v_today)) then
    raise exception 'the borrower has left' using errcode = 'check_violation', hint = 'library_borrower_away';
  end if;
  if p_due < v_today or p_due > (v_today + interval '1 year')::date then
    raise exception 'a book is wanted back from today up to a year on' using errcode = 'check_violation', hint = 'library_due';
  end if;
  select o.due_on, o.days_late into v_was, v_late from public.library_loans_out(v_loan.school_id, p_loan => v_loan.id) o;
  if p_due < v_was then
    update public.library_loans l set due_on = p_due where l.id = v_loan.id;
    return (select o.due_on from public.library_loans_out(v_loan.school_id, p_loan => v_loan.id) o);
  end if;
  select r.* into v_rule from public.library_rule_for(v_loan.school_id, v_loan.student_id, v_loan.staff_id, v_today) r;
  if v_rule.id is null and p_due is null then
    raise exception 'the school has typed no loan rules' using errcode = 'check_violation', hint = 'library_no_rules';
  end if;
  if v_loan.renewals >= v_rule.renewals then
    raise exception 'renewed as often as the school allows' using errcode = 'check_violation', hint = 'library_renewals';
  end if;
  update public.library_loans l
     set renewals = l.renewals + 1, due_on = coalesce(p_due, v_today + v_rule.loan_days),
         days_kept_late = l.days_kept_late + v_late,
         renewed_on = l.renewed_on || v_today, due_before = l.due_before || v_was
   where l.id = v_loan.id;
  select o.due_on into v_due from public.library_loans_out(v_loan.school_id, p_loan => v_loan.id) o;
  if v_due <= v_was then
    -- Raising undoes the update above, so the renewal is not counted.
    raise exception 'renewing today gives no extra day' using errcode = 'check_violation', hint = 'library_renew_early';
  end if;
  return v_due;
end;
$$;
revoke execute on function public.library_renew(uuid, date) from public, anon;
grant execute on function public.library_renew(uuid, date) to authenticated;
comment on function public.library_renew(uuid, date) is
  'Renews an open loan to the day given here, or from today by the school''s own rule when none is, for whoever keeps the library, and returns the new due day.';

-- The copy is back on the shelf: today, or on the day it came back when that
-- is typed later (p_on, from the day it was given), so the days until it was
-- typed never count as late. A renewal pressed after that day, before anyone knew
-- the book was back, adds no late day either: each due day the loan has had
-- counts only up to the day the book came back. Works for someone who has
-- left too.
create or replace function public.library_return(p_loan uuid, p_on date default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_on date := coalesce(p_on, v_today);
  v_loan public.library_loans%rowtype;
begin
  select l.* into v_loan from public.library_loans l
   where l.id = p_loan and l.school_id in (select public.schools_i_keep_library())
     for update;
  if not found then
    raise exception 'not a loan of a library you keep' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if v_loan.ended_on is not null then
    raise exception 'this book is no longer out' using errcode = 'check_violation', hint = 'library_ended';
  end if;
  if v_on > v_today or v_on < v_loan.issued_on then
    raise exception 'a book comes back from the day it was given up to today' using errcode = 'check_violation', hint = 'library_day';
  end if;
  update public.library_loans l
     set ended_on = v_on, outcome = 'returned', ended_by = (select auth.uid()),
         days_kept_late = coalesce((select sum(greatest(least(v_on, h.renewed) - h.due, 0)) from unnest(l.renewed_on, l.due_before) h(renewed, due)), 0)
                          + (select greatest(v_on - o.due_on, 0) from public.library_loans_out(l.school_id, p_loan => l.id) o)
   where l.id = v_loan.id;
end;
$$;
revoke execute on function public.library_return(uuid, date) from public, anon;
grant execute on function public.library_return(uuid, date) to authenticated;
comment on function public.library_return(uuid, date) is
  'Takes a book back today, or on the earlier day it came back, for whoever keeps the library, and keeps how many days late it was.';

-- Marks a copy lost or withdrawn, or puts it back on the shelf (found, or
-- withdrawn by mistake). Lost while someone has it ends that loan as lost, so
-- it no longer counts as out; a copy that is out cannot be withdrawn.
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

-- ─── §5 what is out ─────────────────────────────────────────────────────────

-- Every copy that is out, the latest first, with who has it: the Library's
-- list. left_on is the borrower's last day, when one is typed.
create or replace function public.library_out(p_school uuid)
returns table (
  loan_id uuid, copy_id uuid, accession_no text, book_id uuid, title text, author text,
  student_id uuid, staff_id uuid, borrower text, section_id uuid,
  issued_on date, due_on date, renewals smallint, left_on date, days_late integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_school not in (select public.schools_i_keep_library()) then
    raise exception 'not whoever keeps this library' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select o.loan_id, o.copy_id, o.accession_no, o.book_id, o.title, o.author,
         o.student_id, o.staff_id, coalesce(stu.full_name, st.full_name, st.email),
         (select e.section_id from public.enrollments e
           where e.school_id = p_school and e.student_id = o.student_id and e.status <> 'entered_in_error'
             and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
             and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
           order by e.valid_from desc limit 1),
         o.issued_on, o.due_on, o.renewals, o.left_on, o.days_late
    from public.library_loans_out(p_school) o
    left join public.students stu on stu.id = o.student_id and stu.school_id = p_school
    left join public.staff st on st.id = o.staff_id and st.school_id = p_school
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_out(uuid) from public, anon;
grant execute on function public.library_out(uuid) to authenticated;
comment on function public.library_out(uuid) is
  'Every library copy that is out in a school, the longest due first, with who has it, the day it is due and how many days late it is; for whoever keeps the library.';

-- One person as the Library looks them up before giving a book: whether they
-- are at the school today, the school's rule for them (nothing where the
-- school has typed none), and how many of their books were ever late, those
-- renewed late and lost late among them. What they have now is in
-- library_out(). No row for someone who is not this school's.
create or replace function public.library_borrower(p_school uuid, p_student uuid, p_staff uuid)
returns table (at_school boolean, loan_days smallint, books_at_once smallint, renewals smallint, times_late integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or p_school not in (select public.schools_i_keep_library()) then
    raise exception 'not whoever keeps this library' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  if (p_student is null) = (p_staff is null) then
    raise exception 'one child or one member of staff' using errcode = 'check_violation', hint = 'library_borrower_away';
  end if;
  return query
  select exists (select 1 from public.library_borrower_there(p_school, p_student, p_staff, v_today)),
         r.loan_days, r.books_at_once, r.renewals,
         (select count(*) from public.library_loans l
           where l.school_id = p_school and (l.student_id = p_student or l.staff_id = p_staff) and l.days_kept_late > 0)::integer
    from (
      select stu.id from public.students stu where stu.school_id = p_school and stu.id = p_student
      union all
      select st.id from public.staff st where st.school_id = p_school and st.id = p_staff
    ) person
    left join lateral public.library_rule_for(p_school, p_student, p_staff, v_today) r on true;
end;
$$;
revoke execute on function public.library_borrower(uuid, uuid, uuid) from public, anon;
grant execute on function public.library_borrower(uuid, uuid, uuid) to authenticated;
comment on function public.library_borrower(uuid, uuid, uuid) is
  'One child or member of staff as the library looks them up before giving a book: at the school today or not, the school''s loan rule for them (blank where it has none), and how many of their books were late; for whoever keeps the library.';

-- The books one child has now, for whoever may see them.
create or replace function public.library_child_books(p_school uuid, p_student uuid)
returns table (loan_id uuid, accession_no text, title text, author text, issued_on date, due_on date, days_late integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, o.author, o.issued_on, o.due_on, o.days_late
    from public.library_loans_out(p_school, p_student => p_student) o
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_child_books(uuid, uuid) from public, anon;
grant execute on function public.library_child_books(uuid, uuid) to authenticated;
comment on function public.library_child_books(uuid, uuid) is
  'The library books one child has now, with the day each is due and how many days late it is: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';

-- The library books one child or one member of staff still has, for the list
-- Rahat shows before their last day is saved (docs/leaving.md). Read by
-- whoever admits this child (i_admit_child(), 20261223115000), as
-- child_leaving_stands() is, and by the admin for staff
-- (staff_leaving_stands()).
-- A separate function, so neither of those has to be written out again. Books
-- never stop a last day from being saved.
create or replace function public.library_leaving_books(p_school uuid, p_student uuid, p_staff uuid)
returns table (loan_id uuid, accession_no text, title text, due_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or (p_student is null) = (p_staff is null)
     or (p_student is not null and not public.i_admit_child(p_student))
     or (p_staff is not null and not public.is_admin(p_school)) then
    raise exception 'only whoever records this person leaving reads the books they have'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if not public.library_on(p_school) then
    return;
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, o.due_on
    from public.library_loans_out(p_school, p_student => p_student, p_staff => p_staff) o
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_leaving_books(uuid, uuid, uuid) from public, anon;
grant execute on function public.library_leaving_books(uuid, uuid, uuid) to authenticated;
comment on function public.library_leaving_books(uuid, uuid, uuid) is
  'The library books one child (for whoever may admit that child) or one member of staff (for the admin) still has, shown before their last day is saved; empty while the library module is off.';
