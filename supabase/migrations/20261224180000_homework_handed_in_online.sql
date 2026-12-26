-- Finished homework may also come back through Rahat, where the school chooses
-- it (Harsh, 22 December 2026: schools hand homework in on paper today, and
-- he wants Rahat to work "both ways").
--
-- WHY THIS EXISTS. Since 20261223110000 a teacher sets homework in Rahat and
-- the families read it, but the finished page comes back on paper only. Some
-- schools want it online as well, others do not, so each school chooses.
-- Where Anita (the admin) has chosen "Online too", Aarav's mother photographs
-- his page on Wednesday 6 January and presses "Hand in"; Mrs Rao reads
-- "Handed in on 6 January" beside Aarav and opens the photo. Dev hands his in
-- on paper, and nothing calls it missing. Either way every family has the
-- homework itself in Rahat, whatever happens to the paper.
--
-- WHAT IT DOES.
--   §1 homework_hand_in, one more of the school's settings: "in_class" (the
--      default: finished work comes back on paper) or "online_too" (on paper,
--      or as photos or PDFs through Rahat). homework_online(): the setting,
--      for the functions below.
--   §2 homework_handed_in: that a child's family handed a piece in, and when.
--      homework_handed_in_files: the photos and PDFs. Both are written only
--      by hand_in_homework(), and nobody reads either table itself.
--   §3 hand_in_homework(): a confirmed parent hands in one to five photos or
--      PDFs of their own for one child's piece, while it is on his page (up
--      to 30 days after its due day, so late work can come too) and he has
--      not left. Handing in again replaces the files, but only while the ones
--      handed in are still those the parent's page showed: when his father
--      has handed in a photo since, his mother is told and sees it first. A
--      page that was not there before takes a "Not done" mark off; the
--      teacher can put it back.
--   §4 who reads it: the child's own family; the staff who read his homework
--      on his page; and, for the whole class of one piece, whoever may change
--      that piece. Never another family. homework_handed_in_file() answers
--      where one file's bytes are, to the same people.
--   §5 documents_file_in_use() counts handed-in work, so the clock keeps it
--      while its piece stands and for 30 days after the piece was deleted or
--      the file was replaced.
--
-- WHAT IT DOES NOT DO. It calls nobody's homework missing: no function lists
-- who has not handed in. A school that goes back to "On paper" keeps what was
-- handed in, readable as before; families only stop handing in. Nobody marks
-- or comments on handed-in work in Rahat. No AI model reads it.
--
-- REFUSALS carry a hint the screens put into words: homework_not_family,
-- homework_in_class_only, homework_hand_in_files, homework_hand_in_moved.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds a setting no school has chosen,
-- two tables and new functions, and replaces documents_file_in_use() with a
-- wider answer. The deployed app reads none of it.
--
-- Its reverse is supabase/reverse/20261224180000_homework_handed_in_online.sql.

set lock_timeout = '10s';

-- ─── §1 the school's choice ──────────────────────────────────────────────────

