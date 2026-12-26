-- Reverse of 20261225040000_rahat_asks_families_before_official_forms.sql:
-- drops Rahat's own asking, the office's Board registration read and which
-- form each ask was for. What Rahat had asked stays as an ask of the school's
-- with its reason, so a family still finds it and its confirmation still
-- answers it. family_confirm_state() goes back to its form of 20261222185000.

set lock_timeout = '10s';

drop function public.board_registration(uuid);
drop function public.ask_families_before_forms();
drop function public.ask_families_before_forms_at(timestamptz);
drop function public.family_forms_due(date);
drop function public.board_form_window(uuid, integer);
create or replace function public.family_confirm_state(p_student uuid)
returns table (
  needed_since timestamptz,
  reason text,
  confirmed_at timestamptz,
  confirmed_by_name text,
  confirmed_by_relation text
)
language sql stable security definer set search_path = '' as $$
  with ask as (
    select k.asked_at, k.reason
    from public.family_confirm_asks k
    where k.student_id = p_student
    order by k.asked_at desc
    limit 1
  ),
  since as (
    select greatest(public.family_session_since(s.school_id), (select ask.asked_at from ask)) as at
    from public.students s
    where s.id = p_student
  ),
  done as (
    select c.confirmed_at, c.confirmed_by_name, c.confirmed_by_relation
    from since
    join public.family_confirmations c on c.student_id = p_student and c.confirmed_at >= since.at
    left join ask on true
    where (ask.asked_at is null or c.asks_seen_until >= ask.asked_at)
      and public.family_word_counts(p_student, c.confirmed_by_user)
    order by c.confirmed_at desc
    limit 1
  )
  select nullif(since.at, '-infinity'::timestamptz),
         -- A new session after the ask starts a fresh round, with no reason.
         (select ask.reason from ask where ask.asked_at = since.at),
         done.confirmed_at, done.confirmed_by_name, done.confirmed_by_relation
  from since
  left join done on true;
$$;
comment on function public.family_confirm_state(uuid) is
  'One child''s confirmation: from when it is due, the school''s reason when an ask made it due, and the family''s confirmation since, if any. Asks nothing of the caller, so for this migration''s functions only; 20261222185000.';
alter table public.family_confirm_asks drop column form;
