/**
 * The words of the Rahat team's fortnightly review of Feedback and ideas
 * (docs/adapting-plan.md, section 5.8, F2): the list of reviews on the team's
 * home, one review's page, and the team's answers. The team's own screens,
 * so they can name the senders and the schools; nothing here is shown to
 * anyone at a school.
 */

import type { Look } from "@/lib/feedback/review";

export const ANSWERS = ["already_does", "setting", "build_for_this_school", "build_for_every_school", "about_school", "not_planned"] as const;
export type GroupAnswer = (typeof ANSWERS)[number];
export const BUILD_ANSWERS: readonly GroupAnswer[] = ["build_for_this_school", "build_for_every_school"];

export const REVIEW_COPY = {
  list: {
    heading: "Feedback and ideas, every two weeks",
    lead:
      "Every two weeks Rahat puts together what staff and parents at every school sent the Rahat team, alike pieces side by side, for the team to read together and answer. Nobody at a school reads any of it.",
    none: "No review yet. The first comes two weeks after the first piece of feedback arrives.",
    label: "Reviews of feedback",
    columns: { day: "Review", state: "Where it stands", read: "Pieces read", groups: "Groups", waiting: "Waiting for an answer" },
    open: (day: string) => `Review of ${day}`,
  },
  page: {
    back: "Back to the schools",
    heading: (day: string) => `Feedback review of ${day}`,
    lead:
      "Alike pieces from every school, put together by Rahat with a first look at each. Rahat suggests; the team decides every answer. Nothing here goes to any school until the team proposes it.",
    notFound: "Rahat has no such review.",
    cost: (sends: number, input: number, output: number) =>
      `Sent ${sends === 1 ? "once" : `${sends} times`} at the batch price; ${input.toLocaleString("en-IN")} tokens read and ${output.toLocaleString("en-IN")} written.`,
    dropped: (groups: number, pieces: number, joined: number) =>
      `Rahat's checks left out what they could not use: ${[
        `${groups === 1 ? "1 group" : `${groups} groups`}`,
        `${pieces === 1 ? "1 mention of a piece" : `${pieces} mentions of pieces`}`,
        `${joined === 1 ? "1 addition to an earlier group" : `${joined} additions to earlier groups`}`,
      ].join(", ")}.`,
    brief: "What stands out",
    patterns: "Patterns",
    urgent: "Look at first",
    groups: "Groups",
    noGroups: "This review made no group.",
    earlier: (day: string) => `A group from the review of ${day}; this review added to it.`,
    ungrouped: "Pieces in no group",
    ungroupedLead: "Rahat could not place these. Place one in a group here, or leave it: the next review reads it again.",
    noUngrouped: "Every piece this review read is in a group.",
  },
  state: {
    sent: "Rahat is reading it now",
    saved: "Ready to read",
    failed: (why: string) => `Rahat could not read it: ${why}`,
  },
  reasons: {
    refused: "the model declined to answer",
    too_long: "the answer ran too long",
    not_sent: "the batch could not be sent",
    errored: "the batch came back with an error",
    expired: "the batch ran out of time",
    canceled: "the batch was stopped",
    missing: "the batch came back without it",
    unusable: "the answer was not in the asked shape",
    not_saved: "the answer could not be saved",
    batch_lost: "the batch's number was not kept",
    unreadable: "what it read could not be read back",
    too_big: "the fortnight was too long to read",
    nothing_new: "there was nothing to read",
    bad_id: "the batch refused its name",
    no_key: "Rahat has no key for the model",
    unreachable: "the batch could not be looked at for two days",
  } as Readonly<Record<string, string>>,
  next: {
    all: "The next review is tried tomorrow, with these pieces in it.",
    older_half: "The same pieces would fail the same way, so the next review reads the older half of them, and the rest wait for a later one.",
    set_aside:
      "This piece made the review fail on its own, so Rahat set it aside: no review reads it until the team places it in a group below or sends it back to the next review.",
    placed: "This piece was set aside, and the team has placed it in a group.",
    sent_back: "This piece was set aside, and the team sent it back: the next review reads it again.",
  },
  setAside: {
    heading: "Set aside",
    back: "Send it back to the next review",
    backBusy: "Sending back…",
  },
  inFlightReason: (why: string) => `Sent again, because ${why}.`,
  looks: {
    already_does: "Rahat may already do this",
    setting: "A setting may do this",
    module: "A module in the library may do this",
    not_working: "Something is not working",
    new: "Needs something new",
    about_school: "About the school, not Rahat",
    unclear: "Unclear",
  } satisfies Record<Look, string>,
  group: {
    look: "Rahat's first look",
    place: "Where",
    need: "What Rahat would need",
    broken: "What goes wrong",
    why: "Why",
    unsure: "Look closely",
    counts: (pieces: number, schools: number, staff: number, parents: number) =>
      `${pieces === 1 ? "1 piece" : `${pieces} pieces`} from ${schools === 1 ? "1 school" : `${schools} schools`}: ${staff} from staff, ${parents} from parents`,
    roles: (roles: readonly string[]) => `Sent by: ${roles.join(", ")}`,
    pieces: "Read the pieces",
    byHand: "placed by the team",
    from: (name: string, role: string, school: string, day: string) => `${name}, ${role}, ${school} · ${day}`,
  },
  answers: {
    already_does: "Rahat already does this",
    setting: "It is a setting",
    build_for_this_school: "Build it for one school",
    build_for_every_school: "Build it for every school",
    about_school: "About the school, not Rahat",
    not_planned: "Not planned",
  } satisfies Record<GroupAnswer, string>,
  answer: {
    label: "The team's answer",
    none: "Not answered yet",
    school: "For which school",
    chooseSchool: "Choose a school",
    save: "Save the answer",
    saving: "Saving…",
    saved: "Saved.",
    answered: (answer: string, by: string | null, day: string) => `${answer}${by ? `, by ${by}` : ""}, on ${day}`,
    forSchool: (school: string) => `For ${school}`,
  },
  issue: {
    heading: "GitHub issue",
    open: "Open a new issue on GitHub with this group filled in",
    unsureFirst: "Rahat marked this group to look at closely: check its words before they go into an issue.",
    label: "The issue's address",
    hint: "Paste it here once the issue is made, such as https://github.com/harshsahrawat-commits/rahat-app/issues/12.",
    save: "Keep the address",
    clear: "Clear it",
    clearing: "Clearing…",
    saving: "Saving…",
    saved: "Kept.",
    kept: "The issue",
  },
  place: {
    label: "Place in a group",
    choose: "Choose a group",
    button: "Place it",
    busy: "Placing…",
    out: "Take it out of this group",
    outBusy: "Taking it out…",
    none: "No group on this page is open for it.",
  },
  issueBody: {
    asked: "What is asked",
    look: "Rahat's first look",
    need: "What Rahat would need",
    broken: "What goes wrong",
    why: "Why",
    widely: "How widely",
    answer: "The Rahat team's answer",
    footer: (day: string) =>
      `From the Rahat team's fortnightly review of Feedback and ideas of ${day}. What each person wrote stays with the Rahat team.`,
  },
  refusals: {
    signIn: "Sign in again to do that.",
    notFound: "This page doesn't exist.",
    gone: "That is no longer there. Reload the page to see the review as it is now.",
    school: "Choose one of the schools whose people asked this.",
    notBuild: "Choose to build it first; only a group the team chose to build becomes an issue.",
    url: "Paste the address of an issue on GitHub, such as https://github.com/harshsahrawat-commits/rahat-app/issues/12.",
    closed: "That group is answered and closed. A piece joins only a group not yet answered, or one the team chose to build.",
    tryAgain: "That didn't save. Try again in a moment.",
  },
} as const;
