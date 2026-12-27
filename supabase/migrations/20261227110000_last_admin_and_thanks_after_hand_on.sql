-- Two gaps the admin account's hand-over (20261223150000, #1571) left, closed
-- before Hand on is switched on (HAND_ON_OPEN in lib/staff-page/hand-on.ts).
--
-- §1 #1968. A school could be left with no admin. Anita (admin) may be given
-- a last day only while another admin account with a sign-in has none, but
-- the older rule beside it, "a school's last admin cannot be removed",
-- counted any other admin account with a sign-in, also one with a last day.
-- So with Anita given 31 December, Kavita, the second admin, could then be
-- made a teacher, lose her sign-in or be removed, and from 1 January nobody
-- at the school was an admin. That rule now counts only an admin account
-- with no last day, as the one above it does. staff_role_write_guard() is
-- 20261223150000's, word for word, with that one condition added.
--
-- §2 #1985. After the hand-over, the feedback Anita sent the Rahat team from
-- the account is hers alone (the policy feedback_to_rahat_own asks
-- in_my_time()), but the thank-you on an update found its senders by sign-in
-- only, and the sign-in stays with the account. So Kavita would read "Thank
-- you: your feedback asked for this" for what Anita asked, the team would
-- count her among the people thanked, and an update could be linked to a
-- group nobody at the school should be thanked for. On the staff side a
-- piece now counts only when it was sent at or after the account's
-- staff.held_since, or the account was never handed on, as in_my_time()
-- decides. rahat_update_thanks_whom() is 20261224140000's, word for word,
-- with that one condition added; team_thank_for_update(),
-- team_update_feedback() and my_rahat_update_thanks() ask it and follow.
--
-- Nothing is dropped or renamed, so the app on main runs on it unchanged.

set lock_timeout = '10s';

