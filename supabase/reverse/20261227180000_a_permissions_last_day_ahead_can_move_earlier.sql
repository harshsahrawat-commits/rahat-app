-- Reverse of 20261227180000_a_permissions_last_day_ahead_can_move_earlier.sql:
-- a permission's last day is set once and never changes. Last days already
-- moved earlier stay as they are.

set lock_timeout = '10s';

create or replace function public.staff_abilities_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.staff_id is distinct from old.staff_id
       or new.school_id is distinct from old.school_id
       or new.code is distinct from old.code
       or new.given is distinct from old.given
       or new.scope is distinct from old.scope
       or new.class_level_ids is distinct from old.class_level_ids
       or new.section_id is distinct from old.section_id
       or new.valid_from is distinct from old.valid_from
       or new.created_by is distinct from old.created_by
    then
      raise exception 'an ability keeps its person, what it is, where it applies and when it starts (ability %)', old.id
        using errcode = 'check_violation', hint = 'ability_moves';
    end if;
    if old.valid_to is not null and new.valid_to is distinct from old.valid_to then
      raise exception 'an ability that has ended stays ended (ability %)', old.id
        using errcode = 'check_violation', hint = 'ability_is_dated';
    end if;
    return new;
  end if;
  -- INSERT
  if exists (
    select 1 from public.staff st join public.staff_kinds k on k.id = st.kind_id
    where st.id = new.staff_id and k.built_in_key = 'admin'
  ) then
    raise exception 'the admin''s reach is the admin kind''s (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_not_for_admin';
  end if;
  if exists (
    select 1 from public.staff st join public.staff_kinds k on k.id = st.kind_id
    where st.id = new.staff_id and k.no_sign_in
  ) then
    raise exception 'a person who never signs in holds no abilities (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_no_sign_in';
  end if;
  if new.class_level_ids is not null and (
    cardinality(new.class_level_ids) <> (select count(distinct x) from unnest(new.class_level_ids) as x)
    or exists (
      select 1 from unnest(new.class_level_ids) as x
      where not exists (
        select 1 from public.class_levels cl where cl.id = x and cl.school_id = new.school_id
      )
    )
  ) then
    raise exception 'the Classes must be this school''s, each once (ability for staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_class_unknown';
  end if;
  -- Said of this school's own Sections alone; another's is refused by the key.
  if new.given and new.section_id is not null and new.code <> 'pupils.admit' and new.valid_from > public.section_year_over(new.section_id)
     and exists (select 1 from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id) then
    raise exception 'the Section''s year was over before this ability begins (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_session_over';
  end if;
  new.created_by := public.my_staff_id(new.school_id);
  return new;
end;
$$;
comment on function public.staff_abilities_guard() is
  'An ability is given or taken from one person who signs in and is not the admin, for this school''s Classes or Section; once recorded only its end date (once) and note change; one given for a Section of a year the school has moved on from begins within that year, "admit children" apart (#1741); the admin who recorded it is stamped (#225).';
