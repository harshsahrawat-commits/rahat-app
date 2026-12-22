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
--      Both are written only by the functions below. A piece is never erased:
--      deleting hides it from everyone and keeps who deleted it and when.
--   §2 groups_i_set_homework(): the classes the signed-in person sets
--      homework for today: those they teach, and one whose lesson they take
--      today as its substitute.
--   §3 who reads a piece on the staff side: those teachers, and whoever
--      already sees the class's published marks (its Class teacher, the
--      principal, the in-charge, the subject's head, the office, the
--      counsellor, the admin). No new permission.
--   §4 set_homework(), change_homework() and delete_homework(). The due day
--      is a day after today, inside the class's year, on which the class's
--      own calendar is open. Setting is refused for a class with no children,
--      whom no family would read it for. Changing and deleting are any
--      current teacher of the class's, so homework stays when a teacher
--      leaves and her successor can change it, and the admin's.
--   §5 homework_for_child(), the one rule for which pieces are a child's: he
--      is in the class on the day it is due, or today if that is still ahead.
--      So from the day Dev moves from 4-A to 4-B, his family reads 4-B's and
--      nothing new of 4-A's. parent_child_homework() answers it to his
--      confirmed family (is_guardian_of(), with its 90 days after he leaves),
--      child_homework() to staff, for the classes §3 lets them read.
--   §6 homework_file(): where a worksheet's bytes are, for whoever may read
--      its piece; Rahat's server fetches them. documents_file_in_use() counts
--      a worksheet, so the clock keeps it while its piece stands and for 30
--      days after the piece, or the worksheet, was taken away.
--
-- WHAT IT DOES NOT DO. No page lists homework by teacher: the principal and
-- the admin meet it on a child's own page, as his family does. No AI model
-- reads or writes homework.
--
-- REFUSALS carry a hint the screens put into words: homework_not_yours,
-- homework_words, homework_due_day, homework_no_children, homework_classes,
-- homework_file, homework_gone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds two tables and functions, and
-- replaces documents_file_in_use() with a wider answer. The deployed app
-- reads none of it.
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
  constraint homework_body_check check (body = btrim(body) and char_length(body) between 1 and 2000),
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
revoke all on public.homework, public.homework_files from anon, authenticated, service_role;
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
               and f.erasing_since is null
               and f.content_type in ('application/pdf', 'image/jpeg', 'image/png')
          )
     ) then
    raise exception 'homework takes at most five PDFs or photos, each uploaded by the person setting it'
      using errcode = 'check_violation', hint = 'homework_file';
  end if;
  update public.homework_files hf set removed_at = now()
   where hf.homework_id = p_homework and hf.removed_at is null and not (hf.file_id = any (v_files));
  update public.homework_files hf set position = o.ord
    from unnest(v_files) with ordinality as o(file_id, ord)
   where hf.homework_id = p_homework and hf.removed_at is null and hf.file_id = o.file_id and hf.position <> o.ord;
  insert into public.homework_files (school_id, homework_id, file_id, position)
  select p_school, p_homework, o.file_id, o.ord
    from unnest(v_files) with ordinality as o(file_id, ord)
   where not (o.file_id = any (v_before));
  return true;
end;
$$;
revoke execute on function public.homework_keep_files(uuid, uuid, uuid[]) from public, anon, authenticated, service_role;

create or replace function public.set_homework(p_groups uuid[], p_body text, p_due_on date, p_files uuid[] default '{}')
returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_body text := btrim(coalesce(p_body, ''));
  v_ids uuid[] := '{}';
  v_group uuid;
  v_id uuid;
  g record;
begin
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
    if not exists (
      select 1 from public.subject_enrollments se
       where se.teaching_group_id = g.id and se.school_id = g.school_id and se.status = 'active'
         and se.valid_from <= p_due_on and (se.valid_to is null or se.valid_to >= v_today)
    ) then
      raise exception 'that class has no children, so no family would read its homework'
        using errcode = 'check_violation', hint = 'homework_no_children';
    end if;
    insert into public.homework (school_id, teaching_group_id, session_id, body, due_on, set_by)
    values (g.school_id, g.id, g.session_id, v_body, p_due_on, public.my_staff_id(g.school_id))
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
revoke execute on function public.set_homework(uuid[], text, date, uuid[]) from public, anon, service_role;
grant execute on function public.set_homework(uuid[], text, date, uuid[]) to authenticated;
comment on function public.set_homework(uuid[], text, date, uuid[]) is
  'Sets one piece of homework for each class named (all or none), by a teacher of each or its substitute today: the words, a due day after today that the class''s calendar has open, and up to five of the person''s own uploads (PDF, JPEG, PNG). Returns the pieces'' ids in the order of the classes. 20261223110000.';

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

