/**
 * The words of the lists page (docs/admissions.md, steps 16 and 21b): each
 * entry Class's first list and waiting list, built from the points that stand
 * after checking claims, then the second and later lists on their days.
 * Class and Section come from the school's own words (lib/terms.ts). Plain
 * sentences; a refusal says what to do next.
 */

import type { ListGroup, Round, Standing } from "@/lib/admissions/entry-lists";
import type { Terms } from "@/lib/terms";

const seats = (n: number) => (n === 1 ? "1 seat" : `${n} seats`);
const children = (n: number) => (n === 1 ? "1 child" : `${n} children`);
const families = (n: number) => (n === 1 ? "1 family" : `${n} families`);
/** A list as a sentence names it. */
const listName = (r: Round) => ({ first: "first list", second: "second list", later: "later list" })[r];

export function listsCopy(t: Terms) {
  return {
    title: "Lists",
    back: "← Entry-level admissions",
    intro: `Each entry ${t.Class}'s first list and its waiting list, from the points that stand after checking claims and the seats each family applied for. Seats a group leaves empty pass to the general seats; a child whose claim to a group was refused is placed in the general seats. Twins go together. Seats filled by lottery, and children tied on equal points, are decided by a draw of lots held before the parents and filmed. Build a list whenever you like; publish it once forms have closed and every draw it needs has been held. A published list is fixed for good. On the days the scheme sets, the second list and the later one offer the seats children did not keep to the children still waiting, by the points as they stand then; nobody offered a seat loses it.`,
    noScheme: "This session has no published entry-level scheme, so there are no lists.",
    noSessions: "No sessions yet. The admin adds them in School set-up.",
    session: "Session",
    klass: t.Class,
    checkClaims: "Checking claims",
    draws: "Draws of lots →",
    adminNote: "The office builds and publishes the lists; as the admin you can see them.",
    /** The rounds (step 21b). */
    list: "List",
    rounds: { first: "First list", second: "Second list", later: "Later list" } satisfies Record<Round, string>,
    listDay: (r: Round, day: string) => `The scheme's ${listName(r)} is on ${day}.`,
    afterPrevious: (r: Round) => `Built once the ${listName(r)} is published.`,
    nextList: (r: Round, day: string) => `Next: the ${listName(r)}, on ${day} →`,
    lastList: "This is the scheme's last list.",

    plan: {
      heading: "Seats",
      declared: (klass: string, n: number) => `${klass} declares ${seats(n)}.`,
      directorate: (n: number) => `${seats(n)} ${n === 1 ? "goes" : "go"} to the Directorate's own lottery.`,
      management: (n: number) => `${seats(n)} for the management quota, which the school fills itself, not from this list.`,
    },
    groups: {
      general: "General seats",
      sibling: "Seats for brothers and sisters",
      alumni: "Seats for children of former students",
      staff_child: "Seats for children of the school's staff",
    } satisfies Record<ListGroup, string>,
    /** The seats as a sentence says them: "the general seats", "the seats for brothers and sisters". */
    groupPhrase: (g: ListGroup) =>
      ({
        general: "the general seats",
        sibling: "the seats for brothers and sisters",
        alumni: "the seats for children of former students",
        staff_child: "the seats for children of the school's staff",
      })[g],
    groupLine: (n: number, fill: "points" | "lottery", passed: number, held = 0) =>
      `${seats(n)}, by ${fill === "points" ? "points" : "lottery"}${passed > 0 ? `, ${passed === 1 ? "1 of them" : `${passed} of them`} left empty by other groups` : ""}.${
        held > 0 ? ` ${held === 1 ? "1 more is" : `${held} more are`} kept by children admitted or still holding an offer.` : ""
      }`,
    /** A later list's group, as published: its children only. */
    groupLater: (n: number) => (n === 0 ? "No children waited for these seats." : `${children(n)} on this list.`),
    /** `drawn`: the group's draw is recorded and the list follows it (step 19). */
    groupChildren: (n: number, fill: "points" | "lottery", room: number, drawn = false) =>
      fill === "lottery" && n > room
        ? `${children(n)} for ${seats(room)}: the draw ${drawn ? "decided" : "decides"} who is offered a seat and the waiting list's order.`
        : n <= room
          ? `${children(n)}: every one is offered a seat.`
          : `${children(n)}: the most points first.`,
    noChildren: "No children applied for these seats.",
    noChildrenLater: "No children wait for these seats.",

    state: {
      unchecked: (n: number) =>
        `${n === 1 ? "1 claim is" : `${n} claims are`} still to check in this ${t.Class}. The list is built once every claim is settled.`,
      none: `No applications for this ${t.Class} yet.`,
      notBuilt: "Not built yet.",
      built: (when: string, by: string | null) => `Built ${when}${by ? ` by ${by}` : ""}. Build it again after anything changes: a claim decided, an application declined or withdrawn, twins confirmed.`,
      published: (when: string, by: string | null) => `Published ${when}${by ? ` by ${by}` : ""}. A published list is fixed for good.`,
      formsOpen: (day: string) => `You can publish it once forms have closed on ${day}.`,
      drawPending: (draws: number, n: number) =>
        `This list needs ${draws === 1 ? "a draw of lots" : `${draws} draws of lots`} for ${children(n)} before it can be published. Schedule and record them in Draws of lots.`,
      offersOpen: (n: number) =>
        `${n === 1 ? "1 offer" : `${n} offers`} on the earlier lists ${n === 1 ? "is" : "are"} still open. Publish this list once each is settled: admitted, turned down, or marked lapsed after the family's last day.`,
      closed: (day: string) => `Admissions closed on ${day}: no more lists.`,
    },
    build: (r: Round) => `Build the ${listName(r)}`,
    rebuild: "Build it again",
    built: "Built.",
    publish: (r: Round) => `Publish the ${listName(r)}…`,
    publishAsk: "Publish it? A published list is fixed: it can't be built again.",
    publishYes: "Publish",
    cancel: "Cancel",
    published: "Published.",

    /** Once published (step 17): when it is up for everyone, and the email to the families. */
    goingUp: {
      waiting: (day: string) =>
        `It goes up on the school's public admissions page on ${day}. That day, each family is emailed its child's place: come back here to send it.`,
      up: (day: string) => `Up on the school's public admissions page since ${day}.`,
      sent: (sent: number, failed: number, at: string) =>
        failed === 0
          ? `Each family was emailed its child's place on ${at}: ${families(sent)}.`
          : sent === 0
            ? `The email with each child's place couldn't reach the families on ${at} (${families(failed)}), so tell them another way.`
            : `Each family was emailed its child's place on ${at}: ${families(sent)}; ${families(failed)} couldn't be reached, so tell them another way.`,
      going: "The email with each child's place is going to the families. Reload the page in a minute.",
      notYet: "The families have not been emailed their places yet.",
      button: "Email the families their places…",
      ask: "Email each family its child's place and points? It goes once.",
      yes: "Email the families",
      cancel: "Cancel",
      already: "The families have been emailed already.",
    },

    /** Offers on the published lists still open, before a later list (step 21b). */
    open: {
      heading: "Offers on the earlier lists",
      none: "Every offer on the earlier lists is settled.",
      intro: "A later list offers the seats children did not keep, so every offer on the earlier lists is settled first: the child admitted, the family's no recorded, or the seat marked lapsed once the family's last day has passed.",
      line: (r: Round, until: string | null) => `Offered on the ${listName(r)}${until ? `; the family has until ${until}` : ""}.`,
      past: (r: Round, until: string) => `Offered on the ${listName(r)}; the family's last day was ${until}.`,
      button: (n: number) => (n === 1 ? "Mark it lapsed…" : `Mark the ${n} lapsed…`),
      ask: (n: number) =>
        `Mark ${n === 1 ? "this offer" : `these ${n} offers`} lapsed? ${n === 1 ? "The application is" : "The applications are"} withdrawn, the seats pass down the waiting list, and Rahat emails each family.`,
      yes: "Mark them lapsed",
      cancel: "Cancel",
      done: (lapsed: number, emailed: number, notEmailed: number) =>
        `${lapsed === 1 ? "1 offer" : `${lapsed} offers`} marked lapsed.${emailed > 0 ? ` ${families(emailed)} emailed.` : ""}${
          notEmailed > 0 ? ` ${families(notEmailed)} couldn't be emailed, so tell them another way.` : ""
        }`,
    },

    twins: {
      heading: "Twins",
      intro: "Twins (or triplets) go through the list together: one slip in a lottery, and on a points list at the higher-placed twin's place. If one is offered the last seat, the other is offered too, one seat over.",
      suggested: "These applications look like twins: the same birthday and seats applied for, and a parent's mobile or email in common.",
      confirm: "They're twins",
      confirmed: "Confirmed as twins.",
      separate: "Not twins",
      separated: "No longer twins.",
      none: "No twins found among this list's applications.",
      set: (names: string[]) => names.join(" and "),
      born: (day: string) => `born ${day}`,
    },

    /** Short headings for each criterion's points, in the scheme's order. */
    columns: {
      distance: "Distance",
      sibling: "Brother or sister",
      alumni: "Parent studied here",
      staff_child: "Parent works here",
      girl_child: "Girl child",
      birth_order: "First or second child",
      single_parent: "Single parent",
      own_community: "Community",
    } as Record<string, string>,
    table: {
      place: "Place",
      child: "Child",
      total: "Total",
      noClaim: "—",
      refused: (n: number) => `${n}, refused`,
      unchecked: "to check",
      twin: (names: string[]) => `Twin of ${names.join(" and ")}: together`,
      moved: (group: string) => `Applied for the ${group.toLowerCase()}; that claim was refused`,
      /** After the list went up (step 21a). */
      after: {
        admitted: "Admitted",
        turned_down: "Turned the seat down",
        lapsed: "Didn't complete in time: the seat passes down",
        original_mismatch: "Offer withdrawn: an original didn't match",
      } as Record<"admitted" | "turned_down" | "lapsed" | "original_mismatch", string>,
      standing: (s: Standing) => {
        switch (s.kind) {
          case "offered":
            return "Offered a seat";
          case "waiting":
            return `Waiting list ${s.place}`;
          case "lottery":
            return "In the draw";
          case "tie_for_seats":
            return `Tied at ${s.points} for the last ${s.seats === 1 ? "seat" : seats(s.seats)}: the draw decides, and the rest wait first`;
          case "tie_waiting":
            return s.from === s.to
              ? `Tied at ${s.points}: waiting list ${s.from}, by the draw`
              : `Tied at ${s.points}: waiting list ${s.from} to ${s.to}, by the draw`;
        }
      },
    },

    errors: {
      notAllowed: "Only the staff who admit children build and publish the lists.",
      signIn: "Your sign-in has ended. Sign in again.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      couldntSave: "Couldn't save. Try again in a moment.",
      unchecked: `Some claims in this ${t.Class} are still to check. Settle them in Checking claims, then build the list.`,
      published: "This list is published and fixed. Reload the page.",
      changed: "The list was built again a moment ago. Reload the page to see it.",
      formsOpen: "Forms are still open. Publish the list once they have closed.",
      drawPending: "This list needs a draw of lots before it can be published.",
      stale: "The applications or their claims changed since the list was built. Build it again, then publish.",
      twinsApart: "Twins are placed in different seats, because one's claim to a group was refused. Check their claims, or separate them.",
      twinsInvalid: "These applications can't be twins: they need the same birthday, the same seats applied for, different first names and a parent's mobile or email in common.",
      twinsDrawn: "These children have been in a draw of lots already, so whether they are twins can't be changed now.",
      gone: `This ${t.Class} has no published scheme any more. Reload the page.`,
      notPublished: "Publish the list before emailing the families.",
      notPublic: "The list is not up until its day. Email the families then.",
      noneLeft: "Every list of this scheme is published.",
      closed: "Admissions closed on the scheme's closing day: no more lists.",
      offersOpen: "Some offers on the earlier lists are still open. Settle each one first: admitted, turned down, or marked lapsed after the family's last day.",
    },
  };
}

export type ListsCopy = ReturnType<typeof listsCopy>;
