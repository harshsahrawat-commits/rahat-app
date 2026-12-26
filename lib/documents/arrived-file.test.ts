import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { arrivedFile } from "./arrived-file";
import { ARRIVING, arrivingPath } from "./rules";

// What becomes of a file between coming up and being kept, against a store in
// memory that answers as Supabase Storage does: one file at each address, and
// a second one at the same address refused.

const { store, fails, calls } = vi.hoisted(() => ({
  store: new Map<string, Uint8Array>(),
  /** What the store refuses to do just now. */
  fails: new Set<"upload" | "remove">(),
  calls: { before: null as null | (() => void) },
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: (bucket: string) => {
        if (bucket !== "workspace-files") throw new Error(`the wrong bucket: ${bucket}`);
        return {
          download: async (path: string) => {
            const held = store.get(path);
            return held ? { data: new Blob([new Uint8Array(held)]), error: null } : { data: null, error: { message: "Object not found" } };
          },
          upload: async (path: string, bytes: Uint8Array, options: { contentType: string; upsert?: boolean }) => {
            calls.before?.();
            if (fails.has("upload")) return { data: null, error: { message: "store down" } };
            if (store.has(path) && !options.upsert) return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
            store.set(path, bytes);
            return { data: { path }, error: null };
          },
          remove: async (paths: string[]) => {
            if (fails.has("remove")) return { data: null, error: { message: "store down" } };
            return { data: paths.filter((path) => store.delete(path)), error: null };
          },
        };
      },
    },
  }),
}));

const KEPT = "school-1/uploads/mrs-rao/page12.jpg";
const CAME = arrivingPath(KEPT);
const says = (bytes: Uint8Array, words: string) => Buffer.from(bytes).toString("latin1").includes(words);
let taken: Uint8Array;

beforeEach(async () => {
  store.clear();
  fails.clear();
  calls.before = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
  taken = new Uint8Array(
    await sharp({ create: { width: 40, height: 30, channels: 3, background: "#f4f1e8" } }).withExif({ IFD0: { Make: "Kitchen Phone" } }).jpeg().toBuffer(),
  );
});

describe("A photo on its way from a phone to where Rahat keeps it", () => {
  it("Mrs Rao's photo is kept clean at its own address, and the one that came up is gone", async () => {
    store.set(CAME, taken);
    const kept = await arrivedFile(KEPT, "image/jpeg");
    if (!kept.ok) throw new Error(kept.why);
    expect([...store.keys()]).toEqual([KEPT]);
    expect(store.get(KEPT)).toEqual(kept.bytes);
    expect(says(taken, "Kitchen Phone")).toBe(true);
    expect(says(kept.bytes, "Kitchen Phone")).toBe(false);
  });

  it("never stands at its own address with the place in it, not even for a moment", async () => {
    store.set(CAME, taken);
    const seen: boolean[] = [];
    calls.before = () => seen.push(store.has(KEPT));
    await arrivedFile(KEPT, "image/jpeg");
    expect(seen).toEqual([false]);
  });

  it("asked for by name, a photo she already keeps, such as her signature, is never written over", async () => {
    // Kept as it came from her phone, by a part of Rahat that does not clean photos.
    store.set(KEPT, taken);
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "failed" });
    expect(store.get(KEPT)).toBe(taken);
    // Nor when another photo has come up for the same address.
    store.set(CAME, new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#203040" } }).jpeg().toBuffer()));
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "failed" });
    expect(store.get(KEPT)).toBe(taken);
  });

  it("asked again because the first answer was lost, the kept photo is answered as it is", async () => {
    store.set(CAME, taken);
    const first = await arrivedFile(KEPT, "image/jpeg");
    const held = store.get(KEPT);
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual(first);
    expect(store.get(KEPT)).toBe(held);
  });

  it("asked twice at the same moment, both answers are the one kept photo", async () => {
    store.set(CAME, taken);
    const [one, two] = await Promise.all([arrivedFile(KEPT, "image/jpeg"), arrivedFile(KEPT, "image/jpeg")]);
    expect(one).toMatchObject({ ok: true });
    expect(two).toEqual(one);
    expect([...store.keys()]).toEqual([KEPT]);
  });

  it("a file that is refused, for its size or for not being a photo, leaves nothing behind", async () => {
    store.set(CAME, new TextEncoder().encode("<html><script>"));
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "notThat" });
    expect(store.size).toBe(0);
    // It begins like a photo and is none.
    store.set(CAME, taken.subarray(0, 40));
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "notThat" });
    expect(store.size).toBe(0);
    const large = new Uint8Array(10 * 1024 * 1024 + 1);
    large.set(taken);
    store.set(CAME, large);
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "size" });
    expect(store.size).toBe(0);
  });

  it("when the clean photo can't be put in its place, the one that came up waits, so she can try again", async () => {
    store.set(CAME, taken);
    fails.add("upload");
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "failed" });
    expect([...store.keys()]).toEqual([CAME]);
    fails.clear();
    expect(await arrivedFile(KEPT, "image/jpeg")).toMatchObject({ ok: true });
  });

  it("when what came up can't be taken out, the photo is kept all the same", async () => {
    store.set(CAME, taken);
    fails.add("remove");
    expect(await arrivedFile(KEPT, "image/jpeg")).toMatchObject({ ok: true });
    expect(store.has(CAME)).toBe(true);
  });

  it("one that never came up says so", async () => {
    expect(await arrivedFile(KEPT, "image/jpeg")).toEqual({ ok: false, why: "failed" });
  });

  it("comes up in a folder no kept file is in", () => {
    expect(CAME).toBe(`${ARRIVING}/${KEPT}`);
    expect(KEPT.startsWith(`${ARRIVING}/`)).toBe(false);
  });
});
