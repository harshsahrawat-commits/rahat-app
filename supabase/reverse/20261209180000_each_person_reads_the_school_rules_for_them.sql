-- Reverse of 20261209180000_each_person_reads_the_school_rules_for_them.sql:
-- every member of staff reads every line in use of the school's rulebook
-- again, as 20261128140000 made it, and the stamps and comments are as that
-- migration left them. Who a line or a finding is for goes, with its
-- function, columns, constraints and indexes.

drop policy school_rulebook_read on public.school_rulebook;
create policy school_rulebook_read on public.school_rulebook
  for select to authenticated
  using (public.is_admin(school_id) or (removed_at is null and public.is_school_staff(school_id)));

drop function public.case_who_for(uuid);
drop function public.school_who_for(uuid);
drop function public.rulebook_line_is_mine(uuid, uuid, text);

create or replace function public.school_rulebook_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    new.applied_words := new.words;
    new.changed_at := null;
    new.changed_by := null;
    if new.removed_at is null then
      new.removed_by := null;
    end if;
    return new;
  end if;
  if new.id is distinct from old.id or new.school_id is distinct from old.school_id
     or new.place is distinct from old.place or new.applied_words is distinct from old.applied_words
     or new.added_at is distinct from old.added_at then
    raise exception 'a line of the rulebook keeps what it is and where it belongs; only its words change'
      using errcode = 'check_violation', hint = 'school_rulebook_fixed';
  end if;
  if new.words is distinct from old.words then
    new.changed_at := now();
    new.changed_by := coalesce(v_me, new.changed_by);
  elsif v_me is not null then
    new.changed_at := old.changed_at;
    new.changed_by := old.changed_by;
  end if;
  if new.removed_at is distinct from old.removed_at then
    -- Taken out now, by whoever is signed in: never on a day of their choosing.
    if v_me is not null and new.removed_at is not null then
      new.removed_at := now();
    end if;
    new.removed_by := case when new.removed_at is null then null else coalesce(v_me, new.removed_by) end;
  elsif v_me is not null then
    new.removed_by := old.removed_by;
  end if;
  return new;
end;
$$;
revoke execute on function public.school_rulebook_guard() from public, anon, authenticated, service_role;
comment on function public.school_rulebook_guard() is
  'The stamps on the school''s rulebook: a line is born uncorrected with its words as applied kept; a correction of the words and taking a line out or back in are stamped with who and when; a line''s place and its words as applied never change (hint school_rulebook_fixed). Fired only by its trigger.';

comment on table public.school_rulebook is
  'The school''s rulebook (docs/adapting-plan.md, section 6): the reasons and the informal who-does-what the heads accepted in the week-two plan, one line a row, with no names of who said what. Read by the school''s staff, the lines taken out by the admin only; the admin corrects a line''s words or takes it out, and the words as applied are kept beside the correction. Added only by applying the plan. Nothing is deleted.';

revoke update (for_kind, for_code) on public.school_rulebook from authenticated;
drop index public.school_rulebook_for_kind_idx;
alter table public.school_rulebook
  drop constraint school_rulebook_for_check,
  drop constraint school_rulebook_for_kind_fkey,
  drop column for_code,
  drop column for_kind;

drop index public.case_findings_for_kind_idx;
alter table public.case_findings
  drop constraint case_findings_for_check,
  drop constraint case_findings_for_kind_fkey,
  drop column for_code,
  drop column for_kind;
