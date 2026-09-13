-- Parent model, slice 1d: the account-existence lookup.
--
-- WHAT THIS RESOLVES. Creating a parent's sign-in used to INFER "this address
-- already has an account" from the invite's error code — which means the answer
-- only ever arrived after GoTrue had been asked to create the user, and it is
-- an answer a third party controls. For an invited-but-never-confirmed account
-- GoTrue can accept the invite again and hand back the same user, which the
-- inference read as "brand new" and linked. A guardian row carries read access
-- to a child's register entry, so that is a stranger reading a child's records
-- because a clerk mistyped one character.
--
-- The admin SDK cannot answer the question directly: listUsers takes only page
-- and per_page with no filter, getUserById is uuid-keyed, and generateLink
-- CREATES the user for signup/invite/magiclink per its own documentation — so
-- probing with it would mint an account for every mistyped address and then
-- report that address as already existing. Self-fulfilling, and worse than the
-- bug. Hence a database lookup.
--
-- THE RULING (founder-side, 2026-08-05): read auth.users, not our own tables.
-- Deriving the answer from guardians.email / staff.email would avoid this
-- migration, and was rejected: slice 1c's unlink clears guardians.user_id while
-- the auth account continues to exist, so a derived check goes blind exactly
-- where a capability was just added. Emails can also change in auth without our
-- tables knowing. auth.users is the authority; a derived view would drift.
--
-- ─── the grant is the part that matters ──────────────────────────────────────
-- Same definer shape as is_guardian_of (20260805120000) and
-- parent_children_display (20260805130000), with the OPPOSITE grant, and the
-- difference is not a matter of taste:
--
--   * is_guardian_of is self-scoped — the caller is not a parameter, so it can
--     only ever answer about the caller. That is why `authenticated` may hold
--     EXECUTE on it and learn nothing it did not already know.
--   * THIS function answers about somebody else, from an address the caller
--     supplies. A signed-in caller holding EXECUTE would have an email-
--     enumeration oracle over every account on the platform — every teacher at
--     every school, and every parent, able to ask whether any address they can
--     think of has an account in Rahat. So EXECUTE is service-role only: it is
--     reachable from the admin client in app/actions/guardians.ts and nowhere
--     else, after the role gate and the school ownership pre-check.
--
--   * SECURITY DEFINER — auth.users belongs to the platform; no API role holds
--     any grant on it, which is the point. The function is the entire surface.
--   * set search_path = '' — a definer function without it is a privilege-
--     escalation seam; every reference below is schema-qualified.
--   * The definer (the role that applies this migration, `postgres`) is what
--     needs read on auth.users, not the caller.
--
-- KNOWN GAP, deliberately left rather than papered over: auth.users.email is
-- the PRIMARY identity. A user whose address is registered as a secondary
-- identity is not matched here and reads back as "no account". That is exactly
-- why the action keeps slice 1b's invite-error handling as a second,
-- independent layer — if the invite then reports the address as taken, it takes
-- the existing-account path rather than linking. Two checks, either one
-- refusing is enough.
--
-- Normalisation is lower() + btrim() on both sides: GoTrue stores addresses
-- lower-cased, and the clerk types free text.
create or replace function public.auth_account_exists(addr text)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where lower(u.email) = lower(btrim(addr))
  );
$$;

comment on function public.auth_account_exists(text) is
  'Does this email address already have a Rahat sign-in? Asked by createParentAccount BEFORE it invites, so a mistyped address cannot link a stranger''s account to a child. SERVICE ROLE ONLY — granting EXECUTE to authenticated would make it an email-enumeration oracle over every account on the platform. Matches auth.users.email (the primary identity) only; a secondary-identity address is missed by design, which is why the action keeps its invite-error check as a second layer.';

-- Unlike is_guardian_of, this is NOT granted to authenticated. It answers a
-- question about a stranger's account, so any signed-in caller holding EXECUTE
-- would have an email-enumeration oracle. Service role only — reached solely by
-- the admin client, after the role gate and the ownership pre-check.
revoke execute on function public.auth_account_exists(text) from public, anon, authenticated;
grant execute on function public.auth_account_exists(text) to service_role;