-- ─── §1 a school keeps an admin with no last day (#1968) ──────────────────

-- 20261223150000's, with one addition: the school's last admin is the last
-- admin account with a sign-in and no last day.
create or replace function public.staff_role_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removes_admin boolean := false;
begin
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
    -- Inside hand_on_admin_account(), for the row it hands on: the name, the
    -- address and the phone, the hand-over's own time, and a last day the
    -- person before was given, cleared (the account stays, with the next
    -- holder; staff_left_on_saved_on_keep() clears the day it was saved
    -- with it), nothing else. Any
    -- caller can set the setting, so the path is only for what that function
    -- may do itself: an admin account in use, by the principal in force or
    -- another admin, never its holder.
    if coalesce(current_setting('rahat.handing_on_admin', true), '') = old.id::text then
      if old.role <> 'admin' or old.user_id is null
         or old.user_id = (select auth.uid())
         or not (public.is_admin(old.school_id) or exists (
               select 1 from public.staff st
                where st.school_id = old.school_id and st.user_id = (select auth.uid()) and st.role = 'principal'
                  and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)))
         or new.held_since is distinct from now()
         or (new.left_on is distinct from old.left_on and new.left_on is not null)
         or (to_jsonb(new) - array['full_name', 'email', 'phone', 'held_since', 'left_on', 'left_on_saved_on', 'updated_at'])
            is distinct from (to_jsonb(old) - array['full_name', 'email', 'phone', 'held_since', 'left_on', 'left_on_saved_on', 'updated_at']) then
        raise exception 'handing on an admin account changes only its name, address and phone, and clears its last day (staff %)', old.id
          using errcode = 'insufficient_privilege', hint = 'staff_held_since';
      end if;
      return new;
    end if;
    if new.held_since is distinct from old.held_since then
      raise exception 'when an admin account was handed on changes only by handing it on (staff %)', old.id
        using errcode = 'insufficient_privilege', hint = 'staff_held_since';
    end if;
    if (new.role is distinct from old.role
        or new.kind_id is distinct from old.kind_id
        or new.designation_id is distinct from old.designation_id
        or new.joined_on is distinct from old.joined_on
        or new.left_on is distinct from old.left_on
        or new.user_id is distinct from old.user_id
        or new.school_id is distinct from old.school_id
        or (old.role = 'admin' and old.user_id is distinct from (select auth.uid())))
       and not (public.is_admin(old.school_id) and public.is_admin(new.school_id))
    then
      raise exception 'only an admin may change an account kind or an admin''s account (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    -- On their own row a person may set their email only to the address they
    -- sign in with, which changes after a code sent to the new address.
    if old.user_id = (select auth.uid())
       and new.email is distinct from old.email
       and not public.is_admin(old.school_id)
       and new.email is distinct from (select u.email from auth.users u where u.id = (select auth.uid()))
    then
      raise exception 'your email here follows the address you sign in with (staff %)', old.id
        using errcode = 'check_violation', hint = 'staff_email_not_sign_in';
    end if;
    -- The admin account stays (F-039): a last day on it, while no other admin
    -- account with a sign-in has none, could lock the school out (two
    -- accounts given last days one after the other would). Its holder
    -- leaves by handing it on instead.
    if old.role = 'admin' and old.user_id is not null and new.role = 'admin' and new.user_id is not null
       and new.left_on is not null and new.left_on is distinct from old.left_on
    then
      perform 1 from public.schools where id = old.school_id for no key update;
      if not exists (
        select 1 from public.staff st
         where st.school_id = old.school_id and st.role = 'admin' and st.user_id is not null
           and st.id <> old.id and st.left_on is null
      ) then
        raise exception 'the admin account stays: hand it on to the next person instead of giving it a last day (staff %)', old.id
          using errcode = 'check_violation', hint = 'admin_account_stays';
      end if;
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null
      and (new.role is distinct from 'admin'
           or new.user_id is null
           or new.school_id is distinct from old.school_id);
  end if;

  if v_removes_admin then
    perform 1 from public.schools where id = old.school_id for no key update;
    if not exists (
      select 1 from public.staff st
      where st.school_id = old.school_id and st.role = 'admin'
        and st.user_id is not null and st.id <> old.id
        and st.left_on is null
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
  'Only an admin gives, changes or removes an account kind, a designation or the joined/left dates, touches another admin''s row, or adds or removes staff; a person may change their own name and phone, and their email only to the address they sign in with; a school''s last admin with no last day cannot be removed, and its last admin account is never given a last day (F-039, #1968); a hand-over (hand_on_admin_account()) changes only the name, address and phone of the account it hands on, and only it sets held_since. No-JWT connections (the Rahat team, the seed, cascades) are exempt. Steps 2 and 4a, own details (#225), 20261223150000 and 20261227110000.';

-- ─── §2 a thank-you is for the account's present holder only (#1985) ──────

-- 20261224140000's, with one addition on the staff side: on an account that
-- was handed on, only a piece its present holder sent.
create or replace function public.rahat_update_thanks_whom(p_update uuid, p_group uuid)
returns table (person uuid, side text)
language sql stable security definer set search_path = '' as $$
  select distinct f.written_by, f.side
    from public.rahat_updates u
    join public.feedback_group_pieces gp on gp.group_id = p_group
    join public.feedback_to_rahat f on f.id = gp.piece_id and f.school_id = u.school_id and f.sent_at <= u.released_at
   where u.id = p_update
     and case f.side
       when 'staff' then
         u.for_whom in ('everyone', 'staff')
         and exists (
           select 1
             from public.staff st
            where st.user_id = f.written_by
              and st.school_id = u.school_id
              and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
              and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
              -- On an account that was handed on, only what its present
              -- holder sent (the rule of feedback_to_rahat_own, #1985).
              and (st.held_since is null or f.sent_at >= st.held_since)
         )
       else
         u.for_whom in ('everyone', 'families')
         and exists (
           select 1
             from public.student_guardians sg
             join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
             join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id
            where g.user_id = f.written_by
              and sg.school_id = u.school_id
              and sg.confirmed_at is not null
              and sg.confirmed_by = g.user_id
              and not (sg.denied_at is not null and sg.denied_by = g.user_id)
              and stu.archived_at is null
              and public.child_still_at_school(sg.school_id, sg.student_id)
         )
     end;
$$;
revoke execute on function public.rahat_update_thanks_whom(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.rahat_update_thanks_whom(uuid, uuid) is
  'Whom one update in Rahat thanks for one group of feedback: each person at the update''s school who sent a piece in it before the release and still reads the update on the side they sent it from; on an admin account that was handed on, only a piece its present holder sent (staff.held_since, #1985). For team_thank_for_update(), team_update_feedback() and my_rahat_update_thanks() alone; nobody else may run it, because it names senders.';
