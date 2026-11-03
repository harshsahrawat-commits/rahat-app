-- A Section's report cards reach the families in the same tap as the remarks
-- (the documents' core, pull request 11, part c; the owner's answer Q3 a of
-- 1 November 2026, "It should be after the parent-teacher meeting, because
-- that's what happens currently", and the defaults of 3 November 2026).
--
-- WHY THIS EXISTS. Part b (20261103180000) lets the principal issue a
-- Section's cards for a term, child by child, before the parent-teacher
-- meeting, so the school can print them to hand over there. Nobody can show
-- them to the families yet: release_issued_document() refuses a report card,
-- because a card carries the Class teacher's remark, and remarks reach the
-- families only when she shares them after the meeting (30 October 2026).
-- release_section_report_cards() (20261101200000) was drawn for that moment
-- before cards had terms: it shows every card of the session at once, and a
-- card issued after it stays hidden. No screen calls it.
--
-- The defaults agreed on 3 November 2026: the Class teacher's one tap after
-- the meeting shares the remarks and shows the term's issued cards; a card of
-- that term issued afterwards (a late one, or one issued again to replace
-- it) shows at once; the family sees an earlier card they had beside the new
-- one, marked replaced.
--
-- WHAT IT DOES.
--   §1 report_card_releases: one row per Section and term whose cards the
--      Class teacher showed the families. Read by the school's staff;
--      written only through share_with_families().
--   §2 share_with_families(p_section, p_term): the Class teacher's tap.
--      Shares the open remarks (share_section_remarks(), unchanged) and,
--      when a term is named, shows the families that term's printed cards of
--      the children placed in the Section today, each the newest for its
--      child (a card a printed card replaced stays hidden, so the family
--      meets only the current one), and records the release. Answers how
--      many remarks and cards it shared. One transaction: both or neither.
--      report_cards_to_show(p_section) tells her screen, term by term, how
--      many cards that tap would show, by the same rule.
--   §3 finish_issue(): a report card printed for a term already released in
--      the child's Section today, or replacing a card the family already
--      saw, shows at once.
--   §4 parent_child_documents() names a report card's term, for the
--      family's note "Aarav's report card for Term II is ready".
--   §5 release_section_report_cards() is dropped: one way to show cards.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new table nobody reads yet and a
-- new function nobody calls yet. finish_issue() does what it did and then
-- shows a card only when a release exists, and none exists until the new
-- screen makes one. parent_child_documents() gains a last column the
-- deployed app does not ask for. The deployed app never calls
-- release_section_report_cards().
--
-- HINTS raised here: remark_not_class_teacher, report_card_term.
--
-- REVERSE: supabase/reverse/20261103200000_documents_report_cards_to_families.sql.

set lock_timeout = '10s';

-- ─── §1 a Section's cards for a term, shown to the families ─────────────────

create table public.report_card_releases (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  section_id uuid not null,
  term_id uuid not null,
  released_at timestamptz not null default now(),
  released_by uuid references auth.users(id) on delete set null,
  unique (section_id, term_id),
  foreign key (section_id, school_id) references public.sections (id, school_id) on delete cascade,
  foreign key (term_id, school_id) references public.session_terms (id, school_id) on delete cascade
);
comment on table public.report_card_releases is
  'A Section''s report cards for a term, shown to the families by its Class teacher after the parent-teacher meeting (share_with_families()); a card of that term printed later for a child placed in the Section shows at once (finish_issue()). Read by the school''s staff; written only through share_with_families().';
alter table public.report_card_releases enable row level security;
create index report_card_releases_school_idx on public.report_card_releases (school_id);
create index report_card_releases_term_idx on public.report_card_releases (term_id, school_id);
create index report_card_releases_released_by_idx on public.report_card_releases (released_by);

revoke all on public.report_card_releases from anon, authenticated, service_role;
grant select on public.report_card_releases to authenticated;
create policy report_card_releases_read on public.report_card_releases for select to authenticated
  using (public.is_school_staff(school_id));

-- ─── §2 the Class teacher's tap after the meeting ───────────────────────────

create or replace function public.share_with_families(p_section uuid, p_term uuid default null)
returns table (shared_remarks integer, shown_cards integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_remarks integer;
  v_cards integer := 0;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.my_responsibilities() r
     where r.school_id = v_school and r.code = 'class_teacher' and r.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section shares with its families'
      using errcode = 'insufficient_privilege', hint = 'remark_not_class_teacher';
  end if;
  if p_term is not null and not public.report_card_term_ok(v_school, p_term) then
    raise exception 'this term is not one of the school''s current session''s'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;

  v_remarks := public.share_section_remarks(p_section);

  if p_term is not null then
    update public.issued_documents i set family_visible_from = now()
     where i.school_id = v_school and i.kind = 'report_card' and i.term_id = p_term
       and i.pdf_file_id is not null and i.family_visible_from is null
       and not exists (select 1 from public.issued_documents nxt
                        where nxt.replaces_id = i.id and nxt.pdf_file_id is not null)
       and i.student_id in (
         select e.student_id from public.enrollments e
          where e.school_id = v_school and e.section_id = p_section
            and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)
       );
    get diagnostics v_cards = row_count;
    if v_cards > 0 then
      insert into public.report_card_releases (school_id, section_id, term_id, released_by)
      values (v_school, p_section, p_term, (select auth.uid()))
      on conflict (section_id, term_id) do nothing;
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_school, public.my_staff_id(v_school), 'section', p_section, 'report_cards.released',
              jsonb_build_object('count', v_cards, 'term', p_term));
    end if;
  end if;

  return query select v_remarks, v_cards;
