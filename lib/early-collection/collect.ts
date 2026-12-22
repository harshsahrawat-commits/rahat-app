/**
 * Early collection's words and shapes (docs/early-collection.md; audit F-012 c
 * and F-100 c, office release A5b): who may collect a child early at
 * reception, the list of people the school lets collect, and each collection
 * the office records after checking an ID.
 *
 * Every rule lives in the database (record_early_collection(),
 * add_collect_person(), child_collect_rule()); this file only names what the
 * database answers, so the child's record, the family's page and the class
 * attendance page say the same thing in the same words.
 *
 * Pure: no Supabase, no React.
 */

import { timeInIndia } from "@/lib/agent/cards";
import type { EarlyCollection } from "@/lib/settings/registry";

/** The ID the office checked: the school's own parent ID card, or another photo ID (Harsh, 30 November 2026). */
export const ID_CHECKS = ["parent_card", "photo_id"] as const;
export type IdCheck = (typeof ID_CHECKS)[number];

export function isIdCheck(value: unknown): value is IdCheck {
  return (ID_CHECKS as readonly unknown[]).includes(value);
}

/** The school's rule for a child, and what the person looking may do (child_collect_rule()). */
export type CollectRule = {
  /** Null while the school has not named who may collect: early collection is off (F-100 c). */
  rule: EarlyCollection | null;
  /** Who keeps the list at this school: the family, the office, or nobody (F-012 c). */
  keepsList: "family" | "office" | null;
  /** Whether the person may add names to the list and take them off, now. */
  mayAdd: boolean;
  /** Whether the person may record a collection (the office and the admin). */
  mayRecord: boolean;
  /** Whether the person may mark one of today's collections recorded in error (the office and the admin, early_collection_in_error()). */
  mayMarkWrong: boolean;
};

/** One of the child's parents the office may record as collecting him (child_collect_parents()). */
export type CollectParent = { id: string; name: string; relation: string | null };

/** One person on a child's list. A name taken off stays, with who took it off. */
export type CollectPerson = {
  id: string;
  name: string;
  relation: string;
  phone: string;
  addedBy: string;
  /** The parent's relation when a parent added them ("mother"); null for the office. */
  addedByRelation: string | null;
  addedAt: string;
  removedAt: string | null;
  removedBy: string | null;
};

/** One early collection, as recorded at reception. */
export type Collection = {
  id: string;
  collectedOn: string;
  collectedAt: string;
  collectorName: string;
  collectorRelation: string | null;
  idChecked: IdCheck;
  recordedBy: string;
  inErrorAt: string | null;
  inErrorBy: string | null;
};

/** What the database's refusals name (each function's hint), and the words a screen shows for each. */
export const COLLECT_HINTS = ["off", "who", "parents_only", "not_listed", "id_checked", "already", "name", "relation", "phone", "full"] as const;
export type CollectHint = (typeof COLLECT_HINTS)[number];

export function isCollectHint(value: unknown): value is CollectHint {
  return (COLLECT_HINTS as readonly unknown[]).includes(value);
}

/**
 * The refusals that mean the record changed since the page read it: the school's rule ("off", "parents_only"), the
 * list ("not_listed", "full") or a collection already recorded today ("already"). The answer to one of these carries
 * the child's early collection as it now stands, so the page stops offering what the database just refused (#1631).
 */
const CHANGED_SINCE: readonly CollectHint[] = ["off", "parents_only", "not_listed", "full", "already"];

export function changedSince(hint: unknown): boolean {
  return isCollectHint(hint) && CHANGED_SINCE.includes(hint);
}

/** "Aarav's father" or "Aarav's grandfather": a relation as the record shows it. */
function relationOf(relation: string | null): string {
  return relation ? relation.toLowerCase() : "";
}

