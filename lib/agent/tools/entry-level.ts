/**
 * The office's entry-level admissions (the Rahat bar, pull request 12, its
 * third part; docs/admissions.md, steps 15 to 18 and 21a): Nursery, KG and
 * Class I under Delhi's points scheme. Three reads (where the session's
 * scheme stands Class by Class, the claims on the applications, and the
 * families' questions waiting for an answer) and five cards: running Rahat's
 * own checks on the claims, accepting or refusing one claim, building an
 * entry Class's next list as a draft, ending a seat offered on a list, and
 * answering a family's question.
 *
 * "How many claims are left to check for Nursery?" reads; "Refuse Aarav's
 * sibling claim, no proof" proposes a card, "Refuse a claim on Aarav
 * Sharma's application", which changes nothing until the person presses
 * Approve (lib/agent/changes/entry-level.ts and ./entry-level-run.ts there).
 * Publishing a list, which shows it to every family and emails them all,
 * and the draw of lots, a witnessed event, stay on their pages (the owner,
 * 4 November 2026).
 *
 * Who may do what is the pages' own rule, asked first: the school's admin
 * and whoever holds "admit children" read; only whoever holds "admit
 * children" decides (the owner, 5 October 2026), the admin among them since
 * #1025.
 * Every read and every change still runs under the person's own sign-in.
 *
 * The session is the one the pages open on unless the person names another:
 * the session after this one, since entry-level admissions run in the year
 * before; this session when there is no later one.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { claimsCopy } from "@/app/[school]/admissions/entry-level/claims/copy";
import { entryLevelCopy } from "@/app/[school]/admissions/entry-level/copy";
import { receivedAt } from "@/lib/admissions/applications";
import { PAGE_SIZE, type ClaimStatus, type Finding, type Reason } from "@/lib/admissions/entry-claim-checks";
import { PROOF } from "@/lib/admissions/entry-claims";
import { readListPage, type OpenOffer } from "@/lib/admissions/entry-list-read";
import type { Round } from "@/lib/admissions/entry-lists";
import { deadlinePassed, readOffer } from "@/lib/admissions/entry-offers";
import { readCriterionKinds, readEntryScheme } from "@/lib/admissions/entry-scheme";
import type { StepCode } from "@/lib/admissions/entry-scheme-rules";
import { formatDate } from "@/lib/dates";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { CARD_WAITING } from "../cards";
import {
  ANSWER_TOOL,
  answerTitle,
  BUILD_LIST_TOOL,
  buildListTitle,
  CHECK_CLAIMS_TOOL,
  ClaimChecks,
  checkClaimsTitle,
  ClaimDecision,
  claimTitle,
  DECIDE_CLAIM_TOOL,
  END_OFFER_TOOL,
  endOfferTitle,
  ListBuild,
  OFFER_ENDS,
  OfferEnding,
  QuestionAnswer,
  REASON_WORDS,
  ROUND_WORDS,
} from "../changes/entry-level";
import type { StaffToolContext } from "./context";
import { applicationsNamed, classNamed, decidesAdmissions, OFFICE_REFUSALS, readsAdmissions, type OfficeClass } from "./office";
import type { AnyRahatTool, RahatTool } from "./shape";

export type EntrySession = { id: string; name: string };

export type EntryScheme = {
  id: string;
  status: "draft" | "published";
  steps: { step: StepCode; startsOn: string; endsOn: string | null }[];
  /** The entry Classes the scheme declares seats for. */
  classes: (OfficeClass & { seats: number })[];
};

/** An entry Class's lists, as its Lists page reads them. */
export type ClassLists = {
  rounds: { round: Round; on: string; status: "draft" | "published" | null }[];
  /** The list to build next; null once every one is published. */
  next: Round | null;
  openOffers: OpenOffer[];
  /** Applications for the Class that are not declined or withdrawn, and their claims still to check. */
  applications: number;
  unchecked: number;
};

/** An entry-level application, as the bar finds one by name or reference. */
export type EntryApplication = {
  id: string;
  reference: string;
  child: string;
  status: string;
  classId: string;
  className: string;
  schemeId: string;
};

export type EntryClaim = {
  id: string;
  kind: string;
  /** Rahat's label for the criterion. */
  label: string;
  status: ClaimStatus;
  reason: Reason | null;
  note: string | null;
  option: string | null;
  points: number | null;
  locality: string | null;
  typed: string | null;
  placedOptionId: string | null;
  placed: string | null;
  placedPoints: number | null;
  details: Record<string, string>;
  finding: Finding | null;
  found: string | null;
  byRahat: boolean;
  applicationId: string;
  reference: string;
  child: string;
};

export type EntryBand = { id: string; label: string; points: number };

export type EntryQuestion = { id: string; applicationId: string; reference: string; child: string; className: string; round: string; question: string; askedAt: string };

/** An entry-level application's offer on its lists (readOffer). */
export type EntryOffer = { round: Round; open: boolean; deadline: string | null; ended: boolean };

