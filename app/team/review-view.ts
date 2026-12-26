/**
 * The Rahat team's fortnightly review of Feedback and ideas, as its screens
 * show it (docs/adapting-plan.md, section 5.8, F2): what
 * team_feedback_reviews() and team_feedback_review() answer (migration
 * 20261202150000), read into typed rows, with each group's counts, where it
 * points, the schools that asked it and a GitHub issue filled in from it.
 * Anything not in the expected shape is left out rather than drawn wrong.
 */

import { PLACES } from "@/lib/adapting/night";
import { LOOKS, PARENT_SCREENS, type Look } from "@/lib/feedback/review";
import { SCREEN_TITLES } from "@/lib/habits/quick-links";
import { ANSWERS, BUILD_ANSWERS, REVIEW_COPY, type GroupAnswer } from "./review-copy";
import { dayInIndia } from "./team-view";

const w = REVIEW_COPY;

/** Where a new issue is opened, in the repository Rahat is built in. */
export const NEW_ISSUE = "https://github.com/harshsahrawat-commits/rahat-app/issues/new";
/** GitHub opens a filled-in issue from its address; past about eight thousand characters the address is refused. */
const MAX_ISSUE_URL = 7500;

export const isReviewId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export type ReviewState = "sent" | "saved" | "failed";
const STATES: readonly ReviewState[] = ["sent", "saved", "failed"];

export type ReviewListItem = {
  id: string;
  href: string;
  day: string;
  state: ReviewState;
  stateWords: string;
  pieces: number;
  groups: number;
  unanswered: number;
};

/** The words for where a review stands. */
export function stateWords(state: ReviewState, reason: string | null): string {
  if (state === "failed") return w.state.failed(w.reasons[reason ?? ""] ?? reason ?? "");
  // Not sent yet: no credit, a bad key or too many calls (lib/feedback/clock.ts).
  if (state === "sent" && reason === "waiting") return w.state.waiting;
  return w.state[state];
}

/** team_feedback_reviews(), newest first as it comes. */
export function reviewList(data: unknown): ReviewListItem[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((r) => {
    if (!isObject(r) || !isReviewId(r.id) || str(r.review_on) === null) return [];
    const state = STATES.find((s) => s === r.state);
    if (state === undefined) return [];
    const day = dayInIndia(`${r.review_on}T12:00:00+05:30`);
    return [{ id: r.id, href: `/team?review=${r.id}`, day, state, stateWords: stateWords(state, str(r.reason)), pieces: num(r.pieces), groups: num(r.groups), unanswered: num(r.unanswered) }];
  });
}

export type PieceView = {
  id: string;
  schoolId: string;
  schoolName: string;
  side: "staff" | "parent";
  from: string;
  role: string;
  words: string;
  /** The review that placed it, or null when the team placed it by hand. */
  reviewId: string | null;
  byHand: boolean;
};

export type GroupView = {
  id: string;
  title: string;
  ask: string;
  look: Look;
  lookWords: string;
  /** Where it points, in words, when it points anywhere. */
  place: string | null;
  need: string | null;
  why: string | null;
  unsure: string | null;
  answer: GroupAnswer | null;
  answerSchoolId: string | null;
  answerWords: string | null;
  issueUrl: string | null;
  /** True when this review made it; false for an earlier group this review added to. */
  fromThisReview: boolean;
  earlierDay: string | null;
  /** Open to a new piece: not answered, or answered with a build. */
  open: boolean;
  pieces: PieceView[];
  schools: { id: string; name: string }[];
  counts: { pieces: number; schools: number; staff: number; parents: number; roles: string[] };
  /** A new issue on GitHub filled in from the group, once the team chose to build it. */
  newIssue: string | null;
};

