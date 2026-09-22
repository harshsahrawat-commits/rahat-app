-- School structure, step 2: the admin account.
--
-- WHY THIS EXISTS. docs/school-architecture.md (part 10) makes the ADMIN the
-- school's control centre in Rahat: a separate kind of staff account that sets
-- up how the school works (sessions, Classes, Sections, subjects, who teaches
-- what). The owner decided (22 September 2026) that the admin is its own
-- account and never a power added to a principal's or a teacher's account; a
-- principal who also needs admin gets a second, separate admin sign-in. The
-- set-up screens themselves arrive in later steps. This migration makes the
-- account kind exist and makes it safe.
--
-- WHAT IT DOES.
--   §1 'admin' joins the global role vocabulary, so a staff row can carry it
--      (staff_role_vocab_check, 20260801220000, accepts only global codes).
--   §2 is_admin(s) and is_school_staff(s): the two helpers later steps build on.
--   §3 has_role() is re-poured so an admin passes every role list. Without this
--      the admin would be locked out of every screen a principal can use: 27
--      policies and 3 trigger functions call has_role().
--   §4 ...except children's health information. student_health_rw is the only
--      gate on health (no function or view reads the table). The approved
--      default ("unchanged until #64") keeps health from the admin, and an
--      investigation on 22 September 2026 confirmed nothing needs it: no screen
--      reads it and the set-up work does not use it. The policy is re-created
--      with the admin account left out. It is the admin ACCOUNT that is kept
--      out: an admin can still give a person the principal or counsellor
--      account kind, which is the admin's job.
--   §5 Giving, changing or taking away an account kind becomes admin-only. The
--      owner decided this on 22 September 2026.
--
-- THE HOLE §5 CLOSES. staff_admin_write (20260627120001:154) is FOR ALL on
-- has_role(principal, office), and has_role checks the CALLER, not the row. So
-- today a principal or an office member can, through a direct request, add
-- staff, delete anyone (principals included), move a row to another school, and
-- change any account kind, their own included: an office member can make
-- herself principal. No screen does any of this; the Rahat team adds staff by
-- hand. With an admin in the vocabulary the same hole would let anyone with
-- principal or office make themselves admin, so the account kind and its guard
-- must arrive together, in this one migration.
--
-- THE RULES, enforced by staff_role_write_guard (a BEFORE trigger, so they
-- hold whatever the policies admit):
--   * Only an admin of the school may add a staff row, delete one, or change a
--     row's role, user_id or school_id. user_id and school_id count because
--     re-pointing an existing row at another login, or into another school,
--     hands that login the row's account kind just as surely as a new row does.
--   * Only an admin may edit an admin's row at all.
--   * A school's last admin cannot be removed: not deleted, not given another
--     account kind, not unlinked from their login, not moved away. Only an admin
--     with a login counts, since a row with no login cannot sign in.
--   * Principal and office keep what the product uses today: editing a staff
--     member's name and email, and their own onboarding stamp.
--
-- THE ONE EXEMPTION, AND WHY IT IS NOT A HOLE. A connection with no signed-in
-- caller (auth.uid() is null) passes: the Rahat team working directly on the
-- database, migrations, the seed, and the cascades that delete staff rows when
-- a school or an auth account is deleted. The same exemption, for the same
-- reasons, guards guardians.user_id (20260805150000:48-67). Every request that
-- arrives through the API as a signed-in person carries a uid and is checked.
-- It also means the Rahat team can still remove a school's last admin
-- directly, which is deliberate: they create the first one (step 9).
--
-- TWO ADMINS REMOVING EACH OTHER AT ONCE. Each would see the other still
-- present and both would succeed, leaving none. The guard therefore locks the
-- school's row before counting, so the second removal waits for the first and
-- then counts again. The lock is FOR NO KEY UPDATE: it serialises removals
-- without blocking the foreign-key checks every other insert for the school
-- takes on that row.
--
-- NAMING. The guard's name sorts after staff_role_vocab_check, so an invented
-- role is still refused as "not in the global role vocabulary" before any
-- permission check runs (BEFORE triggers fire in name order). Names such as
-- staff_admin_write and consents_admin_* predate the admin account and mean
-- "the privileged roles"; they are left alone.
--
-- On hosted there is no admin yet (step 9 creates the first), so after this
-- migration no signed-in person can change an account kind until then. That is
-- expected: the Rahat team adds staff by hand, as today.

-- ─── §1 the account kind ─────────────────────────────────────────────────────

insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'role', 'admin', 'Admin', 0);

-- ─── §2 the two helpers ──────────────────────────────────────────────────────

create or replace function public.is_admin(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s and st.role = 'admin'
  );
$$;

