/**
 * The words of a school's QR poster page and of the poster itself
 * (docs/admissions.md, step 5), in the school's own words for Class
 * (lib/terms.ts), so the poster can be offered in Hindi later.
 */

import type { Terms } from "@/lib/terms";

export function posterCopy(t: Terms) {
  return {
    back: "← Admissions settings",
    title: "QR poster",
    intro:
      "Print this and put it up where parents will see it: at the gate, the office and reception. Parents scan it with their phone's camera to apply, or to join the waiting list. They don't need to sign in.",
    address: (address: string) => `The code opens ${address}. Your school's web address doesn't change, so a printed poster keeps working.`,
    follows: `What the form offers follows your admissions settings: when a ${t.Class} is full or on the waiting list, parents who choose it join the waiting list.`,
    print: "Print the poster",
    printHint: "A4, portrait. To send it to a print shop, choose “Save as PDF” in the print window.",
    previewLabel: "The poster, as it will print",
    poster: {
      title: "Apply for admission",
      scan: "Scan with your phone's camera",
      orType: "Or type this address",
      note: `No sign-in needed. It takes about ten minutes. If a ${t.Class} is full, you can join its waiting list.`,
      codeLabel: (address: string) => `QR code that opens ${address}`,
      by: "Rahat",
    },
  };
}
