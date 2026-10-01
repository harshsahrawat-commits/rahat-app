import { FIELD_KEYS, passesFormat, type ExtractedField, type FieldKey } from "@/lib/ingestion/fields";
import type { ResolutionPayload } from "@/lib/ingestion/resolution";
import { FIELD_LIMITS } from "@/lib/text-input";
import { roleSatisfies } from "@/lib/roles";

/**
 * The triage policy — the pure decision table of the self-verifying pipeline
 * (ADR 0012). Given a staged identity form's extracted fields, its Tier-1
 * resolution, and who captured it, decide ONE of:
 *
 *  - auto_commit_new    — a clean form for a student the register doesn't know:
 *                         commit it as the capturer, zero clicks.
 *  - auto_attach        — a clean form corroborating an existing student
 *                         (admission number match AND name agreement, DOB not
 *                         contradicting): attach it, zero clicks, no duplicate.
 *  - exception          — anything in doubt: every doubt is written down and
 *                         routed to a person. Nothing is dropped, nothing is
 *                         resolved silently (invariant 7b).
 *
 * Two rules shape the table:
 *
 *  1. Corroboration merges, contradiction asks (locked decision 2). An
 *     admission-number hit alone never attaches — sequential admission numbers
 *     make a misread digit collide with a real classmate. The form's own story
 *     must corroborate (name agreement at minimum); any contradiction routes.
 *
 *  2. Capturer authority (locked, ADDENDUM 2). A commit always runs AS a real
 *     person, under their own RLS — never a system superpower. Triage asks:
 *     could the capturer have written this record themselves? Privileged roles
 *     (principal/office/counselor — the roles whose writes are school-wide)
 *     always could; a teacher only within their own divisions, derived as a
 *     SET from what they hold today: the teaching groups they teach and the
 *     Sections they are Class teacher of (staffDivisions in triage-engine.ts,
 *     the same rule as the database's in_division()). A new student
 *     additionally needs a concrete division to stamp (students.division is
 *     NOT NULL): unambiguous → use it, and the child is admitted with no Class
 *     yet, "Not placed in a Section"; ambiguous or empty → a clerk task, where
 *     the office chooses the Class the child joins (no auto-placement, ADR
 *     0012; #84).
 *
 * This module is pure and takes no options: there is no parameter that skips
 * exception routing, and any BLOCKING doubt forces the exception path regardless
 * of how clean everything else looks. An ungrounded non-key value (a parent name
 * or mobile the model could not trace to its cited tokens) is the one
 * NON-blocking doubt: the RECORD commits (via its grounded siblings) with a
 * field-level clerk task on that one field, instead of blocking the whole child's
 * record (ADR 0012 spirit: a sticky note on the field, not a lock on the form).
 * The ungrounded value itself is NOT promoted to the record — the commit function
 * refuses any ungrounded document value (the wall's last line), so `commitFields`
 * sends only grounded values; the ungrounded read stays in the draft
 * (`documents.extraction.fields`) and its task until a person confirms it. Every
 * other doubt still routes the whole form — including
 * implausible_value on a non-key field (a malformed value must never commit) and
 * any attach-path corroboration conflict (a value_conflict on a parent name
 * blocks). The colocated tests enumerate every doubt class.
 */

/**
 * Every doubt class the pipeline can raise, in one vocabulary. The first block
 * is raised here at triage time; the last three are raised by the commit
 * function / post-commit checks and share the vocabulary so verification tasks
 * speak one language. Kept as free text at the DB layer (a novel doubt must
 * never be dropped for vocabulary reasons) and pinned here by tests.
 */
export const DOUBT_REASONS = [
  // triage-time
  "no_name", // the form yielded no usable student name
  "ungrounded_field", // a value could not be traced to the tokens the model cited
  "implausible_value", // a value that would break or bloat the record (over-length, malformed date)
  "no_key", // no admission number on the form — can't rule out a duplicate
  "low_confidence_key", // the admission number was read shakily
  "multiple_match", // register alarm: several students already share this number
  "name_contradiction", // the number matched a student whose name disagrees
  "weak_name_match", // the number matched, but only an initial of the name lines up (no DOB to confirm)
  "dob_contradiction", // number and name matched, but the date of birth contradicts
  "value_conflict", // another fact on the form contradicts the matched record
  "division_ambiguous", // no single half derivable from what the capturer teaches; the office picks the Class
  "out_of_authority", // clean form, but the capturer couldn't write this record
  // commit-time (raised by the engine around the commit function)
  "stale_resolution", // the record changed between resolve and commit
  "register_conflict", // the admission number is already claimed by another student
  // post-commit (raised by the provenance-fidelity soft check, plan 1.7)
  "crop_mismatch", // re-reading the source crop disagreed with the committed value
] as const;

