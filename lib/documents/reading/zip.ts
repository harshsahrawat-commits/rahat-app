/**
 * A first look inside an uploaded Word, Excel or PowerPoint file before it is
 * read (the documents' core, pull request 6). Each is a zip of XML files, and
 * a 25 MB zip can be made to unpack into gigabytes. Before a reader opens
 * one, the zip's own list of parts is read, and a file that says it unpacks
 * to more than Rahat will read, or holds too many parts, is refused. A zip
 * can lie about its sizes, so the parts are then unpacked here into exactly
 * the space the list stated (fflate never grows a buffer it was given) and
 * packed again unsqueezed, and the reader gets that copy: whatever the file
 * claimed, the reader can never unpack more than the limit.
 *
 * Mammoth's own warning (its README, "Security") is that a crafted document
 * may still make it slow; a file is read only for a signed-in member of
 * staff who may open it, one person's previews are kept to a steady pace
 * (app/api/documents/[documentId]/preview/route.ts), and a reading that
 * fails ends that one answer.
 */

import { unzipSync, zipSync, type Unzipped } from "fflate";

/** At most this much unpacked: room for a long handbook with its pictures. */
export const UNZIPPED_MAX_BYTES = 100 * 1024 * 1024;
/** At most this many parts in one file. */
export const PARTS_MAX = 5000;

/**
 * The file's parts, unpacked within the limits, or null when the zip is
 * damaged, empty or over them. Only the parts `wanted` names are unpacked.
 */
export function unzipWithinLimits(bytes: Uint8Array, wanted: (name: string) => boolean = () => true): Unzipped | null {
  let total = 0;
  let parts = 0;
  try {
    unzipSync(bytes, {
      // Called once per part with its stated sizes; answering false unpacks nothing.
      filter: (part) => {
        parts += 1;
        total += part.originalSize;
        return false;
      },
    });
    if (parts === 0 || parts > PARTS_MAX || total > UNZIPPED_MAX_BYTES) return null;
    return unzipSync(bytes, { filter: (part) => wanted(part.name) });
  } catch {
    return null;
  }
}

/** The whole file again, unpacked within the limits and packed unsqueezed, for a reader that takes a zip; or null. */
export function zipWithinLimits(bytes: Uint8Array): Uint8Array | null {
  const parts = unzipWithinLimits(bytes);
  if (!parts) return null;
  try {
    return zipSync(parts, { level: 0 });
  } catch {
    return null;
  }
}
