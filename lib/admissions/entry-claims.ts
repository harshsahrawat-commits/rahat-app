/**
 * Entry-level claims on the public admission form, the pure part
 * (docs/admissions.md, step 14): the scheme as parents see it, what each claim
 * asks and how it is proved, the points a parent's answers would earn, and
 * the group of seats they may apply in. The form uses these to ask and to
 * show the points; the server checks the shape (./application.ts); the
 * database (submit_admission_application, migration 20261006220000) checks
 * every claim against the published scheme and has the last word.
 *
 * The owner's decisions (6 October 2026): the parent chooses a locality from
 * the school's list or types it, and the office places a typed one in a band
 * when it checks claims; proof is uploaded with the form and the originals
 * are checked later, a claim with no proof by then earning no points, and the
 * application never refused for a missing file; one group per child, among
 * those the child qualifies for by a claim, the general seats always open;
 * the management quota is not on the form.
 */

import type { Fill, StepCode } from "./entry-scheme-rules";

// ─── the scheme as admission_public_page gives it ───────────────────────────

/** Where today falls: before forms open, while they are open, or after the last day for forms. */
export type Stage = "before" | "open" | "after";

export type PublicOption = { id: string; label: string; choice: string | null; points: number };
export type PublicCriterion = {
  kind: string;
  label: string;
  answer: "yes" | "bands" | "choice";
  community: string | null;
  options: PublicOption[];
};
export type PublicLocality = { id: string; name: string; option_id: string };

/** A session's published scheme: its stage, its schedule, its criteria with their points, its localities. */
export type PublicEntryScheme = {
  stage: Stage;
  forms_open: string;
  forms_close: string;
  first_list: string;
  closing: string;
  steps: { step: StepCode; starts_on: string; ends_on: string | null }[];
  criteria: PublicCriterion[];
  localities: PublicLocality[];
};

/** The groups a parent can apply in; the management quota is not on the form. */
export const CLAIM_GROUPS = ["sibling", "alumni", "staff_child"] as const;
export type ClaimGroup = (typeof CLAIM_GROUPS)[number];
export type EntryGroup = "general" | ClaimGroup;
export const ENTRY_GROUPS: readonly EntryGroup[] = ["general", ...CLAIM_GROUPS];

/** An entry Class: its declared seats, the Directorate's quarter, the general seats and the groups. */
export type PublicEntryClass = {
  seats: number;
  lottery: number;
  general: { seats: number; fill: Fill };
  groups: { kind: ClaimGroup; seats: number; fill: Fill }[];
};

// ─── how each claim is asked and proved ─────────────────────────────────────

/** The proofs a parent uploads with the form, one kind per claim that needs a paper. */
export const PROOF_KINDS = ["address_proof", "alumni_proof", "birth_order_proof", "single_parent_proof", "community_proof"] as const;
export type ProofKind = (typeof PROOF_KINDS)[number];

/**
 * How each claim is proved: a paper uploaded with the form (its originals
 * checked later), the school's own records (a brother or sister at the
 * school, a parent on its staff), or the birth certificate (a girl child).
 */
export const PROOF: Record<string, ProofKind | "school_records" | "birth_certificate"> = {
  distance: "address_proof",
  sibling: "school_records",
  alumni: "alumni_proof",
  staff_child: "school_records",
  girl_child: "birth_certificate",
  birth_order: "birth_order_proof",
  single_parent: "single_parent_proof",
  own_community: "community_proof",
};

export type DetailKey = "name" | "section" | "parent" | "year" | "post";
export type Detail = { key: DetailKey; required: boolean; max: number };

/** What a claim asks besides yes, so the office can check it. */
export const DETAILS: Record<string, Detail[]> = {
  sibling: [
    { key: "name", required: true, max: 120 },
    { key: "section", required: true, max: 20 },
  ],
  alumni: [
    { key: "parent", required: true, max: 20 },
    { key: "year", required: true, max: 4 },
  ],
  staff_child: [
    { key: "parent", required: true, max: 20 },
    { key: "post", required: false, max: 80 },
  ],
};

/** A claim as the form holds it: ticked or not, the choice for a choice criterion, its details. */
export type ClaimDraft = { on: boolean; choice: string; details: Partial<Record<DetailKey, string>> };

/** The entry-level answers on the form's "Your points" step. */
export type EntryDraft = {
  /** A locality from the school's list, or "typed" when the parent types it. */
  localityId: string;
  localityTyped: string;
  claims: Record<string, ClaimDraft>;
  group: EntryGroup | "";
};

export function emptyEntryDraft(): EntryDraft {
  return { localityId: "", localityTyped: "", claims: {}, group: "" };
}

export const TYPED = "typed";