comment on function public.is_admin(uuid) is
  'True when the signed-in person is an admin of school s: the school''s control centre in Rahat (docs/school-architecture.md, part 10).';

-- An employee of the school with one of Rahat's five account kinds. Stricter
-- than is_member(): a staff row carrying any other role string (such as the
-- deleted 'parent' role the RLS suite keeps as a canary) is not staff.
create or replace function public.is_school_staff(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor')
  );
$$;

comment on function public.is_school_staff(uuid) is
  'True when the signed-in person works at school s with one of Rahat''s account kinds. Later steps let every member of staff read the school''s set-up through this.';

revoke execute on function public.is_admin(uuid) from public, anon;
revoke execute on function public.is_school_staff(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;
grant execute on function public.is_school_staff(uuid) to authenticated;

-- ─── §3 the admin passes every role list ─────────────────────────────────────
-- create or replace, never drop: 25 policies and 3 trigger functions depend on
-- has_role, and a drop would take the policies with it. Same name, same
-- arguments, same return type.

create or replace function public.has_role(s uuid, roles text[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and (st.role = any(roles) or st.role = 'admin')
  );
$$;

comment on function public.has_role(uuid, text[]) is
  'True when the signed-in person holds one of the given roles at school s. An admin passes every list (step 2); health is the one exception, handled in student_health_rw.';

revoke execute on function public.has_role(uuid, text[]) from public, anon;
grant execute on function public.has_role(uuid, text[]) to authenticated;

-- ─── §4 health stays with the principal and the counsellor ───────────────────
-- One role per person per school (unique (school_id, user_id)), so "passes the
-- list and is not an admin" is exactly "is a principal or a counsellor". The
-- drop and the create sit together so there is never a moment without a policy.

drop policy student_health_rw on public.student_health;
create policy student_health_rw on public.student_health for all
  using (
    public.has_role(school_id, array['counselor', 'principal'])
    and not public.is_admin(school_id)
  )
  with check (
    public.has_role(school_id, array['counselor', 'principal'])
    and not public.is_admin(school_id)
  );

-- ─── §5 account kinds are the admin's to give ────────────────────────────────
-- staff_admin_write (FOR ALL) becomes one policy per command, so each can say
-- exactly who it admits. The trigger below is the real gate; the policies keep
-- rows outside the caller's school out of reach, as before.

drop policy staff_admin_write on public.staff;

create policy staff_insert_admin on public.staff for insert
  with check (public.is_admin(school_id));

-- Principal and office still edit names, emails and their own onboarding stamp;
-- the trigger stops them changing an account kind or touching an admin's row.
-- has_role() admits the admin too.
create policy staff_update_privileged on public.staff for update
  using (public.has_role(school_id, array['principal', 'office']))
  with check (public.has_role(school_id, array['principal', 'office']));

create policy staff_delete_admin on public.staff for delete
  using (public.is_admin(school_id));

create or replace function public.staff_role_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removes_admin boolean := false;
begin
  -- The exemption above: no signed-in caller, no account kind to check.
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_admin(new.school_id) then
      raise exception 'only an admin may add staff (school %)', new.school_id
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not public.is_admin(old.school_id) then
      raise exception 'only an admin may remove staff (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null;
  else
    -- UPDATE. Compared by value, so writing a column with its own value, or an
    -- edit that leaves all three alone (a name, an email, onboarded_at), is
    -- not a change of account kind.
    if (old.role = 'admin'
        or new.role is distinct from old.role
        or new.user_id is distinct from old.user_id
        or new.school_id is distinct from old.school_id)
       and not (public.is_admin(old.school_id) and public.is_admin(new.school_id))
    then
      raise exception 'only an admin may change an account kind or an admin''s account (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null
      and (new.role is distinct from 'admin'
           or new.user_id is null
           or new.school_id is distinct from old.school_id);
  end if;

  if v_removes_admin then
    -- Serialise removals within one school: see the header.
    perform 1 from public.schools where id = old.school_id for no key update;
    if not exists (
      select 1 from public.staff st
      where st.school_id = old.school_id and st.role = 'admin'
        and st.user_id is not null and st.id <> old.id
    ) then
      raise exception 'a school''s last admin cannot be removed (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

comment on function public.staff_role_write_guard() is
  'Only an admin gives, changes or removes an account kind, touches an admin''s row, or adds or removes staff; a school''s last admin cannot be removed. No-JWT connections (the Rahat team, the seed, cascades) are exempt. Step 2 of the school rebuild.';

revoke execute on function public.staff_role_write_guard() from public, anon, authenticated;

create trigger staff_role_write_guard
  before insert or update or delete on public.staff
  for each row execute function public.staff_role_write_guard();
