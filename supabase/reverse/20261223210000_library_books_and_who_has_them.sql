-- Reverse of migration 20261223210000_library_books_and_who_has_them.sql: the
-- school's books, copies, loan rules and loans (the Library, part 1) come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's books and copies, its loan rules, who has
-- which book, and the library module with every school's switch for it. A
-- "Keep the library" tick the migration took off a kind that reaches only its
-- own children is not put back: it never did anything there.
--
-- HOW TO USE IT: deploy application code that no longer reads the library
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

drop function public.library_leaving_books(uuid, uuid, uuid);
drop function public.library_child_books(uuid, uuid);
drop function public.library_borrower(uuid, uuid, uuid);
drop function public.library_out(uuid);
drop function public.library_mark_copy(uuid, text);
drop function public.library_return(uuid, date);
drop function public.library_renew(uuid, date);
drop function public.library_give_by_title(uuid, text, text, text, uuid, uuid, date, date);
drop function public.library_issue(uuid, uuid, uuid, date, date);
drop function public.library_loans_out(uuid, uuid, uuid, uuid);
drop function public.library_borrower_there(uuid, uuid, uuid, date);
drop function public.library_rule_for(uuid, uuid, uuid, date);
drop function public.library_open_days(uuid, uuid[], date[]);
drop function public.library_class_on(uuid, uuid, date);
drop function public.library_admission_on(uuid, uuid, date);
drop function public.library_add_books(uuid, jsonb);
drop function public.library_sheet_rows(jsonb);
drop table public.library_loans;
drop table public.library_rules;
drop table public.library_copies;
drop table public.library_books;
drop function public.library_words(text);
drop function public.library_child_readable(uuid, uuid);
alter table public.staff_abilities drop constraint staff_abilities_library_whole_school;
alter table public.staff_kinds drop constraint staff_kinds_library_whole_school;
drop function public.schools_i_keep_library();
drop function public.library_on(uuid);
delete from public.school_modules where module_key = 'library';
delete from public.rahat_modules where key = 'library';
