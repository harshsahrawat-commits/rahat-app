-- Parent model, slice 1e: guardians.user_id becomes a privileged column.
--
-- THE HOLE THIS CLOSES. guardians_update_privileged (20260727120000) admits
-- principal, office AND counselor, and the table-level UPDATE grant covers the
-- user_id column slice 1 added (20260805120000). So every gate
-- app/actions/guardians.ts builds around that column — the account-existence
-- lookup, the confirm-before-linking gate, the principal|office role list, the
-- events ledger entry — can be walked around by writing user_id straight
-- through PostgREST with a staff session. A counselor, whom unlinkParentAccount
-- refuses in application code, can do it.
--
-- Tenancy is not the failure here: the school boundary holds, and this is a
-- within-school bypass rather than a leak. What fails is the only write gate
-- the parent slice exists to build, and it fails SILENTLY — a direct write
-- records nothing in the ledger, so the school has no way to see it happened.
--
-- Both directions matter, and they are not equal:
--   * UNLINK — clearing user_id — takes a parent's access to their child's
--     record away. Visible to the family; recoverable.
--   * LINK — stamping an auth uid onto the row — hands that account
--     parent-read of a child's register entry through is_guardian_of(). Nobody
--     is told, and it gets wider with every table slice 2 opens to parents.
--     This is the half worth the migration.
--
-- A TRIGGER, NOT A COLUMN REVOKE. `revoke update (user_id) on public.guardians
-- from authenticated` would close the hole and break the feature with it: the
-- action's own link and unlink run through the CALLER's RLS session, as
-- `authenticated`, exactly like the bypass does. The grant cannot tell the two
-- apart; only the caller's role can. So the check goes where it can see the
-- role — a before-update trigger, in the shape of staff_role_vocab_check
-- (20260801220000), which is this schema's precedent for exactly this pattern:
-- a definer function with an empty search_path, EXECUTE revoked, and a raise
-- carrying an errcode.
--
-- ADDITIVE ONLY. Not one policy is dropped, weakened or rewritten here.
-- guardians_update_privileged still governs WHICH ROWS a staff member may
-- update; this adds one rule about ONE COLUMN on top of it. Everything the
-- policy admitted before — a counselor correcting a parent's phone number,
-- name or email — is untouched, and the RLS suite pins that as hard as it pins
-- the refusal.
--
-- WHY THE ROLE LIST IS principal|office AND NOT THE POLICY'S THREE. It matches
-- what createParentAccount and unlinkParentAccount already enforce in
-- application code (ACCOUNT_ROLES). Granting a parent a login, or taking it
-- away, is a records-of-truth act about who may see a child; the school office
-- owns it. A counselor keeps every other guardian write.
--
-- THE ONE EXEMPTION, AND WHY IT IS NOT A HOLE. The check applies only when
-- there IS a signed-in caller — `auth.uid() is not null`. Two things depend on
-- that:
--   * guardians.user_id is `on delete set null` (20260805120000), deliberately:
--     deleting a login must not take the guardian record, and the provenance on
--     it, with it. Postgres performs that referential action as an ordinary
--     UPDATE on this table, and it fires this trigger — from GoTrue's own
--     session, which carries no JWT. Without the exemption, deleting a parent's
--     auth account would raise here, and the ON DELETE SET NULL chosen one
--     migration ago would be silently repealed.
--   * A migration, a support fix or a backfill on the owner connection is not a
--     staff member and never will be.
-- It opens nothing through the API: every policy on this table gates on
-- is_member(), which resolves auth.uid() against the staff table, so a
-- claimless `authenticated` session matches zero rows and never reaches the
-- trigger at all. The service role bypasses RLS and is exempt here too — it is
-- the server's own key, held by no user, and no code path writes this column
-- with it (the action's write is deliberately the caller's RLS session; the
-- admin client only ever READS guardians, for the one cross-school question the
-- confirmation gate asks).
create or replace function public.guardians_user_id_privileged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Rule 1: an unchanged login is an ordinary guardian edit. `is not distinct
  -- from` rather than `=` so a null-to-null write is unchanged too, and so the
  -- rule is about the VALUE rather than about whether the column was named in
  -- the SET list.
  if new.user_id is not distinct from old.user_id then
    return new;
  end if;

  -- Rule 2: the exemption above — no signed-in caller, no staff role to check.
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

-- UPDATE only. An INSERT carrying a user_id is a different act with a different
-- shape — there is no prior value to compare against, guardians_insert_privileged
-- governs it, and no code path in the product inserts a linked guardian row.
-- Widening this trigger to INSERT would also break the RLS suite's own seeding
-- and any future backfill, so it is left for the slice that has a reason.
create trigger guardians_user_id_privilege_check
  before update on public.guardians
  for each row execute function public.guardians_user_id_privileged();
