/**
 * The school's look, read for a page or a download (the documents' core,
 * pull request 7): the document font, the letterhead with its logos, the
 * issue number's prefix, and the heading colour of the school's own slide
 * theme (migration 20261112200000), from document_settings
 * (lib/documents/look.ts).
 *
 * The settings row and the school's name are read through the person's own
 * client, so the database decides who may read them (the school's staff).
 * Only then are the logos fetched from the private bucket with the secret
 * key, as the file viewer fetches a file (app/api/documents/[documentId]/
 * preview/route.ts), and handed to the page as pictures inside it, so the
 * editor's page, the PDF and the Word file draw the same letterhead and ask
 * nothing of the network. A logo is only ever a file in this school's logos
 * folder, which only Rahat's server writes (logoPictures says why the files
 * table is not read). A logo that cannot be fetched is an error, never a
 * letterhead quietly drawn without it.
 *
 * Server only (the secret key's client, lib/supabase/admin.ts, is).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_DOCUMENT_FONT, isDocumentFont, type DocumentFont } from "./fonts";
import { letterheadView, readLetterheadSettings, type LetterheadSettings, type LetterheadView } from "./look";
import { WORKSPACE_BUCKET } from "./rules";

type Db = SupabaseClient<Database>;

/** Where Rahat's server keeps a school's logos in the bucket. */
export const logoFolder = (schoolId: string) => `${schoolId}/logos/`;

export type DocumentLook = {
  font: DocumentFont;
  /** The letterhead as a page draws it. */
  letterhead: LetterheadView;
  /** The letterhead as saved, for the settings page's form. */
  settings: LetterheadSettings;
  prefix: string | null;
  logoFileId: string | null;
  /** The school's name as Rahat has it (School set-up › Settings). */
  schoolName: string;
  /** Both logos as pictures, for the settings page, which shows the board's logo in every layout. */
  logos: { logo: string | null; boardLogo: string | null };
  /** The school slide theme's heading colour (#RRGGBB), or null for Rahat's own (lib/slides/look.ts). */
  headingColour: string | null;
};

/** How a logo is kept (lib/documents/logo.ts): the ending of its name in the logos folder, and its kind. */
const LOGO_KEPT = [
  { ext: "png", type: "image/png" },
  { ext: "jpg", type: "image/jpeg" },
] as const;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether Storage answered that there is no such file, as storage-js's own exists() reads it. */
function missing(error: unknown): boolean {
  const e = error as { status?: unknown; originalError?: { status?: unknown } } | null;
  const status = e?.status ?? e?.originalError?.status;
  return status === 400 || status === 404;
}

/**
 * The pictures of these logos, as data addresses, by id. A logo is a file in
 * the school's logos folder, kept as {id}.png or {id}.jpg; only Rahat's
 * server writes that folder (uploadDocumentLogo, after making the picture
 * ready) and nothing erases it, so a file found there is one of the school's
 * logos by construction. The folder comes from the school's id and the
 * file's id, so nothing outside it can be fetched.
 *
 * The files table is not read here: the secret key's client has no grant on
 * it (the Mac check of pull request 7 found the read refused), and a member
 * of staff's own client may read the school's logo's row but not the board's.
 * The person's own read of the school's document settings, which names these
 * ids, is what lets them see the logos. An id with no logo answers null; a
 * fetch that fails for any other reason throws.
 */
export async function logoPictures(schoolId: string, ids: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!wanted.length) return out;
  const bucket = createAdminClient().storage.from(WORKSPACE_BUCKET);
  await Promise.all(
    wanted.map(async (id) => {
      out.set(id, null);
      if (!ID.test(id)) return;
      for (const kept of LOGO_KEPT) {
        const got = await bucket.download(`${logoFolder(schoolId)}${id.toLowerCase()}.${kept.ext}`);
        if (got.error && missing(got.error)) continue;
        if (got.error || !got.data) throw got.error ?? new Error("the logo could not be fetched");
        const bytes = Buffer.from(await got.data.arrayBuffer());
        out.set(id, `data:${kept.type};base64,${bytes.toString("base64")}`);
        return;
      }
    }),
  );
  return out;
}

/**
 * The school's look for its documents. The board's logo is fetched only for
 * the two-logo layout, unless the settings page asks for both.
 */
export async function readDocumentLook(db: Db, schoolId: string, o: { bothLogos?: boolean } = {}): Promise<DocumentLook> {
  const [settingsRes, schoolRes] = await Promise.all([
    db.from("document_settings").select("font, number_prefix, logo_file_id, letterhead, heading_colour").eq("school_id", schoolId).maybeSingle(),
    db.from("schools").select("name").eq("id", schoolId).maybeSingle(),
  ]);
  const row = readData(settingsRes);
  const schoolName = readData(schoolRes)?.name ?? "";
  const settings = readLetterheadSettings(row?.letterhead);
  const logoFileId = row?.logo_file_id ?? null;
  const pictures = await logoPictures(schoolId, [
    ...(logoFileId ? [logoFileId] : []),
    ...((settings.preset === "two_logos" || o.bothLogos) && settings.boardLogoFileId ? [settings.boardLogoFileId] : []),
  ]);
  const logo = logoFileId ? (pictures.get(logoFileId) ?? null) : null;
  const boardLogo = settings.boardLogoFileId ? (pictures.get(settings.boardLogoFileId) ?? null) : null;
  return {
    font: row && isDocumentFont(row.font) ? row.font : DEFAULT_DOCUMENT_FONT,
    letterhead: letterheadView(settings, { schoolName, logo, boardLogo }),
    settings,
    prefix: row?.number_prefix ?? null,
    logoFileId,
    schoolName,
    logos: { logo, boardLogo },
    headingColour: row?.heading_colour ?? null,
  };
}