export type ReviewView = {
  id: string;
  day: string;
  state: ReviewState;
  stateWords: string;
  /** Why it is being sent again, while it is in flight. */
  againWords: string | null;
  cost: string | null;
  dropped: string | null;
  brief: { patterns: string[]; urgent: string[] } | null;
  groups: GroupView[];
  ungrouped: PieceView[];
  /** For a failed review: what follows it, in words (the same pieces, the older half, or its one piece set aside, placed or sent back). */
  nextWords: string | null;
  // The line under the heading: the state, and for a failed review what happens next, as two sentences.
  statusLine: string;
  /** True while the one piece it read is set aside: the page offers placing it, or sending it back. */
  setAside: boolean;
  /** The open groups, from every review, that a set-aside piece may be placed in. */
  placeGroups: { id: string; title: string }[];
};

const NEXTS = ["all", "older_half", "set_aside", "placed", "sent_back"] as const;

/** Where a group points, in words: a set-up area or setting, a staff screen, a parent screen, or a module's key. */
export function placeWords(place: string | null): string | null {
  if (place === null) return null;
  if (Object.hasOwn(PLACES, place)) return PLACES[place]!;
  if (Object.hasOwn(SCREEN_TITLES, place)) return `${SCREEN_TITLES[place]} (${place})`;
  if (Object.hasOwn(PARENT_SCREENS, place)) return `${PARENT_SCREENS[place]} (${place})`;
  return place;
}

function pieceView(p: unknown): PieceView | null {
  if (!isObject(p) || !isReviewId(p.id) || (p.side !== "staff" && p.side !== "parent")) return null;
  const sentAt = str(p.sent_at);
  return {
    id: p.id,
    schoolId: str(p.school_id) ?? "",
    schoolName: str(p.school_name) ?? "",
    side: p.side,
    from: w.group.from(str(p.writer_name) ?? "", str(p.writer_role) ?? "", str(p.school_name) ?? "", sentAt ? dayInIndia(sentAt) : ""),
    role: str(p.writer_role) ?? (p.side === "parent" ? "Parent" : "Staff"),
    words: str(p.words) ?? "",
    reviewId: isReviewId(p.review_id) ? p.review_id : null,
    byHand: p.by_hand === true,
  };
}

const pieces = (v: unknown): PieceView[] => (Array.isArray(v) ? v.map(pieceView).filter((p): p is PieceView => p !== null) : []);

