-- Homework: a class's teacher sets it, and the families of that class's
-- children read it (Harsh, 22 December 2026: "build transport and homework
-- now").
--
-- WHY THIS EXISTS. Today a child writes homework in a diary, or a teacher
-- types it into a WhatsApp group; Rahat keeps none. Now Mrs Rao, who teaches
-- Hindi to 4-A, writes "Write page 12 again" on Monday 4 January, due on
-- Thursday 7 January, and Aarav's mother reads it on his page under Hindi.
-- Riya's father, whose daughter is in 4-B, does not.
--
-- WHAT IT DOES.
--   §1 homework: one piece of homework for one class (a teaching group), in
--      the teacher's words, with the day it is due. The same piece set for
--      4-A and 4-B together is two rows, so moving one class's day leaves the
--      other's alone. homework_files: the worksheets and photos on a piece.
--      homework_not_done: the children a teacher marked as not having done a
--      piece. All three are written only by the functions below. A piece is
--      never erased: deleting hides it from everyone and keeps who deleted it
--      and when.
--   §2 groups_i_set_homework(): the classes the signed-in person sets
--      homework for today: those they teach, and one whose lesson they take
--      today as its substitute.
--   §3 who reads a piece on the staff side: those teachers, and whoever
--      already sees the class's published marks (its Class teacher, the
--      principal, the in-charge, the subject's head, the office, the
--      counsellor, the admin). No new permission.
--   §4 set_homework(), change_homework() and delete_homework(). The due day
--      is a day after today, inside the class's year, on which the class's
--      own calendar is open. A class with no children on that day is refused,
--      since no family would read it: also one the admin closed today, whose
--      children are in it until tonight. Changing and deleting are any
--      current teacher of the class's, so homework stays when a teacher
--      leaves and her successor can change it, and the admin's.
--   §5 homework_is_childs(), the one rule for whose a piece is: the children
--      in the class on the day it is due, or today if that is still ahead. So
--      from the day Dev moves from 4-A to 4-B, his family reads 4-B's and
--      nothing new of 4-A's. mark_homework_not_done(): from the day a piece is
--      due, its teacher marks a child who did not do it, and can take that
--      back. homework_class() answers her that piece's children with the
--      marks, and nobody else. homework_for_child(): what is on a child's
--      page, his own mark with it. parent_child_homework() answers it to his
--      confirmed family (is_guardian_of(), with its 90 days after he leaves),
--      child_homework() to staff, for the classes §3 lets them read, there
--      only of a child whose marks they see: in a class drawn from 4-A and
--      4-B, 4-A's Class teacher reads nothing of a 4-B child's homework.
--   §6 homework_file(): where a worksheet's bytes are, for whoever may read
--      its piece; Rahat's server fetches them. documents_file_in_use() counts
--      a worksheet, so the clock keeps it while its piece stands and for 30
--      days after the piece, or the worksheet, was taken away.
--   §7 habits_suggest_links(): Homework is a row of the side menu, so Rahat
--      does not suggest it again as a Quick link.
--
-- WHAT IT DOES NOT DO. No page lists homework by teacher: the principal and
-- the admin meet it on a child's own page, as his family does. Rahat marks
-- nobody Not done by itself, and tells a family only of its own child. No AI
-- model reads or writes homework.
--
-- REFUSALS carry a hint the screens put into words: homework_not_yours,
-- homework_words, homework_due_day, homework_no_children, homework_classes,
-- homework_file, homework_gone, homework_not_due, homework_not_in_class.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds three tables and functions, and
-- replaces documents_file_in_use() with a wider answer and
-- habits_suggest_links() with one more page to leave out, a page the deployed
-- app does not have. The deployed app reads none of the rest.
--
-- Its reverse is supabase/reverse/20261223110000_homework.sql.

set lock_timeout = '10s';

-- ─── §1 the tables ───────────────────────────────────────────────────────────

create table public.homework (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teaching_group_id uuid not null,
  session_id uuid not null,
  body text not null,
  due_on date not null,
  set_by uuid not null,
  -- The form's own key: one press sets a piece once for each class, also when
  -- a slow connection sends it twice.
  request_key uuid not null,
  created_at timestamptz not null default now(),
  -- The newest change of its words, its day or its worksheets. What it said
  -- before is in the events ledger (homework.changed).
  changed_at timestamptz,
  changed_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique (id, school_id),
  foreign key (teaching_group_id, session_id, school_id)
    references public.teaching_groups (id, session_id, school_id) on delete restrict,
  foreign key (set_by, school_id) references public.staff (id, school_id) on delete restrict,
  foreign key (changed_by, school_id) references public.staff (id, school_id) on delete restrict,
  foreign key (deleted_by, school_id) references public.staff (id, school_id) on delete restrict,
  unique (set_by, request_key, teaching_group_id),
  constraint homework_body_check check (body = btrim(body, E' \t\r\n') and char_length(body) between 1 and 2000),
  constraint homework_changed_check check ((changed_at is null) = (changed_by is null)),
  constraint homework_deleted_check check ((deleted_at is null) = (deleted_by is null))
);
comment on table public.homework is
  'Homework a class''s teacher set, one row per class (teaching group), in the teacher''s words with the day it is due (Harsh, 22 December 2026). Written only by set_homework(), change_homework() and delete_homework(); a deleted piece keeps its row and is read by nobody signed in. A family reads it through parent_child_homework(). 20261223110000.';
