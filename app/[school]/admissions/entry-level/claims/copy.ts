/**
 * The words of the claims page (docs/admissions.md, step 15): checking the
 * claims on entry-level applications before the lists. Class and Section come
 * from the school's own words (lib/terms.ts). Plain sentences; a refusal says
 * what to do next.
 */

import type { ClaimFilter, Reason } from "@/lib/admissions/entry-claim-checks";
import type { DetailKey } from "@/lib/admissions/entry-claims";
import type { Terms } from "@/lib/terms";

export function claimsCopy(t: Terms) {
  return {
    title: "Checking claims",
    back: "← Entry-level admissions",
    intro: `A claim's points count only once it is accepted, so every claim on the entry-level applications needs a decision before the lists. Rahat settles what its own records can: a girl child, a brother or sister at the school, a parent on its staff, and a claim whose proof never arrived. You read the uploaded proofs and place a locality a family typed in a distance band. Originals are seen when a child is offered a seat.`,
    noScheme: "This session has no published entry-level scheme, so there are no claims to check.",
    lists: "Once every claim is settled, build the lists →",
    noSessions: "No sessions yet. The admin adds them in School set-up.",
    session: "Session",
    klass: t.Class,
    counts: {
      unchecked: (n: number) => (n === 1 ? "1 claim to check" : `${n} claims to check`),
      accepted: (n: number) => `${n} accepted`,
      refused: (n: number) => `${n} refused`,
    },
    filters: { to_check: "To check", refused: "Refused", accepted: "Accepted" } satisfies Record<ClaimFilter, string>,
    run: {
      button: "Check against Rahat's records",
      hint: "Settles the claims Rahat's own records can decide. Run it again when new applications arrive: it never changes a decision already made.",
      done: (accepted: number, refused: number, left: number) =>
        `Done: ${accepted} accepted and ${refused} refused by Rahat's records; ${left === 1 ? "1 claim is" : `${left} claims are`} left for you.`,
    },
    adminNote: "The office checks claims; as the admin you can see them.",
    empty: {
      to_check: `Nothing left to check in this ${t.Class}.`,
      refused: "No claims refused.",
      accepted: "No claims accepted yet.",
    } satisfies Record<ClaimFilter, string>,
    range: (from: number, to: number, total: number) => `${from} to ${to} of ${total}`,
    earlier: "← Earlier",
    later: "Later →",
    card: {
      openApplication: "Open the application",
      claimed: "Claimed",
      points: (n: number) => (n === 1 ? "1 point" : `${n} points`),
      groupOnly: (group: string) => `No points: it lets the child apply in the ${group.toLowerCase()}`,
      typed: (name: string) => `${name}, typed by the family: not in your list`,
      fromGender: "From the child's gender",
      details: { name: "Name", section: t.Section, parent: "Parent", year: "Left in", post: "Post" } satisfies Record<DetailKey, string>,
      relations: { father: "Father", mother: "Mother", guardian: "Guardian" } as Record<string, string>,
      fromForm: "From the form",
      address: "Address",
      parents: "Parents",
      group: "Applying in",
      groups: {
        general: "General seats",
        sibling: "Seats for brothers and sisters",
        alumni: "Seats for children of former students",
        staff_child: "Seats for children of the school's staff",
      } as Record<string, string>,
      findings: {
        girl: "The child is a girl, from the form.",
        sibling_found: (found: string) => `Rahat's records: ${found}, with a parent's mobile or email from this form.`,
        sibling_other_family: (found: string) => `Rahat's records: ${found}, but in a family with other contacts. Check with the family.`,
        sibling_not_found: "Rahat's records: no child of that name at the school with a parent's mobile or email from this form.",
        staff_found: (found: string) => `Rahat's records: ${found} is on the school's staff, with a mobile or email from this form.`,
        staff_not_found: "Rahat's records: no member of staff has this parent's mobile or email.",
        no_proof: "No proof was uploaded.",
      },
      proof: "Proof",
      noProof: "No proof uploaded.",
      schoolRecords: "Checked in the school's own records: no paper is needed.",
      open: "Open",
      openLabel: (what: string) => `Open ${what}`,
      page: (n: number) => `page ${n}`,
      linkNote: "Each proof's link works for ten minutes; reload the page for new ones.",
      couldntOpen: "Couldn't make a link to the proof just now; reload the page.",
      accept: "Accept",
      acceptPlaced: "Accept in this band",
      band: "Place it in a band",
      bandChoose: "Choose a band",
      bandOption: (band: string, points: number) => `${band}: ${points} points`,
      refuse: "Refuse…",
      reason: "Why",
      reasonChoose: "Choose a reason",
      note: "A note",
      noteHint: "Optional. Kept with the claim, for a parent's question later.",
      optional: "Optional",
      confirmRefuse: "Refuse the claim",
      cancel: "Cancel",
      undo: "Put back to check",
      byRahat: (when: string) => `Settled by Rahat's records, ${when}`,
      by: (name: string, when: string) => `By ${name}, ${when}`,
      byFormer: (when: string) => `By a former member of staff, ${when}`,
      refused: (reason: string) => `Refused: ${reason}`,
      accepted: "Accepted",
      placed: (band: string, points: number) => `Placed in ${band}: ${points} points`,
      noteShown: (note: string) => `Note: ${note}`,
    },
    reasons: {
      no_proof: "No proof",
      unreadable: "The proof can't be read",
      name_mismatch: "The name doesn't match the form",
      address_mismatch: "The address doesn't match the form",
      original_mismatch: "The original didn't match the upload",
      not_accepted_document: "Not a document the school accepts",
      not_found: "Not found in the school's records",
      outside_bands: "Outside every distance band",
      other: "Another reason (say which in the note)",
    } satisfies Record<Reason, string>,
    errors: {
      notAllowed: "Only the staff who admit children check claims.",
      signIn: "Your sign-in has ended. Sign in again.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      couldntSave: "Couldn't save. Try again in a moment.",
      moved: "Someone decided this claim a moment ago. Reload the page to see it.",
      invalid: "That decision doesn't fit this claim. Reload the page.",
      gone: "This claim is no longer here. Reload the page.",
      reason: "Choose why the claim is refused.",
      band: "Choose the band the locality is in, or refuse it as outside every band.",
      noteTooLong: "Keep the note to 300 characters.",
    },
  };
}

export type ClaimsCopy = ReturnType<typeof claimsCopy>;
