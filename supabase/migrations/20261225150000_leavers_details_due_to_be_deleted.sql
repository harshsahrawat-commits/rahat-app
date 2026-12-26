-- The list of leavers whose details are due to be deleted, each school's own
-- time for it, and the admin's Confirm and Keep (Harsh, 22 December 2026,
-- option A, and 26 December 2026: "make the date certain with a confirmation a
-- week before").
--
-- WHY THIS EXISTS. Aarav Mehta (student, 3-A) leaves Sunrise School on 31
-- March 2027. Today Rahat keeps everything about him for good: his allergies,
-- what his teachers noted, every message with his father, each day he was
-- absent. Harsh decided that his report cards and marks, the transfer
-- certificate and other issued documents, and the fee receipts stay, and that
-- the rest (health details, staff notes, messages with the family and daily
-- attendance) goes after a time each school sets when it joins. Of what his
-- family sent to be admitted, the form with his birth certificate and his
-- previous school's leaving certificate stays, and the photo, the address
-- proof, the old report cards and the other proofs go (26 December 2026,
-- question 3).
--
-- On 24 March 2028 Mrs Kapoor (admin) sees Aarav on the list: his details are
-- kept through 31 March, with how many of each kind go then. She confirms him,
-- or keeps him with a reason ("Court case"). If she does neither, they go all
-- the same in the night after 31 March: her Confirm says that she has looked,
-- and only a Keep holds him. Because no answer now lets a record go, the list
-- shows her what tells a right last day from a wrong one: who typed it and when,
-- the reason, and the day of his transfer certificate. (A last day before a day
-- of his attendance is already refused when it is typed: enrollments_guard().)
--
-- THIS MIGRATION DELETES NOTHING. The deletion is a migration of its own,
-- after Harsh has settled what else goes; until it is live no screen offers
-- Confirm, so nobody confirms something that does not happen.
--
-- WHAT IT DOES.
--   §1 The setting leaver_details_months (school_settings): a whole number of
--      months from 12 to 120; a school with no row has 12. Never less than
--      12: from 13 May 2027 rule 8(3) of the Digital Personal Data Protection
--      Rules, 2025 has every school keep personal data for at least a year.
--      school_setting_is_valid() is widened with it, and the admin saves it as
--      every other setting. leaver_details_months() reads it, and
--      child_details_kept_months() tells a child's parents and his school's
--      staff, for the parents' consent page.
--   §2 leaver_details_decisions: what the admin decided for a child, 'delete'
--      or 'keep' (with the reason and the day Rahat asks again), who decided
--      and when, and how it ended. One stands at a time; the others stay as a
--      record. Read by the admin; written only through §4.
--      leaver_details_asked, one row for each child the admin has been asked
--      about, with the day Rahat's clock first found him on the list and the
--      last day and due day he had then. A child's details are kept for seven
--      whole days after it, and the week starts again when either day changes.
--   §3 child_details_due_on(): the day a child's details are due. The later of
--      two: his last day and the school's months; and twelve months after the
--      last thing written about him (child_details_last_written(): a message, a
--      staff note, his father's reply to a notice, a correction of his
--      allergies, a day of attendance), so that nothing written after he left
--      goes inside its own year, and a last day typed a year too early takes
--      nothing with it. A press that writes nothing, such as opening an old
--      document, does not move the day. Null while he is at the school, so a
--      child who comes back is on no list. His family's reading days need no
--      line here: a school chooses at most 365, and no school keeps details
--      for less than 12 months.
--      leaver_details_on(): a school's list on a day: every child due within
--      seven days or already due, whether he is waiting, confirmed or kept, and
--      the day through which his details are kept (goes_after): the due day, or
--      seven days after the admin was first asked when that is later; none for
--      a child who is kept.
--      A Confirm counts only for the last day and the due day the admin saw:
--      when the office corrects his last day, or the school keeps details
--      longer, he is asked about again. A Keep stands until the admin takes it
--      back; after 90 days Rahat asks whether it is still needed, and no answer
--      never ends it.
--      leaver_details_last_day(): what tells the admin whether his last day is
--      right. leaver_details_counts(): how many of each kind Rahat holds about
--      him, never the words.
--   §4 confirm_leaver_details(), keep_leaver_details() and
--      take_back_leaver_details() (a Keep only): the admin's alone. One press
--      confirms every child ticked or none. It carries the last day and the due
--      day her page showed for each, and is refused when a child is no longer
--      on the list, his days have changed since, or he is kept.
--   §5 Reads for the screens: leaver_details_due() (the admin's list) and
--      leaver_details_waiting() (how many wait for her, through which day the
--      first is kept, and how many kept children Rahat asks about again). And
--      note_leaver_details_asked(), which Rahat's clock will call each hour
--      once the list is on the screens; nothing calls it yet.
--   §6 Four indexes, so that a child's working documents, his doubts, his
--      family's own invitations and the form he was admitted on are found by the
--      child and not by reading the whole school's.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It widens a check, and adds two tables,
-- four indexes and functions that the deployed app never reads. Nothing a screen
-- uses today changes.
--
-- Its reverse, supabase/reverse/20261225150000_leavers_details_due_to_be_deleted.sql,
-- deletes the setting's rows and every decision, puts
-- school_setting_is_valid() back as 20261222210000 left it, and drops the
-- rest.

set lock_timeout = '10s';

-- ─── §1 the school's time ────────────────────────────────────────────────────
create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'leaver_details_months' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 12 and 120 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, and by 20261225150000 with leaver_details_months.';

create function public.leaver_details_months(s uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
      where ss.school_id = s and ss.key = 'leaver_details_months'),
    12);