export type EntryReads = {
  /** The sessions the entry-level pages offer, and the one they open on. */
  sessions(ctx: StaffToolContext): Promise<{ offered: EntrySession[]; opensOn: EntrySession | null }>;
  /** A session's scheme, or null before anything is saved. */
  scheme(ctx: StaffToolContext, sessionId: string): Promise<EntryScheme | null>;
  lists(ctx: StaffToolContext, scheme: EntryScheme, classLevelId: string): Promise<ClassLists>;
  /** The scheme's claims still to check, for every Class (the Claims page's count). */
  unchecked(ctx: StaffToolContext, schemeId: string): Promise<number>;
  /** The school's entry-level applications. */
  applications(ctx: StaffToolContext): Promise<EntryApplication[]>;
  /** One Class's claims with a status, oldest first (one page), or one application's claims, with how many there are. */
  claims(ctx: StaffToolContext, schemeId: string, where: { classLevelId: string; status: ClaimStatus } | { applicationId: string }): Promise<{ claims: EntryClaim[]; total: number }>;
  /** The scheme's distance bands, for a locality a family typed. */
  bands(ctx: StaffToolContext, schemeId: string): Promise<EntryBand[]>;
  /** The families' questions not answered yet, oldest first. */
  questions(ctx: StaffToolContext): Promise<EntryQuestion[]>;
  offer(ctx: StaffToolContext, app: EntryApplication): Promise<EntryOffer | null>;
  /** The names of the twins (or triplets) the office confirmed with this child. */
  twins(ctx: StaffToolContext, app: EntryApplication): Promise<string[]>;
};

const childName = (a: { first_name: string; last_name: string | null }) => [a.first_name, a.last_name].filter(Boolean).join(" ");

