-- Reverse of 20261225003000_section_allotment_holder_sees_incoming_childrens_published_marks.sql:
-- drops the three functions it added, so whoever holds Section allotment sees
-- no published mark of the children coming up to their list unless they reach
-- them another way. It changed no table's rule and no function already there,
-- and wrote nothing.

set lock_timeout = '10s';

drop function public.incoming_published_marks_i_see(uuid[]);
drop function public.incoming_children_i_see_published();
drop function public.next_year_incoming_children();
