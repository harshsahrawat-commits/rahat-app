-- Parent model, slice 2a: the confirmation gate.
--
-- WHY IT LIVES IN THE DATABASE. An invitation reaches a parent as a magic
-- link, and following one already establishes a session. So "this parent has
-- not confirmed yet" cannot be a screen the app declines to render — by the
-- time any screen renders, the session exists. The session itself has to be
-- worth nothing until the parent says yes. That is only true if the gate sits
-- under the reads rather than in front of them (founder ruling, 2026-08-05).
--
-- WHAT THE PARENT SEES BEFORE THEY ANSWER. School, then the child's full name
-- and class, then confirm. The child's DATE OF BIRTH is held back and appears
-- at no stage before confirmation: it is identity-fraud sensitive and adds
-- nothing to a parent recognising their own child. Showing a name and a class
-- to a misdirected invitation is an ACCEPTED risk, ruled the same day — a
-- mistyped address at a school almost always lands on another parent of that
-- same school. §5 is the entire pre-confirmation read surface, and its return
-- shape is the ruling written down.
--
-- THE LOAD-BEARING IDEA — STALENESS BY AUTHORSHIP. A confirmation counts only
-- while the account that made it is still the account on the guardian row:
--
--     confirmed(link) ≡ confirmed_at is not null and confirmed_by = g.user_id
--     denied(link)    ≡ denied_at    is not null and denied_by    = g.user_id
--
-- Re-pointing the guardian row at a corrected address (the wrong-link
-- workflow) therefore voids stale confirmations AND stale denials
-- declaratively — no cross-table trigger, no cleanup job, nothing to forget.
-- A corrected account always starts at pending, and the account that was
-- wrong is left with nothing. Every predicate in this file is written from
-- those two definitions.
--
-- Sections, in dependency order:
--   §1  four columns on student_guardians, with the authorship rule on them.
--   §2  the authorship trigger — the security boundary under everything else.
--   §3  parent_confirm_child()          — the yes.
--   §4  parent_deny_links()             — the no, which kills the invitation.
--   §5  parent_pending_confirmations()  — the narrow pre-confirmation path.
--   §6  the read gates, re-poured confirmed-only.
--   §7  F31: deleting a link that carries a login.
--
-- NOT ONE STAFF POLICY IS TOUCHED. The school sees a denial through the read
-- surface it already holds — the four columns simply arrive on it. The 2c
-- school-facing screen is a later slice; this file makes the state visible to
-- staff without a single new grant or policy.

-- ─── §1 the four columns ─────────────────────────────────────────────────────
-- confirmed_by / denied_by hold the auth.users.id that acted, as a plain uuid
-- with NO foreign key. An FK to auth.users with any delete action would either
-- cascade the provenance away or block GoTrue from deleting the account; this
-- stamp is a historical fact about who acted, and it has to survive the
-- account. The staleness rule above is what makes an orphaned id harmless: an
-- id that no longer matches guardians.user_id stops counting on its own.
alter table public.student_guardians
  add column confirmed_at timestamptz,
  add column confirmed_by uuid,
  add column denied_at    timestamptz,
  add column denied_by    uuid;

comment on column public.student_guardians.confirmed_at is
  'When the parent confirmed this link. COUNTS ONLY while confirmed_by is still the user_id on the guardian row: confirmed(link) ≡ confirmed_at is not null and confirmed_by = g.user_id. Re-linking the guardian to a corrected account therefore voids a stale confirmation with no cleanup.';
comment on column public.student_guardians.confirmed_by is
  'The auth.users.id that confirmed. Plain uuid, deliberately no FK — the stamp is a historical fact that must survive the account being deleted. Only the parent themselves may write it (student_guardians_confirmation_gate); staff may only clear the pair.';
comment on column public.student_guardians.denied_at is
  'When the parent said no. Same authorship rule: denied(link) ≡ denied_at is not null and denied_by = g.user_id. A no at any stage kills the whole invitation at that school, not one child of it.';
comment on column public.student_guardians.denied_by is
  'The auth.users.id that denied. Plain uuid, deliberately no FK, for the same reason as confirmed_by.';

