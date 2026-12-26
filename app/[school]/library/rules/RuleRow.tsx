"use client";

/**
 * One row of the Loan rules page: its three numbers. While any of them is
 * typed all three are required, so the browser points at the empty box and
 * nothing typed in the other rows is lost to a refused save.
 */

import { useState } from "react";
import Input from "@/components/ui/Input";
import { boxName, RULE_BOXES, RULE_LIMITS, type Rule, type RuleKey } from "@/lib/library/rules";
import { RULES_WORDS as W } from "@/lib/library/words";

export function RuleRow({ id, name, note, rule }: { id: RuleKey; name: string; note: string | null; rule: Rule | null }) {
  const [typed, setTyped] = useState<Record<keyof Rule, string>>({
    days: String(rule?.days ?? ""),
    books: String(rule?.books ?? ""),
    renewals: String(rule?.renewals ?? ""),
  });
  const started = RULE_BOXES.some((box) => typed[box] !== "");
  return (
    <tr className="border-t border-border">
      <th scope="row" className="px-5 py-2.5 font-medium text-text">
        {name}
        {note ? <span className="ml-2 font-normal text-muted">{note}</span> : null}
      </th>
      {RULE_BOXES.map((box) => (
        <td key={box} className="px-5 py-2.5">
          <Input
            name={boxName(box, id)}
            type="number"
            inputMode="numeric"
            min={RULE_LIMITS[box][0]}
            max={RULE_LIMITS[box][1]}
            required={started}
            value={typed[box]}
            onChange={(e) => setTyped({ ...typed, [box]: e.target.value })}
            aria-label={W.boxOf(W.boxes[box], name)}
            className="max-w-[7rem]"
          />
        </td>
      ))}
    </tr>
  );
}
