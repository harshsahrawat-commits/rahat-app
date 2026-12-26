-- A picture of the screen goes with a piece of feedback (Harsh, 22 December
-- 2026: "when someone is reporting it, I would definitely do want a
-- screenshot of the page that they're having the issue with", and option A:
-- Rahat attaches a picture of what the person sees, who looks at it first and
-- can remove it before sending). docs/adapting-plan.md, section 5.8, row F1b.
--
-- A picture can show children's names, so it is kept as closely as the words
-- it came with (20261201180000): the person who sent it opens it, while they
-- are still on that side of that school, and the Rahat team does. Nobody else
-- at the school does, the admin and the principal included, as nobody else
-- there reads the words. Nor does the next holder of an admin account that was
-- handed on (20261223150000): the sign-in is the same, but the words and the
-- picture sent before are the person before's. It is kept for a number of days
-- counted from the day it was sent, then erased; the words stay. The number is
-- the app's (FEEDBACK_PICTURE_DAYS in lib/feedback/picture.ts), sent with each
-- picture and saved on its row as its last day, so a later change of the
-- number needs no migration and never shortens or lengthens what an earlier
-- sender was told.
--
-- The bytes go in and out through Rahat's server alone, which holds the
-- secret key: the bucket is private and has no policy, so no signed-in person
-- reaches it through Supabase's own API. The words are sent first, by
-- send_feedback(), and the picture after, so a picture that fails never loses
-- the words.
--
--   §1 The private bucket feedback-pictures: JPEG only, 2 MB a picture.
--   §2 feedback_pictures: one row per picture, one picture per piece,
--      write-once but for the marks its erasing leaves. Nobody holds a right
--      on the table; the functions below are the only way to it.
--   §3 record_feedback_picture(), for Rahat's server: the picture that
--      arrived belongs to a piece its own sender sent within the hour.
--   §4 feedback_pictures_to_open(), for a signed-in person: which of these
--      pieces' pictures they may open today, and where each one is. The lists
--      ask it which pieces to show a picture on, and the route that sends the
--      picture asks it again, so a link shown is a link that opens.
--   §5 For Rahat's clock: claim_old_feedback_pictures(),
--      feedback_pictures_erased() and unrecorded_feedback_pictures().
--
-- Reverse: supabase/reverse/20261225050000_feedback_carries_a_picture.sql

set lock_timeout = '10s';

-- ─── §1 the bucket ──────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-pictures', 'feedback-pictures', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- ─── §2 the pictures ────────────────────────────────────────────────────────

create table public.feedback_pictures (
  -- One picture a piece. It goes when the piece goes, which only a school's removal does.
  feedback_id uuid primary key,
  school_id uuid not null,
  -- Where the bytes are in the bucket: <school>/<piece>/<random>.jpg, no name in it.
  storage_path text not null unique,
  size_bytes integer not null,
  -- The fingerprint of the bytes, as hex: what stays of the picture once it is erased.
  sha256 text not null,
  -- The last India day anyone may open it; the clock erases it the day after.
  last_day date not null,
  created_at timestamptz not null default now(),
  -- The clock claimed it for erasing, how many times it has answered it, and when its bytes were confirmed gone.
  erasing_since timestamptz,
  erase_tries integer not null default 0,
  erased_at timestamptz,
  foreign key (feedback_id, school_id) references public.feedback_to_rahat (id, school_id) on delete cascade,
  constraint feedback_pictures_size_check check (size_bytes between 1 and 2097152),
  constraint feedback_pictures_sha256_check check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint feedback_pictures_erase_tries_check check (erase_tries >= 0),
  constraint feedback_pictures_erase_check check (erased_at is null or erasing_since is not null)
);
comment on table public.feedback_pictures is
  'The picture of the screen that went with a piece of feedback to the Rahat team, in the private bucket feedback-pictures (Harsh, 22 December 2026). Written only by record_feedback_picture(), and never changed but for the marks its erasing leaves: from the day after last_day Rahat''s clock erases the bytes (erasing_since, erase_tries, erased_at), and the row stays as the record with the fingerprint (sha256). Nobody reads the table itself: feedback_pictures_to_open() answers the sender and the Rahat team.';

