"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentActor, requireRole } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { EMAIL_REGEX } from "@/lib/contact";
import { tooLong } from "@/lib/text-input";

/**
 * Parent sign-ins are created BY THE SCHOOL — never self-registered.
 *
 * This file is the only place in the product allowed to mint a parent login,
 * and that is a product ruling before it is a technical one (founder,
 * 2026-08-03): the parent's account is the school's account that Rahat
 * operates, which is what keeps Rahat a Data Processor rather than a Data
 * Fiduciary. Public sign-up is being switched off; there is no other door.
 *
 * Consequences that shape the code below:
 *
 *  - It is gated to `principal | office` through `requireRole`, on top of an
 *    ownership pre-check that the guardian belongs to the caller's own school.
 *    Neither alone is enough: the role says who may act, the school check says
 *    on whom. Since migration 20260805150000 the database holds the same two
 *    roles on `guardians.user_id` itself, so the gates below cannot be walked
 *    around by writing that column straight through PostgREST.
 *  - It is the SECOND caller of the service-role admin client (`lib/supabase/
 *    admin.ts`), which until now had exactly one. The admin client bypasses RLS,
 *    so its reachability is the thing to audit. It does exactly three things
 *    here: it asks whether an address already has a sign-in
 *    (`public.auth_account_exists`, migration 20260805140000 — EXECUTE is
 *    granted to the service role and to nobody else, because it answers about
 *    somebody else's account); it creates or looks up the auth user; and it
 *    answers ONE cross-school yes/no question (`alreadyGuardian`, below) that
 *    the confirmation gate needs and no RLS session can answer. It reads no
 *    other domain row and writes none at all. The one domain write below goes
 *    through the caller's own RLS session, so a bug in this file cannot reach
 *    another school's data.
 *  - The event it records carries ids and a channel name only. A guardian's
 *    email address never enters the ledger.
 *
 * LINKING AN EXISTING ACCOUNT IS A DELIBERATE ACT, NEVER A SIDE EFFECT.
 * A mistyped address that happens to match an existing Rahat sign-in used to
 * link that stranger's account to this guardian row — and because a guardian row
 * carries read access to a child's register entry, that is a cross-school leak
 * caused by a typo. So the default call REFUSES to link an account it did not
 * just create: it returns `existingAccount` and stops. Only a second call with
 * `linkExisting: true` links, and it records a distinct event so the ledger
 * shows which links were confirmed rather than invited.
 *
 * AND THE ACTION ASKS BEFORE IT INVITES. Whether an address already has a
 * sign-in used to be INFERRED from the invite's error code, which is an answer
 * that only arrives after GoTrue has been asked to create the user — and for an
 * invited-but-never-confirmed account GoTrue can accept the invite again and
 * hand back the same user, which the inference read as "brand new". The lookup
 * now runs first, and pending and active accounts are deliberately
 * indistinguishable to it: the point is to stop asking a question whose answer
 * a third party controls. The invite's error handling stays as a SECOND,
 * independent layer (see `ALREADY_EXISTS_CODES`), and either check refusing is
 * enough to stop a link.
 *
 * UNLINK EXISTS: `unlinkParentAccount`, below. Recovery from a wrong link is a
 * school action now, not a manual database fix under founder GO, which is what
 * the slice-2 UI for this action was waiting on. What unlink clears is
 * `user_id` and nothing else — never the guardian row, never the auth user;
 * the reasoning is on that function.
 *
 * CHANNEL — an open decision, deliberately parameterised rather than assumed.
 * Staff sign in by email magic link, and that is what this slice implements: it
 * rides infrastructure that already exists and costs nothing per send. Phone
 * OTP is likely the better fit for the Indian market and is disabled on the
 * project today (it costs money per SMS). The founder's ruling says "email or
 * SMS", so email satisfies it now — and the channel is an argument here so
 * adding SMS later is a new branch, not a rewrite of the call sites.
 */

const ACCOUNT_ROLES = ["principal", "office"];

