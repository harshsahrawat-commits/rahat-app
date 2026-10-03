/**
 * The words of the sign-out choice in the staff and parent headers (issue #61).
 * Kept out of SignOutButton.tsx so a test can read every one of them: vitest
 * here cannot render a component.
 */
export const SIGN_OUT_COPY = {
  /** The header's button, which opens the choice. */
  open: "Sign out",
  /** The name menu's button, read by a screen reader (#225). */
  menuAria: (name: string) => `${name}: your details and sign out`,
  myDetails: "My details",
  toParent: "Switch to parent side",
  toStaff: "Switch to staff side",
  here: "Sign out on this device",
  others: "Sign out of all my other devices",
  othersBusy: "Signing out your other devices…",
  othersHint: "For a lost phone, or a computer you can't get back to. You stay signed in here.",
  othersDone: "Done. Your other devices are signed out. You're still signed in here.",
  othersFailed: "Couldn't sign out your other devices. Try again.",
} as const;
