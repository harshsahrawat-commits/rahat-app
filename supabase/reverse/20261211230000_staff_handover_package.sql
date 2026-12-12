-- Reverse of 20261211230000_staff_handover_package.sql: the staff handover
-- package's functions and the handover_notes table are dropped. The notes
-- leavers wrote go with the table, so on a database that holds any, find
-- them first (select count(*) from handover_notes) and decide with the owner
-- before running this.

set lock_timeout = '10s';

drop function public.write_handover_note(uuid, text, uuid, text);
drop function public.write_handover_note_on(uuid, uuid, date, text, uuid, text);
drop function public.my_handovers(uuid);
drop function public.my_handovers_on(uuid, date, uuid);
drop function public.handover_files(uuid, uuid);
drop function public.handover_package(uuid, uuid);
drop function public.handover_parts_on(uuid, uuid, date, uuid);
drop table public.handover_notes;

reset lock_timeout;
