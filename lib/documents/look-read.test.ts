// Reading the school's look (look-read.ts), with Supabase mocked: the
// settings and the school's name through the person's own client, then the
// logos with the secret key, found only in the school's logos folder and
// never through the files table, which that key may not read.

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

const MISSING = { data: null, error: { name: "StorageApiError", status: 400, statusCode: "404", message: "Object not found" } };

/** The logos folder holding these files; any other path is not found. A table read fails, as it does on the real database. */
function adminWith(paths: string[]) {
  const db = createMockSupabase({ responses: { "files.select": { error: { code: "42501", message: "permission denied for table files" } } } });
  mockDownload.mockImplementation(async (_bucket: string, path: string) => (paths.includes(path) ? { data: new Blob([PNG]), error: null } : MISSING));
  admin.current = { from: db.from, storage: { from: (bucket: string) => ({ download: (path: string) => mockDownload(bucket, path) }) } };
  return db;
}

const own = (responses: MockResponses) => createMockSupabase({ responses }) as never;

beforeEach(() => {
  vi.clearAllMocks();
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
    const db = adminWith([`${SCHOOL}/logos/${LOGO}.png`, `${SCHOOL}/logos/${BOARD}.jpg`]);
    const look = await readDocumentLook(
      own({
        "document_settings.select": {
          data: { font: "carlito", number_prefix: "DPSR", logo_file_id: LOGO, letterhead: { preset: "two_logos", name: "DPS Rohini", lines: ["Sector 4"], boardLogoFileId: BOARD } },
        },
        "schools.select": { data: { name: "Dev Public School" } },
      }),
      SCHOOL,
    );
    const png = `data:image/png;base64,${PNG.toString("base64")}`;
    const jpeg = `data:image/jpeg;base64,${PNG.toString("base64")}`;
    expect(look.font).toBe("carlito");
    expect(look.prefix).toBe("DPSR");
    expect(look.letterhead).toEqual({ preset: "two_logos", name: "DPS Rohini", lines: ["Sector 4"], logo: png, boardLogo: jpeg });
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/logos/${LOGO}.png`);
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/logos/${BOARD}.jpg`);
    // The secret key never reads the files table, which it has no grant on.
    expect(db.callsFor("files")).toEqual([]);
  });

  it("fetches the board's logo only for the two-logo layout, unless the settings page asks for both", async () => {
    adminWith([`${SCHOOL}/logos/${BOARD}.png`]);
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
  it("finds a logo only in this school's logos folder, as a PNG or a JPEG, and answers null for anything else", async () => {
    adminWith([`${SCHOOL}/logos/${LOGO}.png`, `${OTHER}/logos/${BOARD}.png`, `${SCHOOL}/uploads/u/${BOARD}.png`]);
    const got = await logoPictures(SCHOOL, [LOGO, BOARD, "../../x", LOGO]);
    expect(got.get(LOGO)).toMatch(/^data:image\/png;base64,/);
    expect(got.get(BOARD)).toBeNull();
    expect(got.get("../../x")).toBeNull();
    // Each logo is looked for once, in this school's folder alone; a name that is not an id is never fetched.
    expect(mockDownload.mock.calls.map((c) => c[1])).toEqual([`${SCHOOL}/logos/${LOGO}.png`, `${SCHOOL}/logos/${BOARD}.png`, `${SCHOOL}/logos/${BOARD}.jpg`]);
  });

  it("throws when a logo cannot be fetched for any reason but its absence", async () => {
    adminWith([]);
    mockDownload.mockResolvedValue({ data: null, error: { name: "StorageUnknownError", message: "fetch failed", originalError: { status: 503 } } });
    await expect(logoPictures(SCHOOL, [LOGO])).rejects.toBeTruthy();
  });
});
