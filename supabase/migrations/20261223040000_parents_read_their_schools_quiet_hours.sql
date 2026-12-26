-- A parent's "will most likely see this tomorrow" line follows the school's
-- own quiet hours (#707; should-have item a48).
--
-- WHY THIS EXISTS. When a parent writes to the school late at night, Rahat
-- tells them when the teacher will most likely see it: "It's after 9 pm, so
-- Ritu Sharma will most likely see this after 6 am tomorrow. It's sent."
-- (lib/requests/quiet.ts). The hours should be the school's own, the
-- setting quiet_hours that the admin chooses under School set-up › Settings.
-- But school_settings is read only by staff (school_settings_staff_read,
-- 20260922180000), so a parent's read finds no rows and the line always uses
-- Rahat's default, 9 pm to 6 am. A school that chose 8 pm to 7 am would tell
-- its parents the wrong hours.
--
-- WHAT IT DOES. One new function, family_quiet_hours(school): the school's
-- stored quiet_hours value, and nothing else, for a parent with a confirmed
-- child there whose family window is open (is_guardian_of()). Anyone else,
-- and a school that never changed its hours, gets no value, and the line
-- keeps Rahat's default. school_settings itself stays the staff's: a parent
-- reads no other setting.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new function no deployed code
-- calls; nothing existing changes.

set lock_timeout = '10s';

create or replace function public.family_quiet_hours(p_school_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select ss.value
    from public.school_settings ss
   where ss.school_id = p_school_id
     and ss.key = 'quiet_hours'
     and exists (
       select 1
         from public.student_guardians sg
         join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where sg.school_id = p_school_id
          and g.user_id = (select auth.uid())
          and public.is_guardian_of(sg.school_id, sg.student_id)
     );
$$;
revoke execute on function public.family_quiet_hours(uuid) from public, anon;
grant execute on function public.family_quiet_hours(uuid) to authenticated;
comment on function public.family_quiet_hours(uuid) is
  'A school''s quiet hours as stored (the setting quiet_hours, {"from": "21:00", "to": "06:00"}), for a parent with a confirmed child there (is_guardian_of()), so the line a parent sees after writing late names the school''s own hours (#707). No value for anyone else, or when the school keeps Rahat''s default; no other setting is readable this way.';

reset lock_timeout;