/**
 * Where the invitation mail lands the parent.
 *
 * The link in that mail is a parent's first and only door into Rahat, and
 * without a target GoTrue uses the project's Site URL — the app root, which
 * forks staff to their dashboard. A parent has no school membership, so the
 * fork sends them to /parent anyway; naming it here just removes the hop.
 *
 * The `next` rides through the ordinary callback rather than pointing at
 * /parent directly, because the callback is what exchanges the code for a
 * session. `safeNext` sanitises it on the way out.
 */
const PARENT_INVITE_PATH = "/auth/callback?next=/parent";

/**
 * The absolute URL for that link, or null when this deployment has not been
 * told what it is called.
 *
 * This runs on a server with no request in hand, so the origin cannot be
 * inferred — it is configuration or it is nothing. Unset, the invite goes out
 * exactly as it did before this slice: a half-built URL in an invitation is
 * worse than no URL, and the /app fork covers the fallback.
 *
 * TAKES EFFECT ONLY ONCE THE URL IS ON SUPABASE AUTH'S REDIRECT ALLOW-LIST.
 * That is dashboard configuration, by hand, and an unlisted redirect is
 * silently dropped back to the Site URL rather than erroring.
 */
function parentInviteRedirect(): string | null {
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!origin) return null;
  // A trailing slash would build a double slash the allow-list entry does not
  // match — a failure that could only ever surface in production, in an inbox.
  return `${origin.replace(/\/+$/, "")}${PARENT_INVITE_PATH}`;
}

// RFC 5321's ceiling for a whole address. Deliberately local rather than a new
// FIELD_LIMITS entry: that map is documented as caps for free-text fields
// STORED in the database, and this value is never stored by this action — it is
// handed to the auth admin API. The cap is still the primary defense (the
// action layer's job, per the server-action skill), just scoped to its one use.
const EMAIL_MAX = 254;

/** How the parent is invited to their new sign-in. */
export type ParentInviteChannel = "email" | "sms";

/**
 * What the school is told when the address already has a Rahat sign-in.
 *
 * It says the stakes and NOTHING about the account: not the email back, not the
 * user id, not the other school, not the other person's name. The caller may
 * have reached this account by mistyping one character, and must not learn
 * anything about whoever is behind that address.
 *
 * Deliberately not exported — a "use server" module may only export async
 * functions, and the message travels to the caller inside the result anyway.
 */
const EXISTING_ACCOUNT_MESSAGE =
  "That email address already has a Rahat sign-in. Linking it will let that person see this child's records. Check the address before you continue.";

export type CreateParentAccountResult =
  | {
      ok: true;
      guardianId: string;
      /** True when this call minted a new auth user and sent the invite. False
       *  when it linked an account that already existed — which only happens on
       *  a call carrying `linkExisting`. */
      accountCreated: boolean;
    }
  | {
      /** Not a failure — a confirmation gate. Nothing was written. */
      ok: false;
      existingAccount: true;
      /**
       * True when that sign-in already guards a child somewhere in Rahat — the
       * one legitimate reason to link it (a second child here, or a child at
       * another Rahat school). False means the school is about to hand a
       * child's records to an account with no connection to any family, which
       * is what a typo looks like. Deliberately a bare boolean: which school,
       * which child and which person all stay invisible.
       */
      alreadyGuardian: boolean;
      message: string;
    }
  | { ok: false; error: string };

/**
 * Give a guardian on the register a sign-in, and link the two.
 *
 * Multi-child, single login: one person holds ONE auth account however many
 * children they have. A parent with children at two Rahat schools ends up with
 * two guardian rows sharing one `user_id` — the partial unique index
 * (`guardians_user_school_key`, migration 20260805120000) permits exactly that
 * and forbids two linked rows within one school.
 */