export type DoubtReason = (typeof DOUBT_REASONS)[number];

/** One doubt: what is in question, about which field, involving which existing
 * students. IDs only — the task row this becomes carries references, never
 * copied child PII. */
export type Doubt = {
  reason: DoubtReason;
  field: FieldKey | null;
  candidateStudentIds: string[];
};

/** Where a doubt can be routed. Phase 1 routes everything to the clerk (the
 * office role); 'parent' activates in Phase 2, 'teacher' with the routing
 * generalization in Phase 4 — the vocabulary is fixed now so the tasks schema
 * doesn't churn. */
export type RouteTarget = "parent" | "clerk" | "teacher";

/** The roles whose student writes are school-wide under RLS — the "always
 * could have written it themselves" branch of the capturer-authority rule. */
export const PRIVILEGED_COMMIT_ROLES = ["principal", "office", "counselor"] as const;

/** The non-key identity fields — a parent's name or mobile. An ungrounded value
 * on one of these is the sole NON-blocking doubt (Phase B, ADR 0012): the record
 * commits (via its grounded siblings) with a field-level clerk task, rather than
 * routing the whole form — but the ungrounded value is not itself written to the
 * record (only grounded values are; see commitFields). The key fields (full_name,
 * date_of_birth, admission_no) are the identity anchors and stay strict — an
 * ungrounded key still routes. */
export const NON_KEY_FIELDS = [
  "father_name",
  "mother_name",
  "father_mobile",
  "mother_mobile",
] as const;

/** A doubt is NON-blocking iff it is an `ungrounded_field` on a {@link
 * NON_KEY_FIELDS} field. Everything else blocks and routes the whole form:
 * `no_name`, an `implausible_value` (even on a non-key field — a malformed value
 * must never commit), an ungrounded KEY field, and every key-quality,
 * resolution-outcome and attach-path corroboration doubt. */
function isNonBlockingDoubt(doubt: Doubt): boolean {
  return (
    doubt.reason === "ungrounded_field" &&
    doubt.field !== null &&
    (NON_KEY_FIELDS as readonly FieldKey[]).includes(doubt.field)
  );
}

/** Below this derived confidence, an admission-number read is too shaky to key
 * an identity decision on — matched or not, a person looks first. */
export const LOW_CONFIDENCE_KEY_THRESHOLD = 0.5;

export type CapturerAuthority = {
  /** The capturer's staff role in this school. */
  role: string;
  /** DISTINCT halves the capturer holds today (open teaching groups and
   * Class-teacher Sections) — a SET, since a teacher can teach in both. */
  divisions: string[];
};

/** A resolution candidate hydrated with the fields corroboration compares.
 * Read school-wide under the capturer's own session (ADR 0011). */
export type TriageCandidate = {
  student_id: string;
  full_name: string;
  date_of_birth: string | null;
  admission_no: string | null;
  father_name: string | null;
  mother_name: string | null;
  division: string;
};

export type TriageInput = {
  /** The staged extraction's fields. Keys missing from an older payload
   * (extracted before a field-set widening) are treated as null reads. */
  fields: Partial<Record<FieldKey, ExtractedField>>;
  resolution: ResolutionPayload;
  /** Hydrated rows for resolution.candidates (matched/multiple outcomes). */
  candidates: TriageCandidate[];
  capturer: CapturerAuthority;
};

export type TriageDecision =
  // A commit decision now carries its NON-blocking residual doubts (the
  // ungrounded non-key values that committed with a field-level task); `[]`
  // when the form was fully clean. The exception carries every doubt.
  | { action: "auto_commit_new"; division: string; doubts: Doubt[] }
  | { action: "auto_attach"; studentId: string; doubts: Doubt[] }
  | { action: "exception"; routeTarget: "clerk"; doubts: Doubt[] };