/** Read back from the phone's storage: only what has the right shape. */
export function restoreEntryDraft(stored: unknown): EntryDraft {
  const draft = emptyEntryDraft();
  if (!stored || typeof stored !== "object") return draft;
  const s = stored as Record<string, unknown>;
  if (typeof s.localityId === "string") draft.localityId = s.localityId;
  if (typeof s.localityTyped === "string") draft.localityTyped = s.localityTyped;
  if (typeof s.group === "string" && (ENTRY_GROUPS as readonly string[]).includes(s.group)) draft.group = s.group as EntryGroup;
  if (s.claims && typeof s.claims === "object") {
    for (const [kind, raw] of Object.entries(s.claims as Record<string, unknown>)) {
      if (!/^[a-z_]{2,40}$/.test(kind) || !raw || typeof raw !== "object") continue;
      const c = raw as Record<string, unknown>;
      const details: ClaimDraft["details"] = {};
      if (c.details && typeof c.details === "object") {
        for (const key of ["name", "section", "parent", "year", "post"] as const) {
          const v = (c.details as Record<string, unknown>)[key];
          if (typeof v === "string") details[key] = v;
        }
      }
      draft.claims[kind] = { on: c.on === true, choice: typeof c.choice === "string" ? c.choice : "", details };
    }
  }
  return draft;
}

// ─── what the scheme asks ───────────────────────────────────────────────────

export const criterionOf = (scheme: PublicEntryScheme, kind: string) => scheme.criteria.find((c) => c.kind === kind) ?? null;

/** Whether the scheme gives points for distance, so the parent chooses a locality. */
export const asksLocality = (scheme: PublicEntryScheme) => scheme.criteria.some((c) => c.answer === "bands");

/**
 * The claims the parent answers, in the scheme's order: every criterion but
 * distance (asked as the locality) and girl child (from the child's gender),
 * then each group the Class keeps seats for that no criterion gives points,
 * so the child can still apply in it.
 */
export function claimsAsked(scheme: PublicEntryScheme, klass: PublicEntryClass): { kind: string; criterion: PublicCriterion | null }[] {
  const asked: { kind: string; criterion: PublicCriterion | null }[] = scheme.criteria
    .filter((c) => c.answer !== "bands" && c.kind !== "girl_child")
    .map((c) => ({ kind: c.kind, criterion: c }));
  for (const g of klass.groups) if (!criterionOf(scheme, g.kind)) asked.push({ kind: g.kind, criterion: null });
  return asked;
}

/** Whether the parent has made the claim: ticked, or a choice made for a choice criterion. */
export function isClaimed(draft: EntryDraft, kind: string, criterion: PublicCriterion | null): boolean {
  const c = draft.claims[kind];
  if (!c) return false;
  return criterion?.answer === "choice" ? criterion.options.some((o) => o.choice === c.choice) : c.on;
}

/** The groups the child may apply in: the general seats, and each group whose claim the parent made. */
export function groupChoices(scheme: PublicEntryScheme, klass: PublicEntryClass, draft: EntryDraft): EntryGroup[] {
  return ["general", ...klass.groups.filter((g) => isClaimed(draft, g.kind, criterionOf(scheme, g.kind))).map((g) => g.kind)];
}

/** The group the form will send: the parent's choice while it is still open to them, else the general seats. */
export function chosenGroup(scheme: PublicEntryScheme, klass: PublicEntryClass, draft: EntryDraft): EntryGroup {
  const open = groupChoices(scheme, klass, draft);
  return draft.group && open.includes(draft.group) ? draft.group : "general";
}

// ─── the points ─────────────────────────────────────────────────────────────

/** The most a criterion can give. */
export const criterionMax = (c: PublicCriterion) => Math.max(0, ...c.options.map((o) => o.points));

/** The most points a child can get under the scheme. */
export const schemeMax = (scheme: PublicEntryScheme) => scheme.criteria.reduce((sum, c) => sum + criterionMax(c), 0);

export type PointsLine = { kind: string; label: string; points: number; placedLater?: boolean };

/**
 * The points the parent's answers would earn if the school confirms every
 * claim: a line per claim with points, and the total. A typed locality earns
 * nothing until the office places it in a band (placedLater).
 */
export function claimedPoints(scheme: PublicEntryScheme, draft: EntryDraft, gender: string): { lines: PointsLine[]; total: number } {
  const lines: PointsLine[] = [];
  for (const c of scheme.criteria) {
    if (c.answer === "bands") {
      const locality = scheme.localities.find((l) => l.id === draft.localityId);
      const option = locality ? c.options.find((o) => o.id === locality.option_id) : null;
      if (option) lines.push({ kind: c.kind, label: option.label, points: option.points });
      else if (draft.localityId === TYPED && draft.localityTyped.trim()) lines.push({ kind: c.kind, label: draft.localityTyped.trim(), points: 0, placedLater: true });
    } else if (c.kind === "girl_child") {
      if (gender === "girl") lines.push({ kind: c.kind, label: c.options[0]?.label ?? "", points: c.options[0]?.points ?? 0 });
    } else if (c.answer === "choice") {
      const option = c.options.find((o) => o.choice === draft.claims[c.kind]?.choice);
      if (option) lines.push({ kind: c.kind, label: option.label, points: option.points });
    } else if (draft.claims[c.kind]?.on) {
      lines.push({ kind: c.kind, label: c.options[0]?.label ?? "", points: c.options[0]?.points ?? 0 });
    }
  }
  return { lines, total: lines.reduce((sum, l) => sum + l.points, 0) };
}

