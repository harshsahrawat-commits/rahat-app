-- Parent model, slice 1f: the same hole as 1e, reached in two statements.
--
-- WHAT 1E MISSED. 20260805150000 gated guardians.user_id on UPDATE and
-- deliberately stopped there, on the reasoning that a guardian row created with
-- a user_id "guards no child until a student_guardians link exists, so it is not
-- the same hole." That reasoning was only half-checked: it assumed creating the
-- link was itself gated. It is not.
--
--   * guardians_insert_privileged (20260727120000:48) admits principal, office
--     AND counselor — so a counselor may INSERT a guardian row already carrying
--     a user_id, and the 1e trigger does not fire on INSERT.
--   * student_guardians_school_scope (20260629140000:153) is FOR ALL and admits
--     principal, office, counselor OR anyone in_division — so creating the link
--     is available to a counselor, and partly to a TEACHER.
--
-- So the outcome 1e exists to prevent — an arbitrary auth account silently
-- gaining parent-read of a child, with no ledger entry and none of the 1b–1d
-- gates consulted — was reachable in two statements instead of one. And a
-- narrower-looking, wider-reaching variant needed no guardian INSERT at all: a
-- teacher in the right division could link an EXISTING login-carrying guardian
-- to a different child, and that parent then reads a register entry that is not
-- their family's. Tenancy still held throughout; what failed, again silently,
-- was the only write gate the parent slice exists to build.
--
-- THE INVARIANT, STATED ONCE. An auth account gains parent-read of a child only
-- through a controlled path. Exactly two transitions create that access, and
-- both now carry the same gate:
--   §1  a guardian row ACQUIRING a user_id  — INSERT or UPDATE.
--   §2  a link being made to a guardian that CARRIES a user_id.
--
-- ADDITIVE ONLY, AGAIN. Not one policy is dropped, weakened or rewritten here.
-- guardians_insert_privileged still governs which rows a staff member may
-- insert; student_guardians_school_scope still governs which links they may
-- write. Each section adds one rule on top about the single transition that
-- hands out access. A guardian created WITHOUT a login is ordinary data entry
-- and stays open to counselor exactly as today; a link to a guardian with no
-- login is ordinary roster and ingestion work and stays open to every role the
-- policy admits, teacher-in-division included. The RLS suite pins both halves —
-- what stops, and what must keep working.
--
-- WHY NOTHING IN THE PRODUCT BREAKS. No TypeScript file writes
-- student_guardians at all, and no TypeScript file INSERTs a guardian: the only
-- guardians writes in the tree are app/actions/guardians.ts's two UPDATEs of
-- user_id (createParentAccount, unlinkParentAccount), already governed by 1e
-- and already restricted to principal|office in application code.
-- commit_document_identity (20260706140000) touches neither table — parents
-- still live on student_claims as father_name / mother_name value-claims.
--
-- THE ONE EXEMPTION, CARRIED FORWARD FROM 1E UNCHANGED. Both checks apply only
-- when there IS a signed-in caller — `auth.uid() is not null`. The reasoning
-- holds verbatim: guardians.user_id is ON DELETE SET NULL (20260805120000), and
-- Postgres performs that referential action as an ordinary UPDATE from GoTrue's
-- own claimless session; and a migration, a support fix or a backfill on the
-- owner connection is not a staff member and never will be. It opens nothing
-- through the API, because every policy on both tables gates on is_member(),
-- which resolves auth.uid() against the staff table — a claimless
-- `authenticated` session matches zero rows and never reaches either trigger.