create index homework_group_due_idx on public.homework (teaching_group_id, due_on) where deleted_at is null;
create index homework_school_idx on public.homework (school_id);
alter table public.homework enable row level security;

create table public.homework_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  homework_id uuid not null,
  file_id uuid not null,
  position smallint not null,
  -- As the file had them when it was put on, so whoever reads the piece can
  -- name its worksheet without reading the file's own row.
  name text not null,
  content_type text not null,
  added_at timestamptz not null default now(),
  -- When a change took it off the piece.
  removed_at timestamptz,
  foreign key (homework_id, school_id) references public.homework (id, school_id) on delete cascade,
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint homework_files_position_check check (position between 1 and 5)
);
comment on table public.homework_files is
  'The worksheets and photos on a piece of homework (PDF, JPEG or PNG, at most five at a time), in the teacher''s order. Written only by set_homework() and change_homework(); one taken off keeps its row with the day. Its bytes are reached through homework_file(). 20261223110000.';
create unique index homework_files_once_idx on public.homework_files (homework_id, file_id) where removed_at is null;
create index homework_files_homework_idx on public.homework_files (homework_id, school_id);
create index homework_files_file_idx on public.homework_files (file_id, school_id);
create index homework_files_school_idx on public.homework_files (school_id);
alter table public.homework_files enable row level security;

create table public.homework_not_done (
  homework_id uuid not null,
  student_id uuid not null,
  school_id uuid not null,
  marked_by uuid not null,
  marked_at timestamptz not null default now(),
  primary key (homework_id, student_id),
  foreign key (homework_id, school_id) references public.homework (id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
  foreign key (marked_by, school_id) references public.staff (id, school_id) on delete restrict
);
comment on table public.homework_not_done is
  'The children who did not do a piece of homework, as its teacher marked them from its due day on (Harsh, 22 December 2026). A row while the mark stands; taking it back removes the row, and the events ledger keeps both. Written only by mark_homework_not_done() and change_homework(); read only through homework_class(), parent_child_homework() and child_homework(), so a family reads its own child''s. 20261223110000.';
create index homework_not_done_student_idx on public.homework_not_done (student_id, school_id);
create index homework_not_done_school_idx on public.homework_not_done (school_id);
alter table public.homework_not_done enable row level security;

-- ─── §2 whose homework the signed-in person sets ─────────────────────────────

create or replace function public.groups_i_set_homework() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select g from public.groups_i_teach() as g
  union
  -- Today's substitute for one of its lessons, not someone who only sits
  -- with the class, and not on a day the calendar has closed since.
  select l.teaching_group_id
    from public.substitutions sb
    join public.my_staffing() me on me.staff_id = sb.staff_id and me.school_id = sb.school_id
    join public.lessons l on l.id = sb.lesson_id and l.school_id = sb.school_id
   where sb.on_date = (now() at time zone 'Asia/Kolkata')::date
     and sb.cancelled_at is null and sb.kind = 'substitute'
     and not public.calendar_closes_lesson(l.id, sb.on_date);
$$;
revoke execute on function public.groups_i_set_homework() from public, anon, service_role;
grant execute on function public.groups_i_set_homework() to authenticated;
comment on function public.groups_i_set_homework() is
  'The teaching groups the signed-in person sets homework for today: those they teach (groups_i_teach()), and one whose lesson they take today as its substitute. 20261223110000.';

-- ─── §3 who reads it on the staff side ───────────────────────────────────────

create policy homework_staff_read on public.homework for select to authenticated
  using (
    deleted_at is null and (
      teaching_group_id in (select public.groups_i_set_homework())
      or teaching_group_id in (select public.groups_i_see_published())
    )
  );
-- As its piece: the rule above answers for the reader.
create policy homework_files_staff_read on public.homework_files for select to authenticated
  using (removed_at is null and homework_id in (select h.id from public.homework h));
-- Nobody reads homework_not_done itself: it has no rule and no grant.
revoke all on public.homework, public.homework_files, public.homework_not_done from anon, authenticated, service_role;
grant select on public.homework, public.homework_files to authenticated;

-- ─── §4 setting, changing, deleting ──────────────────────────────────────────

-- Whether homework can be due on a day for a class: inside its year, on a day
-- its Class's own calendar is open (the whole school's, for a group drawn from
-- no Section). Called only by the functions below.
create or replace function public.homework_due_day_open(p_group uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.teaching_groups g
      join public.academic_sessions ses on ses.id = g.session_id and ses.school_id = g.school_id
     where g.id = p_group and p_day between ses.starts_on and ses.ends_on
       and case
             when exists (select 1 from public.teaching_group_sections gs
                           where gs.teaching_group_id = g.id and gs.school_id = g.school_id) then
               exists (select 1 from public.teaching_group_sections gs
                         join public.sections sec on sec.id = gs.section_id and sec.school_id = gs.school_id
                        where gs.teaching_group_id = g.id and gs.school_id = g.school_id
                          and public.class_open_on(g.school_id, sec.class_level_id, p_day))
             else public.school_open_on(g.school_id, p_day)
           end
  );
