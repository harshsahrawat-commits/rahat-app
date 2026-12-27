/**
 * The words of the Classes and Sections pages (docs/school-architecture.md,
 * part 5), in the school's own words for Class and Section (lib/terms.ts). The
 * actions in app/actions/setup-classes.ts return these too, so a refusal reads
 * the same wherever it is shown.
 *
 * Plain apostrophes, sentence case, no exclamation marks. Class and Section
 * always come from the terms, with their capitals.
 */

import { FIELD_LIMITS } from "@/lib/text-input";
import type { Terms } from "@/lib/terms";
import type { NumberStyle } from "@/lib/school/usual-classes";
import { andList } from "../subjects/copy";
import {
  CAPACITY_RANGE,
  MAX_NAMES_AT_ONCE,
  counted,
  ordinal,
  type ClassFieldsCheck,
  type SectionFieldsCheck,
  type SectionNames,
} from "./helpers";

export function classesCopy(t: Terms) {
  const sections = (n: number) => counted(n, t.Section, t.Sections);

  const errors = {
    nameMissing: "Give it a name, such as Nursery.",
    nameTooLong: `That name is too long. Keep it to ${FIELD_LIMITS.classLevelName} letters or fewer.`,
    shortMissing: "Give it a short name, such as IV or Nursery.",
    shortTooLong: `That short name is too long. Keep it to ${FIELD_LIMITS.classShortName} letters or fewer.`,
    levelMissing: "Choose which year of school this is, or None of these.",
    nameTaken: (name: string) => `There is already a ${t.Class} called ${name}.`,
    shortTaken: (short: string, other: string) =>
      `${other} already has the short name ${short}. Each ${t.Class} needs its own, so that ${t.Section} labels differ.`,
    shortTakenUnknown: (short: string) =>
      `Another ${t.Class} already has the short name ${short}. Each ${t.Class} needs its own, so that ${t.Section} labels differ.`,
    gone: `That ${t.Class} no longer exists.`,
    placeGone: `The ${t.Class} you chose to put it after no longer exists. Choose again.`,
    notPlaced: (name: string) =>
      `${name} was added, but not in the place you chose. Use Reorder to move it.`,
    orderNotSaved: "The new order was not fully saved. Check the list, and save the order again.",
    listChanged: `Your ${t.Classes} changed somewhere else while you were putting them in order, so nothing was saved. The list now includes that change, with any new ${t.Class} at the end. Check the order, then save it again.`,
    hasSections: (name: string) => `${name} has ${t.Sections}. Remove them first.`,
    // A job or ability that names a Class can't be ended once the Class is gone (#1589).
    hasJob: (who: string, name: string) => `${who} has a job for ${name}. End it first.`,
    hasAbility: (who: string, name: string) => `${who} has an ability for ${name}. End it first, on their Staff page.`,
    abilityUntil: (who: string, name: string, day: string) => `${who} has an ability for ${name} until ${day}. End it on their Staff page, or remove the ${t.Class} after that.`,
    // A school's own job for one Class holds the Class for good, ended or not.
    hadJob: (name: string) => `A job was given for ${name}, so it can't be removed.`,
    // Parents' applications hold a Class, so none is ever lost (docs/admissions.md, step 3).
    hasApplications: (name: string) => `Parents have applied for ${name}, so it can't be removed.`,
    alreadyHasClasses: `Your school already has all of these ${t.Classes}.`,
    usualOptions: "Choose from the options offered.",
    sessionGone: "That session no longer exists.",
    sectionGone: `That ${t.Section} no longer exists.`,
    classesGone: `One of these ${t.Classes} no longer exists. Reload the page and try again.`,
    noneTicked: `Tick at least one ${t.Class}.`,
    sectionNameTooLong: (name: string) =>
      `${name} is too long for a ${t.Section}'s name. Keep each to ${FIELD_LIMITS.sectionName} letters or fewer.`,
    sectionNameTooLongOne: `That name is too long. Keep it to ${FIELD_LIMITS.sectionName} letters or fewer.`,
    sectionNameTwice: (name: string) => `${name} is in the list twice.`,
    tooManyNames: `Add up to ${MAX_NAMES_AT_ONCE} ${t.Sections} at a time.`,
    capacityInvalid: `Write the capacity as a whole number from ${CAPACITY_RANGE.min} to ${CAPACITY_RANGE.max}, or leave it empty.`,
    sectionTaken: (label: string, session: string) => `There is already a ${t.Section} called ${label} in ${session}.`,
    sectionsTaken: (session: string) => `Some of these ${t.Sections} already exist in ${session}.`,
    alreadyHasSections: (name: string, session: string) =>
      `${name} already has ${t.Sections} in ${session}. Untick it, or add its ${t.Sections} on its own page.`,
    unnamedTwice: (name: string, session: string) =>
      `${name} already has one ${t.Section} with no name in ${session}. Give this one a name, such as B.`,
    unnamedBesideNamed: (name: string) => `${name} has named ${t.Sections}, so this one needs a name too.`,
    nameUnnamedFirst: (name: string) => `Your ${t.Section} is shown as ${name}. Give it a name first, such as A.`,
    sameTwoNames: `Give the two ${t.Sections} different names.`,
    sectionMoves: `A ${t.Section} stays in its ${t.Class} and session. Remove it and add it again instead.`,
    sectionInUse: (label: string) => `${label} holds records, so it cannot be removed.`,
    thisSection: `This ${t.Section}`,
  };

  return {
    title: `${t.Classes} and ${t.Sections}`,
    intro: `Your ${t.Classes}, in the order your school runs them, and the ${t.Sections} of each ${t.Class} in each academic session. A ${t.Section}'s label, such as IV-B, is its ${t.Class}'s short name and its own name.`,
    switcher: {
      label: "Session",
      current: "(current)",
    },

    noSession: {
      before: `${t.Sections} belong to an academic session. `,
      link: "Add your session first.",
    },

    /** The one-click list, for a school with no Classes yet. */
    usual: {
      heading: `Start with the usual ${t.Classes}.`,
      /** `first` and `last`: the numbered ends of the list as it will be written, "Class I" and "Class XII". */
      intro: (first: string, last: string) =>
        `Nursery, LKG and UKG, then ${first} to ${last}. You can rename, reorder or remove any of them afterwards.`,
      wordLegend: "The word your school uses",
      wordHint: "Rahat will use this word across School set-up. You can change it later in Settings.",
      styleLegend: "How your school writes numbers",
      style: (style: NumberStyle, w: Terms): string => {
        switch (style) {
          case "roman_names_number_labels":
            return `${w.Class} VIII, with ${w.Sections} such as 8-B`;
          case "roman":
            return `${w.Class} VIII, with ${w.Sections} such as VIII-B`;
          case "numbers":
            return `${w.Class} 8, with ${w.Sections} such as 8-B`;
        }
      },
      from: "From",
      to: "To",
      previewLabel: (w: Terms) => `The ${w.Classes} Rahat will add`,
      example: (w: Terms, label: string) => `Their ${w.Sections} will be written like ${label}.`,
      submit: (n: number, w: Terms) => (n === 1 ? `Add ${w.Class}` : `Add ${n} ${w.Classes}`),
      adding: "Adding…",
      added: (n: number, w: Terms) => `Added ${counted(n, w.Class, w.Classes)}.`,
      addedSome: (n: number, already: number, w: Terms) =>
        `Added ${counted(n, w.Class, w.Classes)}. You already had the other ${counted(already, w.Class, w.Classes)}.`,
      /** The shortcut, once the school has some Classes of its own. */
      again: (w: Terms) => `Add usual ${w.Classes}`,
    },

    /** Adding one Class by hand. */
    add: {
      besideUsual: `Or add a ${t.Class} yourself`,
      besideUsualNote: `For ${t.Classes} with other names, such as Pre-Nursery or Balvatika 1.`,
      open: `Add ${t.Class}`,
      heading: `Add a ${t.Class}`,
      submit: `Add ${t.Class}`,
      adding: "Adding…",
      added: (name: string) => `${name} added.`,
    },

    fields: {
      name: "Name",
      shortName: "Short name",
      shortNameHint: `Starts each ${t.Section}'s label, such as IV in IV-A.`,
      level: "Year",
      levelHint: (first: string) =>
        `Counted from ${first}, whatever your school calls it. Rahat never uses this to decide a child's next ${t.Class}.`,
      levelChoose: "Choose one",
      placement: "Put it",
      atStart: "At the start",
      after: (name: string) => `After ${name}`,
      atEnd: "At the end",
    },

    list: {
      heading: `Your ${t.Classes}`,
      columnClass: t.Class,
      columnSections: (session: string) => `${t.Sections} in ${session}`,
      shortName: (short: string) => `Short name: ${short}`,
      chipsLabel: (name: string, session: string) => `${t.Sections} of ${name} in ${session}`,
      unnamedChip: `One ${t.Section}, no name`,
      noSections: (session: string) => `No ${t.Sections} in ${session} yet`,
      // Changing the order is a draft: the list is rearranged on the page, and
      // one Save writes it (the owner's rule: an explicit Save for the
      // school's structure). So every message below ends "Not saved yet"
      // until it is.
      order: {
        toggle: "Reorder",
        hint: `Drag a ${t.Class} by its handle, or move it with the arrows. Nothing changes until you save.`,
        usual: "Usual order",
        /** `others`: the Classes that are none of the usual years, which go last. */
        usualDone: (others: readonly string[]) =>
          `The list is now in the usual order: pre-primary first, then each year of school in turn.${
            others.length === 0
              ? ""
              : ` ${andList(others)} ${others.length === 1 ? "is" : "are"} none of the usual years, so ${others.length === 1 ? "it goes" : "they go"} last.`
          } Look through it, then save it.`,
        up: (name: string) => `Move ${name} up`,
        down: (name: string) => `Move ${name} down`,
        /** The drag handle's tooltip, for a mouse. */
        handle: (name: string) => `Drag ${name} to a new place`,
        moved: (name: string, direction: "up" | "down", position: number, total: number) =>
          `${name} moved ${direction}. It is now ${ordinal(position)} of ${total}. Not saved yet.`,
        dropped: (name: string, position: number, total: number) =>
          `${name} is now ${ordinal(position)} of ${total}. Not saved yet.`,
        /** Beside a Class that is not where it was: "Was 15th". */
        was: (position: number) => `Was ${ordinal(position)}`,
        pending: (count: number) =>
          count === 0 ? "No changes yet." : `${counted(count, t.Class, t.Classes)} in a new place. Not saved yet.`,
        save: "Save",
        saving: "Saving…",
        cancel: "Cancel",
        saved: `Saved. Your ${t.Classes} are in their new order.`,
      },
    },

    bulk: {
      heading: `Add many ${t.Sections}`,
      classesLegend: (session: string) => `${t.Classes} with no ${t.Sections} in ${session}`,
      selectAll: "Select all",
      selectNone: "Select none",
      names: "Names",
      namesPlaceholder: "A, B, C",
      namesHint: `Separate with commas, such as A, B, C. Leave it empty for one ${t.Section} with no name.`,
      submit: `Add ${t.Sections}`,
      /** The line under the button: what pressing it adds, since the button's own words are short. */
      summary: (names: number, classCount: number) =>
        names === 0
          ? classCount === 1
            ? `Adds one ${t.Section}, with no name, to 1 ${t.Class}.`
            : `Adds one ${t.Section}, with no name, to each of ${classCount} ${t.Classes}.`
          : classCount === 1
            ? `Adds ${sections(names)} to 1 ${t.Class}.`
            : `Adds ${sections(names)} to each of ${classCount} ${t.Classes} (${names * classCount} in all).`,
      adding: "Adding…",
      note: `Do this again for ${t.Classes} with a different number of ${t.Sections}.`,
      added: (n: number) => `Added ${sections(n)}.`,
    },

    detail: {
      back: `← ${t.Classes}`,
      about: `About this ${t.Class}`,
      name: "Name",
      shortName: "Short name",
      level: "Year of school",
      noLevel: "None of the usual years",
      edit: "Edit",
      editAria: (name: string) => `Edit ${name}`,
      editHeading: (name: string) => `Change ${name}`,
      cannotRemove: (counts: string) => `Remove its ${t.Sections} first: ${counts}.`,
      sectionCount: (session: string, n: number) => `${session} (${n})`,
      removeAria: (name: string) => `Remove ${name}`,
      removeNote: `The subjects set for it in every session go with it. It has no ${t.Sections}.`,
    },

    sections: {
      heading: t.Sections,
      headingIn: (session: string) => `${t.Sections} in ${session}`,
      none: (name: string, session: string) => `${name} has no ${t.Sections} in ${session} yet.`,
      unnamedNote: `Its only ${t.Section}, with no name.`,
      capacity: (n: number) => `Room for ${n}`,
      noCapacity: "Room not recorded",
      edit: "Edit",
      editAria: (label: string) => `Edit ${label}`,
      editUnnamedAria: (name: string) => `Edit the ${t.Section} of ${name}`,
      removeAria: (label: string) => `Remove ${label}`,
      removeUnnamedAria: (name: string) => `Remove the ${t.Section} of ${name}`,
      removeWhat: (label: string, session: string) => `${label} from ${session}`,
      removeUnnamedWhat: (name: string, session: string) => `the ${t.Section} of ${name} from ${session}`,
      removeNote: "Nothing is recorded in it.",
      removed: (label: string) => `${label} removed.`,
      removedUnnamed: (name: string) => `The ${t.Section} of ${name} is removed.`,
      saved: (label: string) => `${label} saved.`,
      add: {
        heading: `Add a ${t.Section}`,
        headingTo: (name: string, session: string) => `Add a ${t.Section} to ${name} in ${session}`,
        name: "Name",
        /** With no ${t.Section} yet, one may be left unnamed; beside a named one it may not. */
        nameHint: (first: boolean) =>
          first
            ? `A, B, C, or 1, 2, 3, or names such as Rose or Science. Leave it empty for one ${t.Section} with no name.`
            : `A, B, C, or 1, 2, 3, or names such as Rose or Science.`,
        capacity: "Capacity",
        capacityHint: `Optional. Rahat never turns a child away because a ${t.Section} is full.`,
        existingName: `Name existing ${t.Section}`,
        existingHint: (name: string) => `Your ${t.Section} is shown as ${name}. Give it a name first, such as A.`,
        submit: `Add ${t.Section}`,
        adding: "Adding…",
        added: (label: string) => `${label} added.`,
      },
    },

    errors,

    /** The words for a refusal from the checks in helpers.ts, shared by the forms and the actions. */
    refusal: {
      classFields: (reason: Extract<ClassFieldsCheck, { ok: false }>["reason"]): string => {
        switch (reason) {
          case "name_missing":
            return errors.nameMissing;
          case "name_too_long":
            return errors.nameTooLong;
          case "short_missing":
            return errors.shortMissing;
          case "short_too_long":
            return errors.shortTooLong;
          default:
            return errors.levelMissing;
        }
      },
      sectionFields: (reason: Extract<SectionFieldsCheck, { ok: false }>["reason"]): string =>
        reason === "capacity_invalid" ? errors.capacityInvalid : errors.sectionNameTooLongOne,
      names: (check: Extract<SectionNames, { ok: false }>): string =>
        check.reason === "too_many"
          ? errors.tooManyNames
          : check.reason === "too_long"
            ? errors.sectionNameTooLong(check.name)
            : errors.sectionNameTwice(check.name),
    },
  };
}

export type ClassesCopy = ReturnType<typeof classesCopy>;
