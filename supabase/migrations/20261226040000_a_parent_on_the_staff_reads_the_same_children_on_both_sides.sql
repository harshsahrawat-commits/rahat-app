-- The children a person is a parent of, as the database's own rules count them
-- (#1593).
--
-- WHY THIS EXISTS. Mrs Iyer (office clerk) wrote to the office as Aarav's
-- mother, and Aarav's admission was then taken back as entered in error. The
-- database still reads that question as hers (is_guardian_of(), inside
-- request_side_of_me()), but the screens worked it out from
-- parent_children_display(), which leaves out a child taken off the record:
-- they showed it to her as one for the office to answer, with buttons the
-- database refuses, and her parent side showed it as sent to her.
--
-- WHAT IT DOES. my_own_children(): every child is_guardian_of() says yes to
-- for whoever is signed in, one taken off the record included, with the
-- school and whether their parent pages list the child now
-- (parent_children_display(), unchanged). It asks both functions themselves,
-- so nothing can drift apart. Someone with no child listed has no parent side
-- to open, so what they asked stays on their staff lists.
--
-- WHO MAY READ IT. Anyone signed in, about themselves alone: it takes no
-- arguments, so there is nothing to probe with.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Only a new function.
--
-- REVERSE: supabase/reverse/20261226040000_a_parent_on_the_staff_reads_the_same_children_on_both_sides.sql.

set lock_timeout = '10s';

create function public.my_own_children()
returns table (student_id uuid, school_id uuid, on_parent_side boolean)
language sql stable security definer set search_path = '' as $$
  select distinct st.id, st.school_id, exists (select 1 from public.parent_children_display() d where d.student_id = st.id)
    from public.guardians g
    join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id
    join public.students st on st.id = sg.student_id and st.school_id = sg.school_id
   where g.user_id = (select auth.uid())
     and public.is_guardian_of(st.school_id, st.id);
$$;
revoke execute on function public.my_own_children() from public, anon, service_role;
grant execute on function public.my_own_children() to authenticated;
comment on function public.my_own_children() is
  'The children is_guardian_of() counts as the signed-in person''s own, one whose record was taken back included; none once the family''s days after the last day are over; on_parent_side says whether the parent''s pages list the child now. A conversation''s side is told from it, on the staff side and the parent side (lib/requests, #1593).';
