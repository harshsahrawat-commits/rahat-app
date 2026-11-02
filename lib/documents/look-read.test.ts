// Reading the school's look (look-read.ts), with Supabase mocked: the
// settings and the school's name through the person's own client, then the
// logos with the secret key, only the school's own pictures, and the board's
// logo only from its logos folder.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { admin, mockDownload } = vi.hoisted(() => ({ admin: { current: null as unknown }, mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.current }));

import { logoPictures, readDocumentLook } from "./look-read";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const LOGO = "11111111-0000-4000-8000-000000000001";
const BOARD = "11111111-0000-4000-8000-000000000002";
const PNG = Buffer.from("made-up png bytes");

function adminWith(files: unknown[]) {
  const db = createMockSupabase({ responses: { "files.select": { data: files } } });
  admin.current = { from: db.from, storage: { from: (bucket: string) => ({ download: (path: string) => mockDownload(bucket, path) }) } };
  return db;
}

const own = (responses: MockResponses) => createMockSupabase({ responses }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mockDownload.mockResolvedValue({ data: new Blob([PNG]), error: null });
});

describe("readDocumentLook", () => {
  it("is the school's name centred in Tinos, with no prefix, until the admin sets anything", async () => {
    adminWith([]);
    const look = await readDocumentLook(own({ "document_settings.select": { data: null }, "schools.select": { data: { name: "Dev Public School" } } }), SCHOOL);
    expect(look).toMatchObject({
      font: "tinos",
      prefix: null,
      logoFileId: null,
      schoolName: "Dev Public School",
      letterhead: { preset: "centred", name: "Dev Public School", lines: [], logo: null, boardLogo: null },
    });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("draws the saved letterhead with both logos fetched as pictures inside the page", async () => {
    adminWith([
      { id: LOGO, storage_path: `${SCHOOL}/logos/${LOGO}.png`, content_type: "image/png", erasing_since: null },
      { id: BOARD, storage_path: `${SCHOOL}/logos/${BOARD}.png`, content_type: "image/png", erasing_since: null },
    ]);
    const look = await readDocumentLook(
      own({
        "document_settings.select": {
          data: { font: "carlito", number_prefix: "DPSR", logo_file_id: LOGO, letterhead: { preset: "two_logos", name: "DPS Rohini", lines: ["Sector 4"], boardLogoFileId: BOARD } },
        },
        "schools.select": { data: { name: "Dev Public School" } },
      }),
      SCHOOL,
    );
    const picture = `data:image/png;base64,${PNG.toString("base64")}`;
    expect(look.font).toBe("carlito");
    expect(look.prefix).toBe("DPSR");
    expect(look.letterhead).toEqual({ preset: "two_logos", name: "DPS Rohini", lines: ["Sector 4"], logo: picture, boardLogo: picture });
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/logos/${LOGO}.png`);
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/logos/${BOARD}.png`);
  });

  it("fetches the board's logo only for the two-logo layout, unless the settings page asks for both", async () => {
    adminWith([{ id: BOARD, storage_path: `${SCHOOL}/logos/${BOARD}.png`, content_type: "image/png", erasing_since: null }]);
    const settings = own({
      "document_settings.select": { data: { font: "tinos", number_prefix: null, logo_file_id: null, letterhead: { preset: "centred", boardLogoFileId: BOARD } } },
      "schools.select": { data: { name: "Dev" } },
    });
    expect((await readDocumentLook(settings, SCHOOL)).logos.boardLogo).toBeNull();
    expect(mockDownload).not.toHaveBeenCalled();
    expect((await readDocumentLook(settings, SCHOOL, { bothLogos: true })).logos.boardLogo).toMatch(/^data:image\/png;base64,/);
  });

  it("throws when a read fails, rather than drawing a page without its letterhead", async () => {
    adminWith([]);
    await expect(readDocumentLook(own({ "document_settings.select": { error: { message: "down" } } }), SCHOOL)).rejects.toThrow();
  });
});

describe("logoPictures", () => {
  it("answers null for a file that is not one of the school's pictures, or not in its logos folder when that is asked", async () => {
    const db = adminWith([
      { id: LOGO, storage_path: `${SCHOOL}/uploads/u/${LOGO}.pdf`, content_type: "application/pdf", erasing_since: null },
      { id: BOARD, storage_path: `${SCHOOL}/uploads/u/${BOARD}.png`, content_type: "image/png", erasing_since: null },
    ]);
    const got = await logoPictures(SCHOOL, [
      { id: LOGO, logosFolderOnly: false },
      { id: BOARD, logosFolderOnly: true },
    ]);
    expect(got.get(LOGO)).toBeNull();
    expect(got.get(BOARD)).toBeNull();
    expect(mockDownload).not.toHaveBeenCalled();
    // Only the school's own files are asked for.
    expect(db.callsFor("files")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("answers null for a file being erased, or one whose path is another school's", async () => {
    adminWith([
      { id: LOGO, storage_path: `${SCHOOL}/logos/${LOGO}.png`, content_type: "image/png", erasing_since: "2026-11-01T00:00:00Z" },
      { id: BOARD, storage_path: `${OTHER}/logos/${BOARD}.png`, content_type: "image/png", erasing_since: null },
    ]);
    const got = await logoPictures(SCHOOL, [
      { id: LOGO, logosFolderOnly: false },
      { id: BOARD, logosFolderOnly: false },
    ]);
    expect([got.get(LOGO), got.get(BOARD)]).toEqual([null, null]);
  });

  it("throws when a logo it should draw cannot be fetched", async () => {
    adminWith([{ id: LOGO, storage_path: `${SCHOOL}/logos/${LOGO}.png`, content_type: "image/png", erasing_since: null }]);
    mockDownload.mockResolvedValue({ data: null, error: { message: "gone" } });
    await expect(logoPictures(SCHOOL, [{ id: LOGO, logosFolderOnly: true }])).rejects.toBeTruthy();
  });
});
