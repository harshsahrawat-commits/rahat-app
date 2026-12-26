import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_WORDS } from "@/lib/library/photo-words";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * Photo on the Library page (docs/library.md, part 11), with Supabase, "who is
 * asking" and the model call mocked: who may have a photo read, what comes
 * back for the two boxes, and that neither the photo nor its words are kept.
 */

const { mockStaffForAction, mockRead } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRead: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction, staffForPage: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/library/photo-reader", async (real) => ({ ...(await real<typeof import("@/lib/library/photo-reader")>()), readBookPhoto: mockRead }));

import { POST } from "./route";

const E = PHOTO_WORDS.errors;
const SCHOOL = "00000000-0000-4000-8000-000000000001";
/** Sends a photo as the page does, and gives back what the page is told. */
async function send(form: FormData) {
  const answer = await POST(new Request("http://localhost/api/library/photo?school=nextgen", { method: "POST", body: form }));
  expect(answer.headers.get("Cache-Control")).toBe("private, no-store");
  return answer.json();
}
const USAGE = { inputTokens: 2100, outputTokens: 60 };

function setup({ keeps = true, staffId = "joshi" } = {}) {
  const supabase = createMockSupabase({
    user: { id: staffId },
    responses: { "rpc.schools_i_keep_library": { data: keeps ? [SCHOOL] : [] }, "events.insert": { data: null } },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, staffId, userId: staffId, slug: "nextgen" } });
  return supabase;
}
async function photo(bytes?: Buffer) {
  const jpeg = bytes ?? (await sharp({ create: { width: 90, height: 120, channels: 3, background: "#3366aa" } }).jpeg().toBuffer());
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(jpeg)], "book", { type: "image/jpeg" }));
  return form;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRead.mockResolvedValue({ ok: true, book: { title: "The Blue Umbrella", author: "Ruskin Bond" }, model: "a-model", usage: USAGE });
});

describe("Photo on the Library page", () => {
  it("check 2: the photo comes back as the book's title and author, and only that a photo was read is kept", async () => {
    const supabase = setup();
    expect(await send(await photo())).toEqual({ ok: true, title: "The Blue Umbrella", author: "Ruskin Bond" });
    const kept = supabase.callsFor("events").map((c) => c.args[0]);
    expect(kept).toEqual([
      expect.objectContaining({ school_id: SCHOOL, actor_id: "joshi", action: "library.photo_read", payload: { found: true, model: "a-model", input_tokens: 2100, output_tokens: 60 } }),
    ]);
    expect(JSON.stringify(kept)).not.toContain("Umbrella");
    expect(supabase.calls.filter((c) => ["insert", "update", "upsert", "delete"].includes(c.method)).map((c) => c.table)).toEqual(["events"]);
  });

  it("someone who does not keep the library, or is signed out, has no photo read", async () => {
    setup({ keeps: false });
    expect(await send(await photo())).toEqual({ ok: false, error: E.notYours });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await send(await photo())).toEqual({ ok: false, error: E.signIn });
    expect(mockRead).not.toHaveBeenCalled();
  });

  it("check 2: when the photo can't be read, the page says so and the title is typed", async () => {
    setup();
    mockRead.mockResolvedValueOnce({ ok: true, book: null, model: "a-model", usage: USAGE });
    expect(await send(await photo())).toEqual({ ok: false, error: E.noBook });
    mockRead.mockResolvedValueOnce({ ok: false, reason: "failed" });
    expect(await send(await photo())).toEqual({ ok: false, error: E.couldnt });
    mockRead.mockResolvedValueOnce({ ok: false, reason: "no_key" });
    expect(await send(await photo())).toEqual({ ok: false, error: E.unavailable });
    for (const words of [E.noBook, E.couldnt, E.unavailable, E.tooMany]) expect(words).toMatch(/[Tt]ype the title/);
  });

  it("a file that is no picture, or none at all, is refused before any model is asked", async () => {
    setup();
    expect(await send(await photo(Buffer.from("not a picture")))).toEqual({ ok: false, error: E.notAPhoto });
    expect(await send(new FormData())).toEqual({ ok: false, error: E.notAPhoto });
    expect(mockRead).not.toHaveBeenCalled();
  });

  it("one person has at most 60 photos read in ten minutes, and a reading that failed does not count", async () => {
    setup({ staffId: "busy" });
    mockRead.mockResolvedValueOnce({ ok: false, reason: "failed" });
    const form = await photo();
    for (let i = 0; i < 61; i++) await send(form);
    expect(mockRead).toHaveBeenCalledTimes(61);
    expect(await send(form)).toEqual({ ok: false, error: E.tooMany });
    expect(mockRead).toHaveBeenCalledTimes(61);
  });
});