export const REAL_ENTRY_READS: EntryReads = {
  async sessions(ctx) {
    const [schoolRow, sessionRows] = await Promise.all([
      ctx.db.from("schools").select("current_session_id").eq("id", ctx.schoolId).maybeSingle(),
      ctx.db.from("academic_sessions").select("id, name, starts_on").eq("school_id", ctx.schoolId).is("archived_at", null).order("starts_on"),
    ]);
    // As the entry-level pages choose: the next session, else this one.
    const currentId = readData(schoolRow)?.current_session_id ?? null;
    const all = readData(sessionRows) ?? [];
    const current = all.find((s) => s.id === currentId) ?? null;
    const offered = all.filter((s) => !current || s.starts_on >= current.starts_on);
    const next = current ? offered.find((s) => s.starts_on > current.starts_on) : undefined;
    const opensOn = next ?? current ?? offered[0] ?? null;
    return { offered: offered.map((s) => ({ id: s.id, name: s.name })), opensOn: opensOn ? { id: opensOn.id, name: opensOn.name } : null };
  },
  async scheme(ctx, sessionId) {
    const [scheme, classRows] = await Promise.all([
      readEntryScheme(ctx.db, ctx.schoolId, sessionId),
      ctx.db.from("class_levels").select("id, name, short_name, standard_level").eq("school_id", ctx.schoolId).order("sort_order"),
    ]);
    if (!scheme) return null;
    const classes = readData(classRows) ?? [];
    return {
      id: scheme.id,
      status: scheme.status,
      steps: scheme.steps,
      classes: scheme.classes.flatMap((c) => {
        const k = classes.find((x) => x.id === c.classLevelId);
        return k ? [{ id: k.id, name: k.name, shortName: k.short_name, standardLevel: k.standard_level, seats: c.seats }] : [];
      }),
    };
  },
  async lists(ctx, scheme, classLevelId) {
    const page = await readListPage(ctx.db, scheme.id, classLevelId, { steps: scheme.steps, today: ctx.today });
    return {
      rounds: page.rounds.map((r) => ({ round: r.round, on: r.on, status: r.list?.status ?? null })),
      next: page.next,
      openOffers: page.openOffers,
      applications: page.applications,
      unchecked: page.unchecked,
    };
  },
  async unchecked(ctx, schemeId) {
    return readCount(await ctx.db.from("admission_application_claims").select("id", { count: "exact", head: true }).eq("scheme_id", schemeId).eq("status", "unchecked"));
  },
  async applications(ctx) {
    const [appRows, classRows] = await Promise.all([
      ctx.db
        .from("admission_applications")
        .select("id, reference, first_name, last_name, status, class_level_id, entry_scheme_id")
        .eq("school_id", ctx.schoolId)
        .not("entry_scheme_id", "is", null)
        .order("submitted_at", { ascending: false }),
      ctx.db.from("class_levels").select("id, name").eq("school_id", ctx.schoolId),
    ]);
    const names = new Map((readData(classRows) ?? []).map((c) => [c.id, c.name]));
    return (readData(appRows) ?? []).map((a) => ({
      id: a.id,
      reference: a.reference,
      child: childName(a),
      status: a.status,
      classId: a.class_level_id,
      className: names.get(a.class_level_id) ?? "",
      schemeId: a.entry_scheme_id!,
    }));
  },
  async claims(ctx, schemeId, where) {
    let query = ctx.db
      .from("admission_application_claims")
      .select(
        "id, kind, option_id, locality_id, locality_typed, details, status, reason, note, placed_option_id, by_rahat, finding, found, application_id, admission_applications!inner(reference, first_name, last_name, class_level_id)",
        { count: "exact" },
      )
      .eq("scheme_id", schemeId);
    query = "applicationId" in where ? query.eq("application_id", where.applicationId) : query.eq("status", where.status).eq("admission_applications.class_level_id", where.classLevelId);
    const [rowsResult, options, localities, kinds] = await Promise.all([
      query.order("created_at").order("kind").range(0, PAGE_SIZE - 1),
      ctx.db.from("entry_criterion_options").select("id, label, points").eq("scheme_id", schemeId),
      ctx.db.from("entry_localities").select("id, name").eq("scheme_id", schemeId),
      readCriterionKinds(ctx.db),
    ]);
    const rows = readData(rowsResult) ?? [];
    const optionRows = readData(options) ?? [];
    const localityRows = readData(localities) ?? [];
    const optionOf = (id: string | null) => optionRows.find((o) => o.id === id) ?? null;
    const claims = rows.map((r): EntryClaim => {
      const app = r.admission_applications;
      const details = r.details && typeof r.details === "object" && !Array.isArray(r.details) ? (r.details as Record<string, unknown>) : {};
      return {
        id: r.id,
        kind: r.kind,
        label: kinds.find((k) => k.code === r.kind)?.label ?? r.kind,
        status: r.status as ClaimStatus,
        reason: (r.reason as Reason | null) ?? null,
        note: r.note,
        option: optionOf(r.option_id)?.label ?? null,
        points: optionOf(r.option_id)?.points ?? null,
        locality: localityRows.find((l) => l.id === r.locality_id)?.name ?? null,
        typed: r.locality_typed,
        placedOptionId: r.placed_option_id,
        placed: optionOf(r.placed_option_id)?.label ?? null,
        placedPoints: optionOf(r.placed_option_id)?.points ?? null,
        details: Object.fromEntries(Object.entries(details).filter((e): e is [string, string] => typeof e[1] === "string")),
        finding: (r.finding as Finding | null) ?? null,
        found: r.found,
        byRahat: r.by_rahat,
        applicationId: r.application_id,
        reference: app.reference,
        child: childName(app),
      };
    });
    return { claims, total: rowsResult.count ?? claims.length };
  },
  async bands(ctx, schemeId) {
    const rows =
      readData(
        await ctx.db
          .from("entry_criterion_options")
          .select("id, label, points, sort_order, entry_criteria!inner(kind)")
          .eq("scheme_id", schemeId)
          .eq("entry_criteria.kind", "distance")
          .order("sort_order"),
      ) ?? [];
    return rows.map((b) => ({ id: b.id, label: b.label, points: b.points }));
  },
  async questions(ctx) {
    const rows =
      readData(
        await ctx.db
          .from("admission_questions")
          .select("id, application_id, round, question, asked_at")
          .eq("school_id", ctx.schoolId)
          .is("answered_at", null)
          .order("asked_at", { ascending: true }),
      ) ?? [];
    const appIds = [...new Set(rows.map((q) => q.application_id))];
    const apps = appIds.length
      ? (readData(await ctx.db.from("admission_applications").select("id, reference, first_name, last_name, class_levels!inner(name)").in("id", appIds)) ?? [])
      : [];
    return rows.flatMap((q) => {
      const a = apps.find((x) => x.id === q.application_id);
      if (!a) return [];
      const className = (a.class_levels as unknown as { name: string }).name;
      return [{ id: q.id, applicationId: q.application_id, reference: a.reference, child: childName(a), className, round: q.round, question: q.question, askedAt: q.asked_at }];
    });
  },
  async offer(ctx, app) {
    const view = await readOffer(ctx.db, { id: app.id, status: app.status, entry_scheme_id: app.schemeId, class_level_id: app.classId }, ctx.today);
    return view ? { round: view.round, open: view.open, deadline: view.deadline, ended: view.ended !== null } : null;
  },
  async twins(ctx, app) {
    const mine = readData(await ctx.db.from("entry_twins").select("twin_set").eq("application_id", app.id).maybeSingle());
    if (!mine) return [];
    const set = readData(await ctx.db.from("entry_twins").select("application_id").eq("twin_set", mine.twin_set)) ?? [];
    const others = set.map((t) => t.application_id).filter((id) => id !== app.id);
    if (others.length === 0) return [];
    return (readData(await ctx.db.from("admission_applications").select("first_name, last_name").in("id", others)) ?? []).map(childName);
  },
};

const CLAIMS = claimsCopy(DEFAULT_TERMS);
const STEP_WORDS = entryLevelCopy(DEFAULT_TERMS).schedule.steps;
const STATUS_WORDS: Record<ClaimStatus, string> = { unchecked: "to check", accepted: "accepted", refused: "refused" };
const SHOWN_AS = { to_check: "unchecked", accepted: "accepted", refused: "refused" } as const satisfies Record<string, ClaimStatus>;

const fold = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
const squash = (s: string) => fold(s).join("");

/** The claims the person meant: every word they gave starts a word of the criterion's label or its code ("sibling", "distance"). */
export function claimsNamed(claims: readonly EntryClaim[], asked: string): EntryClaim[] {
  const words = fold(asked);
  if (words.length === 0) return [];
  return claims.filter((c) => {
    const name = [...fold(c.label), ...fold(c.kind.replace(/_/g, " "))];
    return words.every((w) => name.some((n) => n.startsWith(w)));
  });
}

