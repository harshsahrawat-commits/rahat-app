"use client";

/**
 * The school's own late fee on the Loan rules page: none, an amount for each
 * day late with the most for one book, or one amount for each late book. Only
 * the boxes the choice needs are shown, and what is typed stays when the
 * choice is changed and changed back.
 */

import { useState } from "react";
import { SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { CHARGES, LATE_FEE_LIMITS, type Charged, type LateFee } from "@/lib/library/late-fee";
import { RULES_WORDS as W } from "@/lib/library/words";

export function LateFeeBoxes({ fee }: { fee: LateFee | null }) {
  const [charged, setCharged] = useState<Charged>(fee?.charged ?? "none");
  const [amount, setAmount] = useState(String(fee?.amount ?? ""));
  const [most, setMost] = useState(String(fee?.most ?? ""));
  return (
    <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-5">
      <SelectField id="charged" name="charged" label={W.charged} value={charged} onChange={(e) => setCharged(e.target.value as Charged)} width={WIDTH.short}>
        {CHARGES.map((c) => (
          <option key={c} value={c}>
            {W.charges[c]}
          </option>
        ))}
      </SelectField>
      {charged === "none" ? null : (
        <TextField id="amount" name="amount" type="number" inputMode="decimal" min={0.01} max={LATE_FEE_LIMITS.amount} step={0.01} label={W.amount} hint={W.amountHint[charged]} value={amount} onChange={(e) => setAmount(e.target.value)} required autoComplete="off" width={WIDTH.short} />
      )}
      {charged === "day" ? (
        <TextField id="most" name="most" type="number" inputMode="decimal" min={Number(amount) > 0 ? amount : 0.01} max={LATE_FEE_LIMITS.most} step={0.01} label={W.most} hint={W.mostHint} value={most} onChange={(e) => setMost(e.target.value)} autoComplete="off" width={WIDTH.short} />
      ) : null}
    </div>
  );
}
