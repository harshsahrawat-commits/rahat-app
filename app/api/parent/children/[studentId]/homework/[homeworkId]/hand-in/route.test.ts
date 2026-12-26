// Handing a child's finished homework in through Rahat (checks 9 and 10 of
// the owner's plan, 22 December 2026): the three endpoints the family's page
// and, later, the phone apps call, with the parent's Supabase client and the
// secret-key client mocked. Who may hand in what is the database's rule
// (hand_in_homework(), parent_child_handed_in()), tested on a real one
// (supabase/rls.integration.test.ts); here: that it is asked as the parent
// before any link is made or any file kept, and how each refusal reads.

import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockSignedUpload, mockDownload, mockUpload, mockRemove } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockSignedUpload: vi.fn(),
  mockDownload: vi.fn(),
  mockUpload: vi.fn(),
  mockRemove: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ createSignedUploadUrl: mockSignedUpload, download: mockDownload, upload: mockUpload, remove: mockRemove }) },
  }),
}));

import { FAMILY_COULDNT } from "@/lib/documents/signing/family-routes";
import { HAND_IN_WORDS } from "@/lib/homework/hand-in-words";
import { POST as handIn } from "./route";
import { POST as keep } from "./files/route";
import { POST as link } from "./files/link/route";

const words = HAND_IN_WORDS.errors;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [SCHOOL, AARAV, HINDI, FILE, SECOND] = [id(1), id(3), id(5), id(50), id(51)];
/** Page 12 as a phone writes it, with the place it was taken among its notes. */
const JPEG = new Uint8Array(
  await sharp({ create: { width: 40, height: 30, channels: 3, background: "#f4f1e8" } })
    .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "28/1 36/1 50/1" } })
    .jpeg()
    .toBuffer(),
);

/** Aarav's page as his mother's own read of it answers. */
const page = (can_hand_in: boolean): MockResponses => ({
  "rpc.parent_child_handed_in": { data: [{ homework_id: HINDI, can_hand_in, handed_in_at: null, changed_at: null, files: [] }] },
  "rpc.parent_children_display": { data: [{ student_id: AARAV, school_id: SCHOOL, school_name: "Dev School", class_label: "4-A" }] },
});
const ONLINE_TOO = page(true);
const IN_CLASS = page(false);

let me = "";
function signedIn(responses: MockResponses) {
  me = crypto.randomUUID();
  const supabase = createMockSupabase({ user: { id: me }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: me }, via: "cookie" });
  return supabase;
}
type Post = typeof handIn;
const call = (post: Post, body: unknown, student = AARAV, homework = HINDI) =>
  post(new Request("http://localhost/hand-in", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), {
    params: Promise.resolve({ studentId: student, homeworkId: homework }),
  });
const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as unknown });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSignedUpload.mockImplementation(async (path: string) => ({ data: { token: "tok", signedUrl: `https://store.test/${path}?token=tok` }, error: null }));
  mockDownload.mockResolvedValue({ data: new Blob([JPEG]), error: null });
  mockUpload.mockResolvedValue({ data: {}, error: null });
  mockRemove.mockResolvedValue({ data: [], error: null });
});

describe("a link to send one photo or PDF of finished homework", () => {
  it("goes to where Aarav's mother's files at his school come up, never to a file's own address, once, and is never cached", async () => {
    signedIn(ONLINE_TOO);
    const res = await call(link, { type: "image/jpeg", size: 900_000 });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const { fileId, url } = (await res.json()) as { fileId: string; url: string };
    expect(url).toBe(`https://store.test/arriving/${SCHOOL}/uploads/${me}/${fileId}.jpg?token=tok`);
  });

  it("is not made in a school that takes homework on paper only, for a piece not on the child's page, or for a wrong kind or size", async () => {
    signedIn(IN_CLASS);
    expect(await answer(await call(link, { type: "image/jpeg", size: 900 }))).toEqual({ status: 409, body: { ok: false, error: words.onPaper } });
    signedIn(ONLINE_TOO);
    expect(await answer(await call(link, { type: "image/jpeg", size: 900 }, AARAV, id(6)))).toEqual({ status: 409, body: { ok: false, error: words.notHere } });
    expect(await answer(await call(link, { type: "image/jpeg", size: 900 }, id(4)))).toEqual({ status: 409, body: { ok: false, error: words.notHere } });
    expect(await answer(await call(link, { type: "image/heic", size: 900 }))).toEqual({ status: 409, body: { ok: false, error: words.type } });
    expect(await answer(await call(link, { type: "application/pdf", size: 11 * 1024 * 1024 }))).toEqual({ status: 409, body: { ok: false, error: words.size } });
    expect(await answer(await call(link, { type: "image/jpeg", size: 0 }))).toEqual({ status: 409, body: { ok: false, error: "That file is empty. Choose it again." } });
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });
});

