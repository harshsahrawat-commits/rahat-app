/**
 * The shared reads about children, for every member of staff: find a child
 * by name or admission number (and ask "which Aarav?" when two match), and
 * the children of a Section today. They call the Students page's own reads
 * (app/[school]/students/read.ts) under the person's sign-in, so Rahat sees
 * the children the page shows that person, no more (students_select_staff,
 * enrollments_read).
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readSectionChildren, searchChildren, type Reader } from "@/app/[school]/students/read";
import type { Place } from "@/app/[school]/students/place";
import { findSection, noSuchSection, type StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

export type ChildReads = { searchChildren: typeof searchChildren; readSectionChildren: typeof readSectionChildren };

const REAL: ChildReads = { searchChildren, readSectionChildren };

/** Where a child is today, in words the model can repeat: "4-A", "joins 4-A on 2027-04-01". */
export function whereInWords(place: Place): string {
  switch (place.kind) {
    case "in":
      return place.label;
    case "joins":
      return `joins ${place.label} on ${place.on}`;
    case "withdrawn":
      return `withdrawn from ${place.label} on ${place.on}`;
    case "completed":
      return `finished ${place.label} on ${place.on}`;
    case "ended":
      return `was in ${place.label} until ${place.on}`;
    case "never":
      return "not in a Section";
  }
}

export function childrenTools(ctx: StaffToolContext, reads: ChildReads = REAL): AnyRahatTool[] {
  const reader: Reader = { supabase: ctx.db, schoolId: ctx.schoolId };

  const findChild: RahatTool<{ name: string }> = {
    name: "find_child",
    does: "read",
    description:
      "Find children on the school's register by name, part of a name, or admission number. Gives each child's admission number and where they are today. When more than one child matches and the person meant one, ask which.",
    input: z.object({ name: z.string().trim().min(1).max(80).describe("A child's name, part of it, or an admission number") }),
    async run({ name }) {
      const found = await reads.searchChildren(reader, name, ctx.today);
      const children = found.children.map((c) => ({ id: c.id, name: c.name, admissionNo: c.admissionNo, where: whereInWords(c.place) }));
      return {
        output: { children, ...(found.more ? { more: "More children match than these. Ask for more of the name." } : {}) },
        line: children.length === 1 ? "1 child found" : `${children.length}${found.more ? "+" : ""} children found`,
      };
    },
  };

  const sectionChildren: RahatTool<{ section: string }> = {
    name: "section_children",
    does: "read",
    description: "The children in one Section today, in roll order, with their roll and admission numbers.",
    input: z.object({ section: z.string().trim().min(1).max(40).describe('The Section\'s label as the school writes it, such as "4-A"') }),
    async run({ section }) {
      const sections = await ctx.sections();
      const found = findSection(sections, section);
      if (!found) return noSuchSection(sections, section);
      const children = await reads.readSectionChildren(reader, found.id, ctx.today);
      return {
        output: {
          section: found.label,
          count: children.length,
          children: children.map((c) => ({ name: c.name, rollNo: c.rollNo, admissionNo: c.admissionNo })),
        },
        line: `${children.length} ${children.length === 1 ? "child" : "children"} in ${found.label}`,
      };
    },
  };

  return [findChild, sectionChildren];
}
