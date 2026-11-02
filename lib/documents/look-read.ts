/**
 * The school's look, read for a page or a download (the documents' core,
 * pull request 7): the document font, the letterhead with its logos, and the
 * issue number's prefix, from document_settings (lib/documents/look.ts).
 *
 * The settings row and the school's name are read through the person's own
 * client, so the database decides who may read them (the school's staff).
 * Only then are the logos fetched from the private bucket with the secret
 * key, as the file viewer fetches a file (app/api/documents/[documentId]/
 * preview/route.ts), and handed to the page as pictures inside it, so the
 * editor's page, the PDF and the Word file draw the same letterhead and ask
 * nothing of the network. A logo is only ever one of this school's pictures;
 * the board's logo, which the letterhead names but the database does not
 * check, must also sit in the school's logos folder. A logo that cannot be
 * fetched is an error, never a letterhead quietly drawn without it.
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

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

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
};

/**
 * The pictures of these files, as data addresses, by id: only the school's
 * own PNG, JPEG or WebP files, not being erased, and, where asked, only
 * those in its logos folder. A file that is not one of these answers null;
 * a file that is but cannot be fetched throws.
 */
export async function logoPictures(
  schoolId: string,
  files: { id: string; logosFolderOnly: boolean }[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const wanted = files.filter((f) => f.id);
  if (!wanted.length) return out;
  const admin = createAdminClient();
  const rows =
    readData(
      await admin
        .from("files")
        .select("id, storage_path, content_type, erasing_since")
        .eq("school_id", schoolId)
        .in(
          "id",
          wanted.map((f) => f.id),
        ),
    ) ?? [];
  await Promise.all(
    wanted.map(async (f) => {
      const row = rows.find((r) => r.id === f.id);
      const fits =
        row &&
        !row.erasing_since &&
        (LOGO_TYPES as readonly string[]).includes(row.content_type) &&
        row.storage_path.startsWith(`${schoolId}/`) &&
        (!f.logosFolderOnly || row.storage_path.startsWith(logoFolder(schoolId)));
      if (!row || !fits) {
        out.set(f.id, null);
        return;
      }
      const got = await admin.storage.from(WORKSPACE_BUCKET).download(row.storage_path);
      if (got.error || !got.data) throw got.error ?? new Error("the logo could not be fetched");
      const bytes = Buffer.from(await got.data.arrayBuffer());
      out.set(f.id, `data:${row.content_type};base64,${bytes.toString("base64")}`);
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
    db.from("document_settings").select("font, number_prefix, logo_file_id, letterhead").eq("school_id", schoolId).maybeSingle(),
    db.from("schools").select("name").eq("id", schoolId).maybeSingle(),
  ]);
  const row = readData(settingsRes);
  const schoolName = readData(schoolRes)?.name ?? "";
  const settings = readLetterheadSettings(row?.letterhead);
  const logoFileId = row?.logo_file_id ?? null;
  const pictures = await logoPictures(schoolId, [
    ...(logoFileId ? [{ id: logoFileId, logosFolderOnly: false }] : []),
    ...((settings.preset === "two_logos" || o.bothLogos) && settings.boardLogoFileId
      ? [{ id: settings.boardLogoFileId, logosFolderOnly: true }]
      : []),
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
  };
}