export async function createParentAccount(input: {
  guardianId: string;
  contact: string;
  channel?: ParentInviteChannel;
  /**
   * The school's deliberate confirmation that linking an ALREADY-EXISTING
   * sign-in to this guardian is intended. Absent (the default), an existing
   * account is never linked — the call returns `existingAccount` and stops.
   */
  linkExisting?: boolean;
}): Promise<CreateParentAccountResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const channel: ParentInviteChannel = input.channel ?? "email";
  if (channel !== "email") {
    // Honest microcopy: the capability is not built, so it is not offered.
    return { ok: false, error: "Text message sign-in isn't available yet." };
  }

  const guardianId = input.guardianId.trim();
  if (!guardianId) return { ok: false, error: "Pick a parent first." };

  const contact = input.contact.trim();
  if (!contact) return { ok: false, error: "Enter the parent's email address." };
  if (tooLong(contact, EMAIL_MAX)) {
    return { ok: false, error: "That email address is too long." };
  }
  if (!EMAIL_REGEX.test(contact)) {
    return { ok: false, error: "That email address doesn't look right." };
  }

  if (!(await requireRole(ACCOUNT_ROLES))) {
    return { ok: false, error: "Only the office can do this." };
  }
  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };

  // Ownership pre-check, through the caller's own RLS session: the guardian
  // must be on THIS school's register. A forged id from another school reads
  // back as nothing and gets the same calm answer as a deleted one.
  const { data: guardian } = await supabase
    .from("guardians")
    .select("id, user_id")
    .eq("id", guardianId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (!guardian) {
    return { ok: false, error: "That parent is no longer on the register." };
  }
  if (guardian.user_id) {
    return { ok: false, error: "That parent already has a sign-in." };
  }

  const account = await resolveAuthUser(contact);
  if (account.kind === "failed") return { ok: false, error: account.error };

  // The confirmation gate. An account this call did NOT create is never linked
  // on the strength of a typed-in address alone: the school is shown the stakes
  // and must come back with `linkExisting`. Nothing has been written at this
  // point, and nothing identifying about the account travels back.
  if (account.kind === "existing" && !input.linkExisting) {
    return {
      ok: false,
      existingAccount: true,
      alreadyGuardian: account.alreadyGuardian,
      message: EXISTING_ACCOUNT_MESSAGE,
    };
  }

  // The link, through the caller's RLS session and scoped by school_id on top
  // of it (layer 4 of the tenancy model). `.is("user_id", null)` makes this a
  // compare-and-set: two clerks clicking at once, and the second one matches
  // nothing rather than overwriting the first one's link.
  const { data: linked, error: linkError } = await supabase
    .from("guardians")
    .update({ user_id: account.userId })
    .eq("id", guardianId)
    .eq("school_id", actor.schoolId)
    .is("user_id", null)
    .select("id");

  if (linkError) {
    // guardians_user_school_key: this auth user already holds a guardian row in
    // this school. Two records for one person is exactly what the index exists
    // to prevent — say which way to fix it rather than "try again".
    if (linkError.code === "23505") {
      return {
        ok: false,
        error: "That email already signs in for another parent record here.",
      };
    }
    console.error("[guardians] account link failed:", linkError);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }
  // A zero-rows update is NOT an error: another clerk linked this guardian
  // between the read above and the write. Never report a success for a write
  // that did not happen.
  if (!linked || linked.length === 0) {
    return { ok: false, error: "That parent already has a sign-in." };
  }

  const invited = account.kind === "invited";

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    entityId: guardianId,
    // Two distinct actions, not one action with a flag: a confirmed link to a
    // pre-existing sign-in is the risky path, and the ledger should be able to
    // list those on their own without parsing payloads.
    action: invited ? "guardian.account_linked" : "guardian.existing_account_linked",
    // Ids, a channel name and a count. The contact itself never enters the
    // ledger — a parent's address is not audit material.
    payload: {
      guardian_id: guardianId,
      channel,
      account_created: invited,
      link_mode: invited ? "invited" : "confirmed_existing",
      linked_count: linked.length,
    },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true, guardianId, accountCreated: invited };
}

export type UnlinkParentAccountResult =
  | { ok: true; guardianId: string }
  | { ok: false; error: string };