create or replace function public.change_homework(p_homework uuid, p_body text, p_due_on date, p_files uuid[] default '{}')
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework := public.homework_to_change(p_homework);
  v_body text := btrim(coalesce(p_body, ''));
  v_files_moved boolean;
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
  v_files_moved := public.homework_keep_files(h.id, h.school_id, p_files);
  if v_body = h.body and p_due_on = h.due_on and not v_files_moved then
    return false;
  end if;
  update public.homework x
     set body = v_body, due_on = p_due_on, changed_at = now(), changed_by = public.my_staff_id(h.school_id)
   where x.id = h.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (h.school_id, public.my_staff_id(h.school_id), 'homework', h.id, 'homework.changed',
          jsonb_build_object('body_before', h.body, 'due_on_before', h.due_on, 'files_changed', v_files_moved));
  return true;
end;
$$;
revoke execute on function public.change_homework(uuid, text, date, uuid[]) from public, anon, service_role;
grant execute on function public.change_homework(uuid, text, date, uuid[]) to authenticated;
comment on function public.change_homework(uuid, text, date, uuid[]) is
  'Changes a piece of homework''s words, due day and worksheets (the whole new list), by a current teacher of its class, its substitute today or the admin. What it said before is kept in the events ledger. Returns whether anything changed, so an unchanged piece is never marked changed. 20261223110000.';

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

-- ─── §5 a child's homework ───────────────────────────────────────────────────

-- The one rule for which pieces are a child's: not deleted, for a class he is
-- in on the day it is due, or today if that is still ahead. From 30 days
-- back (counted from his last day once he has left) onwards. Called only by
-- the functions below, each of which first decides whether its caller may ask.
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
  files jsonb
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select h.id, h.teaching_group_id, subj.name, h.body, h.due_on, st.full_name, h.created_at, h.changed_at,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', hf.id, 'name', f.original_name, 'type', f.content_type)
                            order by hf.position, hf.added_at)
             from public.homework_files hf
             join public.files f on f.id = hf.file_id and f.school_id = hf.school_id
            where hf.homework_id = h.id and hf.school_id = h.school_id and hf.removed_at is null
         ), '[]'::jsonb)
    from public.homework h
    cross join today t
    join public.teaching_groups g on g.id = h.teaching_group_id and g.school_id = h.school_id
    join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
    join public.staff st on st.id = h.set_by and st.school_id = h.school_id
   where h.school_id = p_school and h.deleted_at is null
     and h.due_on >= least(t.d, coalesce(public.child_recorded_last_day(p_school, p_student), t.d)) - 30
     and exists (
       select 1 from public.subject_enrollments se
        where se.teaching_group_id = h.teaching_group_id and se.school_id = h.school_id
          and se.student_id = p_student and se.status = 'active'
          and se.valid_from <= least(h.due_on, t.d)
          and (se.valid_to is null or se.valid_to >= least(h.due_on, t.d))
     );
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
  files jsonb
)
language sql stable security definer set search_path = '' as $$
  select h.homework_id, h.subject, h.body, h.due_on, h.set_by_name, h.set_at, h.changed_at, h.files
    from public.students s
    cross join lateral public.homework_for_child(s.school_id, s.id) h
   where s.id = stu and s.archived_at is null and public.is_guardian_of(s.school_id, s.id)
   order by h.due_on, h.subject, h.set_at, h.homework_id;
$$;
revoke execute on function public.parent_child_homework(uuid) from public, anon, service_role;
grant execute on function public.parent_child_homework(uuid) to authenticated;
comment on function public.parent_child_homework(uuid) is
  'A confirmed parent''s read of their child''s homework, from 30 days back onwards: the subject, the words, the due day, who set it and when, when it last changed, and its worksheets (fetched through homework_file()). Only the classes he is in (homework_for_child()). Carries the confirmation gate (is_guardian_of()). 20261223110000.';

create or replace function public.child_homework(stu uuid)
returns table (
  homework_id uuid,
  subject text,
  body text,
  due_on date,
  set_by_name text,
  set_at timestamptz,
  changed_at timestamptz,
  files jsonb
)
language sql stable security definer set search_path = '' as $$
  select h.homework_id, h.subject, h.body, h.due_on, h.set_by_name, h.set_at, h.changed_at, h.files
    from public.students s
    cross join lateral public.homework_for_child(s.school_id, s.id) h
   where s.id = stu
     and (h.teaching_group_id in (select public.groups_i_set_homework())
          or h.teaching_group_id in (select public.groups_i_see_published()))
   order by h.due_on, h.subject, h.set_at, h.homework_id;
$$;
revoke execute on function public.child_homework(uuid) from public, anon, service_role;
grant execute on function public.child_homework(uuid) to authenticated;
comment on function public.child_homework(uuid) is
  'A child''s homework as his family reads it, for his page on the staff side: only of the classes whose homework the signed-in member of staff may read. 20261223110000.';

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

-- As 20261112200000 made it, and a worksheet: while its piece stands, and for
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
      or exists (select 1 from public.homework_files hf
                   join public.homework h on h.id = hf.homework_id and h.school_id = hf.school_id
                  where hf.file_id = p_file
                    and coalesce(least(hf.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days');
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice, a presentation''s picture or a piece of homework (until 30 days after it was deleted) refers to the file. Called only by the documents functions.';

reset lock_timeout;