/** The paper each claim made needs, for the Documents step. */
export function proofsFor(scheme: PublicEntryScheme, klass: PublicEntryClass, draft: EntryDraft): ProofKind[] {
  const kinds = new Set<ProofKind>();
  const made = (kind: string) => {
    const proof = PROOF[kind];
    if (proof && proof !== "school_records" && proof !== "birth_certificate") kinds.add(proof);
  };
  if (asksLocality(scheme) && (draft.localityId === TYPED ? draft.localityTyped.trim() : scheme.localities.some((l) => l.id === draft.localityId))) made("distance");
  for (const { kind, criterion } of claimsAsked(scheme, klass)) if (isClaimed(draft, kind, criterion)) made(kind);
  return PROOF_KINDS.filter((k) => kinds.has(k));
}

/** The papers the claims sent may come with: what the server lets the phone upload. */
export function proofsOfClaims(entry: SentEntry | null): ProofKind[] {
  if (!entry) return [];
  const kinds = new Set(entry.claims.map((c) => PROOF[c.kind]));
  return PROOF_KINDS.filter((k) => kinds.has(k));
}

// ─── what is sent ───────────────────────────────────────────────────────────

export type SentClaim = {
  kind: string;
  choice?: string;
  locality_id?: string;
  locality_typed?: string;
  details?: Partial<Record<DetailKey, string>>;
};
export type SentEntry = { group: EntryGroup; claims: SentClaim[] };

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/** The entry part as it is sent: the locality, each claim made with its details, and the group. */
export function toEntry(scheme: PublicEntryScheme, klass: PublicEntryClass, draft: EntryDraft): SentEntry {
  const claims: SentClaim[] = [];
  if (asksLocality(scheme)) {
    if (draft.localityId === TYPED) {
      if (tidy(draft.localityTyped)) claims.push({ kind: "distance", locality_typed: tidy(draft.localityTyped) });
    } else if (scheme.localities.some((l) => l.id === draft.localityId)) claims.push({ kind: "distance", locality_id: draft.localityId });
  }
  for (const { kind, criterion } of claimsAsked(scheme, klass)) {
    if (!isClaimed(draft, kind, criterion)) continue;
    const c = draft.claims[kind]!;
    const details = Object.fromEntries(
      (DETAILS[kind] ?? []).map((d) => [d.key, tidy(c.details[d.key] ?? "")] as const).filter(([, v]) => v !== ""),
    ) as SentClaim["details"];
    claims.push({
      kind,
      ...(criterion?.answer === "choice" ? { choice: c.choice } : {}),
      ...(details && Object.keys(details).length > 0 ? { details } : {}),
    });
  }
  return { group: chosenGroup(scheme, klass, draft), claims };
}

/** The locality the application records: the one chosen from the list, or as typed. */
export function entryLocality(scheme: PublicEntryScheme, draft: EntryDraft): string | null {
  if (draft.localityId === TYPED) return tidy(draft.localityTyped) || null;
  return scheme.localities.find((l) => l.id === draft.localityId)?.name ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the server accepts as the entry part, from the open internet: its shape only; the database checks it against the scheme. */
export function checkEntry(input: unknown): input is SentEntry {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const e = input as Record<string, unknown>;
  if (typeof e.group !== "string" || !(ENTRY_GROUPS as readonly string[]).includes(e.group)) return false;
  if (!Array.isArray(e.claims) || e.claims.length > 12) return false;
  const kinds = new Set<string>();
  for (const raw of e.claims) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const c = raw as Record<string, unknown>;
    if (typeof c.kind !== "string" || !/^[a-z_]{2,40}$/.test(c.kind) || kinds.has(c.kind)) return false;
    kinds.add(c.kind);
    if (c.choice !== undefined && (typeof c.choice !== "string" || !/^[a-z_]{1,40}$/.test(c.choice))) return false;
    if (c.locality_id !== undefined && (typeof c.locality_id !== "string" || !UUID.test(c.locality_id))) return false;
    if (c.locality_typed !== undefined && (typeof c.locality_typed !== "string" || c.locality_typed !== tidy(c.locality_typed) || !c.locality_typed || c.locality_typed.length > 100)) return false;
    if (c.details !== undefined) {
      if (!c.details || typeof c.details !== "object" || Array.isArray(c.details)) return false;
      const entries = Object.entries(c.details as Record<string, unknown>);
      if (entries.length > 6) return false;
      for (const [key, v] of entries) {
        if (!/^[a-z_]{1,30}$/.test(key) || typeof v !== "string" || v !== tidy(v) || !v || v.length > 120) return false;
      }
    }
  }
  return true;
}