/** The band the person named, by its label whatever the spacing or case, or its first words. */
export function bandNamed(bands: readonly EntryBand[], asked: string): EntryBand | null {
  const key = squash(asked);
  const exact = bands.filter((b) => squash(b.label) === key);
  if (exact.length === 1) return exact[0]!;
  const starts = bands.filter((b) => squash(b.label).startsWith(key));
  return starts.length === 1 ? starts[0]! : null;
}

/** What the family claimed, in words: the option, the locality (or the one they typed) and any details. */
export function claimedWords(c: Pick<EntryClaim, "option" | "locality" | "typed" | "details">): string {
  const details = Object.entries(c.details)
    .map(([k, v]) => `${(CLAIMS.card.details as Record<string, string>)[k] ?? k}: ${v}`)
    .join(", ");
  return [c.locality ?? c.typed, c.option, details].filter(Boolean).join("; ");
}

/** Rahat's own check of a claim, as the Claims page words it. */
function findingWords(c: Pick<EntryClaim, "finding" | "found">): string | null {
  const f = CLAIMS.card.findings;
  switch (c.finding) {
    case "girl":
      return f.girl;
    case "sibling_found":
      return f.sibling_found(c.found ?? "");
    case "sibling_other_family":
      return f.sibling_other_family(c.found ?? "");
    case "sibling_not_found":
      return f.sibling_not_found;
    case "staff_found":
      return f.staff_found(c.found ?? "");
    case "staff_not_found":
      return f.staff_not_found;
    case "no_proof":
      return f.no_proof;
    default:
      return null;
  }
}

const pointsOf = (c: Pick<EntryClaim, "placedPoints" | "points">) => c.placedPoints ?? c.points ?? 0;

/** One claim as the model reads it. */
function claimLine(c: EntryClaim) {
  const rahat = findingWords(c);
  return {
    child: `${c.child} (${c.reference})`,
    claim: c.label,
    ...(claimedWords(c) ? { claimed: claimedWords(c) } : {}),
    ...(c.typed ? { typedByTheFamily: "this locality is not in the school's list: it is accepted only in a distance band" } : {}),
    points: c.placed ? `${c.placedPoints ?? 0}, placed in ${c.placed}` : (c.points ?? 0),
    status: STATUS_WORDS[c.status],
    ...(c.reason ? { why: REASON_WORDS[c.reason] } : {}),
    ...(c.note ? { note: c.note } : {}),
    ...(rahat ? { rahatsRecords: rahat } : {}),
    ...(c.byRahat ? { settledByRahatsChecks: true } : {}),
  };
}

const day = (iso: string) => formatDate(iso);

