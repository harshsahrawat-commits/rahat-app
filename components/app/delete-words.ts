/**
 * The words of the one box every delete in Rahat opens first
 * (./ConfirmDelete.tsx). They are the owner's own (22 December 2026): the box
 * says "You are about to delete …", asks "Do you still want to delete it?"
 * and has a button that confirms. "remove" is for a person taken off a list,
 * a department or a sign-in, who is not themselves deleted.
 */

export const DELETE_WORDS = {
  delete: {
    heading: (what: string) => `You are about to delete ${what}.`,
    ask: "Do you still want to delete it?",
    confirm: "Delete",
    pending: "Deleting…",
  },
  remove: {
    heading: (what: string) => `You are about to remove ${what}.`,
    ask: "Do you still want to remove them?",
    confirm: "Remove",
    pending: "Removing…",
  },
  cancel: "Cancel",
} as const;

export type DeleteVerb = "delete" | "remove";
