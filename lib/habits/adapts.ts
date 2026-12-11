/**
 * Whose screens Rahat arranges by itself from what they do: a suggested Quick link, Recent, "Last opened", a
 * remembered choice, the two guesses and the notice that Rahat arranged something (docs/habits.md, section 2).
 *
 * Never the admin's. Harsh, 5 December 2026 (audit F-254): "the admin is like the power user ... it has access to
 * view anything in the school ... therefore I don't want their screen to be adaptive", so the admin always finds
 * everything in the same place. A pin in Quick links is the admin's own choice, not Rahat arranging, and stays.
 * Everyone else's screens adapt as before. Pure, so pages and tests share the one rule.
 */

import { isAdminRole } from "@/lib/roles";

export function screensAdapt(role: string | null | undefined): boolean {
  return !isAdminRole(role);
}