-- Hosted gives a new table some rights to everyone until its own migration takes them away (#46).
revoke all on public.feedback_pictures from anon, authenticated, service_role;
alter table public.feedback_pictures enable row level security;
create index feedback_pictures_school_idx on public.feedback_pictures (school_id);
-- The clock asks, every hour, which pictures are past their last day.
create index feedback_pictures_last_day_idx on public.feedback_pictures (last_day) where erased_at is null;

-- For everyone, the owner connection included: only the clock's functions
-- below make these three changes, and nothing else ever changes.
create or replace function public.feedback_picture_stays()
returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Claimed for erasing, once.
  if old.erasing_since is null and new.erasing_since is not null
     and (to_jsonb(new) - 'erasing_since') = (to_jsonb(old) - 'erasing_since') then
    return new;
  end if;
  -- Answered to the clock once more.
  if old.erasing_since is not null and old.erased_at is null and new.erase_tries = old.erase_tries + 1
     and (to_jsonb(new) - 'erase_tries') = (to_jsonb(old) - 'erase_tries') then
    return new;
  end if;
  -- Its bytes confirmed gone, once.
  if old.erasing_since is not null and old.erased_at is null and new.erased_at is not null
     and (to_jsonb(new) - 'erased_at') = (to_jsonb(old) - 'erased_at') then
    return new;
  end if;
  raise exception 'a feedback picture''s record is never changed'
    using errcode = 'check_violation', hint = 'feedback_picture_kept';
end;
$$;
revoke execute on function public.feedback_picture_stays() from public, anon, authenticated, service_role;
create trigger feedback_pictures_stay before update on public.feedback_pictures
  for each row execute function public.feedback_picture_stays();
comment on function public.feedback_picture_stays() is
  'Refuses every change to a feedback picture''s record (hint feedback_picture_kept) but the three its erasing makes: claimed once, counted a try, and marked erased once. Fired only by its trigger.';

-- ─── §3 for Rahat's server, when a picture has arrived ──────────────────────

-- The last day a picture sent at this moment opens, when it is kept this many
-- India days, the day it was sent being the first.
create or replace function public.feedback_picture_last_day(p_sent_at timestamptz, p_days integer) returns date
language sql immutable security definer set search_path = '' as $$
  select (p_sent_at at time zone 'Asia/Kolkata')::date + p_days - 1;
$$;
revoke execute on function public.feedback_picture_last_day(timestamptz, integer) from public, anon, authenticated, service_role;
comment on function public.feedback_picture_last_day(timestamptz, integer) is
  'The last India day a feedback picture opens: kept p_days days, the day it was sent being the first, so 90 days from 22 December 2026 end on 21 March 2027. For record_feedback_picture() alone.';

create or replace function public.record_feedback_picture(p_feedback uuid, p_writer uuid, p_path text, p_sha256 text, p_days integer)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_piece public.feedback_to_rahat%rowtype;
  v_size bigint;
begin
  -- A picture goes with the words its own sender has just sent: nobody adds
  -- one to another person's piece, or to an old piece of their own. A piece
  -- sent from an admin account before it was handed on is another person's.
  select * into v_piece from public.feedback_to_rahat f
   where f.id = p_feedback and f.written_by = p_writer and f.sent_at > now() - interval '1 hour'
     and not exists (
       select 1 from public.staff st
        where st.school_id = f.school_id and st.user_id = p_writer and f.sent_at < st.held_since
     );
  if not found then
    raise exception 'a picture goes with the sender''s own feedback, within the hour'
      using errcode = 'insufficient_privilege', hint = 'feedback_picture_not_theirs';
  end if;
  if p_days is null or p_days not between 1 and 366 then
    raise exception 'a picture is kept from 1 to 366 days' using errcode = 'check_violation', hint = 'feedback_picture_days';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'a picture is recorded with its fingerprint' using errcode = 'check_violation', hint = 'feedback_picture_fingerprint';
  end if;

  -- The bytes the storage service finished taking in (it writes the size and
  -- type), in this piece's own folder, named as Rahat names them.
  select (o.metadata->>'size')::bigint into v_size
    from storage.objects o
   where o.bucket_id = 'feedback-pictures'
     and o.name = p_path
     and left(o.name, 74) = v_piece.school_id::text || '/' || v_piece.id::text || '/'
     and substr(o.name, 75) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
     and o.metadata->>'mimetype' = 'image/jpeg';
  if v_size is null or v_size not between 1 and 2097152 then
    raise exception 'no such picture arrived' using errcode = 'check_violation', hint = 'feedback_picture_not_there';
  end if;

  insert into public.feedback_pictures (feedback_id, school_id, storage_path, size_bytes, sha256, last_day)
  values (v_piece.id, v_piece.school_id, p_path, v_size, p_sha256, public.feedback_picture_last_day(v_piece.sent_at, p_days))
  on conflict (feedback_id) do nothing;
  -- A second press of the same Send: the picture that came first stays, and
  -- the clock removes this one's bytes, which no row names.
  return found;
end;
$$;
revoke execute on function public.record_feedback_picture(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.record_feedback_picture(uuid, uuid, text, text, integer) to service_role;
comment on function public.record_feedback_picture(uuid, uuid, text, text, integer) is
  'For Rahat''s server, once a picture of the screen has arrived in the bucket feedback-pictures: records it on the piece of feedback p_writer sent within the hour, with its fingerprint and the last India day it opens (p_days days, the day of sending being the first). Answers false, and writes nothing, when the piece already has a picture. Refuses another person''s piece (one sent before an admin account was handed on to p_writer included) or an older one (42501, hint feedback_picture_not_theirs), and a path, type or size that is not such a picture (feedback_picture_not_there). The service role only.';

-- ─── §4 who opens one ───────────────────────────────────────────────────────

create or replace function public.feedback_pictures_to_open(p_pieces uuid[])
returns table (feedback_id uuid, storage_path text, last_day date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_team boolean := public.is_rahat_team();
begin
  if v_me is null then
    return;
  end if;
  return query
    select p.feedback_id, p.storage_path, p.last_day
      from public.feedback_pictures p
      join public.feedback_to_rahat f on f.id = p.feedback_id
     where p.feedback_id = any (p_pieces)
       and p.last_day >= (now() at time zone 'Asia/Kolkata')::date
       and (
         v_team
         or (
           -- The sender, while they are still where they sent it from: on the
           -- school's staff today, or a parent who has said yes to a child
           -- still there, as send_feedback() asks. On the staff's side only
           -- what was sent in their own time on the account, as the words
           -- are read (the policy feedback_to_rahat_own): what an admin sent
           -- before the account was handed on is not its next holder's.
           f.written_by = v_me
           and case f.side
             when 'staff' then public.is_school_staff(f.school_id) and public.in_my_time(f.school_id, f.sent_at)
             else exists (
               select 1
                 from public.student_guardians sg
                 join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
                 join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id
                where g.user_id = v_me
                  and sg.school_id = f.school_id
                  and sg.confirmed_at is not null
                  and sg.confirmed_by = g.user_id
                  and not (sg.denied_at is not null and sg.denied_by = g.user_id)
                  and stu.archived_at is null
                  and public.child_still_at_school(sg.school_id, sg.student_id)
             )
           end
         )
       );
end;
$$;
revoke execute on function public.feedback_pictures_to_open(uuid[]) from public, anon, service_role;
grant execute on function public.feedback_pictures_to_open(uuid[]) to authenticated;
comment on function public.feedback_pictures_to_open(uuid[]) is
  'Which of these pieces of feedback carry a picture of the screen the signed-in person may open today, with where its bytes are in the private bucket feedback-pictures and its last India day: every one for the Rahat team, and their own for the sender while they are still on the school''s staff, or a parent of a child still there. Anyone else, the school''s admin and principal and the next holder of a handed-on admin account included, gets nothing, and so does everyone after the last day.';

-- ─── §5 for Rahat's clock ───────────────────────────────────────────────────

-- Claims the pictures past their last day, then answers up to as many claimed
-- ones whose bytes are not yet confirmed gone, the least tried first, each
-- counted one more try, so one that keeps failing cannot hold the others back.
create or replace function public.claim_old_feedback_pictures(p_limit integer default 100)
returns table (feedback_id uuid, storage_path text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.feedback_pictures p set erasing_since = now()
   where p.feedback_id in (
     select x.feedback_id from public.feedback_pictures x
      where x.erasing_since is null and x.erased_at is null
        and x.last_day < (now() at time zone 'Asia/Kolkata')::date
      order by x.last_day, x.feedback_id
      limit greatest(p_limit, 1)
   );
  return query
    with answered as (
      select x.feedback_id from public.feedback_pictures x
       where x.erasing_since is not null and x.erased_at is null
       order by x.erase_tries, x.erasing_since, x.feedback_id
       limit greatest(p_limit, 1)
    )
    update public.feedback_pictures p set erase_tries = p.erase_tries + 1
      from answered a
     where p.feedback_id = a.feedback_id
    returning p.feedback_id, p.storage_path;
end;
$$;
revoke execute on function public.claim_old_feedback_pictures(integer) from public, anon, authenticated;
grant execute on function public.claim_old_feedback_pictures(integer) to service_role;
comment on function public.claim_old_feedback_pictures(integer) is
  'For Rahat''s clock: claims for erasing the feedback pictures past their last day, and answers claimed ones not yet confirmed erased, the least tried first, each counted a try, with its path in feedback-pictures. The service role only.';

-- Rahat's server confirms it removed these pictures' bytes through the
-- Storage API. Only a claimed one not yet erased is marked, once.
create or replace function public.feedback_pictures_erased(p_pieces uuid[]) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.feedback_pictures p set erased_at = now()
   where p.feedback_id = any (p_pieces) and p.erasing_since is not null and p.erased_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.feedback_pictures_erased(uuid[]) from public, anon, authenticated;
grant execute on function public.feedback_pictures_erased(uuid[]) to service_role;
comment on function public.feedback_pictures_erased(uuid[]) is
  'For Rahat''s server, after it removed the bytes through the Storage API: marks those claimed feedback pictures erased and answers how many. The service role only.';

-- Bytes in the bucket that no row names: a picture whose recording failed, a
-- second press's copy, or a removed school's. Nobody can open one, and a day
-- after it arrived the clock removes it. In a fresh order each run, so one
-- that keeps failing cannot hold the others back.
create or replace function public.unrecorded_feedback_pictures(p_limit integer default 100)
returns setof text
language sql volatile security definer set search_path = '' as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'feedback-pictures'
     and o.created_at < now() - interval '1 day'
     and not exists (select 1 from public.feedback_pictures p where p.storage_path = o.name)
   order by random()
   limit greatest(p_limit, 1);
$$;
revoke execute on function public.unrecorded_feedback_pictures(integer) from public, anon, authenticated;
grant execute on function public.unrecorded_feedback_pictures(integer) to service_role;
comment on function public.unrecorded_feedback_pictures(integer) is
  'For Rahat''s clock: the pictures in the bucket feedback-pictures that no row names and that arrived more than a day ago, for the clock to remove through the Storage API. The service role only.';

reset lock_timeout;