$$;
revoke execute on function public.leaver_details_months(uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_details_months(uuid) is
  'How many months a school keeps the details of a child who has left (his health details, staff notes, messages with his family and daily attendance): its leaver_details_months setting, or 12 when it chose none (Harsh, 22 December 2026). For the functions of 20261225150000 only.';

-- For the parents' consent page. It does not ask is_guardian_of(): a parent
-- reads the page before agreeing, and one who does not agree is closed out of
-- the family's other pages, never out of this answer.
create function public.child_details_kept_months(p_student uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select public.leaver_details_months(s.school_id)
  from public.students s
  where s.id = p_student
    and (
      public.my_staff_id(s.school_id) is not null
      or exists (
        select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where sg.student_id = s.id and sg.school_id = s.school_id
          and g.user_id = (select auth.uid())
          and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      )
    );
$$;
revoke execute on function public.child_details_kept_months(uuid) from public, anon, service_role;
grant execute on function public.child_details_kept_months(uuid) to authenticated;
comment on function public.child_details_kept_months(uuid) is
  'How many months a child''s school keeps his details after he leaves (12 unless it chose another number), for the parents'' consent page: to a parent whose sign-in is on his record and has not answered that he is not theirs, and to his school''s staff; null for anyone else; 20261225150000.';

-- ─── §2 what the admin decided ───────────────────────────────────────────────
create table public.leaver_details_decisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- 'delete' is Confirm, 'keep' is Keep.
  decision text not null check (decision in ('delete', 'keep')),
  -- The child's last day and due day as the admin saw them.
  last_day date not null,
  due_on date not null,
  -- Keep only: why, and the day Rahat asks again.
  reason text check (char_length(reason) between 1 and 200),
  ask_again_on date,
  decided_by_staff_id uuid references public.staff(id) on delete set null,
  decided_by_name text not null,
  decided_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  ended_because text check (ended_because in ('taken_back', 'decided_again')),
  ended_by_staff_id uuid references public.staff(id) on delete set null,
  ended_by_name text,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  check ((decision = 'keep') = (reason is not null)),
  check ((decision = 'keep') = (ask_again_on is not null)),
  check ((ended_at is null) = (ended_because is null)),
  check ((ended_at is null) = (ended_by_name is null))
);
comment on table public.leaver_details_decisions is
  'What a school''s admin decided about the details of a child who has left: Confirm (delete) or Keep, with the reason and the day Rahat asks again, who decided and when, and how it ended (Harsh, 22 December 2026). A Confirm does not move the day his details go, and a Keep holds them until it is taken back (26 December 2026). One stands for a child at a time; the ended ones stay as a record. Written only through confirm_leaver_details(), keep_leaver_details() and take_back_leaver_details(); 20261225150000.';
create unique index leaver_details_decisions_one_stands
  on public.leaver_details_decisions (student_id) where ended_at is null;
create index leaver_details_decisions_student_idx on public.leaver_details_decisions (student_id, school_id);
create index leaver_details_decisions_school_idx on public.leaver_details_decisions (school_id);
create index leaver_details_decisions_decided_by_idx on public.leaver_details_decisions (decided_by_staff_id);
create index leaver_details_decisions_ended_by_idx on public.leaver_details_decisions (ended_by_staff_id);

alter table public.leaver_details_decisions enable row level security;
grant select on public.leaver_details_decisions to authenticated;
-- No insert, update or delete for anyone signed in: §4 is the only way in.
create policy leaver_details_decisions_read on public.leaver_details_decisions
  for select to authenticated
  using (school_id in (select public.schools_i_admin()));

-- One row for each child the admin has been asked about, from the day the clock
-- first found him on the list with these days. Nothing goes until seven days
-- after it, so she always has a whole week: also for a child who was already past
-- his day when Rahat first asked (the school shortened its time, his last day was
-- entered late, a Keep was taken back, the clock had stopped).
create table public.leaver_details_asked (
  student_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- As the list showed them that day; another last day or due day is asked afresh.
  last_day date not null,
  due_on date not null,
  asked_on date not null,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
comment on table public.leaver_details_asked is
  'Since which day the admin has been asked about each child who has left and is not kept, with the last day and the due day he had then: his details stay for seven whole days after it. Rahat''s clock keeps it (note_leaver_details_asked()), starts it again when either day changes, and takes a row away once he is kept or off the list; 20261225150000.';
create index leaver_details_asked_student_idx on public.leaver_details_asked (student_id, school_id);
create index leaver_details_asked_school_idx on public.leaver_details_asked (school_id);
alter table public.leaver_details_asked enable row level security;
-- No grant and no policy: only the functions below read it.

-- ─── §3 when a child is due, and what is held ────────────────────────────────

-- The last moment anyone wrote something about him that goes with him. A row
-- counts from the day it was written, and a later day of its own counts only
-- when someone wrote or answered something on that day: a remark changed, a
-- question declined with words, his father's Done on a notice. A press that
-- writes nothing (opening, passing on, sharing, marking done, taking back,
-- closing) does not, nor does anything Rahat does by itself, or his health
-- details would stay a year longer each time a teacher opened an old document.
-- So no line here reads an updated_at that moves with such a press. Each table
-- is found by the child, so a school's other rows are never read. A new table
-- whose line in docs/leavers-details.md says it goes, in full or in part, is
-- added here, and so is one that hangs from such a table, or npm test fails
-- (lib/leaving/stays-or-goes.test.ts). plpgsql, as the two that follow it are,
-- because the list asks it once for each leaver and only plpgsql keeps the
-- plan: 400 leavers in half a second, against 18 seconds.
create function public.child_details_last_written(s uuid, stu uuid) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select max(written.at)
    from (
      -- Messages with his family, and between staff about him; the words of
      -- one declined are kept on the request itself.
      select max(greatest(r.sent_at, said.at, case when r.decline_words is not null then r.closed_at end)) as at
      from (
        select q.id from public.requests q where q.asker_student_id = stu and q.school_id = s
        union
        select q.id from public.requests q where q.about_student_id = stu and q.school_id = s
        union
        select rr.request_id from public.request_recipients rr where rr.student_id = stu and rr.school_id = s
      ) his
      join public.requests r on r.id = his.id
      left join lateral (
        select max(m.sent_at) as at from public.request_messages m where m.request_id = r.id and m.side <> 'rahat'
      ) said on true
      union all
      select max(greatest(n.sent_at, nr.done_at, nr.replied_at))
      from public.notice_recipients nr join public.notices n on n.id = nr.notice_id
      where nr.student_id = stu and nr.school_id = s
      union all
      select max(f.given_at) from public.notice_files f where f.student_id = stu and f.school_id = s
      union all
      select max(c.answered_at) from public.meeting_cant_come c where c.student_id = stu and c.school_id = s
      union all
      -- A meeting that invites his family by name, as its organiser last wrote it.
      select max(greatest(i.created_at, m.changed_at))
      from public.meeting_invites i join public.meetings m on m.id = i.meeting_id
      where i.audience = 'child' and i.targets = array[stu] and i.school_id = s
      union all
      -- Notes about him, and what his family was told of them.
      select max(n.noted_at) from public.record_notes n where n.student_id = stu and n.school_id = s
      union all
      select max(t.sent_at) from public.note_tellings t where t.student_id = stu and t.school_id = s
      union all
      select max(t.sent_at) from public.pattern_tellings t where t.student_id = stu and t.school_id = s
      union all
      select max(greatest(r.written_at, r.changed_at)) from public.remarks r where r.student_id = stu and r.school_id = s
      union all
      select max(p.noted_at) from public.personal_memory p where p.student_id = stu and p.school_id = s
      union all
      select max(r.created_at) from public.rahat_reminders r where r.student_id = stu and r.school_id = s
      union all
      -- His health details.
      select max(h.updated_at) from public.student_health h where h.student_id = stu and h.school_id = s
      union all
      select max(h.noted_at) from public.student_health_notes h where h.student_id = stu and h.school_id = s
      union all
      select max(c.updated_at) from public.student_emergency_contacts c where c.student_id = stu and c.school_id = s
      union all
      -- His daily attendance, leaves and early collections.
      select max(greatest(a.marked_at, a.updated_at)) from public.attendance a where a.student_id = stu and a.school_id = s
      union all
      select max(w.sent_at) from public.attendance_warnings w where w.student_id = stu and w.school_id = s
      union all
      select max(greatest(l.told_at, l.shortened_at, l.reason_given_at)) from public.student_leaves l where l.student_id = stu and l.school_id = s
      union all
      select max(e.added_at) from public.early_collection_people e where e.student_id = stu and e.school_id = s
      union all
      select max(e.collected_at) from public.early_collections e where e.student_id = stu and e.school_id = s
      union all
      -- What his family and the office said about his details and his leaving.
      select max(l.told_at) from public.child_leaving_notices l where l.student_id = stu and l.school_id = s
      union all
      select max(c.changed_at) from public.family_detail_changes c where c.student_id = stu and c.school_id = s
      union all
      select max(c.asked_at) from public.family_detail_checks c where c.student_id = stu and c.school_id = s
      union all
      select max(c.confirmed_at) from public.family_confirmations c where c.student_id = stu and c.school_id = s
      union all
      select max(c.asked_at) from public.family_confirm_asks c where c.student_id = stu and c.school_id = s
      union all
      select max(c.created_at) from public.student_claims c where c.student_id = stu and c.school_id = s
      union all
      select max(c.created_at) from public.identity_claims c where c.student_id = stu and c.school_id = s
      union all
      select max(v.created_at) from public.verification_tasks v where v.student_id = stu and v.school_id = s
      union all
      -- Working documents filed under him: the day each was made, its words
      -- were last saved, and anyone last commented on it.
      select max(greatest(w.created_at, saved.at, said.at))
      from public.workspace_documents w
      left join lateral (select max(v.saved_at) as at from public.document_versions v where v.document_id = w.id) saved on true
      left join lateral (select max(c.created_at) as at from public.document_comments c where c.document_id = w.id) said on true
      where w.student_id = stu and w.school_id = s
      union all
      -- On the form he was admitted on, which itself stays: what the office
      -- wrote (a test result, why it doubted a proof, a staff note, a line in
      -- someone's own diary), and what his family asked and was answered.
      select max(greatest(step.at, claim.at, asked.at, note.at, line.at))
      from public.admission_applications a
      left join lateral (
        select max(x.created_at) as at from public.admission_application_steps x
        where x.application_id = a.id and x.note is not null
      ) step on true
      left join lateral (
        select max(x.decided_at) as at from public.admission_application_claims x
        where x.application_id = a.id and x.note is not null and not x.by_rahat
      ) claim on true
      left join lateral (
        select max(greatest(x.asked_at, x.answered_at)) as at from public.admission_questions x where x.application_id = a.id
      ) asked on true
      left join lateral (
        select max(x.noted_at) as at from public.record_notes x where x.application_id = a.id and x.school_id = s
      ) note on true
      left join lateral (
        select max(x.noted_at) as at from public.personal_memory x where x.application_id = a.id and x.school_id = s
      ) line on true
      where a.student_id = stu and a.school_id = s
      union all
      select max(l.created_at) from public.document_links l where l.school_id = s and l.entity_type = 'student' and l.entity_id = stu
    ) written
  );
end;
$$;
revoke execute on function public.child_details_last_written(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.child_details_last_written(uuid, uuid) is
  'The last moment anyone wrote something about a child that is deleted with his details: a message, a notice''s reply, a staff note, a health detail, a day of attendance, a leave, a detail his family changed, the words of a working document filed under him, a note or a question on the form he was admitted on. A press that writes nothing (opening a document, marking a reminder done, sharing, closing) does not count. For child_details_due_on(), so nothing goes inside a year of being written; 20261225150000.';

-- Kept through this day, and for a week after the admin was asked (§3, goes_after).
create function public.child_details_due_on(s uuid, stu uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select case when left_school.last_day is not null then greatest(
      (left_school.last_day + make_interval(months => public.leaver_details_months(s)))::date,
      -- A year after the last thing anyone wrote about him.
      (public.child_details_last_written(s, stu) at time zone 'Asia/Kolkata' + interval '12 months')::date
    ) end
    from (select public.child_recorded_last_day(s, stu) as last_day) left_school
  );
end;
$$;
revoke execute on function public.child_details_due_on(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.child_details_due_on(uuid, uuid) is
  'The day the details of a child who has left are due to be deleted, in India: the later of his last day and the school''s months (leaver_details_months()), and twelve months after the last thing written about him (child_details_last_written()); null while he is at the school (Harsh, 22 December 2026). They are kept through that day. For the functions of 20261225150000 only.';

-- p_students: only these children, for §4; every child when null.
create function public.leaver_details_on(p_school uuid, p_day date, p_students uuid[] default null)
returns table (
  student_id uuid,
  student_name text,
  admission_no text,
  section text,
  last_day date,
  due_on date,
  -- The day through which his details are kept: the due day, or seven days after
  -- the admin was first asked about these days of his when that is later. Null
  -- while he is kept.
  goes_after date,
  -- 'waiting' for the admin, 'confirmed' or 'kept'.
  status text,
  decided_by_name text,
  decided_at timestamptz,
  keep_reason text,
  ask_again_on date
)
language sql stable security definer set search_path = '' as $$
  with old_enough as (
    -- Whoever cannot be due yet is left out before anything of theirs is read.
    select distinct a.student_id
    from public.student_admissions a
    where a.school_id = p_school and a.entered_in_error_at is null
      and (p_students is null or a.student_id = any (p_students))
      and (a.left_on + make_interval(months => public.leaver_details_months(p_school)))::date - 7 <= p_day
  ), due as materialized (
    -- Worked out once for each child, though every line below reads it.
    select o.student_id,
           public.child_recorded_last_day(p_school, o.student_id) as last_day,
           public.child_details_due_on(p_school, o.student_id) as due_on
    from old_enough o
  )
  select st.id, st.full_name, st.admission_no, place.section,
         due.last_day, due.due_on,
         case when now_is.status <> 'kept' then greatest(due.due_on, coalesce(asked.asked_on, p_day) + 7) end,
         now_is.status,
         case when now_is.status <> 'waiting' then d.decided_by_name end,
         case when now_is.status <> 'waiting' then d.decided_at end,
         d.reason, d.ask_again_on
  from due
  join public.students st on st.id = due.student_id and st.school_id = p_school
  left join public.leaver_details_decisions d on d.student_id = st.id and d.school_id = p_school and d.ended_at is null
  cross join lateral (
    select case
      when d.decision = 'delete' and d.last_day = due.last_day and d.due_on = due.due_on then 'confirmed'
      when d.decision = 'keep' then 'kept'
      else 'waiting'
    end as status
  ) now_is
  left join public.leaver_details_asked asked on asked.student_id = st.id and asked.school_id = p_school
    and asked.last_day = due.last_day and asked.due_on = due.due_on
  left join lateral (
    -- The last Section he was in.
    select public.section_label(l.name, l.short_name, sec.name) as section
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels l on l.id = sec.class_level_id and l.school_id = sec.school_id
    where e.student_id = st.id and e.school_id = p_school
    order by e.valid_to desc nulls first, e.valid_from desc
    limit 1
  ) place on true
  where due.due_on - 7 <= p_day;
$$;
revoke execute on function public.leaver_details_on(uuid, date, uuid[]) from public, anon, authenticated, service_role;
comment on function public.leaver_details_on(uuid, date, uuid[]) is
  'A school''s children who have left and whose details are due to be deleted within seven days of a day, or were due before it, whether each waits for the admin, is confirmed or is kept, and the day through which his details are kept (Harsh, 26 December 2026: a certain date, with a confirmation a week before). A Confirm counts only for the last day and the due day the admin saw; a Keep until it is taken back. For the functions of 20261225150000 only.';

-- No answer lets his details go, so the list shows what tells a right last day
-- from a wrong one. Nobody is asked to do anything more with it.
create function public.leaver_details_last_day(s uuid, stu uuid)
returns table (
  left_reason text,
  -- Who typed the day he has now, and when: the change that gave him it. No name
  -- when it was not a member of staff.
  left_typed_by text,
  left_typed_on date,
  -- The transfer certificate printed for this stay, if any.
  certificate_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
  select a.leaving_reason, typed.by_name, typed.on_day, tc.issued_on
  from public.student_admissions a
  left join lateral (
    select st.full_name as by_name, (e.created_at at time zone 'Asia/Kolkata')::date as on_day
    from public.events e
    left join public.staff st on st.id = e.actor_id and st.school_id = e.school_id
    where e.school_id = s and e.entity_type = 'admission' and e.entity_id = a.id
      and e.action = 'admission.superseded'
      and (e.payload ->> 'left_on')::date is distinct from a.left_on
    order by e.id desc
    limit 1
  ) typed on true
  left join lateral (
    select max(i.issued_on) as issued_on
    from public.issued_documents i
    where i.school_id = s and i.student_id = stu and i.kind = 'certificate'
      and i.pdf_file_id is not null and public.transfer_is_tc_title(i.title) and i.issued_on >= a.admitted_on
  ) tc on true
  where a.school_id = s and a.student_id = stu and a.entered_in_error_at is null
    and a.left_on = public.child_recorded_last_day(s, stu)
  order by a.admitted_on desc
  limit 1;
end;
$$;
revoke execute on function public.leaver_details_last_day(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_details_last_day(uuid, uuid) is
  'What tells the admin whether the last day of a child who has left is right, before his details go without her answer: the reason, who typed the day and when, and the day of the transfer certificate printed for that stay. A last day before a day of his attendance is refused when it is typed (enrollments_guard()). For leaver_details_due() only; 20261225150000.';

create function public.leaver_details_counts(s uuid, stu uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select jsonb_build_object(
      'health',
        coalesce((select num_nonnulls(nullif(btrim(h.blood_group), ''), nullif(btrim(h.conditions), ''), nullif(btrim(h.allergies), ''),
                                      nullif(btrim(h.medicines), ''), nullif(btrim(h.notes), ''))
                  from public.student_health h where h.school_id = s and h.student_id = stu), 0)
        + (select count(*) from public.student_health_notes n where n.school_id = s and n.student_id = stu)
        + (select count(*) from public.student_emergency_contacts c where c.school_id = s and c.student_id = stu),
      -- A note changed by its writer is one note. Those on his form are notes about him too.
      'staff_notes',
        (select count(distinct n.chain_id) from public.record_notes n where n.school_id = s and n.student_id = stu)
        + (select count(distinct n.chain_id)
           from public.admission_applications a join public.record_notes n on n.application_id = a.id and n.school_id = s
           where a.school_id = s and a.student_id = stu),
      'messages',
        (select count(*)
         from (
           select q.id from public.requests q where q.asker_student_id = stu and q.school_id = s
           union
           select rr.request_id from public.request_recipients rr where rr.student_id = stu and rr.school_id = s
         ) his
         join public.request_messages m on m.request_id = his.id and m.side <> 'rahat')
        -- What his family asked about the form, and each answer.
        + (select count(*) + count(q.answered_at)
           from public.admission_applications a join public.admission_questions q on q.application_id = a.id
           where a.school_id = s and a.student_id = stu),
      'attendance_days',
        (select count(distinct a.day) from public.attendance a where a.school_id = s and a.student_id = stu),
      -- Each picture or PDF his family sent with the form, but the two kinds that stay with it.
      'admission_papers',
        (select count(*)
         from public.admission_applications a join public.admission_application_documents d on d.application_id = a.id
         where a.school_id = s and a.student_id = stu and d.kind not in ('birth_certificate', 'transfer_certificate'))
    )
  );
end;
$$;
revoke execute on function public.leaver_details_counts(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_details_counts(uuid, uuid) is
  'How many of each kind Rahat holds about a child who has left, for the admin''s list, never the words: health (the details filled in, the health notes and the emergency contacts), staff_notes, messages (with his family), attendance_days and admission_papers (what his family sent with the form he was admitted on, without the birth certificate and the previous school''s leaving certificate, which stay with it). The deletion''s own migration replaces it with everything that migration removes. For leaver_details_due() only; 20261225150000.';

-- ─── §4 the admin's Confirm, Keep and Take back ──────────────────────────────

-- p_children: [{"student_id": …, "last_day": "2027-03-31", "due_on": "2028-03-31"}],
-- the days as the admin's page showed them when she pressed.
create function public.confirm_leaver_details(p_school uuid, p_children jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_students uuid[];
  v_me uuid;
  v_name text;
  v_row record;
  v_done integer := 0;
begin
  if p_school is null or p_school not in (select public.schools_i_admin()) then
    raise exception 'only the school''s admin confirms that a leaver''s details are deleted'
      using errcode = 'insufficient_privilege';
  end if;

  select array_agg(distinct c.student_id) into v_students
  from jsonb_to_recordset(p_children) as c(student_id uuid) where c.student_id is not null;
  if v_students is null then
    raise exception 'tick at least one child' using errcode = 'invalid_parameter_value', hint = 'none';
  end if;

  -- Two admins pressing at once take turns.
  perform 1 from public.students st
  where st.id = any (v_students) and st.school_id = p_school
  order by st.id for no key update;

  v_me := public.my_staff_id(p_school);
  select coalesce(st.full_name, 'The admin') into v_name from public.staff st where st.id = v_me;

  for v_row in
    select c.student_id, l.last_day, l.due_on, l.status,
           (c.last_day, c.due_on) is not distinct from (l.last_day, l.due_on) as as_shown
    from (
      select distinct x.student_id, x.last_day, x.due_on
      from jsonb_to_recordset(p_children) as x(student_id uuid, last_day date, due_on date)
      where x.student_id is not null
    ) c
    left join public.leaver_details_on(p_school, v_today, v_students) l on l.student_id = c.student_id
    order by l.status nulls first, c.student_id
  loop
    if v_row.status is null then
      raise exception 'one of these children is no longer on the list'
        using errcode = 'check_violation', hint = 'not_due';
    end if;
    if not v_row.as_shown then
      raise exception 'the days of one of these children have changed since the list was opened'
        using errcode = 'check_violation', hint = 'changed';
    end if;
    -- Her page was opened before another admin kept him: a Keep stands until it
    -- is taken back.
    if v_row.status = 'kept' then
      raise exception 'the details of one of these children are kept'
        using errcode = 'check_violation', hint = 'kept';
    end if;
    -- One already confirmed stays as he is.
    continue when v_row.status = 'confirmed';

    update public.leaver_details_decisions d
       set ended_at = clock_timestamp(), ended_because = 'decided_again', ended_by_staff_id = v_me, ended_by_name = v_name
     where d.student_id = v_row.student_id and d.school_id = p_school and d.ended_at is null;
    insert into public.leaver_details_decisions (school_id, student_id, decision, last_day, due_on, decided_by_staff_id, decided_by_name)
    values (p_school, v_row.student_id, 'delete', v_row.last_day, v_row.due_on, v_me, v_name);
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
revoke execute on function public.confirm_leaver_details(uuid, jsonb) from public, anon, service_role;
grant execute on function public.confirm_leaver_details(uuid, jsonb) to authenticated;
comment on function public.confirm_leaver_details(uuid, jsonb) is
  'The school''s admin confirms that she has looked at these children who have left and that their details may go on their day (Harsh, 22 and 26 December 2026; the day does not move, and comes without her too): all of them or none, each on the list now (leaver_details_on()) with the last day and the due day the admin''s page showed, and none of them kept. Returns how many were newly confirmed; one already confirmed stays as it is. It deletes nothing itself; 20261225150000.';

create function public.keep_leaver_details(p_student uuid, p_reason text) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
  v_school uuid;
  v_me uuid;
  v_name text;
  v_listed record;
begin
  select st.school_id into v_school from public.students st
  where st.id = p_student and st.school_id in (select public.schools_i_admin())
  for no key update;
  if v_school is null then
    raise exception 'only the school''s admin keeps a leaver''s details'
      using errcode = 'insufficient_privilege';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'write why the details are kept, at most 200 letters'
      using errcode = 'invalid_parameter_value', hint = 'reason';
  end if;

  select l.last_day, l.due_on into v_listed
  from public.leaver_details_on(v_school, v_today, array[p_student]) l;
  if v_listed.due_on is null then
    raise exception 'this child is no longer on the list' using errcode = 'check_violation', hint = 'not_due';
  end if;

  v_me := public.my_staff_id(v_school);
  select coalesce(st.full_name, 'The admin') into v_name from public.staff st where st.id = v_me;

  update public.leaver_details_decisions d
     set ended_at = clock_timestamp(), ended_because = 'decided_again', ended_by_staff_id = v_me, ended_by_name = v_name
   where d.student_id = p_student and d.school_id = v_school and d.ended_at is null;

  insert into public.leaver_details_decisions (school_id, student_id, decision, last_day, due_on, reason, ask_again_on, decided_by_staff_id, decided_by_name)
  values (v_school, p_student, 'keep', v_listed.last_day, v_listed.due_on, v_reason, v_today + 90, v_me, v_name);
  -- A week starts afresh if this is taken back, also before the clock's next round.
  delete from public.leaver_details_asked a where a.student_id = p_student;
  return v_today + 90;
end;
$$;
revoke execute on function public.keep_leaver_details(uuid, text) from public, anon, service_role;
grant execute on function public.keep_leaver_details(uuid, text) to authenticated;
comment on function public.keep_leaver_details(uuid, text) is
  'The school''s admin keeps the details of a child on the list, with a reason (a court case, a complaint), until she takes it back. Returns the day Rahat asks whether it is still needed, 90 days on; no answer never ends it (Harsh, 26 December 2026: a Keep holds them); 20261225150000.';

create function public.take_back_leaver_details(p_student uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_me uuid;
  v_name text;
begin
  select st.school_id into v_school from public.students st
  where st.id = p_student and st.school_id in (select public.schools_i_admin())
  for no key update;
  if v_school is null then
    raise exception 'only the school''s admin takes back a Keep on a leaver''s details'
      using errcode = 'insufficient_privilege';
  end if;

  v_me := public.my_staff_id(v_school);
  select coalesce(st.full_name, 'The admin') into v_name from public.staff st where st.id = v_me;

  update public.leaver_details_decisions d
     set ended_at = clock_timestamp(), ended_because = 'taken_back', ended_by_staff_id = v_me, ended_by_name = v_name
   where d.student_id = p_student and d.school_id = v_school and d.ended_at is null and d.decision = 'keep';
  if not found then
    raise exception 'this child is not kept' using errcode = 'check_violation', hint = 'nothing';
  end if;
end;
$$;
revoke execute on function public.take_back_leaver_details(uuid) from public, anon, service_role;
grant execute on function public.take_back_leaver_details(uuid) to authenticated;
comment on function public.take_back_leaver_details(uuid) is
  'The school''s admin takes back a Keep, so the child waits on the list again, with a whole week before his details go. A Confirm has nothing to take back: his details go on that day without it too, and a Keep holds them; 20261225150000.';

-- ─── §5 the reads ────────────────────────────────────────────────────────────
create function public.leaver_details_due(p_school uuid)
returns table (
  student_id uuid,
  student_name text,
  admission_no text,
  section text,
  last_day date,
  due_on date,
  goes_after date,
  status text,
  decided_by_name text,
  decided_at timestamptz,
  keep_reason text,
  ask_again_on date,
  left_reason text,
  left_typed_by text,
  left_typed_on date,
  certificate_on date,
  goes jsonb
)
language sql stable security definer set search_path = '' as $$
  select l.student_id, l.student_name, l.admission_no, l.section, l.last_day, l.due_on, l.goes_after, l.status,
         l.decided_by_name, l.decided_at, l.keep_reason, l.ask_again_on,
         f.left_reason, f.left_typed_by, f.left_typed_on, f.certificate_on,
         public.leaver_details_counts(p_school, l.student_id)
  from public.leaver_details_on(p_school, (now() at time zone 'Asia/Kolkata')::date) l
  left join lateral public.leaver_details_last_day(p_school, l.student_id) f on true
  where p_school in (select public.schools_i_admin())
  order by l.due_on, l.student_name;
$$;
revoke execute on function public.leaver_details_due(uuid) from public, anon, service_role;
grant execute on function public.leaver_details_due(uuid) to authenticated;
comment on function public.leaver_details_due(uuid) is
  'The admin''s list of children who have left and whose details are due to be deleted within seven days or already are (leaver_details_on()), with what tells her whether his last day is right (leaver_details_last_day()) and how many of each kind will go (leaver_details_counts()); no row for anyone else; 20261225150000.';

create function public.leaver_details_waiting(p_school uuid)
returns table (children integer, goes_after date, kept_asked_again integer)
language sql stable security definer set search_path = '' as $$
  select t.children, t.goes_after, t.kept_asked_again
  from (
    select (count(*) filter (where l.status = 'waiting'))::integer as children,
           min(l.goes_after) filter (where l.status = 'waiting') as goes_after,
           (count(*) filter (where l.status = 'kept' and l.ask_again_on <= (now() at time zone 'Asia/Kolkata')::date))::integer as kept_asked_again
    from public.leaver_details_on(p_school, (now() at time zone 'Asia/Kolkata')::date) l
    where p_school in (select public.schools_i_admin())
  ) t
  where t.children > 0 or t.kept_asked_again > 0;
$$;
revoke execute on function public.leaver_details_waiting(uuid) from public, anon, service_role;
grant execute on function public.leaver_details_waiting(uuid) to authenticated;
comment on function public.leaver_details_waiting(uuid) is
  'For the admin''s "Waiting for you": how many leavers'' details wait for her Confirm or Keep, from a week before they go, the first day after which any go, and how many kept children Rahat asks about again; no row for anyone else or when there are none; 20261225150000.';

create function public.note_leaver_details_asked(p_day date) returns integer
language sql volatile security definer set search_path = '' as $$
  with listed as materialized (
    select sc.id as school_id, l.student_id, l.last_day, l.due_on
    from public.schools sc
    cross join lateral public.leaver_details_on(sc.id, p_day) l
    where l.status <> 'kept'
  ), off_the_list as (
    -- Kept, back at the school or not due any more: asked afresh if he comes on it again.
    delete from public.leaver_details_asked a
    where not exists (select 1 from listed w where w.student_id = a.student_id)
  ), asked as (
    insert into public.leaver_details_asked as a (student_id, school_id, last_day, due_on, asked_on)
    select w.student_id, w.school_id, w.last_day, w.due_on, p_day from listed w
    on conflict (student_id) do update
      set last_day = excluded.last_day, due_on = excluded.due_on, asked_on = excluded.asked_on
      where (a.last_day, a.due_on) is distinct from (excluded.last_day, excluded.due_on)
    returning 1
  )
  select count(*)::integer from asked;
$$;
revoke execute on function public.note_leaver_details_asked(date) from public, anon, authenticated;
grant execute on function public.note_leaver_details_asked(date) to service_role;
comment on function public.note_leaver_details_asked(date) is
  'For Rahat''s clock, each hour: notes the day the admin was first asked about each child on the list who is not kept, starts it again when his last day or due day changes, and forgets it once he is kept or off the list, so that nothing goes until she has had a whole week. Returns how many are new or started again; 20261225150000.';

-- ─── §6 found by the child ───────────────────────────────────────────────────
create index workspace_documents_student_idx on public.workspace_documents (student_id, school_id) where student_id is not null;
create index verification_tasks_student_idx on public.verification_tasks (student_id, school_id) where student_id is not null;
create index meeting_invites_child_idx on public.meeting_invites (targets) where audience = 'child';
create index admission_applications_student_idx on public.admission_applications (student_id, school_id) where student_id is not null;