-- ─── §2 the authorship trigger ───────────────────────────────────────────────
-- THIS, and not the two functions below, is the security boundary. The
-- functions are SECURITY DEFINER and so bypass RLS by construction, and staff
-- hold a live FOR ALL policy on this table (student_guardians_school_scope,
-- 20260629140000:153) — so a rule enforced only inside the functions would be
-- a rule anyone with a staff session could write straight past through
-- PostgREST. Authorship is enforced below both, in the same shape 1e and 1f
-- used: a definer function with an empty search_path, EXECUTE revoked, and a
-- raise carrying an errcode.
--
-- A SEPARATE TRIGGER, not a widened 1f. The two ask different questions. 1f
-- asks "does this write hand an account a child?" and is about the guardian
-- the link points at; this one asks "who is claiming to have answered?" and is
-- about the four columns. Keeping them apart means each stays legible, and a
-- future change to one cannot silently loosen the other.
--
-- THE EXEMPTION, CARRIED FORWARD FROM 1E/1F UNCHANGED: the check applies only
-- when there IS a signed-in caller. Seeding, backfills and support fixes run
-- on a connection with no JWT, and they are not a parent and never will be. It
-- opens nothing through the API, because every policy on this table gates on
-- is_member() or on the parent's own guardian row, both of which resolve
-- auth.uid() — a claimless authenticated session matches zero rows and never
-- reaches this trigger at all.
--
-- The messages name the LINK — a guardian id and a student id — and never an
-- account id or an email. 1e's discipline: an account's identity stays out of
-- the logs exactly as it stays out of the events ledger.
create or replace function public.student_guardians_confirmation_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
begin
  if tg_op = 'INSERT' then
    -- The exemption.
    if v_uid is null then
      return new;
    end if;

    -- A school inserting a pre-confirmed link would be forging the parent's
    -- word at the one moment nobody would think to look for it — as the
    -- invitation is created. A link is born pending, always.
    if new.confirmed_at is not null or new.confirmed_by is not null
       or new.denied_at is not null or new.denied_by is not null then
      raise exception
        'a link cannot be created already confirmed or denied (guardian %, child %)',
        new.guardian_id, new.student_id
        using errcode = 'insufficient_privilege';
    end if;

    return new;
  end if;

  -- ── UPDATE ────────────────────────────────────────────────────────────────
  if v_uid is null then
    return new;
  end if;

  -- The login currently on the guardian row this link points at. Resolved by
  -- (id, school_id) — the same composite the tenancy FKs and is_guardian_of()
  -- use — so a link can never resolve to another school's guardian.
  select g.user_id into v_owner
  from public.guardians g
  where g.id = new.guardian_id and g.school_id = new.school_id;

  -- The confirmation pair. `is distinct from` rather than `<>` so a null-to-
  -- null write is unchanged too, and so the rule is about the VALUE rather
  -- than about whether the column was named in the SET list — 1e's rule, in
  -- its confirmation form. An untouched pair is an ordinary roster edit and
  -- passes straight through, which is what keeps a teacher's corrections
  -- working.
  if new.confirmed_at is distinct from old.confirmed_at
     or new.confirmed_by is distinct from old.confirmed_by then
    if not (
      -- The parent's own yes: stamped by the caller, on a link whose guardian
      -- row carries that same caller's login.
      (new.confirmed_at is not null
        and new.confirmed_by = v_uid
        and v_owner = v_uid)
      -- Or the school clearing it back to nothing — the correction half of the
      -- wrong-link workflow, and the ONLY write staff hold on these columns.
      or (new.confirmed_at is null and new.confirmed_by is null
        and public.has_role(new.school_id, array['principal', 'office']))
    ) then
      raise exception
        'a confirmation on this link may only be written by the parent it belongs to, and only principal or office may clear it (guardian %, child %)',
        new.guardian_id, new.student_id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- The denial pair, exactly symmetric. A forged denial is a denial-of-service
  -- on a family's own records rather than a disclosure, which makes it quieter
  -- and no more acceptable.
  if new.denied_at is distinct from old.denied_at
     or new.denied_by is distinct from old.denied_by then
    if not (
      (new.denied_at is not null
        and new.denied_by = v_uid
        and v_owner = v_uid)
      or (new.denied_at is null and new.denied_by is null
        and public.has_role(new.school_id, array['principal', 'office']))
    ) then
      raise exception
        'a denial on this link may only be written by the parent it belongs to, and only principal or office may clear it (guardian %, child %)',
        new.guardian_id, new.student_id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.student_guardians_confirmation_gate() from public, anon, authenticated;

