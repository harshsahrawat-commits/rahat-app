/**
 * The words of "New updates in Rahat" (Harsh's answer F-285, 5 December 2026;
 * docs/adapting-plan.md, section 5.8, row F3): what the Rahat team releases
 * for a school once a change is built, tested and released, as a beta or a
 * proper version, and what the school's users read. One set of words for the
 * team's page, the staff side and the parent side.
 */

import { formatDate } from "@/lib/dates";
import { istDayOf } from "@/lib/admissions/status-view";

/** The most a title and an update's words hold; the database holds the same (migration 20261224130000). */
export const UPDATE_TITLE_MAX = 120;
export const UPDATE_WORDS_MAX = 2000;

export const RELEASES = ["full", "beta"] as const;
export type Release = (typeof RELEASES)[number];

/** Who at the school reads an update: everyone unless the team narrows it (the coordinator, 22 December 2026). */
export const AUDIENCES = ["everyone", "staff", "families"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const UPDATES_WORDS = {
  heading: "New updates in Rahat",
  // Harsh's own words for the message (F-285).
  lead: "These are the new updates in Rahat.",
  none: "No updates yet. When the Rahat team releases something new for your school, it shows here.",
  // A parent whose children have all left, while they still read the children's pages (F-285).
  noChildThere: "New updates reach a family while a child of theirs is at the school.",
  beta: "Beta",
  betaHint: "A beta is new and still being tried at your school.",
  releasedOn: (iso: string) => `Released ${formatDate(istDayOf(iso))}`,
  // The line on the Feedback and ideas page that leads here.
  fromFeedback: "What the Rahat team released for your school:",
  fromFeedbackFamily: "What the Rahat team released for your children's school:",
  fromFeedbackLink: "New updates",
  // Shown only to a person whose own feedback the update answers (b68; migration 20261224140000).
  thanks: "Thank you: your feedback asked for this.",
  item: {
    what: (title: string) => `New in Rahat: ${title}`,
    detail: (release: string, thanked = false) =>
      ["New updates in Rahat", release === "beta" ? "Beta" : null, thanked ? "Your feedback asked for this" : null]
        .filter((part): part is string => part !== null)
        .join(" · "),
    action: "See updates",
  },
} as const;

export const TEAM_UPDATES_WORDS = {
  heading: "New updates in Rahat",
  link: "New updates",
  linkLead: "Tell this school's staff and families what is new in Rahat.",
  lead: "Write what is new for this school once it is built, tested and released. Everyone at the school reads it under For your information, unless you choose Staff or Families because it touches only them.",
  back: "Case file",
  noSchool: "Rahat has no school at this address.",
  form: {
    title: "Title",
    titleHint: "One short line, such as: Rahat now asks before it deletes anything.",
    words: "What's new",
    wordsHint: "What changed and where to find it, in plain words for the school's staff and families.",
    release: "Version",
    for: "For",
    send: "Release",
    sending: "Releasing…",
    sent: "Released. The school's users read it now.",
  },
  releases: { full: "Full version", beta: "Beta" } satisfies Record<Release, string>,
  audiences: { everyone: "Everyone", staff: "Staff", families: "Families" } satisfies Record<Audience, string>,
  forWhom: (a: string) => (a === "staff" ? "For the staff" : a === "families" ? "For the families" : "For everyone"),
  releasedTitle: "Released for this school",
  none: "Nothing released for this school yet.",
  // The feedback an update answers, whose senders read a thank-you on it (b68; migration 20261224140000).
  thanks: {
    title: "Feedback it answers",
    lead: "The feedback from this school you chose to build, whether or not it is built yet. Thank senders only where this update answers it: each person here who sent it before the release, and reads this update, then finds a thank-you on it, and that can't be taken back. Nobody else sees who sent it.",
    senders: (n: number) => (n === 1 ? "Thanks 1 person at this school" : `Thanks ${n} people at this school`),
    // The team's choice, never that it is built: every group chosen is offered under every update.
    answers: (a: string) => (a === "build_for_this_school" ? "Chosen to build for this school" : a === "build_for_every_school" ? "Chosen to build for every school" : "Linked"),
    thank: "Thank senders",
    thanking: "Thanking…",
    thanked: "Thanked",
    done: "Thanked. They read it on the update now.",
    none: "No feedback from this school to thank anyone for yet.",
    refusals: {
      group: "This feedback isn't chosen to build for this school, or nobody here who sent it reads this update, so it can't be linked.",
      gone: "This update isn't here any more. Reload the page.",
    },
  },
  refusals: {
    empty: "Write a title and what's new.",
    tooLong: `A title holds up to ${UPDATE_TITLE_MAX} characters and what's new up to ${UPDATE_WORDS_MAX}.`,
    release: "Choose Full version or Beta.",
    for: "Choose who reads it.",
    notFound: "Only the Rahat team releases an update.",
    noSchool: "Rahat has no school at this address.",
    signIn: "Please sign in again.",
    tryAgain: "That didn't go through. Please try again.",
  },
} as const;