/** team_feedback_review(), or null when there is no such review. */
export function reviewView(data: unknown): ReviewView | null {
  if (!isObject(data) || !isReviewId(data.id) || str(data.review_on) === null) return null;
  const state = STATES.find((s) => s === data.state);
  if (state === undefined) return null;
  const reviewOn = str(data.review_on)!;
  const day = dayInIndia(`${reviewOn}T12:00:00+05:30`);
  const brief = isObject(data.brief) ? { patterns: strings(data.brief.patterns), urgent: strings(data.brief.urgent) } : null;
  const left = isObject(data.dropped) ? { groups: num(data.dropped.groups), pieces: num(data.dropped.pieces), joined: num(data.dropped.joined) } : null;
  const dropped = left && left.groups + left.pieces + left.joined > 0 ? w.page.dropped(left.groups, left.pieces, left.joined) : null;
  const reason = str(data.reason);
  const sends = num(data.sends);
  // A failed review whose follow-up Rahat does not know reads as the plain "the same pieces again".
  const next = NEXTS.find((n) => n === data.next) ?? "all";
  const groups = (Array.isArray(data.groups) ? data.groups : []).flatMap((g): GroupView[] => {
    if (!isObject(g) || !isReviewId(g.id) || str(g.title) === null || str(g.ask) === null) return [];
    const look = LOOKS.find((l) => l === g.look) ?? "unclear";
    const answer = ANSWERS.find((a) => a === g.answer) ?? null;
    const its = pieces(g.pieces);
    const schools = [...new Map(its.map((p) => [p.schoolId, { id: p.schoolId, name: p.schoolName }])).values()].filter((sc) => sc.id !== "");
    const fromThisReview = g.review_id === data.id;
    const answeredAt = str(g.answered_at);
    const group: GroupView = {
      id: g.id,
      title: str(g.title)!,
      ask: str(g.ask)!,
      look,
      lookWords: w.looks[look],
      place: placeWords(str(g.place)),
      need: str(g.need),
      why: str(g.why),
      unsure: str(g.unsure),
      answer,
      answerSchoolId: str(g.answer_school_id),
      answerWords:
        answer === null
          ? null
          : w.answer.answered(
              answer === "build_for_this_school" && str(g.answer_school_name) ? `${w.answers[answer]}: ${str(g.answer_school_name)}` : w.answers[answer],
              str(g.answered_by_name),
              answeredAt ? dayInIndia(answeredAt) : "",
            ),
      issueUrl: str(g.issue_url),
      fromThisReview,
      earlierDay: fromThisReview || str(g.review_on) === null ? null : dayInIndia(`${str(g.review_on)}T12:00:00+05:30`),
      open: answer === null || BUILD_ANSWERS.includes(answer),
      pieces: its,
      schools,
      counts: {
        pieces: its.length,
        schools: schools.length,
        staff: its.filter((p) => p.side === "staff").length,
        parents: its.filter((p) => p.side === "parent").length,
        roles: [...new Set(its.map((p) => p.role))],
      },
      newIssue: null,
    };
    return [{ ...group, newIssue: answer !== null && BUILD_ANSWERS.includes(answer) ? issueLink(group, str(g.answer_school_name), day) : null }];
  });
  return {
    id: data.id,
    day,
    state,
    stateWords: stateWords(state, reason),
    againWords: state === "sent" && reason !== null && reason !== "waiting" ? w.inFlightReason(w.reasons[reason] ?? reason) : null,
    cost: sends > 0 && (num(data.input_tokens) > 0 || num(data.output_tokens) > 0) ? w.page.cost(sends, num(data.input_tokens), num(data.output_tokens)) : null,
    dropped,
    brief,
    groups,
    ungrouped: pieces(data.ungrouped),
    nextWords: state === "failed" ? w.next[next] : null,
    statusLine: state === "failed" ? `${stateWords(state, reason)}. ${w.next[next]}` : stateWords(state, reason),
    setAside: state === "failed" && next === "set_aside",
    placeGroups:
      state === "failed" && next === "set_aside" && Array.isArray(data.open_groups)
        ? data.open_groups.flatMap((g) => (isObject(g) && isReviewId(g.id) && str(g.title) !== null ? [{ id: g.id, title: str(g.title)! }] : []))
        : [],
  };
}

/**
 * A new GitHub issue filled in from a group the team chose to build: its
 * title, what is asked, Rahat's first look, what it would need, why, how
 * widely it is asked (counts only) and the team's answer. Never a word
 * anyone wrote, who wrote it, nor their role, which at a school with one
 * Accountant would name them: those stay with the Rahat team. The body is shortened to keep
 * the address within what GitHub opens.
 */
export function issueLink(group: Pick<GroupView, "title" | "ask" | "look" | "lookWords" | "place" | "need" | "why" | "answer" | "counts">, schoolName: string | null, reviewDay: string): string {
  const b = w.issueBody;
  const c = group.counts;
  const answer =
    group.answer === "build_for_this_school" ? `${w.answers.build_for_this_school}${schoolName ? `: ${schoolName}` : ""}` : group.answer ? w.answers[group.answer] : "";
  const lines = [
    `**${b.asked}:** ${group.ask}`,
    `**${b.look}:** ${group.lookWords}${group.place ? ` (${group.place})` : ""}`,
    group.need ? `**${group.look === "not_working" ? b.broken : b.need}:** ${group.need}` : null,
    group.why ? `**${b.why}:** ${group.why}` : null,
    // Counts only: a role held by one person at a school (its only Accountant) would name them beside "Build it for this school".
    `**${b.widely}:** ${w.group.counts(c.pieces, c.schools, c.staff, c.parents)}.`,
    `**${b.answer}:** ${answer}`,
    "",
    b.footer(reviewDay),
  ].filter((l): l is string => l !== null);
  const link = (body: string) => `${NEW_ISSUE}?${new URLSearchParams({ title: group.title, body }).toString()}`;
  let body = lines.join("\n\n");
  while (link(body).length > MAX_ISSUE_URL && body.length > 200) body = `${body.slice(0, Math.floor(body.length * 0.9)).trimEnd()}…`;
  return link(body);
}
