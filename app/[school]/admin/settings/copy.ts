/**
 * The words of the Settings page (docs/school-architecture.md, part 10,
 * "Settings"): the school's word for Class, its word for Section, and its
 * pass mark. The actions in app/actions/setup-settings.ts return these too, so
 * a refusal reads the same wherever it is shown.
 *
 * HONEST ABOUT WHAT A SETTING DOES TODAY. In step 3 only School set-up reads
 * the words for Class and Section, and nothing reads the pass mark: the
 * results pages still use their own built-in 40% and 33% until step 6
 * rebuilds them. Nothing reads the board or the UDISE code either; the
 * school's name is shown to parents. The notes below say exactly that, and
 * must change when it stops being true.
 */

import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { UDISE_DIGITS } from "./details";
import type { ClassRename } from "./rename";

/**
 * A card's heading from the words it offers: "Class, Grade or Standard",
 * "Section or Division". Built from the registry (lib/settings/registry.ts),
 * so a word added there is offered and named here at once. Kept outside
 * settingsCopy() because it names the registry's words, not the school's.
 */
export function choiceHeading(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

export function settingsCopy(t: Terms) {
  /** Said on both word cards: nothing outside School set-up reads the words yet. */
  const setUpOnly =
    "For now this changes the words in School set-up only. Other pages in Rahat still say Class and Section.";

  return {
    title: "Settings",
    intro: "Your school's details, and choices that apply to your whole school.",
    details: {
      heading: "School details",
      name: "School name",
      nameHint: "As parents know it. Parents see it beside their child's details.",
      board: "Board",
      boardHint: "Tap one, or type your school's own.",
      suggestions: "Suggestions for the board",
      udise: "UDISE code",
      udiseHint: `Your school's ${UDISE_DIGITS}-digit code.`,
      optional: "Optional",
      notUsed: "Rahat keeps your board and UDISE code but does not use them yet. Nothing in Rahat changes when you fill them in.",
      saved: "Saved.",
      errors: {
        nameMissing: "Write your school's name.",
        nameTooLong: `That name is too long. Keep it to ${FIELD_LIMITS.schoolName} letters or fewer.`,
        boardTooLong: `That is too long for a board. Keep it to ${FIELD_LIMITS.board} letters or fewer.`,
        notUdise: `A UDISE code is ${UDISE_DIGITS} digits. Check it, or leave it empty.`,
      },
    },
    classWord: {
      legend: `What your school calls each year of school, such as ${t.Class} VIII`,
      /** `next`: the words as they will be once this word is saved. */
      preview: (next: Terms) =>
        `School set-up will say "${next.Classes} and ${next.Sections}" and "Add a ${next.Class}". "Class teacher" and "co-class teacher" keep their names.`,
      setUpOnly,
      /** The checkbox that renames the Classes named with the old word, with the first and last as examples. */
      renameLabel: (renames: readonly ClassRename[]) => {
        if (renames.length === 0) return "";
        const first = renames[0];
        const last = renames[renames.length - 1];
        if (renames.length === 1) return `Also rename ${first.from} to ${first.to}`;
        if (renames.length === 2) {
          return `Also rename 2 ${t.Classes}, from ${first.from} and ${last.from} to ${first.to} and ${last.to}`;
        }
        return `Also rename ${renames.length} ${t.Classes}, from ${first.from} … ${last.from} to ${first.to} … ${last.to}`;
      },
      /** Shown when the admin unticks the renaming. */
      keepNames: (next: Terms, example: string) =>
        `Your ${next.Classes} keep their names, such as ${example}. You can rename them in ${next.Classes} and ${next.Sections}.`,
      saved: "Saved.",
      savedRenamed: (count: number, next: Terms) =>
        count === 1 ? `Saved. 1 ${next.Class} renamed.` : `Saved. ${count} ${next.Classes} renamed.`,
      errors: {
        taken: (r: ClassRename) =>
          `There is already a ${t.Class} called ${r.to}, so ${r.from} cannot become ${r.to}. Rename one of them in ${t.Classes} and ${t.Sections} first, or save without renaming.`,
        tooLong: (r: ClassRename) =>
          `${r.to} would be too long for a ${t.Class}'s name. Shorten ${r.from} in ${t.Classes} and ${t.Sections} first, or save without renaming.`,
      },
    },
    sectionWord: {
      legend: `What your school calls each group of a ${t.Class}, such as the B in IV-B`,
      /** `label`: one of the school's own Section labels, or an example. */
      preview: (next: Terms, label: string) =>
        `School set-up will say "${next.Classes} and ${next.Sections}". Labels such as ${label} stay as they are.`,
      exampleLabel: "IV-A",
      setUpOnly,
    },
    passMark: {
      heading: "Pass mark",
      current: (percent: number | null) => (percent === null ? "No pass mark set" : `Pass mark: ${percent}%`),
      label: "Pass mark",
      hint: "A whole number from 1 to 100, as a percentage.",
      /** Beside the box; hidden from screen readers, as the hint says it. */
      suffix: "%",
      note: "Rahat does not use this yet. Until results pages are rebuilt, the analysis page still lists students below 40%, and remark drafts still use 33%. After that, they use this pass mark, and show no pass line while none is set.",
      remove: "Remove the pass mark",
      removing: "Removing…",
      removed: "Pass mark removed.",
    },
    errors: {
      notAnOption: "Choose one of the words offered.",
      notWholeNumber: "Write the pass mark as a whole number, such as 33.",
      outOfRange: "The pass mark must be from 1 to 100.",
    },
  };
}

export type SettingsCopy = ReturnType<typeof settingsCopy>;