/**
 * Take a sign-in off a guardian record — the undo for a link.
 *
 * WHAT IT CLEARS, AND WHAT IT DELIBERATELY LEAVES ALONE. It sets `user_id` to
 * null on one guardian row in the caller's own school. That is the whole write.
 *
 *  - It does NOT delete the guardian record. That row carries provenance — who
 *    entered this parent's name, from which document, verified by whom — and a
 *    family does not leave the school's register because a login was wrong.
 *    (There is no delete policy on `guardians` anyway, migration 20260727120000,
 *    and delete is revoked outright by 20260801220000.)
 *  - It does NOT delete the auth user. That account may be a legitimate parent
 *    at ANOTHER Rahat school — one login can hold a guardian row per school, by
 *    design — so deleting it would be a cross-tenant act this school has no
 *    authority to perform. It would also, through the ON DELETE SET NULL on
 *    guardians.user_id, silently unlink that other school's row. Nothing here
 *    touches the admin client for the same reason: there is no auth operation
 *    to perform, so there is no reason to hold the key that could perform one.
 *
 * The clear is scoped to `id` AND `school_id`, so school A's unlink can only
 * ever match school A's row; the same person's row at school B is a different
 * row with its own `user_id` and is untouched. That is the design, and it is
 * proven against a real database in supabase/rls.integration.test.ts rather
 * than assumed here.
 */
export async function unlinkParentAccount(input: {
  guardianId: string;
}): Promise<UnlinkParentAccountResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const guardianId = input.guardianId.trim();
  if (!guardianId) return { ok: false, error: "Pick a parent first." };

  // The same gate as minting the sign-in: removing a parent's access to their
  // child's records is the same weight of act as granting it. The POLICY is
  // looser than this — guardians_update_privileged also admits a counselor —
  // but the column is not: guardians_user_id_privilege_check (migration
  // 20260805150000) holds the same two roles on any change to user_id, in
  // either direction. Two layers of one rule, not one restating the other.
  if (!(await requireRole(ACCOUNT_ROLES))) {
    return { ok: false, error: "Only the office can do this." };
  }
  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };

  // Ownership pre-check through the caller's own RLS session: the guardian must
  // be on THIS school's register. Another school's guardian reads back as
  // nothing and gets the same calm answer as a deleted one, so the refusal
  // never confirms that the id exists somewhere else.
  const { data: guardian } = await supabase
    .from("guardians")
    .select("id")
    .eq("id", guardianId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (!guardian) {
    return { ok: false, error: "That parent is no longer on the register." };
  }

  // `.not("user_id", "is", null)` makes this a compare-and-set, the mirror of
  // the link's `.is("user_id", null)`: two clerks clicking at once, and the
  // second one matches nothing rather than reporting a removal that had
  // already happened.
  const { data: cleared, error: clearError } = await supabase
    .from("guardians")
    .update({ user_id: null })
    .eq("id", guardianId)
    .eq("school_id", actor.schoolId)
    .not("user_id", "is", null)
    .select("id");

  if (clearError) {
    console.error("[guardians] account unlink failed:", clearError);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }
  // A zero-rows update is NOT an error: this guardian never held a sign-in, or
  // another clerk removed it first. Never report a removal that did not happen.
  if (!cleared || cleared.length === 0) {
    return { ok: false, error: "That parent doesn't have a sign-in to remove." };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    // A third action string, distinct from both linking ones, so the ledger can
    // list removals on their own without parsing payloads.
    action: "guardian.account_unlinked",
    entityId: guardianId,
    // Ids and a count. The removed login's id is deliberately absent, exactly
    // as the address is absent from the linking events: the ledger records that
    // this guardian's access was removed and by whom, which is what the audit
    // needs, and identifies nobody's account.
    payload: { guardian_id: guardianId, unlinked_count: cleared.length },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true, guardianId };
}

type AuthUserResolution =
  /** A brand-new auth user, created and invited by this call. */
  | { kind: "invited"; userId: string }
  /** The address already had a sign-in. Nothing was sent. */
  | { kind: "existing"; userId: string; alreadyGuardian: boolean }
  | { kind: "failed"; error: string };