export function entryLevelTools(ctx: StaffToolContext, reads: EntryReads = REAL_ENTRY_READS): AnyRahatTool[] {
  /** The session the person named, else the one the pages open on, with its scheme; or what to hand back instead. */
  async function schemeFor(asked: string | null): Promise<{ session: EntrySession; scheme: EntryScheme } | { output: unknown; line: string }> {
    const { offered, opensOn } = await reads.sessions(ctx);
    const session = asked ? (offered.find((s) => squash(s.name) === squash(asked)) ?? null) : opensOn;
    if (!session) {
      if (asked) return { output: { notFound: `No session called "${asked}".`, sessions: offered.map((s) => s.name) }, line: "No such session" };
      return { output: { none: "The school has no sessions yet. The admin adds them in School set-up." }, line: "No sessions" };
    }
    const scheme = await reads.scheme(ctx, session.id);
    if (!scheme) return { output: { none: `${session.name} has no entry-level scheme yet. It is set on the Entry-level admissions page.` }, line: "No scheme" };
    return { session, scheme };
  }

  /** As schemeFor, for a scheme that is published: claims, lists and offers exist only then. */
  async function publishedScheme(asked: string | null) {
    const found = await schemeFor(asked);
    if (!("scheme" in found)) return found;
    if (found.scheme.status !== "published") {
      return { output: { notPublished: `${found.session.name}'s entry-level scheme is not published yet, so there are no claims or lists. It is published on the Entry-level admissions page.` }, line: "Scheme not published" };
    }
    return found;
  }

  /** The entry Class the person named, or the only one. */
  function entryClass(scheme: EntryScheme, asked: string | null): { klass: EntryScheme["classes"][number] } | { output: unknown; line: string } {
    if (!asked) {
      if (scheme.classes.length === 1) return { klass: scheme.classes[0]! };
      return { output: { which: "Ask the person which entry Class.", classes: scheme.classes.map((c) => c.name) }, line: "Which Class?" };
    }
    const klass = classNamed(scheme.classes, asked);
    if (!klass) return { output: { notFound: `"${asked}" is not one of the scheme's entry Classes.`, classes: scheme.classes.map((c) => c.name) }, line: "No such entry Class" };
    return { klass };
  }

  /** The one entry-level application the person named, or what to hand back instead. */
  async function oneApplication(asked: string): Promise<{ app: EntryApplication } | { output: unknown; line: string }> {
    const found = applicationsNamed(await reads.applications(ctx), asked);
    if (found.length === 1) return { app: found[0]! };
    if (found.length === 0) return { output: { notFound: `No entry-level application matches "${asked}". Ask for the child's name as the family wrote it, or the reference.` }, line: "No such application" };
    return { output: { several: `More than one entry-level application matches "${asked}". Ask the person which.`, applications: found.map((a) => `${a.child}, ${a.className} (${a.reference})`) }, line: "Several applications match" };
  }

  const refuseReads = () => (readsAdmissions(ctx) ? null : { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" });
  const refuseDecisions = () => refuseReads() ?? (decidesAdmissions(ctx) ? null : { output: OFFICE_REFUSALS.adminOnlySees, line: "The admin only sees" });

  const SESSION = z.string().trim().min(1).max(40).nullable().describe('The session as the school names it ("2027-28"), or null for the one entry-level admissions run for now');
  const APPLICATION = z.string().trim().min(1).max(80).describe("The child's name as the family wrote it, part of it, or the reference");

  const entryLevel: RahatTool<{ session: string | null }> = {
    name: "entry_level",
    does: "read",
    description:
      "Where entry-level admissions stand (Nursery, KG and Class I, under Delhi's points scheme): the session's scheme and its dated schedule, and for each entry Class its seats, its applications, the claims still to check, each list (first, second, later) with its day and whether it is built as a draft or published, the list to build next, and the seats offered on published lists still open with the family's last day. Also how many families' questions wait for an answer. Only for the school's admin and the staff who admit children.",
    input: z.object({ session: SESSION }),
    async run({ session: asked }) {
      const refused = refuseReads();
      if (refused) return refused;
      const found = await schemeFor(asked);
      if (!("scheme" in found)) return found;
      const { session, scheme } = found;
      const schedule = [...scheme.steps]
        .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
        .map((s) => `${STEP_WORDS[s.step]}: ${day(s.startsOn)}${s.endsOn && s.endsOn !== s.startsOn ? ` to ${day(s.endsOn)}` : ""}`);
      if (scheme.status !== "published") {
        return { output: { session: session.name, scheme: "a draft, not published: claims and lists start once it is", schedule }, line: "Scheme not published" };
      }
      const [classes, questions] = await Promise.all([
        Promise.all(
          scheme.classes.map(async (c) => {
            const l = await reads.lists(ctx, scheme, c.id);
            return {
              class: c.name,
              seats: c.seats,
              applications: l.applications,
              claimsToCheck: l.unchecked,
              lists: l.rounds.map((r) => `${ROUND_WORDS[r.round]}, ${day(r.on)}: ${r.status === "published" ? "published" : r.status === "draft" ? "built as a draft" : "not built"}`),
              buildNext: l.next ? ROUND_WORDS[l.next] : "every list is published",
              ...(l.openOffers.length > 0
                ? {
                    seatsOfferedStillOpen: l.openOffers.map(
                      (o) => `${o.childName} (${o.reference}), ${ROUND_WORDS[o.round]}${o.deadline ? `, last day ${day(o.deadline)}${o.lapsable ? ", passed: it can be marked lapsed" : ""}` : ""}`,
                    ),
                  }
                : {}),
            };
          }),
        ),
        reads.questions(ctx),
      ]);
      return {
        output: { session: session.name, schedule, classes, questionsToAnswer: questions.length },
        line: `${session.name}: ${classes.length} entry ${classes.length === 1 ? "Class" : "Classes"}`,
      };
    },
  };

  const entryClaims: RahatTool<{ session: string | null; className: string | null; application: string | null; status: "to_check" | "accepted" | "refused" | null }> = {
    name: "entry_claims",
    does: "read",
    description: [
      "The claims families made on entry-level applications (a brother or sister at the school, distance from home, a girl child, a parent on the staff, and the rest of the scheme's criteria), as the Claims page shows them: each one's child, criterion, what the family claimed, its points, whether it is still to check, accepted or refused (and why), any note, and what Rahat's own records found.",
      `With application, that child's claims; otherwise one entry Class's claims at one status (to_check by default), the oldest ${PAGE_SIZE}, with how many there are. Only for the school's admin and the staff who admit children.`,
    ].join(" "),
    input: z.object({
      session: SESSION,
      className: z.string().trim().min(1).max(40).nullable().describe('The entry Class ("Nursery"), or null when the scheme has only one or an application is named'),
      application: APPLICATION.nullable(),
      status: z.enum(["to_check", "accepted", "refused"]).nullable(),
    }),
    async run({ session: asked, className, application: appAsked, status }) {
      const refused = refuseReads();
      if (refused) return refused;
      const found = await publishedScheme(asked);
      if (!("scheme" in found)) return found;
      const { scheme } = found;
      if (appAsked) {
        const one = await oneApplication(appAsked);
        if (!("app" in one)) return one;
        const { claims } = await reads.claims(ctx, one.app.schemeId, { applicationId: one.app.id });
        if (claims.length === 0) return { output: { none: `${one.app.child}'s application has no claims: the child applied with the general seats.` }, line: "No claims" };
        return { output: { application: `${one.app.child}, ${one.app.className} (${one.app.reference})`, claims: claims.map(claimLine) }, line: `${claims.length === 1 ? "1 claim" : `${claims.length} claims`} for ${one.app.reference}` };
      }
      const which = entryClass(scheme, className);
      if (!("klass" in which)) return which;
      const shown = SHOWN_AS[status ?? "to_check"];
      const { claims, total } = await reads.claims(ctx, scheme.id, { classLevelId: which.klass.id, status: shown });
      if (total === 0) return { output: { none: status === "accepted" ? CLAIMS.empty.accepted : status === "refused" ? CLAIMS.empty.refused : `Nothing left to check in ${which.klass.name}.` }, line: "No claims" };
      return {
        output: { class: which.klass.name, status: STATUS_WORDS[shown], total, claims: claims.map(claimLine), ...(total > claims.length ? { notListed: total - claims.length } : {}) },
        line: `${total} ${STATUS_WORDS[shown]} in ${which.klass.name}`,
      };
    },
  };

  const admissionQuestions: RahatTool<Record<string, never>> = {
    name: "admission_questions",
    does: "read",
    description:
      "The families' questions about their entry-level points still to answer, oldest first, as the Questions page shows them: the child, the Class, the reference, which list it is about, when it was asked, and the question. Only for the school's admin and the staff who admit children.",
    input: z.object({}),
    async run() {
      const refused = refuseReads();
      if (refused) return refused;
      const open = await reads.questions(ctx);
      if (open.length === 0) return { output: { none: "No questions are waiting for an answer." }, line: "No questions" };
      return {
        output: {
          toAnswer: open.map((q) => ({ child: `${q.child}, ${q.className} (${q.reference})`, about: q.round === "second" ? "the second list" : "the first list", asked: receivedAt(q.askedAt), question: q.question })),
        },
        line: `${open.length} ${open.length === 1 ? "question" : "questions"} to answer`,
      };
    },
  };

  const checkClaims: RahatTool<{ session: string | null }> = {
    name: CHECK_CLAIMS_TOOL,
    does: "draft",
    description:
      "Proposes, as a card, running Rahat's own checks on the scheme's claims still to check, as the Claims page's button does: it settles the ones the school's own records answer (a girl child, a brother or sister at the school, a parent on the staff, a claim whose proof never arrived) and leaves the rest for the office. It never changes a decision already made. It changes nothing until the person presses Approve.",
    input: z.object({ session: SESSION }),
    async run({ session: asked }) {
      const refused = refuseDecisions();
      if (refused) return refused;
      const found = await publishedScheme(asked);
      if (!("scheme" in found)) return found;
      const { session, scheme } = found;
      const unchecked = await reads.unchecked(ctx, scheme.id);
      if (unchecked === 0) return { output: { notProposed: `Every claim for ${session.name} is already checked.` }, line: "Nothing to check" };
      const checked = ClaimChecks.safeParse({ schemeId: scheme.id, session: session.name, unchecked });
      if (!checked.success) return { output: { notProposed: "The checks could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, session: session.name, toCheck: unchecked },
        line: `Card waiting: Rahat's checks on ${unchecked} claims`,
        card: { tool: CHECK_CLAIMS_TOOL, title: checkClaimsTitle(session.name), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  type DecideAsk = { application: string; claim: string; decision: "accept" | "refuse" | "put_back"; reason: Reason | null; band: string | null; note: string | null };

  const decideClaim: RahatTool<DecideAsk> = {
    name: DECIDE_CLAIM_TOOL,
    does: "draft",
    description: [
      "Proposes, as a card, the office's decision on one claim of an entry-level application, as the Claims page takes it: accept it, refuse it with a reason, or put it back to unchecked. A locality the family typed (not in the school's list) is accepted only in one of the scheme's distance bands: give band, or refuse it as outside_bands. note is a note kept with the claim, for a parent's question later; only what the person said, else null.",
      "claim is the criterion in the person's words (\"sibling\", \"distance\", \"girl child\"). Read entry_claims first when unsure. It changes nothing until the person presses Approve, and Undo puts the claim back as it stood. When it answers with several applications or claims, ask the person which.",
    ].join(" "),
    input: z.object({
      application: APPLICATION,
      claim: z.string().trim().min(1).max(80),
      decision: z.enum(["accept", "refuse", "put_back"]),
      reason: z.enum(Object.keys(REASON_WORDS) as [Reason, ...Reason[]]).nullable().describe("Why it is refused; null unless refusing"),
      band: z.string().trim().min(1).max(120).nullable().describe("The distance band a typed locality is placed in, or null"),
      note: z.string().trim().min(1).max(300).nullable(),
    }),
    async run({ application: asked, claim: claimAsked, decision, reason, band, note }) {
      const refused = refuseDecisions();
      if (refused) return refused;
      const one = await oneApplication(asked);
      if (!("app" in one)) return one;
      const { app } = one;
      const { claims } = await reads.claims(ctx, app.schemeId, { applicationId: app.id });
      if (claims.length === 0) return { output: { notProposed: `${app.child}'s application has no claims.` }, line: "No claims" };
      const named = claimsNamed(claims, claimAsked);
      if (named.length !== 1) {
        return {
          output: { [named.length === 0 ? "notFound" : "several"]: `Which of ${app.child}'s claims? Ask the person.`, claims: claims.map((c) => `${c.label} (${STATUS_WORDS[c.status]})`) },
          line: named.length === 0 ? "No such claim" : "Several claims match",
        };
      }
      const c = named[0]!;
      const to: ClaimStatus = decision === "accept" ? "accepted" : decision === "refuse" ? "refused" : "unchecked";
      if (to === "refused" && !reason) return { output: { notProposed: "Ask the person why the claim is refused.", reasons: Object.values(REASON_WORDS) }, line: "Why refused?" };
      if (to === "unchecked" && c.status === "unchecked") return { output: { notProposed: `${app.child}'s claim "${c.label}" is already to check.` }, line: "Already to check" };

      let bandId: string | null = null;
      const bands = c.typed ? await reads.bands(ctx, app.schemeId) : [];
      if (to === "accepted" && c.typed) {
        if (!band) {
          return {
            output: { notProposed: `The family typed "${c.typed}", which is not in the school's list of localities. Ask the person which band it is in, or refuse it as outside every band.`, bands: bands.map((b) => `${b.label} (${b.points} points)`) },
            line: "Which band?",
          };
        }
        const placed = bandNamed(bands, band);
        if (!placed) return { output: { notFound: `No distance band called "${band}".`, bands: bands.map((b) => `${b.label} (${b.points} points)`) }, line: "No such band" };
        bandId = placed.id;
      } else if (band) {
        return { output: { notProposed: "Only a locality the family typed is placed in a band, and only when it is accepted." }, line: "No band here" };
      }

      const checked = ClaimDecision.safeParse({
        claimId: c.id,
        reference: app.reference,
        child: app.child,
        className: app.className,
        criterion: c.label,
        claimed: claimedWords(c),
        typed: c.typed,
        from: c.status,
        fromReason: c.reason,
        fromNote: c.note,
        fromBandId: c.placedOptionId,
        to,
        reason: to === "refused" ? reason : null,
        note: to === "unchecked" ? null : note,
        bandId,
        bands,
      });
      if (!checked.success) return { output: { notProposed: `${app.child}'s claim "${c.label}" already stands that way.` }, line: "Nothing to change" };
      return {
        output: { waiting: CARD_WAITING, application: `${app.child} (${app.reference})`, claim: c.label, from: STATUS_WORDS[c.status], to: STATUS_WORDS[to] },
        line: `Card waiting: ${STATUS_WORDS[to]} a claim of ${app.reference}`,
        card: { tool: DECIDE_CLAIM_TOOL, title: claimTitle(checked.data), proposal: checked.data, cannotUndo: false },
      };
    },
  };

  const buildList: RahatTool<{ session: string | null; className: string | null }> = {
    name: BUILD_LIST_TOOL,
    does: "draft",
    description:
      "Proposes, as a card, building an entry Class's next list (first, second or later) from the checked points and seat groups, as the Lists page's button does. Building again replaces the draft before it. The list stays a draft only the office sees: publishing it, which shows it to every family and emails them, and any draw of lots it needs, are done on the Lists page. A list is built only once every claim of the Class is checked. It changes nothing until the person presses Approve.",
    input: z.object({ session: SESSION, className: z.string().trim().min(1).max(40).nullable().describe('The entry Class ("Nursery"), or null when the scheme has only one') }),
    async run({ session: asked, className }) {
      const refused = refuseDecisions();
      if (refused) return refused;
      const found = await publishedScheme(asked);
      if (!("scheme" in found)) return found;
      const { session, scheme } = found;
      const which = entryClass(scheme, className);
      if (!("klass" in which)) return which;
      const { klass } = which;
      const l = await reads.lists(ctx, scheme, klass.id);
      if (!l.next) return { output: { notProposed: `Every list of ${klass.name} for ${session.name} is published.` }, line: "Every list published" };
      if (l.unchecked > 0) {
        return {
          output: { notProposed: `${l.unchecked === 1 ? "1 claim" : `${l.unchecked} claims`} of ${klass.name} ${l.unchecked === 1 ? "is" : "are"} still to check. A list is built once every claim is checked: Rahat's checks settle some, and the office decides the rest.` },
          line: "Claims still to check",
        };
      }
      const next = l.rounds.find((r) => r.round === l.next)!;
      const checked = ListBuild.safeParse({ schemeId: scheme.id, classLevelId: klass.id, className: klass.name, session: session.name, round: next.round, on: next.on, replacesDraft: next.status === "draft" });
      if (!checked.success) return { output: { notProposed: "This list could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, class: klass.name, list: ROUND_WORDS[next.round], on: day(next.on), ...(next.status === "draft" ? { replacesTheDraft: true } : {}) },
        line: `Card waiting: build ${klass.name}'s ${ROUND_WORDS[next.round]}`,
        card: { tool: BUILD_LIST_TOOL, title: buildListTitle(checked.data), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  type EndAsk = { application: string; reason: (typeof OFFER_ENDS)[number]; claim: string | null; note: string | null };

  const endOffer: RahatTool<EndAsk> = {
    name: END_OFFER_TOOL,
    does: "draft",
    description: [
      "Proposes, as a card, ending a seat offered to a child on a published entry-level list, as the application's page does: turned_down (the family said no: the application is withdrawn and no email goes), lapsed (the family's last day has passed without the admission: withdrawn, and Rahat emails the family), or original_mismatch (an original paper didn't match its upload, named by claim: that claim counts no points, the child stays for the next list, and Rahat emails the family). Twins' offers end together.",
      "note is kept with the offer; only what the person said, else null. It changes nothing until the person presses Approve, and it cannot be undone. When it answers with several applications or claims, ask the person which.",
    ].join(" "),
    input: z.object({
      application: APPLICATION,
      reason: z.enum(OFFER_ENDS),
      claim: z.string().trim().min(1).max(80).nullable().describe("For original_mismatch, the claim whose original didn't match, in the person's words; else null"),
      note: z.string().trim().min(1).max(300).nullable(),
    }),
    async run({ application: asked, reason, claim: claimAsked, note }) {
      const refused = refuseDecisions();
      if (refused) return refused;
      const one = await oneApplication(asked);
      if (!("app" in one)) return one;
      const { app } = one;
      const offer = await reads.offer(ctx, app);
      if (!offer || !offer.open) {
        return { output: { notProposed: offer?.ended ? `The seat offered to ${app.child} has already ended.` : `${app.child} holds no open offer on a list that is up.` }, line: "No open offer" };
      }
      if (reason === "lapsed" && !deadlinePassed(offer.deadline, ctx.today)) {
        return { output: { notProposed: `The family has until ${offer.deadline ? day(offer.deadline) : "the next list"} to complete the admission: mark it lapsed after that day.` }, line: "Still has time" };
      }
      let claimKind: string | null = null;
      let claimLabel: string | null = null;
      if (reason === "original_mismatch") {
        // The claims proved by a paper that earned points: their originals are seen at admission (end_entry_offer).
        const { claims } = await reads.claims(ctx, app.schemeId, { applicationId: app.id });
        const papers = claims.filter((c) => c.status === "accepted" && pointsOf(c) > 0 && PROOF[c.kind] !== "school_records");
        if (papers.length === 0) return { output: { notProposed: `None of ${app.child}'s claims earned points with a paper, so no original is checked.` }, line: "No originals" };
        const named = claimAsked ? claimsNamed(papers, claimAsked) : papers.length === 1 ? papers : [];
        if (named.length !== 1) return { output: { which: "Ask the person whose original didn't match.", claims: papers.map((c) => c.label) }, line: "Which claim?" };
        claimKind = named[0]!.kind;
        claimLabel = named[0]!.label;
      }
      const alsoEnds = await reads.twins(ctx, app);
      const checked = OfferEnding.safeParse({
        applicationId: app.id,
        reference: app.reference,
        child: app.child,
        className: app.className,
        round: offer.round,
        reason,
        claimKind,
        claimLabel,
        deadline: offer.deadline,
        alsoEnds,
        note,
      });
      if (!checked.success) return { output: { notProposed: "This could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, application: `${app.child} (${app.reference})`, ends: reason, ...(alsoEnds.length > 0 ? { alsoEnds } : {}) },
        line: `Card waiting: end the offer to ${app.reference}`,
        card: { tool: END_OFFER_TOOL, title: endOfferTitle(app.child), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  const answerQuestion: RahatTool<{ application: string; question: string | null; answer: string }> = {
    name: ANSWER_TOOL,
    does: "draft",
    description: [
      "Proposes, as a card, the office's answer to a family's question about their entry-level points, as the Questions page takes it. The answer is the person's own words, or Rahat's draft of what they asked it to say. When Rahat prepares the office's answers by itself (a note says so), the answer comes only from what your reads found. It shows on the family's page and is emailed to them once the person presses Approve, and a question is answered once, so it cannot be undone.",
      "A mistake the question finds is put right with decide_entry_claim, and counts from the next list. question is a few words of the question when the family asked more than one, else null. When it answers with several applications or questions, ask the person which.",
    ].join(" "),
    input: z.object({
      application: APPLICATION,
      question: z.string().trim().min(1).max(80).nullable(),
      answer: z.string().trim().min(1).max(2000),
    }),
    async run({ application: asked, question: questionAsked, answer }) {
      const refused = refuseDecisions();
      if (refused) return refused;
      const open = await reads.questions(ctx);
      const forChild = applicationsNamed(open, asked);
      const families = [...new Set(forChild.map((q) => q.applicationId))];
      if (families.length === 0) return { output: { notFound: `No question waits for an answer from "${asked}"'s family.` }, line: "No such question" };
      if (families.length > 1) return { output: { several: "More than one family matches. Ask the person which.", applications: [...new Set(forChild.map((q) => `${q.child}, ${q.className} (${q.reference})`))] }, line: "Several families match" };
      const words = questionAsked ? fold(questionAsked) : [];
      const picked = words.length > 0 ? forChild.filter((q) => words.every((w) => fold(q.question).some((n) => n.startsWith(w)))) : forChild;
      if (picked.length !== 1) return { output: { which: "The family asked more than one question. Ask the person which.", questions: forChild.map((q) => q.question) }, line: "Which question?" };
      const q = picked[0]!;
      const checked = QuestionAnswer.safeParse({ questionId: q.id, reference: q.reference, child: q.child, question: q.question, answer });
      if (!checked.success) return { output: { notProposed: "Keep the answer to 2,000 characters." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, family: `${q.child} (${q.reference})` },
        line: `Card waiting: answer ${q.reference}'s question`,
        card: { tool: ANSWER_TOOL, title: answerTitle(q.child), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  return [admissionQuestions, answerQuestion, buildList, checkClaims, decideClaim, endOffer, entryClaims, entryLevel];
}
