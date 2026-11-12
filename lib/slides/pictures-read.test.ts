// Reading a deck's pictures for its downloads (pictures-read.ts): only the
// files the person's own read returns, PNG and JPEG only, a fetch that fails
// is an error, and a phone photo kept on its side comes out upright.

import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";

const mockDownload = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }),
}));

import { pictureSize } from "./pptx";
import { readDeckPictures, uprightPicture } from "./pictures-read";

const SCHOOL = "00000000-0000-4000-8000-0000000000a1";
const PNG = "00000000-0000-4000-8000-0000000000f1";
const JPEG = "00000000-0000-4000-8000-0000000000f2";
const PDF = "00000000-0000-4000-8000-0000000000f3";

type Row = { id: string; storage_path: string; content_type: string };
/** The person's own client: it returns only the rows they may read, and remembers what it was asked. */
function personDb(rows: Row[], error: unknown = null) {
  const asked: { ids?: string[]; school?: string } = {};
  const db = {
    from: (table: string) => {
      expect(table).toBe("files");
      const chain = {
        select: () => chain,
        in: (_col: string, ids: string[]) => ((asked.ids = ids), chain),
        eq: (_col: string, school: string) => {
          asked.school = school;
          return Promise.resolve({ data: error ? null : rows, error });
        },
      };
      return chain;
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, asked };
}

const blob = (b: Uint8Array | Buffer) => ({ data: new Blob([new Uint8Array(b)]), error: null });

beforeEach(() => {
  mockDownload.mockReset();
});

describe("reading a deck's pictures", () => {
  it("fetches the pictures the person may read, in this school, PNG and JPEG only", async () => {
    const png = await sharp({ create: { width: 30, height: 20, channels: 3, background: "#2A78D6" } }).png().toBuffer();
    const jpeg = await sharp({ create: { width: 50, height: 40, channels: 3, background: "#7A1F3D" } }).jpeg().toBuffer();
    mockDownload.mockImplementation(async (at: string) => blob(at.endsWith(".png") ? png : jpeg));
    const { db, asked } = personDb([
      { id: PNG, storage_path: `${SCHOOL}/uploads/a.png`, content_type: "image/png" },
      { id: JPEG, storage_path: `${SCHOOL}/uploads/b.jpg`, content_type: "image/jpeg" },
      { id: PDF, storage_path: `${SCHOOL}/uploads/c.pdf`, content_type: "application/pdf" },
    ]);
    // A fourth file the person may not read: their own read does not return it.
    const got = await readDeckPictures(db, SCHOOL, [PNG, JPEG, PDF, "00000000-0000-4000-8000-0000000000f4"]);
    expect(asked).toEqual({ ids: [PNG, JPEG, PDF, "00000000-0000-4000-8000-0000000000f4"], school: SCHOOL });
    expect([...got.keys()].sort()).toEqual([PNG, JPEG].sort());
    expect(got.get(PNG)?.type).toBe("image/png");
    expect(pictureSize(got.get(JPEG)!.bytes)).toEqual({ w: 50, h: 40 });
    expect(mockDownload).toHaveBeenCalledTimes(2);
  });

  it("asks for nothing when the deck shows no pictures", async () => {
    const { db, asked } = personDb([]);
    expect((await readDeckPictures(db, SCHOOL, [])).size).toBe(0);
    expect(asked).toEqual({});
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("fails rather than make a file without a picture the person may see", async () => {
    mockDownload.mockResolvedValue({ data: null, error: { message: "Object not found" } });
    const { db } = personDb([{ id: PNG, storage_path: `${SCHOOL}/uploads/a.png`, content_type: "image/png" }]);
    await expect(readDeckPictures(db, SCHOOL, [PNG])).rejects.toThrow(/could not be fetched \(Object not found\)/);
  });

  it("fails when the person's own read fails, never treating it as no pictures", async () => {
    const { db } = personDb([], { message: "permission denied", code: "42501" });
    await expect(readDeckPictures(db, SCHOOL, [PNG])).rejects.toThrow();
  });

  it("turns a phone photo kept on its side upright, and leaves every other picture as it came", async () => {
    // Stored 40 wide and 20 high, with a note to turn it a quarter: it is seen 20 wide and 40 high.
    const sideways = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#2A78D6" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const turned = await uprightPicture({ bytes: new Uint8Array(sideways), type: "image/jpeg" });
    expect(pictureSize(turned.bytes)).toEqual({ w: 20, h: 40 });
    expect((await sharp(turned.bytes).metadata()).orientation).toBeUndefined();
    expect(turned.type).toBe("image/jpeg");

    const upright = new Uint8Array(await sharp({ create: { width: 40, height: 20, channels: 3, background: "#2A78D6" } }).jpeg().toBuffer());
    expect((await uprightPicture({ bytes: upright, type: "image/jpeg" })).bytes).toBe(upright);
    const junk = new TextEncoder().encode("not a picture");
    expect((await uprightPicture({ bytes: junk, type: "image/png" })).bytes).toBe(junk);
  });
});