/**
 * GoTrue's error codes for "that address is already registered".
 *
 * These are the only INVITE failures that may take the existing-account branch
 * — the second of the two checks, reached when the lookup already answered
 * "no account" and the invite disagreed. The
 * codes come from `@supabase/auth-js`'s published `ErrorCode` union (see
 * `lib/error-codes.d.ts` in that package) and arrive on `AuthApiError.code`,
 * which the SDK fills from the response body's `code` (or the older
 * `error_code`). `email_exists` is what GoTrue's /invite returns for an address
 * that already belongs to a confirmed user; `user_already_exists` is the
 * neighbouring code the same family of endpoints uses.
 *
 * Anything else — an SMTP outage, a send rate limit, a network blip — is a
 * FAILURE, and must not fall through to the lookup. It used to: any invite
 * failure fell through to generateLink, which found the user GoTrue had just
 * created before the mail failed, linked it, and reported success while no
 * invite had been delivered. During onboarding week that is a batch of
 * "successful" accounts nobody can sign in to.
 *
 * A missing code (an older GoTrue that emits neither field) is treated as a
 * failure too — undistinguishable is not the same as already-exists, and the
 * safe default is to send the school back to retry rather than to link.
 */
const ALREADY_EXISTS_CODES = new Set(["email_exists", "user_already_exists"]);

function isAlreadyExists(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && ALREADY_EXISTS_CODES.has(code);
}

/**
 * What the school is told when the lookup could not answer.
 *
 * FAIL CLOSED. The one outcome this action must never produce is a link made
 * because a read failed, so an unanswerable lookup refuses and reports rather
 * than falling through to the invite. A gate that opens when it cannot check is
 * not a gate. The cost of this refusal is a clerk retrying in a minute; the
 * cost of the alternative is a stranger holding read access to a child's
 * records.
 */
const LOOKUP_FAILED_MESSAGE =
  "Couldn't check that email address. Try again in a moment.";

/**
 * Create the parent's auth user, or report that the address already has one.
 *
 * TWO INDEPENDENT CHECKS, IN THIS ORDER.
 *
 *  1. `public.auth_account_exists` (migration 20260805140000), through the
 *     admin client — the only role that may execute it. It reads
 *     `auth.users.email`, which is the authority: our own tables cannot answer,
 *     because unlinking clears `guardians.user_id` while the auth account
 *     survives, and an address can change in auth without our tables knowing.
 *     Only a definite `false` lets the invite go out.
 *  2. The invite's own already-exists code, kept from slice 1b. It catches what
 *     the lookup cannot see: a race, and an address registered as a SECONDARY
 *     identity on an account rather than the primary one `auth.users.email`
 *     carries. Either check refusing is enough.
 *
 * `inviteUserByEmail` does both halves of the happy path — it creates the user
 * AND sends the invite mail, which is the school-creates-the-account model
 * exactly.
 *
 * This function never links. It reports what it found; the caller decides.
 */
