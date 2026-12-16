-- Only the child's Class teacher and the admin mark what Rahat told a family
-- on its own as "shouldn't have gone" (Harsh, 16 December 2026, answer (a)).
--
-- WHY. One press stops every direct send at the school, for notes and pattern
-- lines alike (decision 22; 20261111040000 §7, 20261214070000 §8). Until now
-- anyone who read the note or the line could press it: a subject teacher who
-- reads every record behind a line (Sunita, teaching Hindi to 4-A) could switch
-- off Rahat's direct sends for the whole school. Now it is the child's Class
-- teacher today and the school's admin. Everyone else still reads the line or
-- the note and who told the family, with no button. What a press does is
-- unchanged.
--
-- WHAT CHANGES.
--   §1 may_mark_telling_wrong(school, child): the one rule, asked by the two
--      writes below and by the child's page to show the button (so the screen
--      never works the rule out again).
--   §2 pattern lines: pattern_tellings_mark_wrong (the update rule) adds the
--      rule to its read rule, and pattern_telling_should_not_have_gone()
--      refuses someone else in words (hint pattern_telling_not_marker), since
--      an update the rule turns away would otherwise change nothing in silence.
--   §3 notes: telling_should_not_have_gone() refuses someone else who reads
--      the note (hint telling_not_marker); whoever cannot read it is refused
--      as before. Everything else in both functions is as before.
-- The reverse is supabase/reverse/20261216130000_shouldnt_have_gone_class_teacher_and_admin.sql.

set lock_timeout = '10s';

-- ─── §1 the rule ─────────────────────────────────────────────────────────────

create or replace function public.may_mark_telling_wrong(p_school uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin(p_school)
      or exists (
        select 1 from public.students s
         where s.id = p_student and s.school_id = p_school
           and s.id in (select public.children_i_class_teach())
      );
$$;
revoke execute on function public.may_mark_telling_wrong(uuid, uuid) from public, anon;
grant execute on function public.may_mark_telling_wrong(uuid, uuid) to authenticated;
comment on function public.may_mark_telling_wrong(uuid, uuid) is
  'Whether the signed-in person may mark what Rahat told a child''s family on its own as "shouldn''t have gone": the child''s Class teacher today, or the school''s admin (Harsh, 16 December 2026).';

-- ─── §2 pattern lines ───────────────────────────────────────────────────────

drop policy pattern_tellings_mark_wrong on public.pattern_tellings;
create policy pattern_tellings_mark_wrong on public.pattern_tellings
  for update to authenticated
  using (
    state = 'sent' and sent_as = 'rahat' and wrong_at is null
    and public.is_school_staff(school_id)
    and public.may_mark_telling_wrong(school_id, student_id)
    and not exists (
      select 1 from unnest(mark_ids) as m(id)
      where not exists (select 1 from public.marks x where x.id = m.id)
    )
    and not exists (
      select 1 from unnest(attendance_ids) as a(id)
      where not exists (select 1 from public.attendance x where x.id = a.id)
    )
  )
  with check (state = 'sent' and sent_as = 'rahat');

create or replace function public.pattern_telling_should_not_have_gone(p_telling uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v record;
begin
  select t.state, t.sent_as, t.wrong_at, t.school_id, t.student_id into v from public.pattern_tellings t where t.id = p_telling;
  if not found then
    raise exception 'only the staff who read the line mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'pattern_telling_out_of_reach';
  end if;
  if not public.may_mark_telling_wrong(v.school_id, v.student_id) then
    raise exception 'only the child''s Class teacher or the admin mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'pattern_telling_not_marker';
  end if;
  if v.state <> 'sent' or v.sent_as <> 'rahat' then
    raise exception 'only what Rahat sent on its own can be marked wrong'
      using errcode = 'check_violation', hint = 'pattern_telling_not_direct';
  end if;
  if v.wrong_at is not null then
    return;
  end if;
  update public.pattern_tellings set wrong_at = now() where id = p_telling;
end;
$$;
revoke execute on function public.pattern_telling_should_not_have_gone(uuid) from public, anon;
grant execute on function public.pattern_telling_should_not_have_gone(uuid) to authenticated;
comment on function public.pattern_telling_should_not_have_gone(uuid) is
  'The child''s Class teacher or the admin, reading every record behind a pattern line Rahat sent a family on its own, marks it "shouldn''t have gone": from then on Rahat sends nothing directly at the school, notes included, and asks instead (decision 22; the memory page plan, DB4; who may press, Harsh 16 December 2026). The ledger records pattern_telling.wrong. Marking it again changes nothing.';

-- ─── §3 notes ───────────────────────────────────────────────────────────────

create or replace function public.telling_should_not_have_gone(p_telling uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.note_tellings%rowtype;
begin
  select * into v from public.note_tellings t where t.id = p_telling for update;
  if v.id is null or not (
       public.is_admin(v.school_id)
       or v.student_id in (select public.children_in_scope('pupils.details'))
     ) then
    raise exception 'only the staff who may read the note, or the admin, mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'telling_out_of_reach';
  end if;
  if not public.may_mark_telling_wrong(v.school_id, v.student_id) then
    raise exception 'only the child''s Class teacher or the admin mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'telling_not_marker';
  end if;
  if v.state <> 'sent' or v.sent_as <> 'rahat' then
    raise exception 'only what Rahat sent on its own can be marked wrong'
      using errcode = 'check_violation', hint = 'telling_not_direct';
  end if;
  if v.wrong_at is not null then
    return;
  end if;
  update public.note_tellings set wrong_at = now(), wrong_by = (select auth.uid()) where id = v.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v.school_id, public.my_staff_id(v.school_id), 'student', v.student_id, 'note_telling.wrong',
          jsonb_build_object('telling_id', v.id, 'chain_id', v.chain_id));
end;
$$;
revoke execute on function public.telling_should_not_have_gone(uuid) from public, anon;
grant execute on function public.telling_should_not_have_gone(uuid) to authenticated;
comment on function public.telling_should_not_have_gone(uuid) is
  'The child''s Class teacher or the admin marks a note''s words that Rahat sent a family on its own as "shouldn''t have gone": from then on Rahat sends nothing directly at the school and asks the writer instead (decision 22; who may press, Harsh 16 December 2026). The ledger records note_telling.wrong. Marking it again changes nothing.';
