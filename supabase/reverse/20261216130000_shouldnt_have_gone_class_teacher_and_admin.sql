-- Reverse of migration 20261216130000_shouldnt_have_gone_class_teacher_and_admin.sql:
-- whoever reads a note or a pattern line Rahat told a family on its own may
-- mark it "shouldn't have gone" again, as 20261111040000 §7 and
-- 20261214070000 §8 wrote it, and may_mark_telling_wrong() goes.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Nothing is lost: no row changes. Revert the code
-- that asks may_mark_telling_wrong() (the child's page) first.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop policy pattern_tellings_mark_wrong on public.pattern_tellings;
create policy pattern_tellings_mark_wrong on public.pattern_tellings
  for update to authenticated
  using (
    state = 'sent' and sent_as = 'rahat' and wrong_at is null
    and public.is_school_staff(school_id)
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
  select t.state, t.sent_as, t.wrong_at into v from public.pattern_tellings t where t.id = p_telling;
  if not found then
    raise exception 'only the staff who read the line mark what Rahat sent'
      using errcode = 'insufficient_privilege', hint = 'pattern_telling_out_of_reach';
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
  'A member of staff who reads every record behind a pattern line Rahat sent a family on its own marks it "shouldn''t have gone": from then on Rahat sends nothing directly at the school, notes included, and asks instead (decision 22; the memory page plan, DB4). The ledger records pattern_telling.wrong. Marking it again changes nothing.';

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
  'A member of staff who may read the note, or the admin, marks a note''s words that Rahat sent a family on its own as "shouldn''t have gone": from then on Rahat sends nothing directly at the school and asks the writer instead (decision 22). The ledger records note_telling.wrong. Marking it again changes nothing.';

drop function public.may_mark_telling_wrong(uuid, uuid);
