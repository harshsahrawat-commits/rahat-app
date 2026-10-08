-- The public lists: what a school puts up for everyone about its Nursery, KG
-- and Class I admissions, on the dates of its own scheme, and the email that
-- tells each family its child's place on the first list.
--
-- WHY THIS EXISTS. Step 17 of the paperless admissions plan
-- (docs/admissions.md). Delhi's circular of 22 November 2025 has schools put
-- up the list of children who applied, then every applicant's points
-- criterion by criterion, then the first list with its waiting list and the
-- points (schedule, paragraphs 2 and 12), and give notice of a draw of lots
-- on their website (paragraph 16). Until now a published list was seen only
-- by the school's staff. The owner decided (8 October 2026):
--   1. All three are put up, each from the date the school set in its scheme
--      ("List of applicants put up", "Every applicant's points put up", the
--      first list).
--   2. The first list goes up on its own day, even when the office publishes
--      it a day or two before to check it.
--   3. Each family is emailed its child's place and points when the first
--      list goes up. Rahat has no scheduled jobs, so the email goes when the
--      office publishes on or after that day, or from the Lists page that day.
-- And by default: on the school's public QR page; each child by name and
-- reference with the points of each criterion (a refused claim counts 0, as
-- the points do); a draw shown until it is held, with no names.
--
-- WHAT IT DOES.
--   entry_public_lists(slug)  for Rahat's server only (the service role, as
--     admission_public_page): the school's published schemes until their
--     closing day, and for each entry Class what is up today in India and
--     nothing before its day: the children who applied (from
--     applicants_uploaded), their points as they stand (from
--     points_uploaded; a claim still being checked says so), the first list
--     (from first_list, once the office has published it), and the draws not
--     held yet. The children are the applications not declined or withdrawn.
--   entry_lists.notice_*  when the families were emailed their places, and
--     how many emails went.
--   start_entry_list_notice(list)  for whoever holds pupils.admit: claims the
--     email to the families once the list is up (published, and its day has
--     come), so two presses do not send it twice; a start that never finished
--     can be taken again after fifteen minutes.
--   note_entry_list_notice(list, sent, failed)  the same people: how many
--     families the email reached.
--
-- Nothing here changes what the deployed app reads or writes: entry_lists
-- gains four empty columns, and the functions are new.
--
-- HINTS raised here: entry_lists_not_allowed, entry_list_not_published,
-- entry_list_not_public, entry_list_notice_unstarted.

-- ─── the families' email ────────────────────────────────────────────────────

alter table public.entry_lists
  add column notice_started_at timestamptz,
  add column notice_sent integer check (notice_sent >= 0),
  add column notice_failed integer check (notice_failed >= 0),
  add column noticed_at timestamptz,
  add constraint entry_lists_notice_after_publishing check (notice_started_at is null or status = 'published');
comment on column public.entry_lists.notice_started_at is
  'When the email telling each family its child''s place began to go. docs/admissions.md, step 17.';
comment on column public.entry_lists.noticed_at is
  'When the email to the families finished, with notice_sent and notice_failed counting the families. docs/admissions.md, step 17.';

