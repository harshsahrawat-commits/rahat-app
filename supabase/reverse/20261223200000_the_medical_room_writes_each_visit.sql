-- Reverse of 20261223200000_the_medical_room_writes_each_visit.sql: drops the
-- visits to the medical room and their functions. Every visit written is lost.

set lock_timeout = '10s';

drop function public.medical_visits_to_tell_me(timestamptz);
drop function public.family_medical_visits(uuid);
drop function public.medical_visit_in_error(uuid);
drop function public.finish_medical_visit(uuid, text, text, timestamptz);
drop function public.medical_visit_to_change(uuid);
drop function public.add_medical_visit(uuid, text, text, text, timestamptz, text, timestamptz, boolean, uuid);
drop function public.medical_visit_words(text);
drop function public.staff_may_add_medical_visit(uuid);

drop table public.medical_visits;

drop function public.linked_to_child(uuid, uuid);

reset lock_timeout;