$$;
revoke execute on function public.homework_due_day_open(uuid, date) from public, anon, authenticated, service_role;

-- Whether a class has a child whose place in it lasts to a day ahead. A class
-- closed today still has its children until tonight, and from tomorrow no
-- family would read homework due later. Called only by the functions below.
create or replace function public.homework_has_children(p_group uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subject_enrollments se
     where se.teaching_group_id = p_group and se.status = 'active'
       and se.valid_from <= p_day and (se.valid_to is null or se.valid_to >= p_day)
  );
$$;
revoke execute on function public.homework_has_children(uuid, date) from public, anon, authenticated, service_role;

-- Puts the worksheets a teacher chose on a piece, in her order: files already
-- on it, or her own uploads to this school. Whatever is on it and not among
-- them comes off. Answers whether anything moved. Called only by the
-- functions below.
create or replace function public.homework_keep_files(p_homework uuid, p_school uuid, p_files uuid[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_files uuid[] := coalesce(p_files, '{}');
  v_before uuid[];
begin
  select coalesce(array_agg(hf.file_id order by hf.position, hf.added_at), '{}') into v_before
    from public.homework_files hf where hf.homework_id = p_homework and hf.removed_at is null;
  if v_files = v_before then
    return false;
  end if;
  if cardinality(v_files) > 5
     or cardinality(v_files) <> (select count(distinct x) from unnest(v_files) as x)
     or exists (
       select 1 from unnest(v_files) as x
        where not (x = any (v_before))
          and not exists (
            select 1 from public.files f
             where f.id = x and f.school_id = p_school and f.uploaded_by = (select auth.uid())
               -- A document Rahat printed is recorded under whoever issued it, but nobody
               -- uploaded it: one child's report card is never a class's worksheet.
               and split_part(f.storage_path, '/', 2) = 'uploads'
               and f.erasing_since is null and f.size_bytes <= 10485760
               and f.content_type in ('application/pdf', 'image/jpeg', 'image/png')
          )
     ) then
    raise exception 'homework takes at most five PDFs or photos of up to 10 MB, each uploaded by the person setting it'
      using errcode = 'check_violation', hint = 'homework_file';
  end if;
  update public.homework_files hf set removed_at = now()
   where hf.homework_id = p_homework and hf.removed_at is null and not (hf.file_id = any (v_files));
  update public.homework_files hf set position = o.ord
    from unnest(v_files) with ordinality as o(file_id, ord)
   where hf.homework_id = p_homework and hf.removed_at is null and hf.file_id = o.file_id and hf.position <> o.ord;
  insert into public.homework_files (school_id, homework_id, file_id, position, name, content_type)
  select p_school, p_homework, o.file_id, o.ord, f.original_name, f.content_type
    from unnest(v_files) with ordinality as o(file_id, ord)
    join public.files f on f.id = o.file_id and f.school_id = p_school
   where not (o.file_id = any (v_before));
  return true;
end;
$$;
revoke execute on function public.homework_keep_files(uuid, uuid, uuid[]) from public, anon, authenticated, service_role;

create or replace function public.set_homework(p_key uuid, p_groups uuid[], p_body text, p_due_on date, p_files uuid[] default '{}')
returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  -- Blank lines and tabs alone are no words.
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_ids uuid[] := '{}';
  v_group uuid;
  v_id uuid;
  g record;
begin
  if p_key is null then
    raise exception 'homework is set with the form''s own key' using errcode = 'check_violation';
  end if;
  -- Two presses at once take turns, so the second finds what the first set.
  perform pg_advisory_xact_lock(hashtextextended('homework:' || p_key::text, 0));
  select coalesce(array_agg(h.id order by array_position(p_groups, h.teaching_group_id)), '{}') into v_ids
    from public.homework h
   where h.request_key = p_key and h.set_by in (select me.staff_id from public.my_staffing() me);
  if cardinality(v_ids) > 0 then
    return v_ids;
  end if;
  if coalesce(cardinality(p_groups), 0) not between 1 and 20
     or cardinality(p_groups) <> (select count(distinct x) from unnest(p_groups) as x) then
    raise exception 'homework is set for one class or more, each once'
      using errcode = 'check_violation', hint = 'homework_classes';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'homework is between 1 and 2000 characters'
      using errcode = 'check_violation', hint = 'homework_words';
  end if;
  foreach v_group in array p_groups loop
    select tg.id, tg.school_id, tg.session_id into g
      from public.teaching_groups tg
     where tg.id = v_group and tg.id in (select public.groups_i_set_homework());
    if not found then
      raise exception 'only a class''s own teacher, or its substitute today, sets its homework'
        using errcode = 'insufficient_privilege', hint = 'homework_not_yours';
    end if;
    if p_due_on is null or p_due_on <= v_today or not public.homework_due_day_open(g.id, p_due_on) then
      raise exception 'homework is due on a school day after today, in the class''s year'
        using errcode = 'check_violation', hint = 'homework_due_day';
    end if;
    if not public.homework_has_children(g.id, p_due_on) then
      raise exception 'that class has no children on that day, so no family would read its homework'
        using errcode = 'check_violation', hint = 'homework_no_children';
    end if;
    insert into public.homework (school_id, teaching_group_id, session_id, body, due_on, set_by, request_key)
    values (g.school_id, g.id, g.session_id, v_body, p_due_on, public.my_staff_id(g.school_id), p_key)
    returning id into v_id;
    perform public.homework_keep_files(v_id, g.school_id, p_files);
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (g.school_id, public.my_staff_id(g.school_id), 'homework', v_id, 'homework.set',
            jsonb_build_object('teaching_group_id', g.id, 'due_on', p_due_on));
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end;
$$;
revoke execute on function public.set_homework(uuid, uuid[], text, date, uuid[]) from public, anon, service_role;
grant execute on function public.set_homework(uuid, uuid[], text, date, uuid[]) to authenticated;
comment on function public.set_homework(uuid, uuid[], text, date, uuid[]) is
  'Sets one piece of homework for each class named (all or none), by a teacher of each or its substitute today: the words, a due day after today that the class''s calendar has open, and up to five of the person''s own uploads (PDF, JPEG or PNG, up to 10 MB each). Returns the pieces'' ids in the order of the classes; the same key again returns the same pieces and sets nothing. 20261223110000.';

-- The piece a change or a delete is about, locked, if the signed-in person may
-- change it: a current teacher of its class, its substitute today, or the
-- school's admin. Called only by the two functions below.
create or replace function public.homework_to_change(p_homework uuid) returns public.homework
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework%rowtype;
begin
  select x.* into h from public.homework x
   where x.id = p_homework
     and (x.teaching_group_id in (select public.groups_i_set_homework())
          or x.school_id in (select public.schools_i_admin()))
     for update;
  if not found then
    raise exception 'only a class''s own teacher, its substitute today or the admin changes its homework'
      using errcode = 'insufficient_privilege', hint = 'homework_not_yours';
  end if;
  if h.deleted_at is not null then
    raise exception 'that homework was already deleted'
      using errcode = 'check_violation', hint = 'homework_gone';
  end if;
  return h;
end;
$$;
revoke execute on function public.homework_to_change(uuid) from public, anon, authenticated, service_role;

-- Left out, the worksheets stay as they are: only a list, an empty one too,
-- replaces them.
create or replace function public.change_homework(p_homework uuid, p_body text, p_due_on date, p_files uuid[] default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework := public.homework_to_change(p_homework);
  -- Blank lines and tabs alone are no words.
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_files_moved boolean := false;
  v_marks_off integer := 0;
begin
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'homework is between 1 and 2000 characters'
      using errcode = 'check_violation', hint = 'homework_words';
  end if;
  -- A day it already had stands, also once it has come; a new one is ahead.
  if p_due_on is null
     or (p_due_on <> h.due_on
         and (p_due_on <= (now() at time zone 'Asia/Kolkata')::date
              or not public.homework_due_day_open(h.teaching_group_id, p_due_on))) then
    raise exception 'homework is due on a school day after today, in the class''s year'
      using errcode = 'check_violation', hint = 'homework_due_day';
  end if;
  if p_due_on <> h.due_on and not public.homework_has_children(h.teaching_group_id, p_due_on) then
    raise exception 'that class has no children on that day, so no family would read its homework'
      using errcode = 'check_violation', hint = 'homework_no_children';
  end if;
  if p_files is not null then
    v_files_moved := public.homework_keep_files(h.id, h.school_id, p_files);
  end if;
  if v_body = h.body and p_due_on = h.due_on and not v_files_moved then
    return false;
  end if;
  update public.homework x
     set body = v_body, due_on = p_due_on, changed_at = now(), changed_by = public.my_staff_id(h.school_id)
   where x.id = h.id;
  -- Given a later day, nobody is late with it any more.
  if p_due_on > (now() at time zone 'Asia/Kolkata')::date then
    delete from public.homework_not_done n where n.homework_id = h.id;
    get diagnostics v_marks_off = row_count;
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (h.school_id, public.my_staff_id(h.school_id), 'homework', h.id, 'homework.changed',
          jsonb_build_object('body_before', h.body, 'due_on_before', h.due_on, 'files_changed', v_files_moved, 'not_done_taken_back', v_marks_off));
  return true;
end;
$$;
revoke execute on function public.change_homework(uuid, text, date, uuid[]) from public, anon, service_role;
grant execute on function public.change_homework(uuid, text, date, uuid[]) to authenticated;
comment on function public.change_homework(uuid, text, date, uuid[]) is
  'Changes a piece of homework''s words, due day and worksheets (the whole new list; left out, they stay as they are), by a current teacher of its class, its substitute today or the admin. What it said before is kept in the events ledger. Moved to a later day, it loses its Not done marks. Returns whether anything changed, so an unchanged piece is never marked changed. 20261223110000.';

create or replace function public.delete_homework(p_homework uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework := public.homework_to_change(p_homework);
begin
  update public.homework x set deleted_at = now(), deleted_by = public.my_staff_id(h.school_id) where x.id = h.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (h.school_id, public.my_staff_id(h.school_id), 'homework', h.id, 'homework.deleted', '{}'::jsonb);
end;
$$;
revoke execute on function public.delete_homework(uuid) from public, anon, service_role;
grant execute on function public.delete_homework(uuid) to authenticated;
comment on function public.delete_homework(uuid) is
  'Takes a piece of homework off every family''s page and every staff screen, by a current teacher of its class, its substitute today or the admin. Its row stays with who deleted it and when. 20261223110000.';

-- ─── §5 a child's homework, and whether he did it ────────────────────────────

-- The one rule for whose a piece is: the children in its class on the day it
-- is due, or today if that is still ahead. Called only by the functions below.
create or replace function public.homework_is_childs(p_school uuid, p_group uuid, p_due_on date, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subject_enrollments se
     where se.teaching_group_id = p_group and se.school_id = p_school
       and se.student_id = p_student and se.status = 'active'
       and se.valid_from <= least(p_due_on, (now() at time zone 'Asia/Kolkata')::date)
       and (se.valid_to is null or se.valid_to >= least(p_due_on, (now() at time zone 'Asia/Kolkata')::date))
  );
$$;
revoke execute on function public.homework_is_childs(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;

create or replace function public.mark_homework_not_done(p_homework uuid, p_student uuid, p_not_done boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework := public.homework_to_change(p_homework);
  v_moved integer;
begin
  if p_not_done is null then
    raise exception 'a child''s homework is marked not done, or the mark is taken back' using errcode = 'check_violation';
  end if;
  if p_not_done then
    if h.due_on > (now() at time zone 'Asia/Kolkata')::date then
      raise exception 'homework is marked not done from the day it is due'
        using errcode = 'check_violation', hint = 'homework_not_due';
    end if;
    if not public.homework_is_childs(h.school_id, h.teaching_group_id, h.due_on, p_student) then
      raise exception 'that child was not in the class on the day it was due'
        using errcode = 'check_violation', hint = 'homework_not_in_class';
    end if;
    insert into public.homework_not_done (homework_id, student_id, school_id, marked_by)
    values (h.id, p_student, h.school_id, public.my_staff_id(h.school_id))
    on conflict (homework_id, student_id) do nothing;
  else
    delete from public.homework_not_done n where n.homework_id = h.id and n.student_id = p_student;
  end if;
  get diagnostics v_moved = row_count;
  if v_moved > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (h.school_id, public.my_staff_id(h.school_id), 'homework', h.id,
            case when p_not_done then 'homework.not_done' else 'homework.not_done_taken_back' end,
            jsonb_build_object('student_id', p_student));
  end if;
  return v_moved > 0;
end;
$$;
revoke execute on function public.mark_homework_not_done(uuid, uuid, boolean) from public, anon, service_role;
grant execute on function public.mark_homework_not_done(uuid, uuid, boolean) to authenticated;
comment on function public.mark_homework_not_done(uuid, uuid, boolean) is
  'Marks one child as not having done a piece of homework, from its due day on, or takes the mark back: by a current teacher of its class, its substitute today or the admin. Returns whether anything changed, so a second press changes nothing. Rahat itself marks nobody. 20261223110000.';

create or replace function public.homework_class(p_homework uuid)
returns table (student_id uuid, full_name text, roll_no text, not_done_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.full_name, place.roll_no, n.marked_at
    from public.homework h
    join public.students s on s.school_id = h.school_id and s.archived_at is null
     and s.id in (select se.student_id from public.subject_enrollments se
                   where se.teaching_group_id = h.teaching_group_id and se.school_id = h.school_id)
     and public.homework_is_childs(h.school_id, h.teaching_group_id, h.due_on, s.id)
    -- His place on the day the piece counts him by, as homework_is_childs()
    -- does, so a later move never shows another Section's roll number. A place
    -- entered in error ends before it starts, so no day finds it.
    left join public.enrollments place
      on place.student_id = s.id and place.school_id = h.school_id and place.session_id = h.session_id
     and place.valid_from <= least(h.due_on, (now() at time zone 'Asia/Kolkata')::date)
     and (place.valid_to is null or place.valid_to >= least(h.due_on, (now() at time zone 'Asia/Kolkata')::date))
    left join public.homework_not_done n on n.homework_id = h.id and n.student_id = s.id
   where h.id = p_homework and h.deleted_at is null
     and (h.teaching_group_id in (select public.groups_i_set_homework())
          or h.school_id in (select public.schools_i_admin()))
   order by s.full_name, s.id;
$$;
revoke execute on function public.homework_class(uuid) from public, anon, service_role;
grant execute on function public.homework_class(uuid) to authenticated;
comment on function public.homework_class(uuid) is
  'The children a piece of homework is for, with the roll number each had on the day it was due (today, while that is ahead) and when each was marked Not done, for whoever may change the piece: a current teacher of its class, its substitute today or the admin. Nobody else gets a list of who did not do their homework. 20261223110000.';

-- Which pieces are on a child's page: not deleted, his by the rule above, from
-- 30 days back (counted from his last day once he has left) onwards. Called
-- only by the functions below, each of which first decides whether its caller
-- may ask.
create or replace function public.homework_for_child(p_school uuid, p_student uuid)
returns table (
  homework_id uuid,
  teaching_group_id uuid,
  subject text,
  body text,
  due_on date,
  set_by_name text,
  set_at timestamptz,
  changed_at timestamptz,
  files jsonb,
  not_done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select h.id, h.teaching_group_id, subj.name, h.body, h.due_on, st.full_name, h.created_at, h.changed_at,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', hf.id, 'name', hf.name, 'type', hf.content_type)
                            order by hf.position, hf.added_at)
             from public.homework_files hf
            where hf.homework_id = h.id and hf.school_id = h.school_id and hf.removed_at is null
         ), '[]'::jsonb),
         (select n.marked_at from public.homework_not_done n where n.homework_id = h.id and n.student_id = p_student)
    from public.homework h
    cross join today t
    join public.teaching_groups g on g.id = h.teaching_group_id and g.school_id = h.school_id
    join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
    join public.staff st on st.id = h.set_by and st.school_id = h.school_id
   where h.school_id = p_school and h.deleted_at is null
     and h.due_on >= least(t.d, coalesce(public.child_recorded_last_day(p_school, p_student), t.d)) - 30
     and public.homework_is_childs(h.school_id, h.teaching_group_id, h.due_on, p_student);
$$;
revoke execute on function public.homework_for_child(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.parent_child_homework(stu uuid)
returns table (
  homework_id uuid,
  subject text,
  body text,
  due_on date,
  set_by_name text,
  set_at timestamptz,
  changed_at timestamptz,
  files jsonb,
  not_done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select h.homework_id, h.subject, h.body, h.due_on, h.set_by_name, h.set_at, h.changed_at, h.files, h.not_done_at
    from public.students s
    cross join lateral public.homework_for_child(s.school_id, s.id) h
   where s.id = stu and s.archived_at is null and public.is_guardian_of(s.school_id, s.id)
   order by h.due_on, h.subject, h.set_at, h.homework_id;
$$;
revoke execute on function public.parent_child_homework(uuid) from public, anon, service_role;
grant execute on function public.parent_child_homework(uuid) to authenticated;
comment on function public.parent_child_homework(uuid) is
  'A confirmed parent''s read of their child''s homework, from 30 days back onwards: the subject, the words, the due day, who set it and when, when it last changed, its worksheets (fetched through homework_file()), and when his teacher marked it Not done, if she did. Only the classes he is in (homework_for_child()). Carries the confirmation gate (is_guardian_of()). 20261223110000.';

create or replace function public.child_homework(stu uuid)
returns table (
  homework_id uuid,
  subject text,
  body text,
  due_on date,
  set_by_name text,
  set_at timestamptz,
  changed_at timestamptz,
  files jsonb,
  not_done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select h.homework_id, h.subject, h.body, h.due_on, h.set_by_name, h.set_at, h.changed_at, h.files, h.not_done_at
    from public.students s
    cross join lateral public.homework_for_child(s.school_id, s.id) h
   where s.id = stu
     and (h.teaching_group_id in (select public.groups_i_set_homework())
          -- A class drawn from 4-A and 4-B is among those 4-A's Class teacher
          -- sees, through 4-A. So the child must be within her reach too, or
          -- the person reads the whole class: as marks_read asks of a mark.
          or (h.teaching_group_id in (select public.groups_i_see_published())
              and (s.id in (select public.children_in_scope('marks.see_published'))
                   or exists (
                     select 1 from public.my_responsibilities() r
                       join public.teaching_groups g on g.id = h.teaching_group_id and g.school_id = r.school_id
                      where r.code = 'examination_in_charge'
                         or (r.code in ('head_of_department', 'subject_coordinator') and r.subject_id = g.subject_id)))))
   order by h.due_on, h.subject, h.set_at, h.homework_id;
$$;
revoke execute on function public.child_homework(uuid) from public, anon, service_role;
grant execute on function public.child_homework(uuid) to authenticated;
comment on function public.child_homework(uuid) is
  'A child''s homework as his family reads it, for his page on the staff side: only of the classes the signed-in member of staff sets homework for, and of those whose published marks they see, there only of a child whose marks they see too (as marks_read decides). 20261223110000.';

-- ─── §6 the worksheets' bytes ────────────────────────────────────────────────

create or replace function public.homework_file(p_file uuid, p_student uuid default null)
returns table (storage_path text, content_type text, original_name text)
language sql stable security definer set search_path = '' as $$
  select f.storage_path, f.content_type, f.original_name
    from public.homework_files hf
    join public.homework h on h.id = hf.homework_id and h.school_id = hf.school_id
    join public.files f on f.id = hf.file_id and f.school_id = hf.school_id
   where hf.id = p_file and hf.removed_at is null and h.deleted_at is null and f.erasing_since is null
     and case
           when p_student is null then
             h.teaching_group_id in (select public.groups_i_set_homework())
             or h.teaching_group_id in (select public.groups_i_see_published())
           else h.id in (select x.homework_id from public.parent_child_homework(p_student) x)
         end;
$$;
revoke execute on function public.homework_file(uuid, uuid) from public, anon, service_role;
grant execute on function public.homework_file(uuid, uuid) to authenticated;
comment on function public.homework_file(uuid, uuid) is
  'Where one worksheet''s bytes are in workspace-files, for whoever may read its piece of homework: a member of staff, or with a child named, his confirmed family. Nothing for anyone else. 20261223110000.';

-- As 20261223060000 made it, and a worksheet: while its piece stands, and for
-- 30 days after the piece was deleted or the worksheet was taken off it, as a
-- deleted working document's upload is kept.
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
                    and coalesce(least(hf.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days');
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice, a presentation''s picture, a form signed on paper or a piece of homework (until 30 days after it was deleted) refers to the file. Called only by the documents functions.';

-- ─── §7 Quick links leave Homework to the side menu ──────────────────────────

-- Homework joins the side menu for whoever sets it, so habits' suggested Quick
-- links leave '/homework' out like the menu's other places: the function of
-- 20261223010000_fit_my_school.sql with '/homework' added to the menu's
-- places (Harsh's choice (a), 1 November 2026: a second link to a page the
-- menu already holds adds clutter and saves no tap).
-- The suggested Quick links, after a night's summary: ended when their page
-- is no longer a habit, is pinned, is already in the side menu, or has no
-- place left; one new one at most a week, into an empty place, of a page the
-- menu does not already hold.
create or replace function public.habits_suggest_links(p_user uuid, p_school uuid, p_night date, p_habits jsonb, p_links jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_register constant text := '/sections/[sectionId]/attendance';
  -- The pages the side menu's own links open (components/app/SideMenu.tsx);
  -- lib/habits/quick-links.ts MENU_PLACES is the same list, and its test
  -- holds the three together.
  c_menu constant text[] := array[
    '/', '/your-class', '/classes', '/students', '/staff', '/marks', '/homework', '/remarks', '/notices', '/messages',
    '/calendar', '/workspace', '/cover', '/timetable', '/leave', '/rules', '/admissions', '/salaries', '/fees', '/admin', '/fit', '/chats', '/memory', '/pay', '/feedback', '/me'
  ];
  v_pins integer;
  v_suggested integer;
  v_strict boolean;
  v_pick record;
begin
  -- Either exit stops every change; "Stop changing my screens" has already
  -- put the suggestions back.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school and a.kind = 'exit' and a.ended_at is null
  ) then
    return;
  end if;

  -- A suggestion goes once the person pinned its page (kept), or once no
  -- shown habit leads to it, four weeks after they stopped opening it.
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat',
         value = a.value || jsonb_build_object('ended', case when exists (
           select 1 from public.habit_arrangement p
            where p.user_id = a.user_id and p.school_id = a.school_id
              and p.kind = 'pin' and p.ended_at is null and 'link:' || p.key = a.key
         ) then 'kept' else 'gone' end)
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link'
     and (
       exists (
         select 1 from public.habit_arrangement p
          where p.user_id = a.user_id and p.school_id = a.school_id
            and p.kind = 'pin' and p.ended_at is null and 'link:' || p.key = a.key
       )
       or not exists (
         select 1 from jsonb_array_elements(p_habits) h
          where h ->> 'screen' = a.value ->> 'screen'
            and (h ->> 'subject_id') is not distinct from (a.value ->> 'subject_id')
       )
     );

  -- A page the menu already holds is never suggested (Harsh's choice (a),
  -- 1 November 2026): a suggestion of one made before that ends now.
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "in the menu"}'::jsonb
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link'
     and a.value ->> 'screen' = any (c_menu);

  -- A pin is never replaced: the suggestions keep only the places the pins
  -- leave, and the newest gives way first.
  select count(*) into v_pins from public.habit_arrangement a
   where a.user_id = p_user and a.school_id = p_school and a.kind = 'pin' and a.ended_at is null;
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "no place"}'::jsonb
   where a.id in (
     select s.id from public.habit_arrangement s
      where s.user_id = p_user and s.school_id = p_school
        and s.kind = 'change' and s.ended_at is null and s.value ->> 'slot' = 'link'
      order by s.value ->> 'night', s.id
     offset greatest(4 - v_pins, 0)
   );

  select count(*) into v_suggested from public.habit_arrangement a
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link';
  if v_pins + v_suggested >= 4 then
    return;
  end if;
  -- At most one new suggestion a week.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school
       and a.kind = 'change' and a.value ->> 'slot' = 'link'
       and (a.value ->> 'night')::date > p_night - 7
  ) then
    return;
  end if;

  -- After two suggestions put back, the bar rises from half the days to
  -- three quarters.
  v_strict := (
    select count(*) from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school
       and a.kind = 'dismissed' and a.value ->> 'slot' = 'link'
  ) >= 2;

  select l.screen, l.subject_kind, l.subject_id, l.days, l."of",
         l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '') as dest,
         h.key as habit, h.hour, h.weekday
    into v_pick
    from jsonb_to_recordset(p_links) as l(screen text, subject_kind text, subject_id uuid, days integer, "of" integer)
    cross join lateral (
      select x ->> 'key' as key, (x ->> 'hour')::integer as hour, (x ->> 'weekday')::integer as weekday
        from jsonb_array_elements(p_habits) x
       where x ->> 'screen' = l.screen and (x ->> 'subject_id') is not distinct from l.subject_id::text
       order by (x ->> 'days')::integer desc, x ->> 'key'
       limit 1
    ) h
   where l.screen <> c_register
     and l.screen <> all (c_menu)
     -- A page about one record only with its record: a visit to a Workspace
     -- document keeps no record of which (lib/habits/screens.ts), and a
     -- link to "a document" could not be opened.
     and (l.subject_id is not null or position('[' in l.screen) = 0)
     and (not v_strict or l.days * 4 >= l."of" * 3)
     and not exists (
       select 1 from public.habit_arrangement p
        where p.user_id = p_user and p.school_id = p_school and p.kind = 'pin' and p.ended_at is null
          and p.key = l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
     )
     and not exists (
       select 1 from public.habit_arrangement c
        where c.user_id = p_user and c.school_id = p_school and c.kind = 'change' and c.ended_at is null
          and c.key = 'link:' || l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
     )
     and not exists (
       select 1 from public.habit_arrangement d
        where d.user_id = p_user and d.school_id = p_school and d.kind = 'dismissed'
          and d.key = 'link:' || l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
          and (d.started_at at time zone 'Asia/Kolkata')::date > p_night - 28
     )
   order by l.days desc, l.screen, l.subject_id
   limit 1;
  if not found then
    return;
  end if;

  insert into public.habit_arrangement (school_id, user_id, kind, key, value, because)
  values (
    p_school, p_user, 'change', 'link:' || v_pick.dest,
    jsonb_strip_nulls(jsonb_build_object(
      'slot', 'link', 'screen', v_pick.screen, 'subject_kind', v_pick.subject_kind, 'subject_id', v_pick.subject_id,
      'habit', v_pick.habit, 'hour', v_pick.hour, 'weekday', v_pick.weekday, 'night', p_night
    )),
    format('Suggested because you opened it on %s of the %s days you used Rahat in the last three weeks', v_pick.days, v_pick."of")
  );
end;
$$;
revoke execute on function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb) is
  'The suggested Quick links of a member of staff after a night''s summary (decision 9): a suggestion ends once its page is pinned, is no longer a habit, or a pin needs its place; one new suggestion at most a week, into an empty place of the four, from the night''s link scores, never the register, never a page the side menu already holds (one already suggested ends, "in the menu"), never a page about one record without its record, never a page put back in the last four weeks, at three quarters of the days after two put back; nothing while an exit is in force. Called only by the habits functions.';

reset lock_timeout;
