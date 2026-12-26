-- Last year's report cards can still be issued and shown to families after the
-- school year has changed (#1649; the coordinator, 22 December 2026).
--
-- WHY THIS EXISTS. A report card could be issued, typed on and shown only for a
-- term of the current session. Once somebody starts the new session (the admin,
-- or the principal where the school gave them that, 20261225010000), a final
-- card not yet issued could no longer be issued, and one issued but not shown
-- never reached the family.
--
-- WHAT IT DOES.
--   §1 Says which year is "last year" (report_card_last_year()) and which
--      Section each child ended it in (last_years_card_places()).
--   §2 Showing: last year's Class teacher of the Section, or the admin, shows
--      its families the cards issued and not shown yet. The admin may, because
--      a Class teacher can have left the school by then.
--   §3 Issuing: whoever issues report cards still issues last year's, sent or
--      not, and types what is missing. The Class teacher's own part, typing and
--      sending, ends with the year: she no longer reads those children's
--      records, and this gives none of them back. So a card of last year's is
--      not sent back to her either.
--      (In §2 too) final_cards_not_sent(): the Sections whose final cards are not
--      with the principal yet, for the line whoever issues reads in the week
--      before the year ends.
--   §4 The family's list of a child's documents names the year of a card that is
--      not the present year's ("2025-26 · Final term"), so last year's final card
--      never reads like this year's.
--
-- Only the year just before stays open, and it closes once the year after it has
-- ended too, whether or not anybody has started the next one by then. A year the
-- school has archived is closed, and no older one opens in its place. This
-- year's cards work as they did. Nothing here changes who reads a child's marks,
-- attendance, remarks or details.

set lock_timeout = '10s';

-- ─── §1 last year, and where each child ended it ────────────────────────────

-- The school year whose cards stay open after it: the latest year before the
-- current one that has ended; or the current one itself once it has ended and
-- nobody has started the next one yet. That year is picked first and only then
-- asked whether it is archived, so archiving it opens no older year. As the
-- person, so a stranger to the school reads nothing.
create or replace function public.report_card_last_year(p_school uuid) returns uuid
language sql stable security invoker set search_path = '' as $$
  select ses.id
    from public.schools sch
    join public.academic_sessions cur on cur.id = sch.current_session_id
    join lateral (
      select s.id, s.archived_at
        from public.academic_sessions s
       where s.school_id = sch.id
         -- Ended, and not only earlier than the current one: the current session can
         -- lie ahead (a school's first session, or a start date corrected later).
         and s.ends_on < (now() at time zone 'Asia/Kolkata')::date
         and (s.ends_on < cur.starts_on or s.id = cur.id)
       order by s.ends_on desc, s.id
       limit 1
    ) ses on ses.archived_at is null
   where sch.id = p_school;
$$;
revoke execute on function public.report_card_last_year(uuid) from public, anon;
grant execute on function public.report_card_last_year(uuid) to authenticated;
comment on function public.report_card_last_year(uuid) is
  'The school year whose report cards stay open after it: the latest one before the current session that has ended, or the current session itself once it has ended; never a year still running, and none once that year is archived. Read as the person. (#1649)';

-- The Section each child ended last year in, for all the school, one Section or
-- the children named. A child who moved Section during the year is in the later
-- one; one who left the school before its last day is in none.
create or replace function public.last_years_card_places(p_school uuid, p_section uuid default null, p_students uuid[] default null)
returns table (student_id uuid, section_id uuid, roll_no text)
language sql stable security invoker set search_path = '' as $$
  select distinct on (e.student_id) e.student_id, e.section_id, e.roll_no
    from public.academic_sessions ses
    join public.enrollments e on e.session_id = ses.id and e.school_id = ses.school_id
   where ses.id = (select public.report_card_last_year(p_school)) and ses.school_id = p_school
     and (p_section is null or e.section_id = p_section)
     and (p_students is null or e.student_id = any(p_students))
     and (e.status in ('active', 'promoted', 'repeated', 'completed')
          or (e.status = 'withdrawn' and e.valid_to >= ses.ends_on))
     and not exists (select 1 from public.enrollments l
                      where l.student_id = e.student_id and l.session_id = e.session_id
                        and l.status <> 'entered_in_error' and l.valid_from > e.valid_from)
   order by e.student_id, e.valid_from desc;
$$;
revoke execute on function public.last_years_card_places(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.last_years_card_places(uuid, uuid, uuid[]) to authenticated;
comment on function public.last_years_card_places(uuid, uuid, uuid[]) is
  'The Section each child ended last year in (report_card_last_year()), with the roll number: for the whole school, one Section, or the children named. The later Section for a child who moved; no row for one who left before the year''s last day. Read as the person, by the rule on places. (#1649)';

-- Whether a term's cards may be issued now: the current session's, or last year's.
create or replace function public.report_card_term_open(s uuid, p_term uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.report_card_term_ok(s, p_term)
      or exists (select 1 from public.session_terms t
                  where t.id = p_term and t.school_id = s and t.session_id = public.report_card_last_year(s));
$$;
revoke execute on function public.report_card_term_open(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.report_card_term_open(uuid, uuid) is
  'Whether a term is one of the school''s current session''s or of last year''s (report_card_last_year()). Called only by the report card functions. (#1649)';

-- ─── §2 showing last year's cards ───────────────────────────────────────────

-- Whether the signed-in person shows a last year's Section's cards: its Class
-- teacher on that year's last day, still at the school; or the admin.
create or replace function public.shows_last_years_cards(p_section uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.sections sec
      join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
     where sec.id = p_section and ses.id = public.report_card_last_year(sec.school_id)
       and (public.is_admin(sec.school_id)
            or exists (select 1 from public.responsibility_assignments ra
                         join public.my_staffing() me on me.staff_id = ra.staff_id and me.school_id = ra.school_id
                        where ra.school_id = sec.school_id and ra.section_id = sec.id and ra.code = 'class_teacher'
                          and ra.valid_from <= ses.ends_on and (ra.valid_to is null or ra.valid_to >= ses.ends_on))));
$$;
revoke execute on function public.shows_last_years_cards(uuid) from public, anon, authenticated, service_role;
comment on function public.shows_last_years_cards(uuid) is
  'Internal: whether the signed-in person shows this Section of last year''s its report cards: its Class teacher on that year''s last day, still at the school, or the admin. (#1649)';

create or replace function public.last_years_cards_to_show(p_school uuid)
returns table (section_id uuid, class_name text, class_short_name text, section_name text,
               session_name text, session_ends_on date, term_id uuid, term_name text, cards integer)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select sec.id, cl.name as class_name, cl.short_name, cl.sort_order, sec.name, ses.id as session_id, ses.name as session_name, ses.ends_on
      from public.sections sec
      join public.academic_sessions ses on ses.id = sec.session_id
      join public.class_levels cl on cl.id = sec.class_level_id
     where sec.school_id = p_school and sec.session_id = (select public.report_card_last_year(p_school))
       and public.shows_last_years_cards(sec.id)
  )
  select m.id, m.class_name, m.short_name, m.name, m.session_name, m.ends_on, t.id, t.name, count(*)::integer
    from public.last_years_card_places(p_school) p
    join mine m on m.id = p.section_id
    join public.session_terms t on t.session_id = m.session_id and t.school_id = p_school
    join public.issued_documents i on i.school_id = p_school and i.kind = 'report_card' and i.term_id = t.id and i.student_id = p.student_id
   where i.pdf_file_id is not null and i.family_visible_from is null
     and not exists (select 1 from public.issued_documents nxt where nxt.replaces_id = i.id and nxt.pdf_file_id is not null)
   group by m.id, m.class_name, m.short_name, m.sort_order, m.name, m.session_name, m.ends_on, t.id, t.name, t.starts_on
   order by m.sort_order, m.name, m.id, t.starts_on;
$$;
revoke execute on function public.last_years_cards_to_show(uuid) from public, anon, service_role;
grant execute on function public.last_years_cards_to_show(uuid) to authenticated;
comment on function public.last_years_cards_to_show(uuid) is
  'Last year''s report cards issued and not shown to the families yet, counted by Section and term, for whoever shows them (shows_last_years_cards()): the Section''s Class teacher at the end of that year, and the admin. Nothing for anyone else. (#1649)';

create or replace function public.show_last_years_report_cards(p_section uuid, p_term uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_session uuid;
  v_cards integer;
begin
  select sec.school_id, sec.session_id into v_school, v_session from public.sections sec where sec.id = p_section;
  if v_school is null or not coalesce(public.is_school_staff(v_school), false)
     or (v_session = public.report_card_last_year(v_school) and not public.shows_last_years_cards(p_section)) then
    raise exception 'last year''s cards are shown by the Section''s Class teacher of that year, or the admin'
      using errcode = 'insufficient_privilege', hint = 'report_cards_not_yours_to_show';
  end if;
  if v_session is distinct from public.report_card_last_year(v_school)
     or not exists (select 1 from public.session_terms t where t.id = p_term and t.school_id = v_school and t.session_id = v_session) then
    raise exception 'the Section and the term are not last year''s'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;

  update public.issued_documents i set family_visible_from = now()
   where i.school_id = v_school and i.kind = 'report_card' and i.term_id = p_term
     and i.pdf_file_id is not null and i.family_visible_from is null
     and not exists (select 1 from public.issued_documents nxt where nxt.replaces_id = i.id and nxt.pdf_file_id is not null)
     and i.student_id in (select p.student_id from public.last_years_card_places(v_school, p_section) p);
  get diagnostics v_cards = row_count;
  if v_cards > 0 then
    insert into public.report_card_releases (school_id, section_id, term_id, released_by)
    values (v_school, p_section, p_term, (select auth.uid()))
    on conflict (section_id, term_id) do nothing;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, public.my_staff_id(v_school), 'section', p_section, 'report_cards.released',
            jsonb_build_object('count', v_cards, 'term', p_term));
  end if;
  return v_cards;
end;
$$;
revoke execute on function public.show_last_years_report_cards(uuid, uuid) from public, anon, service_role;
grant execute on function public.show_last_years_report_cards(uuid, uuid) to authenticated;
comment on function public.show_last_years_report_cards(uuid, uuid) is
  'Shows the families a last year''s Section''s report cards for a term, each child''s newest printed one, after the school year has changed; answers how many. Its Class teacher at the end of that year, still at the school, or the admin. Remarks are not touched. A card issued later for the same Section and term then shows at once (finish_issue()). (#1649)';

comment on table public.report_card_releases is
  'A Section''s report cards for a term, shown to the families: by its Class teacher after the parent-teacher meeting (share_with_families()), or, once the school year has changed, by last year''s Class teacher of the Section or the admin (show_last_years_report_cards()). A card of that term printed later for a child of the Section shows at once (finish_issue()). Read by the school''s staff; written only through those two functions.';

-- For whoever issues, in the week before the year ends: the Sections where a
-- child's card for the year's last term is neither with them nor issued. A
-- school that sent and issued no card on Rahat this year hears nothing.
create or replace function public.final_cards_not_sent(p_school uuid)
returns table (section_id uuid, class_name text, class_short_name text, section_name text, cards integer)
language sql stable security definer set search_path = '' as $$
  with final as (
    select t.id, t.session_id, t.starts_on, t.ends_on
      from public.schools sch
      join public.session_terms t on t.school_id = sch.id and t.session_id = sch.current_session_id
     where sch.id = p_school
     order by t.starts_on desc
     limit 1
  )
  select sec.id, cl.name, cl.short_name, sec.name, count(*)::integer
    from final
    join public.enrollments e on e.school_id = p_school and e.session_id = final.session_id
     and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    join public.sections sec on sec.id = e.section_id
    join public.class_levels cl on cl.id = sec.class_level_id
   -- Rahat has a card for this Class (lib/documents/hpc.ts), the Class keeps no
   -- progress card in its place, and the child was here in that term.
   where cl.standard_level is not null
     and cl.id not in (select public.progress_card_classes(p_school))
     and exists (select 1 from public.enrollments then_in
                  where then_in.student_id = e.student_id and then_in.school_id = p_school and then_in.session_id = final.session_id
                    and then_in.status <> 'entered_in_error'
                    and then_in.valid_from <= final.ends_on and (then_in.valid_to is null or then_in.valid_to >= final.starts_on))
     and (public.is_admin(p_school)
          or (public.is_school_staff(p_school) and sec.id in (select public.sections_in_scope('reports.issue'))))
     and (exists (select 1 from public.report_card_requests q
                    join public.session_terms t on t.id = q.term_id
                   where q.school_id = p_school and t.session_id = final.session_id)
          or exists (select 1 from public.issued_documents i
                       join public.session_terms t on t.id = i.term_id
                      where i.school_id = p_school and i.kind = 'report_card' and i.pdf_file_id is not null
                        and t.session_id = final.session_id))
     and not exists (select 1 from public.report_card_requests q
                      where q.student_id = e.student_id and q.term_id = final.id and q.status in ('waiting', 'issued'))
     and not exists (select 1 from public.issued_documents i
                      where i.school_id = p_school and i.kind = 'report_card' and i.student_id = e.student_id
                        and i.term_id = final.id and i.pdf_file_id is not null)
   group by sec.id, cl.name, cl.short_name, cl.sort_order, sec.name
   order by cl.sort_order, sec.name, sec.id;
$$;
revoke execute on function public.final_cards_not_sent(uuid) from public, anon, service_role;
grant execute on function public.final_cards_not_sent(uuid) to authenticated;
comment on function public.final_cards_not_sent(uuid) is
  'For whoever issues report cards (the admin, or the Sections in their reach for reports.issue): this year''s Sections with children who were at the school in the year''s last term and whose card for it is neither waiting to be issued nor issued, and how many; no Class that keeps a progress card in place of tests (progress_card_classes()). Nothing when the school sent and issued no card on Rahat this year. (#1649)';

-- ─── §3 issuing, typing and sending back ───────────────────────────────────

create or replace function public.start_issue(
  p_school_id uuid, p_kind text, p_title text, p_student uuid, p_layout uuid,
  p_source_document uuid, p_replaces uuid, p_code_hash text, p_term uuid default null
) returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_session_name text;
  v_prefix text;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_staff uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.documents_may_issue(p_school_id, p_student) then
    raise exception 'you do not issue this school''s documents for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if public.documents_kind_code(p_kind) is null
     or (p_kind in ('report_card', 'certificate') and p_student is null)
     or (p_kind = 'circular' and p_student is not null) then
    raise exception 'a report card or certificate is about a child, a circular is the school''s, a letter either'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'the verification code''s hash is 64 hex characters'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  -- The member of staff the Workspace document is about, if any.
  select d.staff_id into v_staff from public.workspace_documents d
   where d.id = p_source_document and d.school_id = p_school_id;
  if v_staff is not null and (p_kind <> 'letter' or p_student is not null) then
    raise exception 'a document about a member of staff is a letter about nobody else'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  -- The kind's own tick (20261221230000): a relieving letter needs "Issue
  -- relieving letters", every other kind its own; the admin holds them all.
  if not public.documents_may_issue_kind(p_school_id, p_student, p_kind, v_staff is not null) then
    raise exception 'you do not issue this kind of document for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  -- A document waiting to be issued is issued only by someone who issues the
  -- kind it was sent as, for its child: issuing it closes the request, so a
  -- colleague with another kind's tick would close one that is not theirs.
  if exists (select 1 from public.document_issue_requests r
              where r.document_id = p_source_document and r.school_id = p_school_id and r.closed_at is null
                and not public.documents_may_issue_kind(r.school_id, r.student_id, r.kind, false)) then
    raise exception 'this document waits to be issued as a kind you do not issue'
      using errcode = 'insufficient_privilege', hint = 'documents_waiting_kind';
  end if;
  select ds.number_prefix into v_prefix from public.document_settings ds where ds.school_id = p_school_id;
  if v_prefix is null then
    raise exception 'set the school''s number prefix in School set-up first'
      using errcode = 'check_violation', hint = 'documents_no_prefix';
  end if;
  select sch.current_session_id, ses.name into v_session, v_session_name
    from public.schools sch join public.academic_sessions ses on ses.id = sch.current_session_id
   where sch.id = p_school_id;
  -- The issue a correction replaces: printed, and not replaced yet by a
  -- printed correction (an unprinted one, whose printing failed, does not count).
  if v_session is null
     or (p_student is not null and not exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school_id))
     or (p_layout is not null and not exists (
           select 1 from public.document_layouts l where l.id = p_layout and l.school_id = p_school_id and l.status = 'active' and l.kind = p_kind))
     or (p_source_document is not null and public.document_access(p_source_document) is null)
     or (p_replaces is not null and not exists (
           select 1 from public.issued_documents r where r.id = p_replaces and r.school_id = p_school_id
             and r.kind = p_kind and r.student_id is not distinct from p_student
             and r.staff_id is not distinct from v_staff and r.pdf_file_id is not null
             and not exists (select 1 from public.issued_documents n where n.replaces_id = r.id and n.pdf_file_id is not null))) then
    raise exception 'an issue needs the current session, and its child, layout, document and the printed issue it replaces (not yet replaced) from this school'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  if p_term is not null and (p_kind <> 'report_card' or not public.report_card_term_open(p_school_id, p_term)) then
    raise exception 'a report card is for a term of the current session or of last year''s'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;
  -- One number at a time per school, kind and session: no gaps, no repeats.
  perform pg_advisory_xact_lock(hashtextextended('documents.numbers:' || p_school_id::text || ':' || p_kind || ':' || v_session::text, 0));
  -- One card per child and term: a new one replaces the card that stands.
  if p_term is not null and exists (
    select 1 from public.issued_documents c
     where c.school_id = p_school_id and c.kind = 'report_card' and c.student_id = p_student and c.term_id = p_term
       and c.pdf_file_id is not null
       and not exists (select 1 from public.issued_documents n where n.replaces_id = c.id and n.pdf_file_id is not null)
       and c.id is distinct from p_replaces
  ) then
    raise exception 'this child already has a report card for this term; issue the new one in its place'
      using errcode = 'check_violation', hint = 'documents_card_standing';
  end if;
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.issued_documents i
   where i.school_id = p_school_id and i.kind = p_kind and i.session_id = v_session;
  v_number := v_prefix || '/' || public.documents_kind_code(p_kind) || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
  insert into public.issued_documents (school_id, kind, session_id, seq, number, title, issued_on, issued_by, student_id,
                                       staff_id, layout_id, source_document_id, replaces_id, verification_hash, term_id)
  values (p_school_id, p_kind, v_session, v_seq, v_number, btrim(p_title), v_today, (select auth.uid()), p_student,
          v_staff, p_layout, p_source_document, p_replaces, p_code_hash, p_term)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, public.my_staff_id(p_school_id), 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'replaces', p_replaces, 'term', p_term));
  return query select v_id, v_number, v_today;
end;
$$;
comment on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text, uuid) is
  'Issue, part one: numbers and dates an issue (no gaps per school, kind and session) before its PDF is printed, keeping the verification code only as its hash. A correction names the printed issue it replaces, of the same kind, child and member of staff and not yet replaced. A report card may name its term (one of the current session''s, or of last year''s, report_card_last_year()): while a printed card for the child and term stands, a new one must replace it (documents_card_standing). A Workspace document about a member of staff (a relieving letter) is issued as a letter about that person. Whoever holds the kind''s issue tick for the child or the school (documents_may_issue_kind(); a relieving letter documents.issue_relieving); the admin.';

