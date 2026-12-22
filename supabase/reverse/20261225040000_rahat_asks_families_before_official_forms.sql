-- Reverse of 20261225040000_rahat_asks_families_before_official_forms.sql:
-- drops Rahat's own asking, the office's Board registration read and which
-- form each ask was for. What Rahat had asked stays as an ask of the school's
-- with its reason, so a family still finds it and its confirmation still
-- answers it.

set lock_timeout = '10s';

drop function public.board_registration(uuid);
drop function public.ask_families_before_forms();
drop function public.ask_families_before_forms_at(timestamptz);
drop function public.family_forms_due(date);
drop function public.board_form_window(uuid, integer);
alter table public.family_confirm_asks drop column form;