describe("keeping a file that was sent", () => {
  const PHOTO = { fileId: FILE.toUpperCase(), type: "image/jpeg", name: "Page 12.jpg" };

  it("reads the stored bytes back, takes out the place the photo was taken, and records it as the parent's, handing nothing in yet", async () => {
    const supabase = signedIn({ ...ONLINE_TOO, "rpc.record_family_upload": { data: FILE } });
    expect(await answer(await call(keep, PHOTO))).toEqual({ status: 200, body: { ok: true, fileId: FILE, name: "Page 12.jpg" } });
    expect(mockDownload.mock.calls).toEqual([[`arriving/${SCHOOL}/uploads/${me}/${FILE}.jpg`]]);
    expect(Buffer.from((await sharp(JPEG).metadata()).exif!).toString("latin1")).toContain("N\0");
    const [path, kept] = mockUpload.mock.calls[0]! as [string, Uint8Array];
    expect(path).toBe(`${SCHOOL}/uploads/${me}/${FILE}.jpg`);
    expect((await sharp(kept).metadata()).exif).toBeUndefined();
    expect(mockRemove.mock.calls).toEqual([[[`arriving/${SCHOOL}/uploads/${me}/${FILE}.jpg`]]]);
    expect(supabase.callsFor("rpc.record_family_upload")[0]!.args[0]).toMatchObject({ p_school_id: SCHOOL, p_file_id: FILE, p_original_name: "Page 12.jpg" });
    expect(supabase.callsFor("rpc.hand_in_homework")).toHaveLength(0);
  });

  it("refuses bytes that aren't the photo they claim to be, and any file in a school that takes homework on paper only, recording neither", async () => {
    const online = signedIn(ONLINE_TOO);
    mockDownload.mockResolvedValue({ data: new Blob(["hello"]), error: null });
    expect(await answer(await call(keep, PHOTO))).toEqual({ status: 409, body: { ok: false, error: words.notThat } });
    expect(online.callsFor("rpc.record_family_upload")).toHaveLength(0);
    const inClass = signedIn(IN_CLASS);
    expect(await answer(await call(keep, PHOTO))).toEqual({ status: 409, body: { ok: false, error: words.onPaper } });
    expect(inClass.callsFor("rpc.record_family_upload")).toHaveLength(0);
  });

  it("is Rahat's own failure, a 502, when the bytes never arrived or no file is named", async () => {
    signedIn(ONLINE_TOO);
    mockDownload.mockResolvedValue({ data: null, error: new Error("not found") });
    expect(await answer(await call(keep, PHOTO))).toEqual({ status: 502, body: { ok: false, error: FAMILY_COULDNT } });
    expect((await call(keep, { ...PHOTO, fileId: "nope" })).status).toBe(502);
  });
});

describe("handing the homework in", () => {
  it("gives the whole list to the piece in its order, asked as the parent", async () => {
    const supabase = signedIn({ "rpc.hand_in_homework": { data: true } });
    expect(await answer(await call(handIn, { files: [SECOND.toUpperCase(), FILE], shown: [FILE.toUpperCase()] }))).toEqual({ status: 200, body: { ok: true } });
    expect(supabase.callsFor("rpc.hand_in_homework")[0]!.args[0]).toEqual({ p_homework: HINDI, p_student: AARAV, p_files: [SECOND, FILE], p_shown: [FILE] });
    // A page that says nothing of what it showed is taken to have shown nothing.
    await call(handIn, { files: [FILE] });
    expect(supabase.callsFor("rpc.hand_in_homework")[1]!.args[0]).toMatchObject({ p_shown: [] });
  });

  it("needs one to five files, each named properly, before the database is asked", async () => {
    const supabase = signedIn({ "rpc.hand_in_homework": { data: true } });
    for (const [files, error] of [
      [[], words.none],
      [undefined, words.none],
      [[1, 2, 3, 4, 5, 6].map(id), words.tooMany],
      [["nope"], words.files],
    ] as const) {
      expect(await answer(await call(handIn, { files }))).toEqual({ status: 409, body: { ok: false, error } });
    }
    expect(supabase.callsFor("rpc.hand_in_homework")).toHaveLength(0);
  });

  it("puts the database's refusals into words, and its own failure as a 502", async () => {
    const refused = async (hint: string | undefined) => {
      signedIn({ "rpc.hand_in_homework": { error: { message: "no", ...(hint ? { hint } : {}) } } });
      return answer(await call(handIn, { files: [FILE] }));
    };
    expect(await refused("homework_not_family")).toEqual({ status: 409, body: { ok: false, error: words.notHere } });
    expect(await refused("homework_in_class_only")).toEqual({ status: 409, body: { ok: false, error: words.onPaper } });
    expect(await refused("homework_hand_in_files")).toEqual({ status: 409, body: { ok: false, error: words.files } });
    expect(await refused("homework_hand_in_moved")).toEqual({ status: 409, body: { ok: false, error: words.moved, moved: true } });
    expect(await refused(undefined)).toEqual({ status: 502, body: { ok: false, error: FAMILY_COULDNT } });
  });
});

describe("all three", () => {
  it("ask nothing of the database signed out, or for a malformed address or body", async () => {
    for (const post of [link, keep, handIn]) {
      mockResolveApiSession.mockResolvedValue(null);
      expect((await call(post, {})).status).toBe(401);
      const supabase = signedIn(ONLINE_TOO);
      expect(await answer(await call(post, {}, "nope"))).toEqual({ status: 404, body: { ok: false, error: words.notHere } });
      expect((await call(post, {}, AARAV, "nope")).status).toBe(404);
      expect([409, 502]).toContain((await call(post, "not json")).status);
      expect(supabase.callsFor("rpc.hand_in_homework")).toHaveLength(0);
      expect(supabase.callsFor("rpc.record_family_upload")).toHaveLength(0);
    }
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });
});