async function resolveAuthUser(email: string): Promise<AuthUserResolution> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    // SUPABASE_SECRET_KEY missing — a deployment gap, never the clerk's doing.
    console.error("[guardians] admin client unavailable:", e);
    return { kind: "failed", error: "Sign-ins aren't wired up yet." };
  }

  // ── Check 1: ask before inviting ────────────────────────────────────────────
  const lookup = await admin.rpc("auth_account_exists", { addr: email });
  if (lookup.error) {
    console.error("[guardians] account-existence lookup failed:", lookup.error);
    return { kind: "failed", error: LOOKUP_FAILED_MESSAGE };
  }
  if (lookup.data === true) {
    // A PENDING account is treated exactly like an active one — that is the
    // entire point of asking here rather than inferring from the invite, whose
    // answer for an unconfirmed user is a third party's to decide. The bias is
    // deliberate: over-reporting costs the school a confirmation it dismisses,
    // under-reporting costs a silent link.
    return resolveExistingAccount(admin, email);
  }
  if (lookup.data !== false) {
    // Neither answer. The function returns a boolean, so this is a read that
    // came back with no data and no error — and it must not be read as either
    // answer. Routing it to the existing-account path would call generateLink,
    // which CREATES the user when there is none: a brand-new address would mint
    // an orphan auth account, be reported to the school as already existing,
    // and — if the school then confirmed — link an account no invite was ever
    // sent for. A parent who can never sign in, plus an orphan that poisons
    // every future lookup of that address. Routing it to the invite path would
    // be the silent link this slice exists to stop. So it refuses, exactly as a
    // failed lookup does.
    console.error("[guardians] account-existence lookup returned no answer:", lookup.data);
    return { kind: "failed", error: LOOKUP_FAILED_MESSAGE };
  }

  const redirectTo = parentInviteRedirect();
  const invited = redirectTo
    ? await admin.auth.admin.inviteUserByEmail(email, { redirectTo })
    : await admin.auth.admin.inviteUserByEmail(email);
  if (invited.data?.user?.id) {
    return { kind: "invited", userId: invited.data.user.id };
  }

  if (!isAlreadyExists(invited.error)) {
    // The honest answer: we could not send the invite. Never "already
    // registered", which would send the school looking for a mail that GoTrue
    // never managed to deliver.
    console.error("[guardians] invite failed:", invited.error);
    return {
      kind: "failed",
      error: "Couldn't send the invite. Try again in a moment.",
    };
  }

  // ── Check 2: the invite disagrees with the lookup ───────────────────────────
  // The lookup found nothing and GoTrue says the address is taken. Believe the
  // refusal, not the invite — this is the secondary-identity case the lookup is
  // blind to by construction, and a race looks identical from here.
  return resolveExistingAccount(admin, email);
}

/**
 * Resolve the user id behind an address that something has already said exists.
 *
 * `generateLink` is the one email-keyed lookup the admin API offers (there is
 * no filter on `listUsers`), and the link it returns is never delivered and
 * expires unused. It is reached ONLY from here, and that placement is the
 * safety property: for `signup`, `invite` and `magiclink` the SDK's own
 * documentation says it CREATES the user when there is none, so using it to
 * probe an unknown address would mint an account for every typo and then report
 * that address as already existing. By the time we call it, either the lookup
 * or GoTrue has said the account is already there, so there is nothing to
 * create.
 */
async function resolveExistingAccount(
  admin: ReturnType<typeof createAdminClient>,
  email: string,
): Promise<AuthUserResolution> {
  const existing = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const userId = existing.data?.user?.id;
  if (!userId) {
    // The address was reported as existing and then no user came back. Do not
    // guess — refuse, and leave the guardian row untouched.
    console.error("[guardians] existing account lookup failed:", existing.error);
    return {
      kind: "failed",
      error: "Couldn't create the sign-in. Try again in a moment.",
    };
  }

  return { kind: "existing", userId, alreadyGuardian: await guardsAnyChild(admin, userId) };
}

/**
 * Does this sign-in already guard a child anywhere in Rahat?
 *
 * The one question the confirmation gate needs and the caller's RLS session
 * cannot answer: a staff read of `guardians` is scoped to their own school, so
 * it can only ever see the duplicate-within-this-school case (which the unique
 * index refuses anyway). The legitimate reason to link an existing account —
 * a parent with a child at another Rahat school — lives on the other side of
 * the tenant boundary by definition.
 *
 * The alternative, a SECURITY DEFINER helper granted to `authenticated`, would
 * be strictly worse: it would hand every signed-in user an oracle they could
 * probe with arbitrary user ids. This read is reachable only from inside this
 * action, after the role gate and the ownership pre-check, and it returns a
 * BOOLEAN — the school never learns which school, which child, or who.
 *
 * On failure it answers false, which biases the school AWAY from linking. That
 * is the safe direction: the worst outcome is a legitimate second-school link
 * that looks unfamiliar, not a stranger's account that looks familiar.
 */
async function guardsAnyChild(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("guardians")
    .select("id")
    .eq("user_id", userId)
    .limit(1);

  if (error) {
    console.error("[guardians] existing-guardian check failed:", error);
    return false;
  }
  return (data ?? []).length > 0;
}
