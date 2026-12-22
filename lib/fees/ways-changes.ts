/**
 * The changes to a school's ways to pay (docs/fees.md, part 5; Harsh, 22
 * December 2026): only the admin sets or changes the school's UPI QR and bank
 * details, and each change is kept with what it was and what it became
 * (fee_pay_ways_changes, migration 20261223020000). The admin and the
 * principal see them as lines on Online payments, and each change made by
 * someone else reaches them as an item of "For your information", so a UPI
 * ID swapped in by anyone shows at once.
 *
 * Pure: no Supabase, no React.
 */

import type { InfoItem } from "@/lib/waiting/information";

/** The nine fields of fee_pay_settings, by their column names, as a kept change holds them. */
export type PayWaysFields = {
  upi_on: boolean;
  upi_id: string | null;
  upi_name: string | null;
  upi_merchant_code: string | null;
  bank_on: boolean;
  bank_holder: string | null;
  bank_account: string | null;
  bank_ifsc: string | null;
  bank_name: string | null;
};

/** One kept change: before is null for the school's first ways to pay. */
export type WaysChange = {
  id: string;
  changedAt: string;
  /** Who made it, as the school knows them; null when their staff row is gone. */
  byName: string | null;
  before: Partial<PayWaysFields> | null;
  after: Partial<PayWaysFields>;
};

export type WaysChangeLine = { field: string; was: string; now: string };

const FIELDS: readonly (readonly [keyof PayWaysFields, string])[] = [
  ["upi_on", "UPI"],
  ["upi_id", "UPI ID"],
  ["upi_name", "UPI name"],
  ["upi_merchant_code", "Merchant code"],
  ["bank_on", "Bank transfer"],
  ["bank_holder", "Account holder"],
  ["bank_account", "Account number"],
  ["bank_ifsc", "IFSC"],
  ["bank_name", "Bank"],
];

export const WAYS_CHANGE_WORDS = {
  what: (by: string | null, which: "upi" | "bank" | "both") =>
    `${by ?? "Someone"} changed the school's ${which === "upi" ? "UPI details" : which === "bank" ? "bank details" : "UPI and bank details"}`,
  on: "On",
  off: "Off",
  none: "None",
  line: (l: WaysChangeLine) => `${l.field}: ${l.was} → ${l.now}`,
  more: (n: number) => `and ${n} more`,
  action: "See changes",
  heading: "Changes",
  hint: "Every change to the UPI and bank details, with what it was. The principal is told of each one.",
  empty: "No changes yet.",
  by: (name: string | null, when: string) => `${name ?? "Someone"} · ${when}`,
} as const;

function shown(key: keyof PayWaysFields, value: unknown): string {
  if (key === "upi_on" || key === "bank_on") return value === true ? WAYS_CHANGE_WORDS.on : WAYS_CHANGE_WORDS.off;
  return typeof value === "string" && value !== "" ? value : WAYS_CHANGE_WORDS.none;
}

/**
 * What a change changed, field by field, in the screen's order. A school's
 * first ways to pay are compared with both ways off and empty, as
 * fees_set_pay_ways() compares them.
 */
export function waysChangeLines(change: Pick<WaysChange, "before" | "after">): WaysChangeLine[] {
  return FIELDS.flatMap(([key, field]) => {
    const was = shown(key, change.before?.[key] ?? null);
    const now = shown(key, change.after[key] ?? null);
    return was === now ? [] : [{ field, was, now }];
  });
}

/** Which way a change touched: the UPI fields, the bank's, or both. */
export function waysChangeTouches(change: Pick<WaysChange, "before" | "after">): "upi" | "bank" | "both" | null {
  const keys = new Set(
    FIELDS.filter(([key]) => shown(key, change.before?.[key] ?? null) !== shown(key, change.after[key] ?? null)).map(([key]) => key),
  );
  const upi = [...keys].some((k) => k.startsWith("upi_"));
  const bank = [...keys].some((k) => k.startsWith("bank_"));
  return upi && bank ? "both" : upi ? "upi" : bank ? "bank" : null;
}

/** At most three lines in an item's second line, then how many more. */
const ITEM_LINES = 3;

/** The item that tells the admin and the principal of a change someone else made; null for a change that changed nothing. */
export function waysChangeItem(slug: string, change: WaysChange): InfoItem | null {
  const which = waysChangeTouches(change);
  if (!which) return null;
  const lines = waysChangeLines(change);
  const shownLines = lines.slice(0, ITEM_LINES).map(WAYS_CHANGE_WORDS.line);
  if (lines.length > ITEM_LINES) shownLines.push(WAYS_CHANGE_WORDS.more(lines.length - ITEM_LINES));
  return {
    key: `fee-ways:${change.id}`,
    what: WAYS_CHANGE_WORDS.what(change.byName, which),
    detail: shownLines.join(" · "),
    arrivedAt: change.changedAt,
    href: `/${slug}/fees/ways#changes`,
    action: WAYS_CHANGE_WORDS.action,
  };
}

/**
 * What Online payments shows this person: the form to the admin, the details
 * read-only to whoever keeps fees and to the principal while the school uses
 * Rahat's fees, and nothing (the page doesn't exist) to anyone else. It asks
 * what fees_pay_ways() asks, so the page never opens onto its refusal
 * (review of #1555).
 */
export function waysPageView(p: { keeps: boolean; admin: boolean; principal: boolean; feesOn: boolean }): "form" | "seen" | null {
  if (!p.feesOn) return null;
  if (!p.keeps && !p.principal) return null;
  return p.admin ? "form" : "seen";
}
