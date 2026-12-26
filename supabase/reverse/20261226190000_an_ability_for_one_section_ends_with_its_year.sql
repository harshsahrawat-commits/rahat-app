-- Reverse of 20261226190000_an_ability_for_one_section_ends_with_its_year.sql: an
-- ability given for one Section runs until its own last day again, whichever
-- session the school is in. Nothing was written on any row, so none changes.

set lock_timeout = '10s';

create or replace function public.my_abilities(p_code text)
  returns table (school_id uuid, given boolean, scope text, class_level_ids uuid[], section_id uuid)
  language sql stable security definer set search_path = '' as $$
  select a.school_id, a.given, a.scope, a.class_level_ids, a.section_id
  from public.staff_abilities a
  join public.my_staffing() me on me.staff_id = a.staff_id and me.school_id = a.school_id
  where a.code = p_code
    and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    -- Being in the Office wins over "admit children" taken away on the Staff page.
    and (a.given or p_code <> 'pupils.admit' or not public.department_gives(a.school_id, a.staff_id, p_code))
  union all
  select me.school_id, true, 'school', null::uuid[], null::uuid
  from public.my_staffing() me
  where public.department_gives(me.school_id, me.staff_id, p_code);
$$;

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
  new.created_by := public.my_staff_id(new.school_id);
  return new;
end;
$$;
comment on function public.staff_abilities_guard() is
  'An ability is given or taken from one person who signs in and is not the admin, for this school''s Classes or Section; once recorded only its end date (once) and note change; the admin who recorded it is stamped (#225).';

drop function public.section_year_over(uuid);
