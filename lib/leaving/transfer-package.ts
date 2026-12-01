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

import { looksLikeTransferCertificate } from "@/lib/admissions/leaving";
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
  family: {
    download: "Download the whole package",
    joining: (got: number, of: number) => `Putting the package together: ${got} of ${of}`,
    failed: "The package could not be put together. Download each document below instead.",
    fileName: (name: string) => `${name}'s school transfer package`,
  },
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

/** One of the family's documents, as the documents endpoint lists it (lib/parent/documents.ts). */
type FamilyDocument = { id: string; kind: string; number: string; title: string; replacedBy: string | null };

/**
 * The family's side of the package (L8c): the line, and the documents of the
 * single download in the order a new school reads them: the cover page first,
 * then the transfer certificate, a character certificate, each report card
 * and the progress record. These are the documents the cover page lists
 * (transfer_cover_parts()): for the TC, character certificate, progress record
 * and cover page, the one transfer_package() names for the family; for report
 * cards, each one not replaced by a correction the family has been shown. (The
 * cover can also list an older TC or character certificate of the same stay,
 * which the package does not name: #1163.) A
 * document's "Replaced by" names a printed correction even before it is shown
 * to the family, so it counts as replaced only once that correction is in
 * their list. Null when the child is not leaving.
 */
export function familyPackage(firstName: string, rows: readonly PackageRow[], documents: readonly FamilyDocument[]): { line: string; ids: string[] } | null {
  if (rows.length === 0) return null;
  const listed = new Set(documents.map((d) => d.id));
  const numbers = new Set(documents.map((d) => d.number));
  const standing = (d: FamilyDocument) => d.replacedBy === null || !numbers.has(d.replacedBy);
  // A parent who also works in the office (pupils.admit) is given the office's view by transfer_package(), which
  // names a correction printed but not yet shown to families. Then the TC or character certificate the family was
  // shown is the newest standing one of its name in their own list, as the cover page lists it.
  const shownInstead: Record<string, (d: FamilyDocument) => boolean> = {
    transfer_certificate: (d) => looksLikeTransferCertificate(d.title),
    character_certificate: (d) => /\bcharacter\b/i.test(d.title),
  };
  const ready = (part: string): string[] => {
    const r = rows.find((x) => x.part === part);
    if (!r || !r.applies || !r.ready) return [];
    if (r.issue_id && listed.has(r.issue_id)) return [r.issue_id];
    const named = shownInstead[part];
    const own = named ? documents.find((d) => d.kind === "certificate" && standing(d) && named(d)) : undefined;
    return own ? [own.id] : [];
  };
  const cards = rows.some((r) => r.part === "report_cards" && r.applies)
    ? documents.filter((d) => d.kind === "report_card" && standing(d)).map((d) => d.id).reverse()
    : [];
  // Counted from what the family's own list holds, not from transfer_package()'s ready: a parent who also works
  // in the office is given the office's view there, which counts documents not yet shown to families.
  const applying = rows.filter((r) => r.applies);
  const readyCount = applying.filter((r) => (r.part === "report_cards" ? cards.length > 0 : ready(r.part).length > 0)).length;
  // One certificate can stand for two parts ("Transfer Certificate cum Character Certificate"): it goes in once.
  const ids = [...ready("cover_page"), ...ready("transfer_certificate"), ...ready("character_certificate"), ...cards, ...ready("progress_record")];
  return { line: TRANSFER_WORDS.line(firstName, readyCount, applying.length), ids: [...new Set(ids)] };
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