create or replace function public.start_entry_list_notice(p_list_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.entry_lists;
  v_day date;
begin
  select * into v_list from public.entry_lists where id = p_list_id for update;
  if not found or not public.has_ability(v_list.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children email the families' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if v_list.status <> 'published' then
    raise exception 'the list is not published' using errcode = 'check_violation', hint = 'entry_list_not_published';
  end if;
  select s.starts_on into v_day from public.entry_scheme_steps s where s.scheme_id = v_list.scheme_id and s.step = 'first_list';
  if v_day is null or (now() at time zone 'Asia/Kolkata')::date < v_day then
    raise exception 'the list is not up until its day' using errcode = 'check_violation', hint = 'entry_list_not_public';
  end if;
  -- Once only; a start that never finished (the server stopped mid-way) can be taken again.
  if v_list.noticed_at is not null
     or (v_list.notice_started_at is not null and v_list.notice_started_at > now() - interval '15 minutes') then
    return false;
  end if;
  update public.entry_lists set notice_started_at = now() where id = p_list_id;
  return true;
end;
$$;
revoke execute on function public.start_entry_list_notice(uuid) from public, anon;
grant execute on function public.start_entry_list_notice(uuid) to authenticated;
comment on function public.start_entry_list_notice(uuid) is
  'For whoever holds pupils.admit: claims the email to each family of a published first list once its day has come; false when it has gone or is going. docs/admissions.md, step 17.';

create or replace function public.note_entry_list_notice(p_list_id uuid, p_sent integer, p_failed integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.entry_lists;
begin
  select * into v_list from public.entry_lists where id = p_list_id for update;
  if not found or not public.has_ability(v_list.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children email the families' using errcode = 'insufficient_privilege', hint = 'entry_lists_not_allowed';
  end if;
  if v_list.notice_started_at is null then
    raise exception 'the email to the families was not started' using errcode = 'check_violation', hint = 'entry_list_notice_unstarted';
  end if;
  update public.entry_lists
  set notice_sent = greatest(coalesce(p_sent, 0), 0), notice_failed = greatest(coalesce(p_failed, 0), 0), noticed_at = now()
  where id = p_list_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_list.school_id, public.my_staff_id(v_list.school_id), 'entry_list', p_list_id, 'entry_list.noticed',
          jsonb_build_object('sent', greatest(coalesce(p_sent, 0), 0), 'failed', greatest(coalesce(p_failed, 0), 0)));
end;
$$;
revoke execute on function public.note_entry_list_notice(uuid, integer, integer) from public, anon;
grant execute on function public.note_entry_list_notice(uuid, integer, integer) to authenticated;
comment on function public.note_entry_list_notice(uuid, integer, integer) is
  'For whoever holds pupils.admit: records how many families the email of a first list reached. docs/admissions.md, step 17.';

-- ─── what everyone may see ──────────────────────────────────────────────────

create or replace function public.entry_public_lists(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sch as (
    select s.id, s.name, s.slug from public.schools s where s.slug = p_slug
  ), today as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ), schemes as (
    select e.id, e.school_id, s.name as session_name, s.starts_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'forms_close') as forms_close,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'applicants_uploaded') as applicants_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'points_uploaded') as points_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'first_list') as first_list_on,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'first_queries') as queries_from,
           (select st.ends_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'first_queries') as queries_until,
           (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = e.id and st.step = 'closing') as closing
    from public.entry_schemes e
    join sch on sch.id = e.school_id
    join public.academic_sessions s on s.id = e.session_id and s.school_id = e.school_id
    where e.status = 'published' and s.archived_at is null
  )
  select case when not exists (select 1 from sch) then null else jsonb_build_object(
    'school', (select jsonb_build_object('name', sch.name, 'slug', sch.slug) from sch),
    -- The school's own words for Class and Section (lib/terms.ts).
    'settings', coalesce((
      select jsonb_agg(jsonb_build_object('key', ss.key, 'value', ss.value))
      from public.school_settings ss join sch on sch.id = ss.school_id
      where ss.key in ('term_for_class', 'term_for_section')
    ), '[]'::jsonb),
    'today', (select d from today),
    'schemes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'session', x.session_name,
               'forms_close', x.forms_close,
               'applicants_on', x.applicants_on,
               'points_on', x.points_on,
               'first_list_on', x.first_list_on,
               'queries_from', x.queries_from,
               'queries_until', x.queries_until,
               'closing', x.closing,
               'criteria', coalesce((
                 select jsonb_agg(c.kind order by c.sort_order) from public.entry_criteria c where c.scheme_id = x.id
               ), '[]'::jsonb),
               'classes', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', k.class_level_id,
                          'name', cl.name,
                          'seats', k.seats,
                          'general_fill', k.general_fill,
                          'groups', coalesce((
                            select jsonb_agg(jsonb_build_object('kind', g.kind, 'seats', g.seats, 'fill', g.fill)
                                             order by array_position(array['sibling', 'alumni', 'staff_child', 'management'], g.kind))
                            from public.entry_seat_groups g
                            where g.scheme_id = x.id and g.class_level_id = k.class_level_id
                          ), '[]'::jsonb),
                          -- Up today: the first list once published and its day has come;
                          -- otherwise the points, or the children who applied, from their days.
                          'stage', case
                            when x.first_list_on <= (select d from today) and l.status = 'published' then 'list'
                            when x.points_on <= (select d from today) then 'points'
                            when x.applicants_on <= (select d from today) then 'applicants'
                            else 'none' end,
                          'list_due', x.first_list_on <= (select d from today) and l.status is distinct from 'published',
                          'published_at', case when x.first_list_on <= (select d from today) and l.status = 'published' then l.published_at end,
                          'children', case
                            when x.first_list_on <= (select d from today) and l.status = 'published' then coalesce((
                              select jsonb_agg(jsonb_build_object(
                                       'reference', a.reference, 'first_name', a.first_name, 'last_name', a.last_name,
                                       'seat_group', en.seat_group, 'applied_group', en.applied_group,
                                       'points', en.points,
                                       -- Each criterion's points as the list was built; a refused claim is 0.
                                       'breakdown', coalesce((
                                         select jsonb_agg(jsonb_build_object('kind', b.v->>'kind', 'points', (b.v->>'points')::integer) order by b.n)
                                         from jsonb_array_elements(en.breakdown) with ordinality as b(v, n)
                                       ), '[]'::jsonb),
                                       'twin_set', en.twin_set, 'outcome', en.outcome, 'place', en.place)
                                     order by a.reference)
                              from public.entry_list_entries en
                              join public.admission_applications a on a.id = en.application_id and a.school_id = en.school_id
                              where en.list_id = l.id
                            ), '[]'::jsonb)
                            when x.applicants_on <= (select d from today) or x.points_on <= (select d from today) then coalesce((
                              select jsonb_agg(jsonb_build_object(
                                       'reference', a.reference, 'first_name', a.first_name, 'last_name', a.last_name,
                                       'applied_group', a.entry_group)
                                     || case when x.points_on <= (select d from today) then jsonb_build_object(
                                          'points', coalesce((
                                            select sum(case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end)
                                            from public.admission_application_claims c
                                            left join public.entry_criterion_options o on o.id = c.option_id
                                            left join public.entry_criterion_options po on po.id = c.placed_option_id
                                            where c.application_id = a.id
                                          ), 0),
                                          'breakdown', coalesce((
                                            select jsonb_agg(jsonb_build_object(
                                                     'kind', c.kind,
                                                     'points', case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end,
                                                     'checking', c.status = 'unchecked')
                                                   order by coalesce(cr.sort_order, 999), c.kind)
                                            from public.admission_application_claims c
                                            left join public.entry_criteria cr on cr.scheme_id = c.scheme_id and cr.kind = c.kind
                                            left join public.entry_criterion_options o on o.id = c.option_id
                                            left join public.entry_criterion_options po on po.id = c.placed_option_id
                                            where c.application_id = a.id
                                          ), '[]'::jsonb))
                                        else '{}'::jsonb end
                                     order by lower(a.first_name || ' ' || coalesce(a.last_name, '')), a.reference)
                              from public.admission_applications a
                              where a.entry_scheme_id = x.id and a.class_level_id = k.class_level_id
                                and a.status not in ('declined', 'withdrawn')
                            ), '[]'::jsonb)
                            else '[]'::jsonb end
                        ) order by cl.sort_order, cl.name)
                 from public.entry_scheme_classes k
                 join public.class_levels cl on cl.id = k.class_level_id
                 left join public.entry_lists l on l.scheme_id = x.id and l.class_level_id = k.class_level_id and l.round = 'first'
                 where k.scheme_id = x.id
               ), '[]'::jsonb),
               -- Draws not held yet, from their scheduling until their day ends.
               'draws', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'class', cl.name, 'seat_group', dr.seat_group, 'kind', dr.kind, 'points', dr.points,
                          'held_at', dr.held_at, 'place', dr.place)
                        order by dr.held_at, cl.sort_order, dr.seat_group)
                 from public.entry_draws dr
                 join public.class_levels cl on cl.id = dr.class_level_id
                 where dr.scheme_id = x.id
                   and not exists (select 1 from public.entry_draw_results r where r.draw_id = dr.id)
                   and (dr.held_at at time zone 'Asia/Kolkata')::date >= (select d from today)
               ), '[]'::jsonb)
             ) order by x.starts_on)
      from schemes x
      where x.closing >= (select d from today)
    ), '[]'::jsonb)
  ) end;
$$;
revoke execute on function public.entry_public_lists(text) from public, anon, authenticated;
grant execute on function public.entry_public_lists(text) to service_role;
comment on function public.entry_public_lists(text) is
  'For Rahat''s server only: a school''s entry-level lists as they are up today in India (the children who applied, their points, the first list) and its draws not held yet, each from its own day. docs/admissions.md, step 17.';
