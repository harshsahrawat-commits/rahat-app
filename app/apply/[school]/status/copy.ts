/**
 * The words of an application's own page (docs/admissions.md, step 18): the
 * reference and the private code open it; it says how the application
 * stands, and for Nursery, KG and Class I the child's points, the place on
 * the first list and the questions to the school. For parents, mostly on
 * phones; Class and Section come from the school's own words (lib/terms.ts).
 */

import type { ListGroup, Round } from "@/lib/admissions/entry-lists";
import type { ApplicationStatus } from "@/lib/admissions/status-view";
import type { Terms } from "@/lib/terms";

/** Each list as a sentence names it. */
const LIST: Record<Round, string> = { first: "first list", second: "second list", later: "later list" };

export function statusCopy(t: Terms) {
  const seats: Record<ListGroup, string> = {
    general: "the general seats",
    sibling: "the seats for brothers and sisters",
    alumni: "the seats for children of former students",
    staff_child: "the seats for children of the school's staff",
  };
  return {
    title: "Check your application",
    intro: `Type the reference number and the private code from the email the school sent when you applied. They open your application's own page: how it stands and, for the entry ${t.Classes}, your child's points.`,
    back: "← Apply for admission",
    reference: "Reference number",
    referenceHint: "Such as ADM-7F3A-91C2.",
    code: "Private code",
    codeHint: "Eight letters and numbers, such as K7QM-2XDP.",
    show: "Show my application",
    showing: "One moment…",
    unknown: "That reference number and code don't match an application at this school. Check both, or ask for a new code below.",
    rateLimited: "Too many tries just now. Please wait a few minutes and try again.",
    failed: "Couldn't reach Rahat just now. Try again in a moment.",
    // The "I'm not a robot" check before a new code is emailed (#349).
    robotCheck: "We couldn't check that you're a person. Try again in a moment, or use another browser.",

    lost: {
      heading: "Lost the code?",
      body: "Rahat emails a new one to the address you chose for your Rahat sign-in. It replaces the old code.",
      button: "Email me a new code",
      sending: "Sending…",
      done: "If that reference number is right, a new code is on its way to the family's email. It replaces the old one.",
      needReference: "Type the reference number first.",
    },

    view: {
      forWhat: (klass: string, session: string) => `${klass}, ${session}`,
      reference: (r: string) => `Reference ${r}`,
      status: {
        submitted: (day: string) => `Received on ${day}. The school's office will look at it.`,
        under_review: () => "The school's office is looking at it.",
        waiting_list: () => "On the waiting list. If a seat opens, the school's office will contact you.",
        offered: () => "Offered a seat. The school's office will contact you to complete the admission.",
        declined: () => "The school is not able to offer a place.",
        withdrawn: () => "Withdrawn.",
        accepted: () => "Admitted. The school has given your family a Rahat sign-in.",
      } satisfies Record<ApplicationStatus, (day: string) => string>,
      note: (n: string) => `The school's note: ${n}`,
      another: "Look at another application",
    },

    points: {
      heading: "Your child's points",
      intro: "The school checks each claim against the proof you uploaded. A claim that isn't proved counts no points.",
      claim: "Claim",
      check: "The school's check",
      points: "Points",
      accepted: "Accepted",
      refused: (reason: string) => `Not accepted: ${reason}`,
      unchecked: "Being checked",
      total: (n: number) => `Points as they stand: ${n}.`,
      group: (g: ListGroup) => `Applied for ${seats[g]}.`,
    },
    /** Each criterion, as the family's form named it. */
    claims: {
      distance: "Distance from home",
      sibling: "Brother or sister at the school",
      alumni: "Parent studied here",
      staff_child: "Parent works here",
      girl_child: "Girl child",
      birth_order: "First or second child",
      single_parent: "Single parent",
      own_community: "Community",
    } as Record<string, string>,
    /** Why a claim wasn't accepted, as a parent reads it (the office's own note stays with the school). */
    reasons: {
      no_proof: "no proof was uploaded",
      unreadable: "the proof couldn't be read",
      name_mismatch: "the name doesn't match",
      address_mismatch: "the address doesn't match the form",
      original_mismatch: "the original paper didn't match the copy uploaded",
      not_accepted_document: "it isn't a document the school accepts",
      not_found: "the school's records don't show it",
      outside_bands: "the locality is outside every distance band",
      other: "ask the school's office",
    } as Record<string, string>,

    /** The child's latest list (steps 17, 21a and 21b); `next`: another list follows it. */
    list: {
      offered: (r: Round, group: ListGroup) => `On the ${LIST[r]}: offered a seat in ${seats[group]}.`,
      waiting: (r: Round, group: ListGroup, place: number) => `On the ${LIST[r]}: waiting list ${place} for ${seats[group]}.`,
      ahead: (day: string) => `The first list goes up on ${day}.`,
      offeredBy: (r: Round, group: ListGroup, day: string) =>
        `On the ${LIST[r]}: offered a seat in ${seats[group]}. To complete the admission, come to the school's office by ${day} with the original papers for your claims; a seat not taken by then passes to the waiting list.`,
      ended: {
        original_mismatch: (claim: string, next = true) =>
          `The offer of a seat was withdrawn: the original paper for "${claim}" didn't match the copy uploaded. That claim counts no points, and your child stays on the waiting list${next ? " for the next list" : ""}.`,
        lapsed: (day: string) => `The time to complete the admission ended on ${day}, so the offer has lapsed.`,
        turned_down: () => "You turned the offered seat down.",
      },
      see: "See the lists →",
    },

    questions: {
      heading: "Questions about the points",
      intro: `For the entry ${t.Classes}, families have days after each list to ask the school about the points. The school's office answers by email, and the answer shows here too.`,
      window: (from: string, until: string | null) => (until && until !== from ? `You can ask between ${from} and ${until}.` : `You can ask on ${from}.`),
      openNow: (until: string | null) => (until ? `You can ask now, until ${until}.` : "You can ask today."),
      none: "The school hasn't set days for questions.",
      label: "Your question",
      hint: "Up to 1,000 characters. Say which claim you mean.",
      send: "Send the question",
      sending: "Sending…",
      sent: "Sent. The school's office will answer by email.",
      asked: (day: string) => `Asked ${day}`,
      waiting: "Waiting for the school's answer.",
      answered: (day: string) => `The school's answer, ${day}:`,
      tooMany: "Three questions are waiting for an answer already. Please wait for the school's answers.",
      closed: "The days for questions are over for now.",
      empty: "Write your question first.",
    },
  };
}

export type StatusCopy = ReturnType<typeof statusCopy>;
