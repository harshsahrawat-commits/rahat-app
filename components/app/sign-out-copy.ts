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
  toParent: "Parent side",
  toStaff: "Staff side",
  /** The panel opens from "Sign out", so its two answers name where: this device, or the others. */
  here: "This device",
  hereAria: "Sign out on this device",
  others: "Other devices",
  othersAria: "Sign out on your other devices",
  othersBusy: "Signing out…",
  othersHint: "For a lost phone, or a computer you can't get back to. You stay signed in here.",
  othersDone: "Done. Your other devices are signed out. You're still signed in here.",
  othersFailed: "Couldn't sign out your other devices. Try again.",
} as const;