/** Split a name into comparable tokens: NFC-normalized, unicode-lowercased,
 * punctuation dropped, whitespace runs collapsed. Combining marks (\p{M}) are
 * KEPT — a Devanagari vowel sign (matra) is often the ONLY thing separating two
 * real sibling names (masculine कमल vs feminine कमला), so dropping it would
 * collapse two different children into one name and invite a silent merge. NFC
 * first, so a decomposed and a precomposed encoding of the same name compare
 * equal. Zero-width format chars (ZWNJ/ZWJ, \p{Cf}) are DELETED, not spaced —
 * they join glyphs, they don't separate words, so "वर्‌मा" (with a ZWNJ) stays
 * one token matching "वर्मा". "R. Verma" → ["r", "verma"]; "वर्मा" → ["वर्मा"]
 * (one whole word). */
function nameTokens(name: string): string[] {
  return name
    .normalize("NFC") // canonicalize combining vs precomposed
    .toLowerCase()
    .replace(/\p{Cf}/gu, "") // ZWNJ/ZWJ and other zero-width format chars: drop, don't split a conjunct
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, " ") // KEEP marks (\p{M}); still drop dots/slashes/hyphens
    .split(/\s+/u)
    .filter((t) => t !== "");
}

/**
 * The corroboration compare — tolerant of exactly case, spacing, and initials
 * (locked decision 2), and nothing looser. Tokens must align one-to-one in
 * order; a pair agrees when equal or when one side is a single-letter initial
 * of the other ("R. Verma" ↔ "Rakesh Verma"). Different token counts disagree:
 * on identity, a false "same child" invites a silent merge of two children,
 * while a false "different" only costs a clerk a look.
 *
 * Reports HOW strong the agreement is, so a caller on the attach path can treat
 * an initials-only match as weaker than a full match: "full" when every token
 * pair is an exact match, "initial" when it agrees overall but at least one pair
 * matched only via the single-initial rule, "none" when it disagrees.
 */
export function nameMatchStrength(
  a: string | null,
  b: string | null,
): "full" | "initial" | "none" {
  if (!a || !b) return "none";
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || ta.length !== tb.length) return "none";
  let usedInitial = false;
  for (let i = 0; i < ta.length; i++) {
    const x = ta[i]!;
    const y = tb[i]!;
    if (x === y) {
      // An exact single-LATIN-letter token is still only an initial ("A" ↔
      // "A"): it carries no more identifying signal than a startsWith match, so
      // it must not lift the pair to "full". Otherwise a stored record whose own
      // name is initials-only (auto_commit_new only checks for one letter) could
      // be auto-attached to on a misread admission number + the same initial and
      // surname, with no DOB corroboration — the very merge Fix 1 guards.
      //
      // Scoped to [a-z] deliberately. nameTokens now keeps combining marks
      // (\p{M}), so a Devanagari conjunct like "वर्मा" tokenizes as one whole
      // word — never a single-letter token — and matches or differs as a unit.
      // Only a Latin initial is a real "one letter stands for a name"
      // abbreviation on Indian forms; the startsWith branches below keep their
      // script-agnostic length check (they only fire when x !== y).
      if (/^[a-z]$/.test(x)) usedInitial = true;
      continue;
    }
    if (x.length === 1 && y.startsWith(x)) {
      usedInitial = true;
      continue;
    }
    if (y.length === 1 && x.startsWith(y)) {
      usedInitial = true;
      continue;
    }
    return "none";
  }
  return usedInitial ? "initial" : "full";
}

/** True when two names agree at all (full or initials-only) — the general
 * corroboration test used off the attach path (parent-name conflicts, etc.). On
 * the attach path callers additionally weigh {@link nameMatchStrength}. */
export function namesAgree(a: string | null, b: string | null): boolean {
  return nameMatchStrength(a, b) !== "none";
}

function isPrivileged(role: string): boolean {
  // An admin passes, as it passes has_role() under RLS (lib/roles.ts).
  return roleSatisfies(role, PRIVILEGED_COMMIT_ROLES);
}

/** Length caps per field (the same primary defense the manual actions use —
 * the DB columns are unbounded text). date_of_birth is ISO, 10 chars. */