end;
$$;
revoke execute on function public.share_with_families(uuid, uuid) from public, anon;
grant execute on function public.share_with_families(uuid, uuid) to authenticated;
comment on function public.share_with_families(uuid, uuid) is
  'The Class teacher of a Section, after the parent-teacher meeting: shares the open remarks about the children placed in it today (share_section_remarks()) and, when a term of the current session is named, shows the families that term''s printed report cards of those children, each the newest for its child, and records the release so a card of that term printed later shows at once. Both or neither. Returns how many remarks and cards it shared.';

-- What the tap would show, for the Class teacher's screen: each term of the
-- current session with printed cards of the Section's children not yet shown,
-- by the same rule as share_with_families(), in the terms' order. Anyone else
-- gets nothing.
create or replace function public.report_cards_to_show(p_section uuid)
returns table (term_id uuid, term_name text, cards integer)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, count(*)::integer
  from public.sections sec
  join public.schools sch on sch.id = sec.school_id
  join public.issued_documents i on i.school_id = sec.school_id and i.kind = 'report_card'
  join public.session_terms t on t.id = i.term_id and t.school_id = i.school_id and t.session_id = sch.current_session_id
  where sec.id = p_section
    and exists (select 1 from public.my_responsibilities() r
                 where r.school_id = sec.school_id and r.code = 'class_teacher' and r.section_id = p_section)
    and i.pdf_file_id is not null and i.family_visible_from is null
    and not exists (select 1 from public.issued_documents nxt
                     where nxt.replaces_id = i.id and nxt.pdf_file_id is not null)
    and i.student_id in (
      select e.student_id from public.enrollments e
       where e.school_id = sec.school_id and e.section_id = p_section
         and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
         and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    )
  group by t.id, t.name, t.starts_on
  order by t.starts_on;
$$;
revoke execute on function public.report_cards_to_show(uuid) from public, anon;
grant execute on function public.report_cards_to_show(uuid) to authenticated;
comment on function public.report_cards_to_show(uuid) is
  'For the Class teacher of a Section: each term of the current session whose printed report cards of the children placed in it today are not yet shown to the families, each child''s newest only, with how many; what share_with_families() would show for that term. Anyone else gets nothing.';

-- ─── §3 a card printed after the release shows at once ──────────────────────

-- As 20261103180000 made it, and then a report card shows the family at once
-- when its term was released in the Section the child is placed in today, or
-- when it replaces a card the family already saw.
create or replace function public.finish_issue(p_issue uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  update public.issued_documents i set pdf_file_id = p_file, printed_at = now()
   where i.id = p_issue and i.pdf_file_id is null
     and exists (select 1 from public.files f where f.id = p_file and f.school_id = i.school_id
                  and f.content_type = 'application/pdf');
  if not found then
    raise exception 'this issue is already printed, or the file is not this school''s PDF'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  update public.document_issue_requests r
     set closed_at = now(), closed_by = i.issued_by, outcome = 'issued', issued_document_id = i.id
    from public.issued_documents i
   where i.id = p_issue and i.source_document_id is not null
     and r.document_id = i.source_document_id and r.school_id = i.school_id and r.closed_at is null;
  update public.report_card_requests q
     set status = 'issued', issued_document_id = i.id, reply = null, replied_by = null, replied_at = null
    from public.issued_documents i
   where i.id = p_issue and i.kind = 'report_card' and i.term_id is not null
     and q.student_id = i.student_id and q.term_id = i.term_id and q.school_id = i.school_id;
  update public.issued_documents i set family_visible_from = now()
   where i.id = p_issue and i.kind = 'report_card' and i.term_id is not null and i.family_visible_from is null
     and (
       exists (select 1 from public.report_card_releases rr
                 join public.enrollments e on e.section_id = rr.section_id and e.school_id = rr.school_id
                where rr.term_id = i.term_id and rr.school_id = i.school_id and e.student_id = i.student_id
                  and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today))
       or exists (select 1 from public.issued_documents prev
                   where prev.id = i.replaces_id and prev.family_visible_from is not null)
     );
end;
$$;
revoke execute on function public.finish_issue(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_issue(uuid, uuid) to service_role;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. A request to issue its document closes as issued, and a report card''s row for its child and term reads issued. A report card shows the family at once when its term was released in the child''s Section, or when it replaces a card the family saw. The service role only.';

-- ─── §4 the family's list names a report card's term ────────────────────────

drop function public.parent_child_documents(uuid);

-- As 20261103160000 made it, with the term a report card is for.
create function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text, term text
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number, t.name
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  left join public.issued_documents prev
         on prev.id = i.replaces_id and prev.family_visible_from is not null and prev.family_visible_from <= now()
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  left join public.session_terms t on t.id = i.term_id and t.school_id = i.school_id
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_at desc, i.number desc;
$$;
revoke execute on function public.parent_child_documents(uuid) from public, anon;
grant execute on function public.parent_child_documents(uuid) to authenticated;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too), the number of the printed correction that replaced it, and a report card''s term.';

-- ─── §5 one way to show cards ───────────────────────────────────────────────

drop function public.release_section_report_cards(uuid);

reset lock_timeout;
