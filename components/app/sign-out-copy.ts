/**
 * The words of the sign-out choice at the foot of the side menu, staff and
 * parent alike, and of the rows above it (issue #61).
 * Kept out of SignOutButton.tsx so a test can read every one of them: vitest
 * here cannot render a component.
 */
export const SIGN_OUT_COPY = {
  /** The menu's last row, which opens the choice. */
  open: "Sign out",
  myMemory: "My memory",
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
