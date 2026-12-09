/**
 * What the "Name a teacher for a day" box on a Section's class attendance page
 * is doing and showing, as one small state machine (#1252, items 3 and 4;
 * Harsh, 8 December 2026). Each button saves on its own: the Name button says
 * "Saving…" only while a name is being sent, and a row's Remove only while
 * that row's name is being taken away (two rows can be saving at once), never
 * both for one piece of work. The
 * line about the last name taken away that failed belongs to its one row and
 * goes as soon as a new name is sent.
 *
 * Plain code, not a React hook, because the Vitest glob never runs a
 * .test.tsx file; the box (NameATeacher.tsx) only dispatches these actions.
 *
 * Pure: no Supabase, no React.
 */

export type NameBoxState = {
  /** A name is being sent: the Name button saves. */
  naming: boolean;
  /** The days whose names are being taken away: each of those rows' Remove saves, on its own. */
  removingDays: readonly string[];
  /** A name that did not go, in words, under the Name button. */
  error: string | null;
  /** "Mr Dev is named for Monday, 14 December 2026." */
  done: string | null;
  /** "The name for Monday, 14 December 2026 is taken away." */
  removed: string | null;
  /** A name that did not come away: belongs to its one day's row. */
  removeError: { day: string; text: string } | null;
};

export type NameBoxAction =
  | { type: "name-refused"; text: string }
  | { type: "name-started" }
  | { type: "name-succeeded"; text: string }
  | { type: "name-failed"; text: string }
  | { type: "choice-changed" }
  | { type: "remove-started"; day: string }
  | { type: "remove-succeeded"; day: string; text: string }
  | { type: "remove-failed"; day: string; text: string }
  | { type: "remove-cancelled" };

export const initialNameBox: NameBoxState = { naming: false, removingDays: [], error: null, done: null, removed: null, removeError: null };

export function nameBoxReducer(state: NameBoxState, action: NameBoxAction): NameBoxState {
  switch (action.type) {
    case "name-refused":
      return { ...state, error: action.text, done: null };
    case "name-started":
      // A new name starts clean: the old failure to remove a name goes too.
      return { ...state, naming: true, error: null, done: null, removed: null, removeError: null };
    case "name-succeeded":
      return { ...state, naming: false, done: action.text };
    case "name-failed":
      return { ...state, naming: false, error: action.text };
    case "choice-changed":
      return { ...state, done: null };
    case "remove-started":
      return { ...state, removingDays: [...state.removingDays.filter((d) => d !== action.day), action.day], removeError: null, removed: null, done: null, error: null };
    case "remove-succeeded":
      return { ...state, removingDays: state.removingDays.filter((d) => d !== action.day), removed: action.text };
    case "remove-failed":
      return { ...state, removingDays: state.removingDays.filter((d) => d !== action.day), removeError: { day: action.day, text: action.text } };
    case "remove-cancelled":
      return { ...state, removeError: null };
  }
}

/** Whether the Name button says "Saving…". */
export const nameButtonSaving = (state: NameBoxState): boolean => state.naming;

/** Whether the Remove on that day's row says "Saving…". */
export const removeButtonSaving = (state: NameBoxState, day: string): boolean => state.removingDays.includes(day);