-- ─── §1 guardians: the login gate widens from UPDATE to INSERT ───────────────
-- The UPDATE half is 1e's, unchanged in behaviour and in reasoning; the file is
-- restated in full because a function is replaced whole. What is new is the
-- INSERT branch, and the TG_OP split that lets one function serve both — OLD is
-- unassigned on INSERT, so every reference to it lives inside a TG_OP guard.
create or replace function public.guardians_user_id_privileged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- Rule 1: a guardian born without a login grants nobody anything. This is
    -- the school writing down a parent's name, and counselor keeps it.
    if new.user_id is null then
      return new;
    end if;

    -- Rule 2: the exemption above — no signed-in caller, no staff role to check.
    if (select auth.uid()) is null then
      return new;
    end if;

    -- Rule 3: creating a row that already carries a login IS the link
    -- transition, arriving one statement earlier. Same role list, same reason:
    -- granting a parent a login is a records-of-truth act about who may see a
    -- child, and the school office owns it.
    if not public.has_role(new.school_id, array['principal', 'office']) then
      raise exception
        'only principal or office may create a guardian carrying a login (guardian %)',
        new.id
        using errcode = 'insufficient_privilege';
    end if;

    return new;
  end if;

  -- ── UPDATE: 1e, verbatim ──────────────────────────────────────────────────
  -- Rule 1: an unchanged login is an ordinary guardian edit. `is not distinct
  -- from` rather than `=` so a null-to-null write is unchanged too, and so the
  -- rule is about the VALUE rather than about whether the column was named in
  -- the SET list.
  if new.user_id is not distinct from old.user_id then
    return new;
  end if;

  -- Rule 2: the exemption.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- Rule 3: both sides of the row. The policy's USING already pinned the old
  -- row and its WITH CHECK the new one, so these agree in every real write;
  -- checking both means a school move and a login stamp in one statement
  -- cannot combine into something neither leg would allow on its own.
  if not (
    public.has_role(old.school_id, array['principal', 'office'])
    and public.has_role(new.school_id, array['principal', 'office'])
  ) then
    -- Distinct and specific: the message names the column, the row and which
    -- direction was attempted, so the attempt is legible in the logs rather
    -- than arriving as an anonymous permission error. It names no account —
    -- the login's id stays out of the message exactly as it stays out of the
    -- events ledger.
    raise exception
      'only principal or office may change guardians.user_id (guardian %, %)',
      new.id,
      case
        when old.user_id is null then 'link'
        when new.user_id is null then 'unlink'
        else 'relink'
      end
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

revoke execute on function public.guardians_user_id_privileged() from public, anon, authenticated;

-- A trigger's event list cannot be altered in place, so the swap is a drop and
-- a recreate — adjacent, in this one file, the same never-a-window rule the
-- RLS-policy swaps follow (20260720120000, 20260727120000, 20260801220000).
drop trigger if exists guardians_user_id_privilege_check on public.guardians;

create trigger guardians_user_id_privilege_check
  before insert or update on public.guardians
  for each row execute function public.guardians_user_id_privileged();

-- ─── §2 student_guardians: the link gate ─────────────────────────────────────
-- The transition this guards is not "a link was written" — it is "an account
-- that can sign in reached one more child, or lost one". So the question the
-- function asks is about the GUARDIAN being pointed at, never about the link
-- row's own columns.
--
-- The guardian lookup is by (id, school_id), not by id alone. That is the same
-- composite the tenancy FKs and is_guardian_of() use, and it is load-bearing
-- twice over: a link can never resolve to another school's guardian, and a
-- guardian_id that does not exist in this school resolves to no row at all — so
-- the function allows the write and lets the composite FK refuse it as the
-- foreign-key violation it is, rather than masking it behind a privilege error.
create or replace function public.student_guardians_login_link_privileged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Rule 1: an unchanged link is an ordinary roster edit. Relation,
  -- is_primary_contact and division can all be corrected freely — none of them
  -- changes which child a login reaches, and is_guardian_of() reads none of
  -- them. The identity of the link is the triple below, and only a change to it
  -- is a transition. This is 1e's "unchanged in VALUE" rule in its link form,
  -- and it is what keeps a teacher's ordinary corrections working.
  if tg_op = 'UPDATE' then
    if new.school_id is not distinct from old.school_id
       and new.student_id is not distinct from old.student_id
       and new.guardian_id is not distinct from old.guardian_id then
      return new;
    end if;
  end if;

  -- Rule 2: the exemption — same one, same reasoning. Seeding, backfills and
  -- support fixes run on a connection with no JWT; a cascade from a deleted
  -- student or guardian is a DELETE and never reaches this trigger at all.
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
  -- had it — visible to the family and recoverable, exactly like 1e's unlink
  -- half, and gated for the same reason: the school office owns both
  -- directions, not whoever the row-level policy happened to admit.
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

-- INSERT and UPDATE only, and the omission is deliberate rather than forgotten.
-- DELETE on this table removes a link, which can only ever take access away —
-- never hand it out — so it is not one of the two transitions this slice is
-- about. It is not nothing, though: student_guardians_school_scope is FOR ALL
-- against a live delete grant, so an in-division teacher can today delete the
-- link that connects a parent to their own child. That is the same FOR-ALL
-- class 20260727120000 closed on guardians and 20260801220000 closed on
-- identity_claims, and it wants its own migration with its own reasoning — not
-- a widened trigger here.
create trigger student_guardians_login_link_check
  before insert or update on public.student_guardians
  for each row execute function public.student_guardians_login_link_privileged();