-- As 20261224175000 left it, with homework_hand_in.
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
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'private_visits_from_age' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 10 and 18 and value::numeric = trunc(value::numeric)
      end
    when 'bus_handover_class' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 12 and value::numeric = trunc(value::numeric)
      end
    when 'bus_phone' then jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{10,15}$'
    when 'progress_card_up_to' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 2 and value::numeric = trunc(value::numeric)
      end
    when 'ptm_times' then
      -- The types first, so a value of the wrong shape is refused, never an error.
      case when jsonb_typeof(value) <> 'object'
             or jsonb_typeof(value -> 'from') is distinct from 'string'
             or jsonb_typeof(value -> 'per_slot') is distinct from 'number'
             or jsonb_typeof(value -> 'minutes') is distinct from 'number'
           then false
           else (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value -> 'per_slot')::numeric between 1 and 100
             and (value -> 'per_slot')::numeric = trunc((value -> 'per_slot')::numeric)
             and (value -> 'minutes')::numeric between 5 and 240
             and (value -> 'minutes')::numeric = trunc((value -> 'minutes')::numeric)
             and (value - 'from' - 'per_slot' - 'minutes') = '{}'::jsonb
      end
    when 'homework_hand_in' then value in ('"in_class"'::jsonb, '"online_too"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, by 20261224080000 with progress_card_up_to, by 20261224175000 with ptm_times, and by 20261224180000 with homework_hand_in.';

create or replace function public.homework_online(p_school uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_settings ss
     where ss.school_id = p_school and ss.key = 'homework_hand_in' and ss.value = '"online_too"'::jsonb
  );
$$;
revoke execute on function public.homework_online(uuid) from public, anon, authenticated, service_role;
comment on function public.homework_online(uuid) is
  'Whether the school takes finished homework through Rahat as well as on paper: its homework_hand_in setting, "in_class" when it has chosen nothing. Called only by the homework functions. 20261224180000.';

-- ─── §2 the tables ───────────────────────────────────────────────────────────

create table public.homework_handed_in (
  homework_id uuid not null,
  student_id uuid not null,
  school_id uuid not null,
  handed_in_at timestamptz not null default now(),
  -- The parent who pressed Hand in first; the ledger keeps each later one.
  handed_in_by uuid references auth.users(id) on delete set null,
  -- When the family last replaced its files.
  changed_at timestamptz,
  primary key (homework_id, student_id),
  foreign key (homework_id, school_id) references public.homework (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade
);
comment on table public.homework_handed_in is
  'The pieces of homework a child''s family handed in through Rahat, one row for each child and piece (Harsh, 22 December 2026). A child with no row may have handed the work in on paper, so no row never means missing. Written only by hand_in_homework(); read only through the functions of 20261224180000.';
create index homework_handed_in_student_idx on public.homework_handed_in (student_id, school_id);
create index homework_handed_in_school_idx on public.homework_handed_in (school_id);
alter table public.homework_handed_in enable row level security;

create table public.homework_handed_in_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  homework_id uuid not null,
  student_id uuid not null,
  file_id uuid not null,
  position smallint not null,
  -- As the file had them, so whoever reads the work can name it without
  -- reading the file's own row.
  name text not null,
  content_type text not null,
  added_at timestamptz not null default now(),
  -- When the family put other files in its place.
  removed_at timestamptz,
  foreign key (homework_id, student_id) references public.homework_handed_in (homework_id, student_id) on delete cascade,
  foreign key (homework_id, school_id) references public.homework (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint homework_handed_in_files_position_check check (position between 1 and 5)
);
comment on table public.homework_handed_in_files is
  'The photos and PDFs a family handed in for a child''s piece of homework (JPEG, PNG or PDF, at most five at a time), in the family''s order. Written only by hand_in_homework(); one replaced keeps its row with the day. Its bytes are reached through homework_handed_in_file(). 20261224180000.';
create unique index homework_handed_in_files_once_idx on public.homework_handed_in_files (homework_id, student_id, file_id) where removed_at is null;
create index homework_handed_in_files_student_idx on public.homework_handed_in_files (student_id, school_id);
create index homework_handed_in_files_file_idx on public.homework_handed_in_files (file_id, school_id);
create index homework_handed_in_files_school_idx on public.homework_handed_in_files (school_id);
alter table public.homework_handed_in_files enable row level security;

-- Nobody reads or writes either table itself: they have no rule and no grant.
revoke all on public.homework_handed_in, public.homework_handed_in_files from anon, authenticated, service_role;

-- ─── §3 handing in ───────────────────────────────────────────────────────────

create or replace function public.hand_in_homework(p_homework uuid, p_student uuid, p_files uuid[], p_shown uuid[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework%rowtype;
  v_me uuid := (select auth.uid());
  v_files uuid[] := coalesce(p_files, '{}');
  v_before uuid[];
  v_new boolean;
  v_marks_off integer;
begin
  -- His family reads the piece today: a confirmed parent, a class he is in,
  -- not deleted, not more than 30 days past its due day.
  if not exists (select 1 from public.parent_child_homework(p_student) c where c.homework_id = p_homework) then
    raise exception 'only a child''s own family hands in his homework, while it is on his page'
      using errcode = 'insufficient_privilege', hint = 'homework_not_family';
  end if;
  -- Held against its teacher deleting it at the same moment.
  select x.* into h from public.homework x where x.id = p_homework and x.deleted_at is null for share;
  if not found or public.child_recorded_last_day(h.school_id, p_student) < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'that homework was deleted, or the child has left the school'
      using errcode = 'insufficient_privilege', hint = 'homework_not_family';
  end if;
  if not public.homework_online(h.school_id) then
    raise exception 'this school takes finished homework on paper only'
      using errcode = 'check_violation', hint = 'homework_in_class_only';
  end if;

  -- One hand-in for a child and piece: his two parents pressing together take turns here.
  insert into public.homework_handed_in (homework_id, student_id, school_id, handed_in_by)
  values (h.id, p_student, h.school_id, v_me)
  on conflict (homework_id, student_id) do nothing;
  v_new := found;
  perform 1 from public.homework_handed_in x where x.homework_id = h.id and x.student_id = p_student for update;
  select coalesce(array_agg(hf.file_id order by hf.position, hf.added_at), '{}') into v_before
    from public.homework_handed_in_files hf
   where hf.homework_id = h.id and hf.student_id = p_student and hf.removed_at is null;
  -- The same list sent twice, as when the first answer never reached the phone.
  if v_files = v_before and cardinality(v_files) > 0 then
    return false;
  end if;
  -- One parent never takes off, unseen, a photo the other has just handed in.
  if v_before <> coalesce(p_shown, '{}') then
    raise exception 'what is handed in has changed since the parent''s page showed it'
      using errcode = 'check_violation', hint = 'homework_hand_in_moved';
  end if;
  if cardinality(v_files) not between 1 and 5
     or cardinality(v_files) <> (select count(distinct x) from unnest(v_files) as x)
     or exists (
       select 1 from unnest(v_files) as x
        where not (x = any (v_before))
          and not exists (
            select 1 from public.files f
             where f.id = x and f.school_id = h.school_id and f.uploaded_by = v_me
               -- What Rahat printed for them, a form they signed here, was never uploaded.
               and split_part(f.storage_path, '/', 2) = 'uploads'
               and f.erasing_since is null and f.size_bytes <= 10485760
               and f.content_type in ('application/pdf', 'image/jpeg', 'image/png')
          )
     ) then
    raise exception 'one to five photos or PDFs of up to 10 MB are handed in, each uploaded by the parent handing it in'
      using errcode = 'check_violation', hint = 'homework_hand_in_files';
  end if;
  update public.homework_handed_in_files hf set removed_at = now()
   where hf.homework_id = h.id and hf.student_id = p_student and hf.removed_at is null and not (hf.file_id = any (v_files));
  update public.homework_handed_in_files hf set position = o.ord
    from unnest(v_files) with ordinality as o(file_id, ord)
   where hf.homework_id = h.id and hf.student_id = p_student and hf.removed_at is null
     and hf.file_id = o.file_id and hf.position <> o.ord;
  insert into public.homework_handed_in_files (school_id, homework_id, student_id, file_id, position, name, content_type)
  select h.school_id, h.id, p_student, o.file_id, o.ord, f.original_name, f.content_type
    from unnest(v_files) with ordinality as o(file_id, ord)
    join public.files f on f.id = o.file_id and f.school_id = h.school_id
   where not (o.file_id = any (v_before));
  if not v_new then
    update public.homework_handed_in x set changed_at = now() where x.homework_id = h.id and x.student_id = p_student;
  end if;
  -- A page that was not there before is new work for his teacher to look at, so
  -- her mark comes off; she can put it back. A new order, or a page less, is not.
  delete from public.homework_not_done n
   where n.homework_id = h.id and n.student_id = p_student
     and exists (select 1 from unnest(v_files) as x where not (x = any (v_before)));
  get diagnostics v_marks_off = row_count;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (h.school_id, null, 'homework', h.id, case when v_new then 'homework.handed_in' else 'homework.handed_in_again' end,
          jsonb_build_object('student_id', p_student, 'parent', v_me, 'files', cardinality(v_files), 'not_done_taken_back', v_marks_off));
  return true;
end;
$$;
revoke execute on function public.hand_in_homework(uuid, uuid, uuid[], uuid[]) from public, anon, service_role;
grant execute on function public.hand_in_homework(uuid, uuid, uuid[], uuid[]) to authenticated;
comment on function public.hand_in_homework(uuid, uuid, uuid[], uuid[]) is
  'A confirmed parent hands in one to five photos or PDFs (p_files, the whole new list) for one child''s piece of homework, where the school takes it online too, while the piece is on his page and he has not left. p_shown is what the parent''s page showed as handed in, in its order: refused when that has changed since. A page that was not there before takes a Not done mark off. Returns whether anything changed. 20261224180000.';

-- ─── §4 who reads it ─────────────────────────────────────────────────────────

-- One child's handed-in work for one piece. Called only by the functions
-- below, each of which first decides whether its caller may ask.
create or replace function public.homework_handed_in_of(p_homework uuid, p_student uuid)
returns table (handed_in_at timestamptz, changed_at timestamptz, files jsonb)
language sql stable security definer set search_path = '' as $$
  select x.handed_in_at, x.changed_at,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', hf.id, 'file', hf.file_id, 'name', hf.name, 'type', hf.content_type)
                            order by hf.position, hf.added_at)
             from public.homework_handed_in_files hf
            where hf.homework_id = x.homework_id and hf.student_id = x.student_id and hf.removed_at is null
         ), '[]'::jsonb)
    from public.homework_handed_in x
   where x.homework_id = p_homework and x.student_id = p_student;
$$;
revoke execute on function public.homework_handed_in_of(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.parent_child_handed_in(stu uuid)
returns table (homework_id uuid, can_hand_in boolean, handed_in_at timestamptz, changed_at timestamptz, files jsonb)
language sql stable security definer set search_path = '' as $$
  select c.homework_id,
         public.homework_online(s.school_id)
           and coalesce(public.child_recorded_last_day(s.school_id, s.id) >= (now() at time zone 'Asia/Kolkata')::date, true),
         w.handed_in_at, w.changed_at, coalesce(w.files, '[]'::jsonb)
    from public.students s
    cross join lateral public.parent_child_homework(s.id) c
    left join lateral public.homework_handed_in_of(c.homework_id, s.id) w on true
   where s.id = stu;
$$;
revoke execute on function public.parent_child_handed_in(uuid) from public, anon, service_role;
grant execute on function public.parent_child_handed_in(uuid) to authenticated;
comment on function public.parent_child_handed_in(uuid) is
  'Beside each piece of parent_child_homework(): whether the family can hand it in through Rahat now, and what they handed in, when, and when they last replaced it. For the child''s confirmed family only. 20261224180000.';

create or replace function public.child_handed_in(stu uuid)
returns table (homework_id uuid, handed_in_at timestamptz, changed_at timestamptz, files jsonb)
language sql stable security definer set search_path = '' as $$
  select c.homework_id, w.handed_in_at, w.changed_at, w.files
    from public.child_homework(stu) c
    cross join lateral public.homework_handed_in_of(c.homework_id, stu) w;
$$;
revoke execute on function public.child_handed_in(uuid) from public, anon, service_role;
grant execute on function public.child_handed_in(uuid) to authenticated;
comment on function public.child_handed_in(uuid) is
  'What a child''s family handed in, for his page on the staff side: only for the pieces child_homework() lets the signed-in member of staff read. 20261224180000.';

create or replace function public.homework_class_handed_in(p_homework uuid)
returns table (student_id uuid, handed_in_at timestamptz, changed_at timestamptz, files jsonb)
language sql stable security definer set search_path = '' as $$
  select c.student_id, w.handed_in_at, w.changed_at, w.files
    from public.homework_class(p_homework) c
    cross join lateral public.homework_handed_in_of(p_homework, c.student_id) w;
$$;
revoke execute on function public.homework_class_handed_in(uuid) from public, anon, service_role;
grant execute on function public.homework_class_handed_in(uuid) to authenticated;
comment on function public.homework_class_handed_in(uuid) is
  'What the families of one piece''s children handed in, for whoever homework_class() answers: a current teacher of its class, its substitute today or the admin. Only the children who handed something in; the others may have done so on paper. 20261224180000.';

create or replace function public.homework_handed_in_file(p_file uuid, p_student uuid default null)
returns table (storage_path text, content_type text, original_name text)
language sql stable security definer set search_path = '' as $$
  select f.storage_path, f.content_type, f.original_name
    from public.homework_handed_in_files hf
    join public.homework h on h.id = hf.homework_id and h.school_id = hf.school_id
    join public.files f on f.id = hf.file_id and f.school_id = hf.school_id
   where hf.id = p_file and hf.removed_at is null and h.deleted_at is null and f.erasing_since is null
     and case
           when p_student is null then
             -- Exactly where the two staff reads above name the file: beside the
             -- child in the piece's class, or on that child's own page.
             hf.student_id in (select c.student_id from public.homework_class(h.id) c)
             or h.id in (select c.homework_id from public.child_homework(hf.student_id) c)
           else hf.student_id = p_student
             and h.id in (select x.homework_id from public.parent_child_homework(p_student) x)
         end;
$$;
revoke execute on function public.homework_handed_in_file(uuid, uuid) from public, anon, service_role;
grant execute on function public.homework_handed_in_file(uuid, uuid) to authenticated;
comment on function public.homework_handed_in_file(uuid, uuid) is
  'Where one handed-in file''s bytes are in workspace-files: for the staff who read that child''s homework, or with the child named, for his confirmed family. Nothing for anyone else. 20261224180000.';

-- ─── §5 the clock keeps it ───────────────────────────────────────────────────

-- As 20261223110000 left it, with handed-in work.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file)
      or exists (select 1 from public.forms_signed_on_paper fp where fp.file_id = p_file)
      or exists (select 1 from public.homework_files hf
                   join public.homework h on h.id = hf.homework_id and h.school_id = hf.school_id
                  where hf.file_id = p_file
                    and coalesce(least(hf.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days')
      or exists (select 1 from public.homework_handed_in_files hif
                   join public.homework h on h.id = hif.homework_id and h.school_id = hif.school_id
                  where hif.file_id = p_file
                    and coalesce(least(hif.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days');
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice, a presentation''s picture, a form signed on paper or a piece of homework or the work a family handed in for it (until 30 days after it was deleted) refers to the file. Called only by the documents functions.';