export const COLLECT_WORDS = {
  heading: "Early collection",
  /** What the school's rule means for this child, one sentence. */
  rule: (rule: EarlyCollection | null, child: string): string => {
    if (rule === null) return `Early collection is off at this school until it names who may collect a child, so nobody can be recorded as collecting ${child} early.`;
    if (rule === "parents_only") return `Only ${child}'s parents may collect ${child} early at this school.`;
    if (rule === "family_list") return `${child}'s parents may collect ${child} early, and so may the people the family lists here.`;
    return `${child}'s parents may collect ${child} early, and so may the people the office lists here.`;
  },
  listHeading: "Who else may collect",
  listEmpty: (keepsList: "family" | "office") => (keepsList === "family" ? "The family has listed nobody yet." : "The office has listed nobody yet."),
  /** The family's own list, on the family's page. */
  listEmptyYours: (child: string) => `You have listed nobody yet. Add anyone other than the parents who may collect ${child}, such as a grandparent or the van driver.`,
  addedBy: (by: string, relation: string | null) => (relation ? `Added by ${by} (${relationOf(relation)})` : `Added by ${by}`),
  removedBy: (by: string | null) => (by ? `Taken off by ${by}` : "Taken off"),
  idWords: { parent_card: "School parent ID card", photo_id: "Another photo ID" } satisfies Record<IdCheck, string>,
  /** The two choices of "ID checked". */
  idOptions: {
    parent_card: { label: "Parent card", description: "The school's own parent ID card." },
    photo_id: { label: "Photo ID", description: "Another photo ID, such as Aadhaar or a driving licence." },
  } satisfies Record<IdCheck, { label: string; description: string }>,
  /** "Collected at 11:42 am by Rajesh Kumar (father). School parent ID card checked by Mrs Gupta." */
  collected: (c: Collection) => {
    const who = c.collectorRelation ? `${c.collectorName} (${relationOf(c.collectorRelation)})` : c.collectorName;
    return `Collected at ${timeInIndia(new Date(c.collectedAt))} by ${who}. ${COLLECT_WORDS.idWords[c.idChecked]} checked by ${c.recordedBy}.`;
  },
  inError: (by: string | null) => (by ? `Recorded in error, ${by} said so.` : "Recorded in error."),
  /** The class attendance page's line beside a child who left: "Left early at 11:42 am". */
  leftEarly: (collectedAt: string) => `Left early at ${timeInIndia(new Date(collectedAt))}`,
  // Buttons and labels: one or two words (CLAUDE.md).
  collect: "Collect early",
  record: "Record",
  recording: "Recording…",
  wrongEntry: "Wrong entry",
  wrongEntryHint: "Recorded by mistake? Mark it a wrong entry today; the record keeps it, marked so.",
  add: "Add",
  adding: "Adding…",
  remove: "Remove",
  /** Read out for the Remove beside one person: "Remove Ramesh Kumar". */
  removeWho: (name: string) => `Remove ${name}`,
  /** The box every removal opens first: "You are about to remove Ramesh Kumar from the people who may collect Aarav early." */
  removeWhat: (name: string, child: string) => `${name} from the people who may collect ${child} early`,
  removeNote: "The list keeps that they were on it, and the collections already recorded stay as they are.",
  cancel: "Cancel",
  whoLabel: "Collected by",
  idLabel: "ID checked",
  nameLabel: "Name",
  relationLabel: "Relation",
  relationHint: "For example grandfather, aunt or driver.",
  phoneLabel: "Mobile",
  notAllowed: "Only the office records a child collected early.",
  notYourList: "You can't change this list: the school chose who keeps it.",
  /** A wrong entry someone marked since the page was read: "Mrs Kapoor already marked it a wrong entry." */
  alreadyWrong: (by: string | null) => (by ? `${by} already marked it a wrong entry.` : "It was already marked a wrong entry."),
  /** A wrong entry is marked on the day of the collection only, as the database allows. */
  wrongDayOver: "A wrong entry can be marked only on the day of the collection.",
  /** A person someone took off since the page was read. */
  alreadyOff: (name: string) => `${name} is already off the list.`,
  signIn: "Your sign-in has ended. Sign in again, then try once more.",
  tryAgain: "Rahat couldn't save that just now. Try again in a moment.",
  noneToday: "No early collections recorded.",
  /** The family's page, when a parent changes the list before saying who they are. */
  pickWho: "Pick who is making this change.",
  saved: "Saved.",
};

/** The words for a database refusal; a hint the screen does not know is "try again". */
export function collectRefusal(hint: CollectHint, child: string): string {
  switch (hint) {
    case "off":
      return `Early collection is off at this school until it names who may collect, so ${child} can't be recorded as collected.`;
    case "who":
      return `Choose who is collecting ${child}: one of the parents, or a person on the list.`;
    case "parents_only":
      return `Only ${child}'s parents may collect ${child} at this school: call a parent first.`;
    case "not_listed":
      return `That person is not on ${child}'s list, so they can't collect ${child}: call a parent first.`;
    case "id_checked":
      return "Check the person's ID first: the school's parent ID card or another photo ID.";
    case "already":
      return `${child} was already collected early today.`;
    case "name":
      return "Write the person's name, at most 80 letters.";
    case "relation":
      return `Write how the person is related to ${child}, at most 40 letters.`;
    case "phone":
      return "Write the person's mobile number, ten digits.";
    case "full":
      return "A list holds at most ten people. Take someone off first.";
  }
}

/**
 * Whether saving `next` in place of `saved` takes everyone off the school's
 * lists of people who may collect a child early: it does once who keeps the
 * list changes, from Family list or Office list to the other, to Parents only
 * or to Off (no setting; null), and never on saving the same choice again.
 * The database decides it (early_collection_list_ends_with_its_keeper(),
 * migration 20261222210000); the School set-up card asks first by this, and
 * supabase/rls.integration.test.ts compares the two.
 */
export function emptiesTheLists(saved: EarlyCollection | null, next: EarlyCollection | null): boolean {
  return (saved === "family_list" || saved === "office_list") && next !== saved;
}
