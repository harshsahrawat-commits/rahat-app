-- Reverse of 20261216120000_transfer_documents_shown_on_a_later_hour: the clock's list of filed but unshown documents goes.
drop function if exists public.transfer_issues_unshown(integer);
