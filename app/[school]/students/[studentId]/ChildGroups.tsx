/**
 * The child's house, clubs and teams, beside their Class and Section, for
 * every member of staff: a line for each kind they are in, each group opening
 * its own page. A child who is in none has no such line, since many schools
 * keep no houses.
 */

import { STUDENT_GROUP_KINDS } from "@/lib/school/student-groups";
import type { Terms } from "@/lib/terms";
import ColourSpot from "../../admin/clubs/ColourSpot";
import { groupCopy } from "../../clubs/copy";
import type { ChildGroup } from "./groups-read";

export default function ChildGroups({ school, groups, terms }: { school: string; groups: readonly ChildGroup[]; terms: Terms }) {
  const copy = groupCopy(terms);
  return STUDENT_GROUP_KINDS.map((kind) => {
    const of = groups.filter((g) => g.kind === kind);
    if (of.length === 0) return null;
    return (
      <div key={kind}>
        <dt className="text-muted text-[15px]">{of.length === 1 ? copy.kinds[kind] : copy.kindsMany[kind]}</dt>
        {of.map((g) => (
          <dd key={g.id} className="mt-0.5 text-text text-[18px] [overflow-wrap:anywhere]">
            {g.colour ? <ColourSpot colour={g.colour} /> : null}
            <a href={`/${school}/clubs/${g.id}`} className="underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
              {g.name}
            </a>
            {g.post ? <span className="text-muted">{`, ${copy.captains.inWords[g.post]}`}</span> : null}
          </dd>
        ))}
      </div>
    );
  });
}
