/**
 * A leaving child's school transfer package, on the screens
 * (L8b of docs/leaving-plan.md, Part 7; docs/leaving.md, "The school
 * transfer package"): the office's line "Aarav's school transfer package: 4
 * of 5 ready" and its list of parts, read from transfer_package() (migration
 * 20261202120000); and the office's UDISE+ reminder in Waiting for you. The
 * two pages Rahat prints itself (the progress record and the cover page) are
 * in transfer-pages.ts.
 *
 * Pure: no Supabase, no React.
 */

import { dayInWords } from "@/lib/school/dates";
import type { WaitingItem } from "@/lib/waiting/items";

/** One part of the package, as transfer_package() returns it. */
export type PackageRow = {
  part: string;
  applies: boolean;
  ready: boolean;
  issue_id: string | null;
  number: string | null;
  issued_on: string | null;
  last_day: string;
  recorded: boolean;
};

/** The five parts, in the plan's order. */
export const PACKAGE_PARTS = ["transfer_certificate", "report_cards", "progress_record", "character_certificate", "cover_page"] as const;

export const TRANSFER_WORDS = {
  heading: "School transfer package",
  line: (first: string, ready: number, of: number) => `${first}'s school transfer package: ${ready} of ${of} ready`,
  names: {
    transfer_certificate: "Transfer certificate",
    report_cards: "Report cards",
    progress_record: "Progress record for this session",
    character_certificate: "Character certificate",
    cover_page: "Cover page",
  } as Record<string, string>,
  waiting: {
    transfer_certificate: "Not ready yet: make it from the school's format and send it for signing",
    character_certificate: "Not ready yet: issue it from the school's format",
    progress_record: "Rahat makes it on the evening of the last day",
    cover_page: "Rahat makes it on the evening of the last day",
    report_cards: "None issued",
  } as Record<string, string>,
  /** For the progress record and cover page when Rahat's clock will not make them (transfer_packages_due()). */
  clockWaiting: {
    late: "Not made: Rahat makes it only up to 60 days after the last day",
    no_prefix: "Rahat makes it once the admin sets the number prefix for the school's documents",
  } as Record<string, string>,
  ready: (number: string | null, on: string | null) =>
    number ? `Ready: ${number}${on ? ` of ${dayInWords(on) ?? on}` : ""}` : "Ready",
  udise: {
    what: (name: string) => `Release ${name} in UDISE+`,
    withTc: (number: string, on: string) => `Mark as "Left School with TC": TC ${number} of ${dayInWords(on) ?? on}`,
    noTc: 'Mark as "Left School with TC" once the transfer certificate is signed',
    action: "Open the package",
    done: "Marked in UDISE+",
    doneOn: (on: string) => `Marked in UDISE+ on ${dayInWords(on) ?? on}`,
    ask: (first: string) => `Once ${first} is marked "Left School with TC" in UDISE+, press Marked in UDISE+ to clear the reminder.`,
    errors: {
      notAllowed: "Only the office and the admin can mark a child released in UDISE+.",
      notRecorded: "Record the child's leaving first.",
      tryAgain: "That didn't go through. Please try again.",
      signIn: "Please sign in again.",
    },
  },
} as const;

/** The parts that apply, in the plan's order, each with its name and where it stands. */
/**
 * Whether Rahat's clock will still make the progress record and cover page,
 * as transfer_packages_due() decides: only for a last day at most 60 days
 * ago, at a school with a number prefix for its documents.
 */
export type TransferClockState = "on" | "late" | "no_prefix";

export function transferClockState(lastDay: string, today: string, hasPrefix: boolean): TransferClockState {
  if (!hasPrefix) return "no_prefix";
  const daysAgo = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastDay}T00:00:00Z`)) / 86_400_000;
  return daysAgo > 60 ? "late" : "on";
}

export function packageParts(
  rows: readonly PackageRow[],
  clock: TransferClockState = "on",
): { part: string; name: string; ready: boolean; state: string; issueId: string | null }[] {
  return PACKAGE_PARTS.flatMap((part) => {
    const r = rows.find((x) => x.part === part);
    if (!r || !r.applies) return [];
    const rahatMakes = part === "progress_record" || part === "cover_page";
    const waiting = rahatMakes && clock !== "on" ? TRANSFER_WORDS.clockWaiting[clock] : TRANSFER_WORDS.waiting[part];
    return [
      {
        part,
        name: TRANSFER_WORDS.names[part],
        ready: r.ready,
        state: r.ready ? TRANSFER_WORDS.ready(r.number, r.issued_on) : waiting,
        issueId: r.issue_id,
      },
    ];
  });
}

/**
 * What the cover page will leave blank, from transfer_ids_missing() ("apaar",
 * "pen"): "Rahat has no APAAR ID or PEN for Aarav, so the cover page leaves a
 * blank line for each." Null when the school has both.
 */
export function missingIdsLine(firstName: string, missing: readonly string[]): string | null {
  const names = (["apaar", "pen"] as const).filter((k) => missing.includes(k)).map((k) => (k === "apaar" ? "APAAR ID" : "PEN"));
  if (names.length === 0) return null;
  return names.length === 2
    ? `Rahat has no APAAR ID or PEN for ${firstName}, so the cover page leaves a blank line for each.`
    : `Rahat has no ${names[0]} for ${firstName}, so the cover page leaves a blank line for it.`;
}

/** "Aarav's school transfer package: 4 of 5 ready", counting only the documents that apply. */
export function packageLine(firstName: string, rows: readonly PackageRow[]): string {
  const parts = packageParts(rows);
  return TRANSFER_WORDS.line(firstName, parts.filter((p) => p.ready).length, parts.length);
}

/**
 * Whether the UDISE+ reminder stands for this leaving of the child: transfer_udise_waiting() can still list an
 * earlier stay that mark_udise_released() (which marks the newest admission) never clears, so it is matched by
 * the last day too.
 */
export function udiseWaitingFor(waiting: readonly { student_id: string; last_day: string }[], studentId: string, lastDay: string): boolean {
  return waiting.some((w) => w.student_id === studentId && w.last_day === lastDay);
}

/** A child waiting to be released in UDISE+, as transfer_udise_waiting() returns them. */
export type UdiseWaiting = { studentId: string; name: string; lastDay: string; tcNumber: string | null; tcIssuedOn: string | null };

/**
 * The office's reminder, from the last day, to mark the child "Left School
 * with TC" in UDISE+ with the TC's number and date, because otherwise the new
 * school cannot import the child (Part 7). It opens the package on the
 * child's page, where "Marked in UDISE+" clears it.
 */
export function udiseItem(w: UdiseWaiting, slug: string): WaitingItem {
  const words = TRANSFER_WORDS.udise;
  return {
    key: `udise:${w.studentId}:${w.lastDay}`,
    what: words.what(w.name),
    detail: w.tcNumber && w.tcIssuedOn ? words.withTc(w.tcNumber, w.tcIssuedOn) : words.noTc,
    dueOn: w.lastDay,
    arrivedOn: w.lastDay,
    arrived: null,
    urgent: false,
    href: `/${slug}/students/${w.studentId}#transfer-package`,
    action: words.action,
  };
}