export const FIELD_MAX_LEN: Record<FieldKey, number> = {
  full_name: FIELD_LIMITS.fullName,
  date_of_birth: 10,
  admission_no: FIELD_LIMITS.admissionNo,
  father_name: FIELD_LIMITS.fatherName,
  mother_name: FIELD_LIMITS.motherName,
  father_mobile: FIELD_LIMITS.parentMobile,
  mother_mobile: FIELD_LIMITS.parentMobile,
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A value the commit could not store faithfully: over the field's length cap,
 * a DOB that is not a real ISO calendar date (the commit casts it to a date; a
 * malformed one must become a routed doubt, not a failed commit), OR a value
 * that fails its field's basic content format (a name must contain a letter, a
 * mobile must be exactly `[6-9]\d{9}`, an admission number must be alphanumeric
 * — `passesFormat`'s existing rules). Without the last check a grounded
 * `full_name` of "12" or a malformed mobile would auto-commit as a garbage
 * identity record. */
export function isImplausible(key: FieldKey, value: string): boolean {
  if (value.length > (FIELD_MAX_LEN[key] ?? FIELD_LIMITS.fullName)) return true;
  if (key === "date_of_birth") {
    if (!ISO_DATE.test(value)) return true;
    const d = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return true;
    // JS Date rolls 2017-02-30 into March — a real calendar date round-trips.
    if (d.toISOString().slice(0, 10) !== value) return true;
    // Year bounds mirror passesFormat: '0000-01-01' round-trips in JS but is
    // no child's birthday, and Postgres would refuse the cast mid-commit —
    // route it instead of looping on a raise.
    const year = d.getUTCFullYear();
    return year < 1900 || year > new Date().getUTCFullYear();
  }
  // Content-format sanity for the non-date fields. The date_of_birth branch
  // above always returns, so control only reaches here for non-date keys (the
  // type is narrowed accordingly) — date_of_birth is never double-handled.
  if (!passesFormat(key, value)) return true;
  return false;
}

/**
 * The decision. Doubts are COLLECTED, never short-circuited — an exception
 * task list that stops at the first problem makes the clerk re-open the same
 * form repeatedly. Any BLOCKING doubt forces the exception path; an ungrounded
 * non-key value commits with a field-level task (Phase B) rather than blocking.
 */
const EMPTY_FIELD: ExtractedField = {
  value: null,
  confidence: 0,
  grounded: false,
  source_region: null,
};

export function triageDocument(input: TriageInput): TriageDecision {
  const { resolution, candidates, capturer } = input;
  // A payload extracted before a field-set widening simply lacks the newer
  // keys — an absent field is a null read, not a crash and not a doubt.
  const fields = {} as Record<FieldKey, ExtractedField>;
  for (const key of FIELD_KEYS) fields[key] = input.fields[key] ?? EMPTY_FIELD;
  const doubts: Doubt[] = [];

  // --- field-level doubts -------------------------------------------------
  if (fields.full_name.value === null) {
    doubts.push({ reason: "no_name", field: "full_name", candidateStudentIds: [] });
  }
  for (const key of FIELD_KEYS) {
    const f = fields[key];
    if (f.value !== null && !f.grounded) {
      doubts.push({ reason: "ungrounded_field", field: key, candidateStudentIds: [] });
    }
    if (f.value !== null && isImplausible(key, f.value)) {
      doubts.push({ reason: "implausible_value", field: key, candidateStudentIds: [] });
    }
  }

  // --- key-quality doubts -------------------------------------------------
  // An ungrounded key already raised ungrounded_field above (grounded=false
  // pins confidence to 0), so the shaky-read doubt fires only on grounded
  // reads below the threshold — one doubt per problem.
  const key = resolution.key;
  if (key && key.grounded && key.confidence < LOW_CONFIDENCE_KEY_THRESHOLD) {
    doubts.push({ reason: "low_confidence_key", field: "admission_no", candidateStudentIds: [] });
  }

  // --- resolution-outcome doubts -------------------------------------------
  const candidateIds = resolution.candidates.map((c) => c.student_id);

  if (resolution.outcome === "no_key") {
    doubts.push({ reason: "no_key", field: "admission_no", candidateStudentIds: [] });
  }

  if (resolution.outcome === "multiple") {
    doubts.push({ reason: "multiple_match", field: "admission_no", candidateStudentIds: candidateIds });
  }

  let attachTarget: TriageCandidate | null = null;
  if (resolution.outcome === "matched") {
    const target = candidates.find((c) => c.student_id === candidateIds[0]) ?? null;
    if (!target) {
      // The engine hydrates candidates right after resolving; a missing row
      // means the register changed underneath us — a person looks.
      doubts.push({
        reason: "stale_resolution",
        field: null,
        candidateStudentIds: candidateIds,
      });
    } else {
      // Corroboration: the match alone is not enough (decision 2). Name
      // agreement is the minimum; DOB agreement strengthens silently, DOB
      // contradiction routes; parent-name contradictions route as conflicts.
      const dob = fields.date_of_birth.value;
      const nameStrength = nameMatchStrength(fields.full_name.value, target.full_name);
      if (nameStrength === "none") {
        doubts.push({
          reason: "name_contradiction",
          field: "full_name",
          candidateStudentIds: [target.student_id],
        });
      } else if (nameStrength === "initial") {
        // An initials-only agreement is not strong enough to auto-merge two
        // children on its own (locked decision 2): a misread admission digit
        // can collide with a same-surname classmate whose given name is only an
        // initial on this form. Require the DOB as a second factor; when it is
        // absent on either side or differs, route to the clerk instead of
        // silently attaching. A matching DOB lets the initial match proceed.
        const dobCorroborates =
          dob !== null && target.date_of_birth !== null && dob === target.date_of_birth;
        if (!dobCorroborates) {
          doubts.push({
            reason: "weak_name_match",
            field: "full_name",
            candidateStudentIds: [target.student_id],
          });
        }
      }
      if (dob !== null && target.date_of_birth !== null && dob !== target.date_of_birth) {
        doubts.push({
          reason: "dob_contradiction",
          field: "date_of_birth",
          candidateStudentIds: [target.student_id],
        });
      }
      for (const parentKey of ["father_name", "mother_name"] as const) {
        const formValue = fields[parentKey].value;
        const recordValue = target[parentKey];
        if (formValue !== null && recordValue !== null && !namesAgree(formValue, recordValue)) {
          doubts.push({
            reason: "value_conflict",
            field: parentKey,
            candidateStudentIds: [target.student_id],
          });
        }
      }

      // Authority on attach: the claims land in the student's existing
      // division — could the capturer write there?
      const authorized =
        isPrivileged(capturer.role) ||
        (capturer.role === "teacher" && capturer.divisions.includes(target.division));
      if (!authorized) {
        doubts.push({
          reason: "out_of_authority",
          field: null,
          candidateStudentIds: [target.student_id],
        });
      }

      // Key on "no BLOCKING doubts" (Phase B): an ungrounded non-key value on
      // the form no longer blocks a corroborated attach — it rides along as a
      // residual and is written as a field-level task at commit time.
      if (!doubts.some((d) => !isNonBlockingDoubt(d))) attachTarget = target;
    }
  }

  // --- new-student path: authority + division derivation --------------------
  let division: string | null = null;
  if (resolution.outcome === "no_match") {
    const role = capturer.role;
    if (!isPrivileged(role) && role !== "teacher") {
      // Only staff whose own authority covers student writes can be the
      // person a commit runs as — anything else is a person-shaped question.
      doubts.push({ reason: "out_of_authority", field: null, candidateStudentIds: [] });
    } else if (capturer.divisions.length === 1) {
      // Unambiguous for everyone: privileged roles could stamp any division,
      // but WHICH one is still a placement decision — only a single-division
      // capturer answers it without being asked (no auto-placement).
      division = capturer.divisions[0]!;
    } else {
      doubts.push({ reason: "division_ambiguous", field: null, candidateStudentIds: [] });
    }
  }

  // --- decide ---------------------------------------------------------------
  // Partition, don't tally: a BLOCKING doubt routes the whole form; an ungrounded
  // non-key value is a residual that rides along on the commit as a field-level
  // task (Phase B). Nothing is dropped either way (invariant 7b).
  const residual = doubts.filter(isNonBlockingDoubt);
  const hasBlocking = doubts.length > residual.length;
  if (hasBlocking) {
    // The clerk sees the whole form once — ALL doubts together, blocking and
    // residual, so a single review covers everything on the form.
    return { action: "exception", routeTarget: "clerk", doubts };
  }
  if (attachTarget) {
    return { action: "auto_attach", studentId: attachTarget.student_id, doubts: residual };
  }
  if (resolution.outcome === "no_match" && division !== null) {
    return { action: "auto_commit_new", division, doubts: residual };
  }

  // Unreachable by construction (every outcome either produced a decision or
  // a doubt above), but a policy module must fail CLOSED: route, never drop.
  return {
    action: "exception",
    routeTarget: "clerk",
    doubts: [{ reason: "stale_resolution", field: null, candidateStudentIds: candidateIds }],
  };
}
