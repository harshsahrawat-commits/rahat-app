-- Reverse of 20261216210000_sections_in_scope_as_one_list.sql: takes away the
-- one-list form of sections_in_scope(). Deploy the app's earlier reads first:
-- the screens of the same pull request call it.

drop function if exists public.sections_in_scope_list(text);