create trigger student_guardians_confirmation_gate_check
  before insert or update on public.student_guardians
  for each row execute function public.student_guardians_confirmation_gate();

-- ─── §3 parent_confirm_child(): the yes ──────────────────────────────────────
-- Self-scoped in the is_guardian_of shape: the caller is not a parameter, so
-- the function can only ever act on the caller's own guardian row. The school
-- and student arguments narrow WHICH of the caller's own pending links is
-- being answered; they cannot reach anyone else's.
--
-- It writes nothing and returns false — never raises — when there is no
-- pending link to flip, so a stale tab, a double tap and a probe for a child
-- that is not theirs are all indistinguishable on the wire. The endpoint turns
-- false into the same 404-shaped refusal a stranger's id gets.
create or replace function public.parent_confirm_child(sch uuid, stu uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_guardian uuid;
  v_link uuid;
begin
  if v_uid is null then
    return false;
  end if;

  select g.id into v_guardian
  from public.guardians g
  where g.school_id = sch and g.user_id = v_uid;

  if v_guardian is null then
    return false;
  end if;

  -- Pending means NOT confirmed and NOT denied under the authorship
  -- definitions — so a link confirmed by a previous account is pending again
  -- for this one, and a denied link never becomes confirmable by saying yes
  -- afterwards.
  update public.student_guardians sg
     set confirmed_at = now(),
         confirmed_by = v_uid
   where sg.school_id = sch
     and sg.student_id = stu
     and sg.guardian_id = v_guardian
     and not (sg.confirmed_at is not null and sg.confirmed_by = v_uid)
     and not (sg.denied_at is not null and sg.denied_by = v_uid)
  returning sg.id into v_link;

  if v_link is null then
    return false;
  end if;

  -- The ledger row carries IDS ONLY: no name, no email, no account id. A
  -- parent is never a staff row, so actor_id stays null exactly as it does for
  -- the system-authored events log_entity_history() writes — the envelope
  -- records the act, and the payload says which link it was about.
  insert into public.events (school_id, entity_type, entity_id, action, payload)
  values (
    sch, 'student_guardian', v_link, 'parent.link_confirmed',
    jsonb_build_object('school_id', sch, 'student_id', stu, 'guardian_id', v_guardian)
  );

  return true;
end;
$$;

revoke execute on function public.parent_confirm_child(uuid, uuid) from public, anon;
grant execute on function public.parent_confirm_child(uuid, uuid) to authenticated;

comment on function public.parent_confirm_child(uuid, uuid) is
  'The parent''s yes: stamps confirmed_at/confirmed_by on ONE pending link of the caller''s own guardian row at that school. Self-scoped to auth.uid() — the caller is not a parameter. Returns false and writes nothing when there is nothing pending, so a probe and a stale tab look identical.';

-- ─── §4 parent_deny_links(): the no ──────────────────────────────────────────
-- A "no" at any stage kills the INVITATION, not one child of it (founder
-- ruling, 2026-08-05): the person answering is saying "this is not my family",
-- which cannot be true of one sibling and false of another. So every link of
-- the caller's guardian row at that school is stamped, and the argument is the
-- school rather than the child.
--
-- It stops at the school boundary. A parent with children at two Rahat schools
-- holds two guardian rows; denying at one says nothing about the other.
--
-- IT DOES NOT TOUCH guardians.user_id. Severing the login is the school's act,
-- through the privileged path the 1e trigger governs, when they correct the
-- address — and that trigger would rightly refuse a parent doing it to
-- themselves. A denial suspends the connection; it does not delete an account.
create or replace function public.parent_deny_links(sch uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_guardian uuid;
  v_count integer;
begin
  if v_uid is null then
    return false;
  end if;

  select g.id into v_guardian
  from public.guardians g
  where g.school_id = sch and g.user_id = v_uid;

  if v_guardian is null then
    return false;
  end if;

  update public.student_guardians sg
     set denied_at = now(),
         denied_by = v_uid
   where sg.school_id = sch
     and sg.guardian_id = v_guardian
     and not (sg.denied_at is not null and sg.denied_by = v_uid);

  get diagnostics v_count = row_count;

  if v_count = 0 then
    return false;
  end if;

  insert into public.events (school_id, entity_type, entity_id, action, payload)
  values (
    sch, 'guardian', v_guardian, 'parent.links_denied',
    jsonb_build_object('school_id', sch, 'guardian_id', v_guardian, 'denied_count', v_count)
  );

  return true;
end;
$$;

revoke execute on function public.parent_deny_links(uuid) from public, anon;
grant execute on function public.parent_deny_links(uuid) to authenticated;

comment on function public.parent_deny_links(uuid) is
  'The parent''s no: stamps denied_at/denied_by on EVERY link of the caller''s own guardian row at that school, because a no is about the whole invitation rather than one child. Self-scoped to auth.uid(). Never touches guardians.user_id — severing a login stays the school''s act.';

-- ─── §5 parent_pending_confirmations(): the narrow ruled path ────────────────
-- The whole pre-confirmation read surface, and its RETURN SHAPE IS THE RULING:
-- school, the child's full name, the class label. No date of birth, no
-- admission number, no parent names, no contact fields, nothing else the
-- register holds. A misdirected invitation shows the least that still lets a
-- real parent recognise their own child.
--
-- Same shape and the same reasons as parent_children_display (20260805130000):
--   * SECURITY DEFINER — schools, classes and enrollments all gate on
--     is_member(), which a parent fails by design, and the confirmed-only read
--     gates below would hide the child anyway. It crosses both DELIBERATELY,
--     and only for these five columns.
--   * set search_path = '' — a definer function without it is a privilege-
--     escalation seam; every reference below is schema-qualified.
--   * ZERO ARGUMENTS — not "the caller is not a parameter" but "there is no
--     parameter": nothing to probe with.
--   * EXECUTE revoked from public/anon, granted to authenticated only.
create or replace function public.parent_pending_confirmations()
  returns table (
    school_id uuid,
    school_name text,
    student_id uuid,
    student_full_name text,
    class_label text
  )
  language sql stable security definer set search_path = '' as $$
  select sg.school_id, sch.name, s.id, s.full_name, c.name
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  -- LEFT joins, exactly as parent_children_display: a child between enrolments
  -- has no current class, and a parent must still be able to answer for her.
  left join public.enrollments e
    on e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
  left join public.classes c
    on c.id = e.class_id and c.school_id = e.school_id
  where g.user_id = (select auth.uid())
    and not (sg.confirmed_at is not null and sg.confirmed_by = g.user_id)
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null;
$$;

comment on function public.parent_pending_confirmations() is
  'The pre-confirmation display path: school, child''s full name and current class for the CALLER''S OWN pending links. Deliberately narrow — no date of birth (held back by ruling, 2026-08-05), no admission number, no parent names, no contact fields. Takes no arguments so there is nothing to probe with.';

revoke execute on function public.parent_pending_confirmations() from public, anon;
grant execute on function public.parent_pending_confirmations() to authenticated;

-- ─── §6 the read gates, re-poured confirmed-only ─────────────────────────────
-- Slice 1's three parent SELECT policies opened on guardianship alone. Each
-- now additionally requires a live confirmation by the account currently on
-- the guardian row. Every one of these is a NARROWING of the parent leg; not
-- one staff policy is dropped, widened or rewritten in this file.
--
-- Each predicate also excludes a live DENIAL. The founder's ruling is that a
-- no kills the invitation, and a parent can say no after having said yes — a
-- denial that left an earlier confirmation standing would leave a family's
-- records open to exactly the address they told the school was wrong.

-- is_guardian_of(): the predicate students_select_parent is built on, so the
-- gate arrives there — and in any future policy — through the one definition.
create or replace function public.is_guardian_of(s uuid, stu uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.school_id = s
      and sg.student_id = stu
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;

-- guardian_has_confirmed_link(): the same question asked from the GUARDIAN
-- side, for the policy below.
--
-- WHY A DEFINER HELPER RATHER THAN A PLAIN SUBQUERY. guardians_select_parent
-- has to ask about student_guardians, and student_guardians_select_parent
-- already asks about guardians. Two policies whose predicates read each
-- other's table are mutually recursive: Postgres refuses the whole query with
-- `infinite recursion detected in policy for relation "guardians"`, which is
-- not a subtle failure but a total one — a confirmed parent reads nothing at
-- all. A definer helper breaks the cycle the same way is_member() has always
-- broken it for the staff policies.
--
-- It takes arguments and is still safe for the is_guardian_of reason: the
-- caller is not one of them. `g.user_id = auth.uid()` inside means the answer
-- is always about the caller's own guardian row, so a probe with somebody
-- else's guardian id learns nothing but false.
create or replace function public.guardian_has_confirmed_link(gdn uuid, sch uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.guardian_id = gdn
      and sg.school_id = sch
      and g.user_id = (select auth.uid())
      and sg.confirmed_at is not null
      and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  );
$$;

comment on function public.guardian_has_confirmed_link(uuid, uuid) is
  'Does the CALLER''S OWN guardian row at this school hold at least one live confirmed link? Self-scoped to auth.uid() like is_guardian_of, so the arguments narrow rather than reach. Exists as a definer helper because guardians_select_parent and student_guardians_select_parent would otherwise read each other''s table and recurse.';

revoke execute on function public.guardian_has_confirmed_link(uuid, uuid) from public, anon;
grant execute on function public.guardian_has_confirmed_link(uuid, uuid) to authenticated;

-- The two policy swaps are drop-then-create, adjacent, in this one file: the
-- never-a-window rule every RLS swap in this schema follows (20260627120005,
-- 20260720120000, 20260727120000, 20260801220000).
drop policy student_guardians_select_parent on public.student_guardians;

create policy student_guardians_select_parent on public.student_guardians for select
  using (
    exists (
      select 1 from public.guardians g
      where g.id = guardian_id
        and g.school_id = student_guardians.school_id
        and g.user_id = (select auth.uid())
        and student_guardians.confirmed_at is not null
        and student_guardians.confirmed_by = g.user_id
        and not (student_guardians.denied_at is not null
                 and student_guardians.denied_by = g.user_id)
    )
  );

-- guardians: a signed-in stranger who has been sent an invitation by mistake
-- must not read the real parent's name, phone and email off the guardian row
-- while deciding whether to answer. Own-row read now requires at least one
-- live confirmed link.
drop policy guardians_select_parent on public.guardians;

create policy guardians_select_parent on public.guardians for select
  using (
    user_id = (select auth.uid())
    and public.guardian_has_confirmed_link(id, school_id)
  );

-- parent_children_display(): the child switcher's projection, gated the same
-- way, so the switcher and the row-level reads agree about which children
-- exist. Replaced whole (20260805130000's idiom); only the WHERE changes.
create or replace function public.parent_children_display()
  returns table (
    student_id uuid,
    school_id uuid,
    school_name text,
    class_label text
  )
  language sql stable security definer set search_path = '' as $$
  select s.id, s.school_id, sch.name, c.name
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  left join public.enrollments e
    on e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
  left join public.classes c
    on c.id = e.class_id and c.school_id = e.school_id
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null;
$$;

-- ─── §7 F31: deleting a link that carries a login ────────────────────────────
-- 1f gated INSERT and UPDATE on this table and said in a comment why it left
-- DELETE alone: a delete can only take access away, never hand it out, so it
-- was not one of the two transitions that slice was about. True — and not
-- harmless. student_guardians_school_scope is FOR ALL against a live delete
-- grant, so an in-division teacher can cut a parent off from their own child
-- in one statement, with nothing in the ledger to show it. Denial-class harm
-- rather than disclosure, which is why it waited, and why it is closed here in
-- the slice that makes the parent's own link the thing the product runs on.
--
-- The gate is 1f's, in its DELETE form: the question is about the guardian the
-- link points AT, never the link's own columns. Ordinary roster work — a
-- teacher removing a wrongly-entered parent who has no login — is untouched.
--
-- WHY NOTHING IN THE PRODUCT BREAKS. No TypeScript file writes
-- student_guardians at all. The only deletes that reach it are cascades: from
-- students (app/actions/students.ts compensating for a student it just
-- created, which has no guardian links yet) and from guardians (whose delete
-- grant came off entirely in 20260801220000). A cascade from a school delete
-- runs on the owner connection, which the exemption covers.
create or replace function public.student_guardians_login_link_privileged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- ── DELETE: the F31 branch ────────────────────────────────────────────────
  -- Refused unless the guardian carries no login, the caller is principal or
  -- office, or there is no signed-in caller at all. OLD is the only row that
  -- exists here, so every reference is to it.
  if tg_op = 'DELETE' then
    if (select auth.uid()) is null then
      return old;
    end if;

    if exists (
      select 1 from public.guardians g
      where g.id = old.guardian_id
        and g.school_id = old.school_id
        and g.user_id is not null
    ) and not public.has_role(old.school_id, array['principal', 'office']) then
      raise exception
        'only principal or office may unlink a child from a guardian carrying a login (guardian %, child %)',
        old.guardian_id,
        old.student_id
        using errcode = 'insufficient_privilege';
    end if;

    return old;
  end if;

  -- ── INSERT / UPDATE: 1f, verbatim ─────────────────────────────────────────
  -- Rule 1: an unchanged link is an ordinary roster edit. Relation,
  -- is_primary_contact and division can all be corrected freely — none of them
  -- changes which child a login reaches, and is_guardian_of() reads none of
  -- them. The identity of the link is the triple below, and only a change to it
  -- is a transition.
  if tg_op = 'UPDATE' then
    if new.school_id is not distinct from old.school_id
       and new.student_id is not distinct from old.student_id
       and new.guardian_id is not distinct from old.guardian_id then
      return new;
    end if;
  end if;

  -- Rule 2: the exemption — seeding, backfills and support fixes run on a
  -- connection with no JWT.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- Rule 3: the guardian this write points AT. If that row carries a login,
  -- writing the link hands the account a child, so it needs the same two roles
  -- that may stamp the login on in the first place.
  if exists (
    select 1 from public.guardians g
    where g.id = new.guardian_id
      and g.school_id = new.school_id
      and g.user_id is not null
  ) and not public.has_role(new.school_id, array['principal', 'office']) then
    raise exception
      'only principal or office may link a child to a guardian carrying a login (guardian %, child %)',
      new.guardian_id,
      new.student_id
      using errcode = 'insufficient_privilege';
  end if;

  -- Rule 4: on UPDATE, the guardian this write points AWAY from. Repointing a
  -- link off a login-carrying guardian takes a child away from an account that
  -- had it — the same act the DELETE branch above refuses, reached by a
  -- different statement.
  if tg_op = 'UPDATE' then
    if exists (
      select 1 from public.guardians g
      where g.id = old.guardian_id
        and g.school_id = old.school_id
        and g.user_id is not null
    ) and not public.has_role(old.school_id, array['principal', 'office']) then
      raise exception
        'only principal or office may unlink a child from a guardian carrying a login (guardian %, child %)',
        old.guardian_id,
        old.student_id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.student_guardians_login_link_privileged() from public, anon, authenticated;

-- A trigger's event list cannot be altered in place, so the swap is a drop and
-- a recreate — adjacent, in this one file, the same never-a-window rule.
drop trigger if exists student_guardians_login_link_check on public.student_guardians;

create trigger student_guardians_login_link_check
  before insert or update or delete on public.student_guardians
  for each row execute function public.student_guardians_login_link_privileged();
