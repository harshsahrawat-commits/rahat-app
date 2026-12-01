/**
 * Signing, in "Waiting for you" (the signing tail's S2b;
 * docs/documents.md, section 4, "Signing"): for a signer whose turn it is, "Sign:
 * Transfer certificate, Aarav Kumar", as which role and sent by whom; for the
 * issuer, once everyone has signed and their tap completes it, "Complete:
 * …"; and for the issuer, when a signer's last day has passed, "A signer has
 * left: …", since her post's next holder signs in her place (L7a). Each opens the signing's page (signings_waiting_for_me(), migration
 * 20261111060000). A signing has no deadline, so its item counts from the
 * day it was sent and says how long it has waited.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { SIGNING_SCREEN_WORDS as w } from "@/lib/documents/words";
import type { WaitingItem } from "./items";

/** A signing waiting for the person: their signature, or their tap. */
export type SigningToDo = {
  signingId: string;
  title: string;
  /** passed: on the issuer's own signing, a signer's last day has passed and her post's next holder signs (L7a). */
  waitingFor: "sign" | "complete" | "passed";
  role: string | null;
  sentByName: string;
  sentAt: string;
};

export function signingItem(slug: string, s: SigningToDo): WaitingItem {
  const href = `/${slug}/signing/${s.signingId}`;
  const arrivedOn = istDayOf(s.sentAt);
  if (s.waitingFor === "passed") {
    return {
      key: `signing:${s.signingId}:passed`,
      what: w.itemPassed(s.title),
      detail: w.itemPassedAs(s.role ?? ""),
      dueOn: null,
      arrivedOn,
      arrived: "Sent",
      urgent: false,
      href,
      action: w.itemOpenPassed,
    };
  }
  const signing = s.waitingFor === "sign";
  return {
    key: `signing:${s.signingId}:${s.waitingFor}`,
    what: signing ? w.itemSign(s.title) : w.itemComplete(s.title),
    detail: signing ? w.itemAs(s.role ?? "", s.sentByName) : w.itemEveryone,
    dueOn: null,
    arrivedOn,
    arrived: "Sent",
    urgent: false,
    href,
    action: signing ? w.itemOpenSign : w.itemOpenComplete,
  };
}
