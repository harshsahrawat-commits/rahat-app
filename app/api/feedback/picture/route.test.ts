import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The picture that goes with a piece of feedback, on its way in, with the
 * session, the storage and the database stood in for. Whose piece it may go
 * with, and that a second one is refused, are the database's rules (proven in
 * supabase/rls.integration.test.ts); here: the checks that come first, what is
 * kept and where, and that nothing kept goes unrecorded without being removed.
 */

const { mockResolveApiSession, mockAdmin } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockAdmin: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));

import { FEEDBACK_PICTURE_MAX_BYTES } from "@/lib/feedback/picture";
import { FEEDBACK_PICTURE_WORDS } from "@/lib/feedback/words";
import { POST } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const PIECE = id(9);
const KEY = id(5);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

const upload = vi.fn();
const remove = vi.fn();
const rpc = vi.fn();
const from = vi.fn(() => ({ upload, remove }));

function signedIn(responses: MockResponses = { "feedback_to_rahat.select": { data: { id: PIECE, school_id: SCHOOL } } }) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return { supabase, userId };
}

const post = (body: Uint8Array, { key = KEY, type = "image/jpeg" }: { key?: string; type?: string } = {}) =>
  POST(new Request(`http://localhost/api/feedback/picture?key=${key}`, { method: "POST", headers: { "Content-Type": type }, body: Buffer.from(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.mockReturnValue({ storage: { from }, rpc });
  upload.mockResolvedValue({ data: { path: "x" }, error: null });
  remove.mockResolvedValue({ data: [], error: null });
  rpc.mockResolvedValue({ data: true, error: null });
});

describe("POST /api/feedback/picture", () => {
  it("keeps Mrs Sharma's picture with the piece she just sent, for 90 days, under a name nobody can guess", async () => {
    const { supabase, userId } = signedIn();
    const res = await post(JPEG);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    // Her own piece, found by the key of the Send it came from.
    const eqs = supabase.callsFor("feedback_to_rahat").filter((c) => c.method === "eq").map((c) => c.args);
    expect(eqs).toEqual([["written_by", userId], ["sent_key", KEY]]);

    expect(from).toHaveBeenCalledWith("feedback-pictures");
    const [path, bytes, options] = upload.mock.calls[0]!;
    expect(path).toMatch(new RegExp(`^${SCHOOL}/${PIECE}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$`));
    expect([...bytes]).toEqual([...JPEG]);
    expect(options).toEqual({ contentType: "image/jpeg", upsert: false });
    expect(rpc).toHaveBeenCalledWith("record_feedback_picture", {
      p_feedback: PIECE,
      p_writer: userId,
      p_path: path,
      p_sha256: createHash("sha256").update(JPEG).digest("hex"),
      p_days: 90,
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it("a second press keeps the first picture, and the copy it sent is removed", async () => {
    signedIn();
    rpc.mockResolvedValue({ data: false, error: null });
    const res = await post(JPEG);
    expect(await res.json()).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0]![0]]);
  });

  it("asks nothing of the storage when signed out, with no key, for a piece that is not theirs, or for what is no picture", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await post(JPEG)).status).toBe(401);
    signedIn();
    expect((await post(JPEG, { key: "nope" })).status).toBe(400);
    expect((await post(JPEG, { type: "text/html" })).status).toBe(400);
    const page = await post(new TextEncoder().encode("<html></html>"));
    expect(page.status).toBe(400);
    expect(await page.json()).toEqual({ ok: false, error: FEEDBACK_PICTURE_WORDS.errors.notPicture });
    const heavy = new Uint8Array(FEEDBACK_PICTURE_MAX_BYTES + 1);
    heavy.set(JPEG.slice(0, 4));
    heavy.set([0xff, 0xd9], heavy.length - 2);
    expect((await post(heavy)).status).toBe(413);
    signedIn({ "feedback_to_rahat.select": { data: null } });
    expect((await post(JPEG)).status).toBe(404);
    expect(upload).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a picture that could not be kept is said to have failed, and one the database refused leaves no bytes behind", async () => {
    signedIn();
    upload.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect((await post(JPEG)).status).toBe(502);
    expect(rpc).not.toHaveBeenCalled();

    // The database's own refusal: an older piece of hers, or another person's.
    signedIn();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "no", hint: "feedback_picture_not_theirs" } });
    expect((await post(JPEG)).status).toBe(403);
    expect(remove).toHaveBeenLastCalledWith([upload.mock.calls[1]![0]]);

    signedIn();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "no", hint: "feedback_picture_not_there" } });
    expect((await post(JPEG)).status).toBe(502);
    expect(remove).toHaveBeenLastCalledWith([upload.mock.calls[2]![0]]);
  });

  it("when only the database's answer was lost, the bytes stay, because it may have recorded them; the second try removes its own copy alone", async () => {
    signedIn();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "", message: "TypeError: fetch failed" } });
    expect((await post(JPEG)).status).toBe(502);
    expect(remove).not.toHaveBeenCalled();

    // It had: the piece has its picture, so this copy goes and the first one still opens.
    signedIn();
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect((await post(JPEG)).status).toBe(200);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[1]![0]]);
  });

  it("a failed read of their pieces is a failure, never \"no such piece\"", async () => {
    signedIn({ "feedback_to_rahat.select": { data: null, error: { code: "08006", message: "down" } } });
    expect((await post(JPEG)).status).toBe(502);
  });
});
