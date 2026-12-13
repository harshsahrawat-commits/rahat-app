/**
 * The shapes the Staff page and a person's page offer in their forms: a post
 * title with its kind and usual Classes, and a responsibility with the kind
 * it is offered to and what it applies to (#225). Types only, kept apart from
 * the forms so a page can use them without importing another page's form.
 */

/** A post title as the forms offer it. */
export type TitleOption = {
  id: string;
  name: string;
  kindId: string | null;
  archived: boolean;
  usual: { from: number; to: number } | null;
};

/** A responsibility as the forms offer it, with the kind it is for and what it applies to. */
export type DutyOption = {
  code: string;
  label: string;
  /** The DEFAULT_KINDS key of the kind it is offered to; null for the school's own. */
  kind: string | null;
  scope: "section" | "classes" | "subject" | "none";
  archived: boolean;
};

/** A kind of account as the staff forms offer it (moved here from StaffManager so the Add person page reads no list of people). */
export type KindOption = {
  id: string;
  name: string;
  /** Rahat's key for one of its defaults ("teacher"); null for the school's own. */
  builtInKey: string | null;
  noSignIn: boolean;
  /** A retired kind is offered only as the kind a person already has. */
  active: boolean;
};
