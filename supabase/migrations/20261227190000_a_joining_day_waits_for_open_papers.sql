-- A joining day moves into the future only once no open paper waits on that
-- person (#1980). Since #1580 (20261225020000, which goes live before this
-- one), a member of staff counts for a signing only from their joining day.
-- So when the school moves the joining day of someone who
-- has already started to a later date, a paper they still have to sign waits
-- on them until then, and nobody is told (Aarav Kumar's transfer certificate,
-- sent by Mrs Kapoor (principal), waits for Mr Rao (teacher)); and a paper they
-- sent stops counting as being written, so a second relieving letter for the
-- same colleague could be made beside it, and the signatures on the first are
-- lost when completing it is refused.
--
-- The coordinator chose the smaller safe way on the issue (26 December 2026):
-- the Staff page does not let that joining day move ahead while such a paper
-- is open, and names the paper to finish first. Finishing it or withdrawing it
-- clears the way, and the person stays at work meanwhile, so nothing waits.
--
-- The rule counts:
--   * a place the person was named for and has not signed, and every paper
--     they sent, while it is neither complete nor withdrawn;
--   * only a paper whose sender is still at the school (no last day, or a
--     last day not yet passed). Only its sender withdraws a paper
--     (withdraw_signing(), 20261111060000), so a paper whose sender has left
--     never stops the move: otherwise the admin could never correct that
--     joining day. Such a paper is the gap #2035 records.
-- It does not count a place the person holds only because a colleague left
-- (signing_place_holder()): that place passes on by itself to someone who has
-- joined (#1616). The admin account is never stopped: its joining day is never
-- asked for, and it is open from the day it is set up (#1580). Moving a
-- joining day earlier, to today, or one still ahead further ahead, is never
-- stopped: that person is either still at work or not at work yet. Someone
-- who has left and is taken back in the same save with a joining day ahead is
-- stopped as well: the later last day gives their unsigned place back to them
-- (signing_place_holder()), where it would wait until that day; whoever signs
-- in their place meanwhile clears the way. The refusal says whether the
-- person has left, by the same last day signing_place_holder() goes by, so
-- the Staff page names whoever signs in their place rather than them.
--
-- "Today" is the school's day in India, as everywhere else in Rahat.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new trigger on staff and nothing
-- else. Its refusal carries the plain error code P0001, not check_violation,
-- because that app reads check_violation on a staff save as "a person cannot
-- leave before they joined": it says "try again" instead, and only a joining
-- day moved ahead past an open paper can meet it. The pull request after
-- this one puts it into words under Joined on, on the Staff page.
--
-- A paper sent in the very same instant as the save is not seen by this
-- check, since sending locks nothing on staff; its sender can still withdraw
-- it. #2048 records that gap.
--
-- REVERSE: supabase/reverse/20261227190000_a_joining_day_waits_for_open_papers.sql.

set lock_timeout = '10s';

create function public.joining_day_waits_for_open_papers() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_paper record;
begin
  if new.user_id is null or new.role = 'admin' then
    return new;
  end if;
  -- Only someone who has started (no joining day, or one already reached), at
  -- work or being taken back after leaving, whose joining day moves to a day
  -- after today.
  if new.joined_on is null or new.joined_on <= v_today
     or (old.joined_on is not null and old.joined_on > v_today) then
    return new;
  end if;
  select d.title, coalesce(child.full_name, colleague.full_name) as about, sender.full_name as sender,
         (g.sent_by = new.user_id) as sent
    into v_paper
    from public.document_signings g
    join public.issued_documents d on d.id = g.issue_id and d.school_id = g.school_id
    join public.staff sender on sender.school_id = g.school_id and sender.user_id = g.sent_by
    left join public.students child on child.id = d.student_id and child.school_id = d.school_id
    left join public.staff colleague on colleague.id = d.staff_id and colleague.school_id = d.school_id
   where g.school_id = new.school_id
     and g.completed_at is null
     and g.withdrawn_at is null
     and (sender.left_on is null or sender.left_on >= v_today)
     and (g.sent_by = new.user_id
          or exists (select 1 from public.document_signers p
                      where p.signing_id = g.id and p.school_id = g.school_id and p.user_id = new.user_id
                        and not exists (select 1 from public.document_signatures x where x.signer_id = p.id)))
   order by g.sent_at, g.id
   limit 1;
  if found then
    raise exception 'a joining day moves ahead only once no open paper waits on that person'
      using errcode = 'raise_exception', hint = 'joining_day_signing_open',
            detail = jsonb_build_object('person', new.full_name, 'title', v_paper.title, 'about', v_paper.about,
                                        'sender', v_paper.sender, 'sent', v_paper.sent,
                                        'left', old.left_on is not null and old.left_on < v_today)::text;
  end if;
  return new;
end;
$$;
revoke execute on function public.joining_day_waits_for_open_papers() from public, anon, authenticated;
comment on function public.joining_day_waits_for_open_papers() is
  'Refuses moving the joining day of someone who has started (at work, or being taken back after leaving) to a day after today while a paper they still sign, or sent, is open and its sender is still at the school (hint joining_day_signing_open; the detail names the person, the paper, whom it is about and its sender, and says whether the person has left, whose place is then signed by whoever holds their post). The admin account is never stopped. #1980.';

create trigger joining_day_waits_for_open_papers
  before update of joined_on on public.staff
  for each row
  when (new.joined_on is distinct from old.joined_on)
  execute function public.joining_day_waits_for_open_papers();
