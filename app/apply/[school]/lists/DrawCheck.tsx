"use client";

/**
 * Checking a draw held on screen (docs/admissions.md, step 20), on the
 * school's public page: repeats the order from the draw's number in the
 * visitor's own browser, the way Rahat drew it (screenOrder: SHA-256 of
 * "<number>:<reference>", smallest first), and says whether it gives the
 * order shown. Nothing is sent anywhere.
 */

import { useState } from "react";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { screenOrder } from "@/lib/admissions/entry-draws";
import type { Terms } from "@/lib/terms";
import { publicListsCopy } from "./copy";

export default function DrawCheck({ number, references, terms }: { number: string; references: string[]; terms: Terms }) {
  const words = publicListsCopy(terms).held;
  const [state, setState] = useState<"idle" | "checking" | "matches" | "differs" | "cannot">("idle");
  const check = async () => {
    setState("checking");
    try {
      const again = await screenOrder(number, references);
      setState(again.every((r, i) => r === references[i]) ? "matches" : "differs");
    } catch {
      setState("cannot");
    }
  };
  return (
    <div className="no-print flex flex-col items-start gap-2">
      <SecondaryButton type="button" busy={state === "checking"} onClick={check}>
        {state === "checking" ? words.checking : words.check}
      </SecondaryButton>
      <p role="status" className="text-[15px] text-text">
        {state === "matches" ? words.matches(number) : state === "differs" ? words.differs(number) : state === "cannot" ? words.cannot : ""}
      </p>
    </div>
  );
}
