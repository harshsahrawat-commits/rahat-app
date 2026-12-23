"use client";

/**
 * "Your columns", under a salary sheet's reading
 * (docs/adapting-plan.md, section 5.2; pull request A3): each column Rahat
 * knew, with what it holds, for a member of the Rahat team to change where
 * Rahat guessed wrongly and read the sheet again. The new reading is kept
 * and the old one set aside (app/actions/case-reading.ts). Only headings
 * are ever read: no person's name or pay is copied from the sheet.
 */

import { useState } from "react";
import { readCaseSource, type ReadField } from "@/app/actions/case-reading";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField } from "@/app/[school]/admin/ui/fields";
import { SHEET_WORDS } from "@/lib/pay/sheet-words";
import { ROLES, type Role } from "@/lib/pay/sheet";
import { READ_COPY } from "../../reading-copy";
import { useCaseAction } from "../../useCaseAction";

const words = READ_COPY.salary;

export default function SalaryColumns({ slug, sourceId, columns }: { slug: string; sourceId: string; columns: readonly { letter: string; heading: string; role: Role }[] }) {
  const [roles, setRoles] = useState<Role[]>(columns.map((c) => c.role));
  const { pending, any, run } = useCaseAction<ReadField>();
  const changed = roles.some((r, i) => r !== columns[i]?.role);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || !changed) return;
        run(() => readCaseSource(slug, { sourceId, reader: "salary_sheet", roles }));
      }}
      className="mt-8 border-t border-border pt-6"
    >
      <h4 className="text-[18px] font-semibold text-text">{words.title}</h4>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.lead}</p>
      <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 min-[1800px]:grid-cols-3">
        {columns.map((c, i) => (
          <SelectField
            key={i}
            id={`salary-column-${i}`}
            label={words.holds(c.letter, c.heading)}
            value={roles[i]}
            onChange={(e) => setRoles((now) => now.map((r, j) => (j === i ? (e.target.value as Role) : r)))}
            width="w-full"
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {SHEET_WORDS.roles[role]}
              </option>
            ))}
          </SelectField>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SecondaryButton type="submit" busy={pending || !changed}>
          {pending ? READ_COPY.ask.busy : words.submit}
        </SecondaryButton>
        {pending ? (
          <p role="status" className="text-[15px] text-muted">
            {READ_COPY.ask.reading}
          </p>
        ) : null}
      </div>
      {any ? (
        <p role="alert" className="mt-2 text-[15px] text-primary-hover">
          {any}
        </p>
      ) : null}
    </form>
  );
}
