/**
 * A school's QR poster, the pure part (docs/admissions.md, step 5): the
 * address the code opens, and the code itself as one SVG path, drawn on the
 * server so the page needs no script and prints sharp at any size.
 *
 * Error correction is level Q (a quarter of the code can be lost), because a
 * poster on a school wall gets scuffed, folded and photographed at an angle.
 */

import QRCode from "qrcode";

/** The public admission form a school's code opens: <app>/apply/<slug>. */
export function applyAddress(appUrl: string, slug: string): string {
  return `${appUrl.replace(/\/$/, "")}/apply/${slug}`;
}

/** The address as people type it, without "https://". */
export function addressInWords(address: string): string {
  return address.replace(/^https?:\/\//, "");
}

/** The quiet margin, in modules, that a reader needs around a code. */
export const QUIET_ZONE = 4;

/**
 * The code for a text as an SVG path of its dark modules, one square each,
 * and the side of the square it fills, quiet margin included.
 */
export function qrPath(text: string): { size: number; d: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "Q" });
  const n = modules.size;
  const parts: string[] = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (modules.data[row * n + col]) parts.push(`M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`);
    }
  }
  return { size: n + 2 * QUIET_ZONE, d: parts.join("") };
}

/** Whether the module at (row, col) of a code is dark, read back from its path; for tests. */
export function darkAt(path: { d: string }, row: number, col: number): boolean {
  return path.d.includes(`M${col + QUIET_ZONE} ${row + QUIET_ZONE}h`);
}