create or replace function public.write_report_card_entry(p_student uuid, p_term uuid, p_field text, p_body text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_last_year boolean;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  select st.school_id into v_school from public.students st where st.id = p_student;
  if v_school is null or not public.report_cards_may_prepare(v_school, p_student) then
    raise exception 'you do not prepare this child''s report card'
      using errcode = 'insufficient_privilege', hint = 'report_card_not_yours';
  end if;
  if p_field is null or p_field not in ('words.child', 'words.parent', 'words.result') then
    raise exception 'only the child''s words, the parent''s feedback and the result of the year are typed on a card'
      using errcode = 'check_violation', hint = 'report_card_field';
  end if;
  if char_length(coalesce(v_body, '')) > 2000 then
    raise exception 'a place on a card holds up to 2,000 characters'
      using errcode = 'check_violation', hint = 'report_card_body';
  end if;
  if not public.report_card_term_open(v_school, p_term) then
    raise exception 'a report card is for a term of the current session or of last year''s'
      using errcode = 'check_violation', hint = 'report_card_term';
  end if;
  -- Last year's card: the Class teacher's part ended with the year, so whoever
  -- issues it types what is missing, on a card that waits for them too.
  v_last_year := not public.report_card_term_ok(v_school, p_term);
  if v_last_year and not public.documents_may_issue_kind(v_school, p_student, 'report_card', false) then
    raise exception 'last year''s cards are typed on only by whoever issues them'
      using errcode = 'insufficient_privilege', hint = 'report_card_last_year';
  end if;
  if not v_last_year and exists (select 1 from public.report_card_requests q
              where q.student_id = p_student and q.term_id = p_term and q.status = 'waiting') then
    raise exception 'this card is waiting with the principal'
      using errcode = 'check_violation', hint = 'report_card_waiting';
  end if;
  if v_body is null then
    delete from public.report_card_entries x where x.student_id = p_student and x.term_id = p_term and x.field = p_field;
  else
    insert into public.report_card_entries (school_id, student_id, term_id, field, body, written_by)
    values (v_school, p_student, p_term, p_field, v_body, (select auth.uid()))
    on conflict (student_id, term_id, field)
    do update set body = excluded.body, written_by = excluded.written_by, written_at = now();
  end if;
end;
$$;
comment on function public.write_report_card_entry(uuid, uuid, text, text) is
  'Types (or, with an empty body, clears) one place on a child''s report card for a term: the child''s words, the parent''s feedback or the result of the year. Whoever prepares the card, never while it waits with the principal. On a card of last year''s (report_card_last_year()), only whoever may issue it, waiting or not.';

create or replace function public.send_back_report_card(p_request uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.report_card_requests%rowtype;
begin
  select * into q from public.report_card_requests x where x.id = p_request and x.status = 'waiting';
  if q.id is null or not coalesce(public.documents_may_issue_kind(q.school_id, q.student_id, 'report_card', false), false) then
    raise exception 'no such card waiting for you to issue'
      using errcode = 'insufficient_privilege', hint = 'report_card_gone';
  end if;
  if not public.report_card_term_ok(q.school_id, q.term_id) then
    raise exception 'the Class teacher can no longer change last year''s cards, so none is sent back'
      using errcode = 'check_violation', hint = 'report_card_last_year';
  end if;
  if p_reply is null or btrim(p_reply) = '' or char_length(btrim(p_reply)) > 1000 then
    raise exception 'say what to change, in up to 1,000 characters'
      using errcode = 'check_violation', hint = 'report_card_reply';
  end if;
  update public.report_card_requests x
     set status = 'sent_back', reply = btrim(p_reply), replied_by = (select auth.uid()), replied_at = now()
   where x.id = q.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (q.school_id, public.my_staff_id(q.school_id), 'student', q.student_id, 'report_card.sent_back',
          jsonb_build_object('term', q.term_id, 'request', q.id));
end;
$$;
comment on function public.send_back_report_card(uuid, text) is
  '"Send back": whoever may issue the child''s report card returns a waiting card to the Class teacher with a note saying what to change. The other cards of the Section are not touched. Not a card of last year''s: the Class teacher can no longer change it.';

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
       -- Last year's card: released in the Section the child ended that year in.
       or exists (select 1 from public.session_terms t
                    join public.last_years_card_places(i.school_id, null, array[i.student_id]) p on true
                    join public.report_card_releases rr on rr.section_id = p.section_id and rr.term_id = t.id
                   where t.id = i.term_id and t.session_id = public.report_card_last_year(i.school_id))
       or exists (select 1 from public.issued_documents prev
                   where prev.id = i.replaces_id and prev.family_visible_from is not null)
     );
end;
$$;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. A request to issue its document closes as issued, and a report card''s row for its child and term reads issued. A report card shows the family at once when its term was released in the child''s Section (for last year''s card, the Section the child ended that year in), or when it replaces a card the family saw. The service role only.';

-- ─── §4 the year of a card, for the family ───────────────────────────────────

create or replace function public.parent_child_documents(p_student uuid)
returns table (
  id uuid, kind text, number text, title text, issued_on date, storage_path text,
  shown_at timestamptz, replaces text, replaced_by text, term text, stands boolean
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path, i.family_visible_from,
         prev.number, nxt.number,
         case when t.session_id = sch.current_session_id then t.name else ses.name || ' · ' || t.name end,
         i.kind <> 'fee_tax_certificate' or public.fees_tax_stands(i.id)
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  left join public.issued_documents prev
         on prev.id = i.replaces_id and prev.family_visible_from is not null and prev.family_visible_from <= now()
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  left join public.session_terms t on t.id = i.term_id and t.school_id = i.school_id
  left join public.academic_sessions ses on ses.id = t.session_id
  join public.schools sch on sch.id = i.school_id
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_at desc, i.number desc;
$$;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, shown to the family, newest first, each with the PDF''s path for the download, when the family first saw it, the number of the earlier copy it corrects (when the family saw that too), the number of the printed correction that replaced it, a report card''s term (with its year once that is not the school''s current one), and whether it still stands (false only for a fee certificate for income tax that counted a payment since returned or cancelled).';
