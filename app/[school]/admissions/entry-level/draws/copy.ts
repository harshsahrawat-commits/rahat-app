/**
 * The words of the draws page, its slips and its screen (docs/admissions.md,
 * steps 19 and 20): scheduling a draw of lots, telling the families,
 * recording the order the slips came out in, and holding a draw on screen
 * from the number the parents make. Class and Section come from the school's
 * own words (lib/terms.ts). Plain sentences; a refusal says what to do next.
 */

import type { DrawBlock } from "@/lib/admissions/entry-draws";
import type { ListGroup } from "@/lib/admissions/entry-lists";
import type { Terms } from "@/lib/terms";

const families = (n: number) => (n === 1 ? "1 family" : `${n} families`);
const theFamilies = (n: number) => (n === 1 ? "the family" : `the ${n} families`);

export function drawsCopy(t: Terms) {
  const groups: Record<ListGroup, string> = {
    general: "General seats",
    sibling: "Seats for brothers and sisters",
    alumni: "Seats for children of former students",
    staff_child: "Seats for children of the school's staff",
  };
  return {
    title: "Draws of lots",
    back: "← Lists",
    intro: `When more children apply for seats filled by lottery than there are seats, or children are tied on equal points, the order is decided by a draw of lots, held in front of the parents and filmed, with at least two days' notice (Delhi's circular of 22 November 2025, paragraph 16). Schedule the draws here, with paper slips or on screen, and Rahat emails every family in them; put the notice on the school's notice board too. With slips: print them, hold the draw, then record the order they came out in. On screen: the parents make a number in the hall and Rahat orders the children from it, which anyone can check afterwards on the school's admissions page. The list follows the order. A draw is fixed: a mistake is put right by holding it again, with a reason.`,
    noScheme: "This session has no published entry-level scheme, so there are no draws.",
    noSessions: "No sessions yet. The admin adds them in School set-up.",
    session: "Session",
    klass: t.Class,
    adminNote: "The office schedules and records the draws; as the admin you can see them.",
    lists: "Lists",
    checkClaims: "Checking claims",

    state: {
      unchecked: (n: number) => `${n === 1 ? "1 claim is" : `${n} claims are`} still to check in this ${t.Class}. Draws are scheduled once every claim is settled.`,
      notBuilt: `Build this ${t.Class}'s list first: it shows which draws are needed.`,
      none: `This ${t.Class}'s list needs no draw.`,
      published: `This ${t.Class}'s list is published, so its draws are fixed.`,
    },

    block: (b: DrawBlock) => (b.kind === "lottery" ? `${groups[b.seatGroup]}: the lottery` : `${groups[b.seatGroup]}: tied at ${b.points} points`),
    blockSeats: (b: DrawBlock) => (b.seatGroup === "general" ? "the general seats" : groups[b.seatGroup].replace(/^Seats/, "the seats")),

    schedule: {
      heading: "Schedule the draws",
      headingMove: "Move the draws not held yet",
      needed: (n: number) => (n === 1 ? "The list needs a draw that isn't scheduled yet:" : `The list needs ${n} draws that aren't scheduled yet:`),
      intro: "All of them are held at one time and place, and Rahat emails every family in them.",
      introMove: "A new time or place is emailed to every family again.",
      date: "Date",
      time: "Time",
      place: "Where",
      placeHint: "Such as the school hall. Parents are welcome to attend.",
      method: "How it is held",
      methods: {
        physical: { label: "With paper slips", description: "Printed slips, shown to the parents and drawn from a box; you record the order they come out in." },
        on_screen: {
          label: "On screen",
          description: "On a projector or a screen in the hall: the parents make a number, such as by picking numbered tokens, and Rahat orders the children from it.",
        },
      },
      button: "Schedule and email the families…",
      ask: (when: string, place: string, onScreen = false) =>
        `Schedule the draws for ${when}, at ${place}, ${onScreen ? "on screen" : "with paper slips"}, and email every family in them?`,
      shortNotice: "That is less than two days away: Delhi asks for at least two days' notice.",
      yes: "Schedule and email",
      cancel: "Cancel",
      done: (sent: number, failed: number) =>
        failed === 0
          ? `Scheduled. Emailed ${families(sent)}.`
          : sent === 0
            ? `Scheduled, but couldn't email ${theFamilies(failed)}, so tell them another way.`
            : `Scheduled. Emailed ${families(sent)}; couldn't email ${families(failed)}, so tell them another way.`,
    },

    draw: {
      when: (when: string, place: string) => `${when}, at ${place}`,
      notice: (sent: number, failed: number, at: string) =>
        failed === 0
          ? `Notice emailed to ${families(sent)} on ${at}.`
          : sent === 0
            ? `The notice couldn't be emailed to ${theFamilies(failed)} on ${at}.`
            : `Notice emailed to ${families(sent)} on ${at}; couldn't email ${families(failed)}.`,
      noNotice: "No notice emailed yet.",
      scheduledBy: (name: string) => `Scheduled by ${name}.`,
      slips: "Print the slips",
      children: (n: number) => (n === 1 ? "1 slip" : `${n} slips`),
      twins: "twins, one slip",
      notYet: (day: string) => `You can record it from ${day}, once it has been held.`,
      record: "Record the draw",
      recordAgain: "Record it again…",
      /** How it is held (step 20). */
      held: { physical: "With paper slips.", on_screen: "On screen: the parents make a number in the hall." },
      screen: "Hold the draw on screen →",
      screenAgain: "Draw it again on screen…",
      screenNotYet: (day: string) => `You can hold it on screen from ${day}.`,
    },

    recorder: {
      intro: "As each slip is read out, press that child. Every slip is drawn, so the whole waiting list has its order.",
      left: "Slips not drawn yet",
      drawn: "Drawn, in order",
      none: "None yet.",
      undo: "Take back the last",
      heldOn: "Held on",
      heldAt: "at",
      video: "Where the video is kept",
      videoHint: "Such as \"Office cupboard, DVD 2027-01\" or a link. Delhi has the school keep the footage.",
      present: "Who was present",
      presentHint: "Optional. The parents and staff there, by name.",
      reason: "Why it is recorded again",
      reasonHint: "Kept with both results. The newer one counts.",
      save: "Check and save the order…",
      ask: "Save this order? A saved draw is fixed: a mistake is put right only by recording it again, with a reason.",
      yes: "Save the order",
      cancel: "Cancel",
      done: "Saved. The list follows this order now.",
    },

    result: {
      heading: "The order drawn",
      held: (when: string) => `Held ${when}.`,
      recorded: (name: string | null, when: string) => `Recorded ${when}${name ? ` by ${name}` : ""}.`,
      video: (where: string) => `Video: ${where}`,
      present: (who: string) => `Present: ${who}`,
      earlier: "Recorded before",
      replaced: (reason: string) => `Recorded again because: ${reason}`,
      number: (n: string) => `Drawn on screen with the number ${n}.`,
    },

    /** The draw held on screen, for a projector in the hall (step 20). */
    screen: {
      title: "Draw on screen",
      back: "← Draws of lots",
      notFound: "This draw is not here. Go back to the draws.",
      slipsMethod: "This draw is held with paper slips. Record it on the draws page.",
      published: "The list is published, so this draw is fixed.",
      notYet: (day: string) => `This draw is held on ${day}.`,
      inDraw: (n: number) => (n === 1 ? "1 child in this draw" : `${n} children in this draw`),
      inDrawHint: "In order of reference number. Twins are drawn together.",
      before: "Before the draw",
      video: "Where the video is kept",
      videoHint: "Such as \"Office cupboard, DVD 2027-01\" or a link. Delhi has the school keep the footage.",
      present: "Who was present",
      presentHint: "Optional. The parents and staff there, by name.",
      reason: "Why it is drawn again",
      reasonHint: "Kept with both results, which both stay on the school's admissions page. The newer one counts.",
      number: "The number the parents made",
      numberHint: "Six to twelve digits. For example, parents pick one token from each of six boxes numbered 0 to 9, and read the digits out in order.",
      draw: "Draw…",
      ask: (n: string) => `Draw with the number ${n}? The order is saved at once: it can be drawn again only with a reason, and both stay on the school's admissions page.`,
      yes: "Draw",
      cancel: "Cancel",
      heading: "The order drawn",
      with: (n: string, when: string) => `Drawn with the number ${n}, ${when}.`,
      check: "Anyone can check this order on the school's admissions page, from the number: Rahat orders the children by the SHA-256 of the number, a colon and each reference number, smallest first.",
      again: "Draw it again…",
    },

    slipsPage: {
      title: "Slips for the draw",
      back: "← Draws of lots",
      print: "Print the slips",
      intro: "Cut along the dashed lines. Show the slips to the parents before they go into the box.",
      twins: "Twins: one slip",
    },

    errors: {
      notAllowed: "Only the staff who admit children schedule and record draws.",
      signIn: "Your sign-in has ended. Sign in again.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      couldntSave: "Couldn't save. Try again in a moment.",
      unchecked: `Some claims in this ${t.Class} are still to check. Settle them in Checking claims first.`,
      published: "This list is published and fixed. Reload the page.",
      none: "The list needs no draw now. Reload the page.",
      when: "Choose a date and time to come.",
      place: "Say where the draw is held.",
      early: "A draw is recorded on or after its day, once it has been held.",
      order: "Draw every slip, each once, before saving. Reload the page if the children in the draw have changed.",
      video: "Say where the video is kept.",
      reason: "Say why the draw is recorded again.",
      gone: "This draw is no longer here. Reload the page.",
      method: "This draw is held the other way: with paper slips on the draws page, or on its screen. Reload the page.",
      number: "Type the number the parents made: six to twelve digits.",
    },
  };
}

export type DrawsCopy = ReturnType<typeof drawsCopy>;
