// Proves the hard-drive copy only adds: it never overwrites or deletes, refuses
// an unplugged drive, a key that cannot see the five buckets and names that
// climb out of the folder, and never keeps a short or empty download as a copy.
// The network part is a stand-in Storage.

import { mkdtemp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARRIVING as RULES_ARRIVING } from "@/lib/documents/rules";
import { BUCKETS as CLOCK_BUCKETS } from "@/lib/file-copy/buckets";
import { ARRIVING, BUCKETS, DriveRefusal, checkBucketsVisible, checkFolder, copyToDrive, destinationFor, placeFile, problemReport } from "./copy-files-to-drive-lib.mjs";

type Client = Parameters<typeof copyToDrive>[0]["supabase"];
type Stored = Record<string, Record<string, string>>;
type Options = { shortRead?: boolean; listFails?: string; refuse?: string[]; gone?: string[]; visible?: string[]; noSizes?: boolean; emptyRead?: boolean };

function fakeStorage(stored: Stored, opts: Options = {}): Client {
  const fake = {
    storage: {
      async listBuckets() {
        return { data: (opts.visible ?? Object.keys(stored)).map((id) => ({ id })), error: null };
      },
      from(bucket: string) {
        return {
          async list(prefix: string, o: { limit: number; offset: number }) {
            if (opts.listFails === bucket) return { data: null, error: { message: "no" } };
            const level = new Map<string, object>();
            for (const [n, text] of Object.entries(stored[bucket] ?? {})) {
              if (prefix && !n.startsWith(`${prefix}/`)) continue;
              const rest = prefix ? n.slice(prefix.length + 1) : n;
              const [head, ...tail] = rest.split("/");
              level.set(head, tail.length ? { name: head, id: null } : { name: head, id: "x", ...(opts.noSizes ? {} : { metadata: { size: text.length } }) });
            }
            const all = [...level.values()].sort((a, b) => String((a as { name: string }).name).localeCompare(String((b as { name: string }).name)));
            return { data: all.slice(o.offset, o.offset + o.limit), error: null };
          },
          async download(name: string) {
            if (opts.refuse?.includes(name)) return { data: null, error: { message: "refused", statusCode: "403" } };
            const text = stored[bucket]?.[name];
            if (text === undefined || opts.gone?.includes(name)) return { data: null, error: { message: "Object not found", statusCode: "404" } };
            return { data: new Blob([opts.emptyRead ? "" : opts.shortRead ? text.slice(1) : text]), error: null };
          },
        };
      },
    },
  };
  return fake as unknown as Client;
}

async function drive() {
  return mkdtemp(join(tmpdir(), "drive-copy-"));
}

describe("Copying files to the owner's hard drive", () => {
  it("keeps the same five buckets as the hourly copy to Amazon", () => {
    expect([...BUCKETS]).toEqual([...CLOCK_BUCKETS]);
  });

  it("leaves out a photo that has only come up, still with the place in it, as the hourly copy does", async () => {
    expect(ARRIVING).toBe(RULES_ARRIVING);
    const folder = await drive();
    const supabase = fakeStorage({ "workspace-files": { "arriving/s1/uploads/mrs-rao/a.jpg": "with the place", "s1/uploads/mrs-rao/a.jpg": "clean" } });
    expect(await copyToDrive({ supabase, folder, buckets: ["workspace-files"] })).toMatchObject({ copied: 1 });
    expect(await readdir(join(folder, "workspace-files"))).toEqual(["s1"]);
  });

  it("puts a file the drive lacks at its bucket and path, and a file inside a folder inside a folder", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "school-1/2026/form.pdf": "scan" } }), folder });
    expect(counts).toMatchObject({ copied: 1, failed: 0, listFailed: 0 });
    expect(await readFile(join(folder, "documents", "school-1", "2026", "form.pdf"), "utf8")).toBe("scan");
  });

  it("copies every file of a folder holding more than a thousand", async () => {
    const folder = await drive();
    const many: Record<string, string> = {};
    for (let i = 0; i < 1001; i++) many[`s/f${String(i).padStart(4, "0")}.txt`] = "x";
    // The drive already holds the first 999, written plainly: the copy flushes each file it places to the disk,
    // and waiting for that 1,001 times took longer than the test may on a busy machine (#1698). The two left
    // are the last name of Storage's first page of 1,000 and the first of its second.
    await mkdir(join(folder, "documents", "s"), { recursive: true });
    await Promise.all(Object.keys(many).slice(0, 999).map((name) => writeFile(join(folder, "documents", name), "x")));
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: many }), folder });
    expect(counts).toMatchObject({ alreadyThere: 999, copied: 2, failed: 0 });
    expect(await readdir(join(folder, "documents", "s"))).toHaveLength(1001);
  });

  it("leaves a file the drive already holds exactly as it is", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "a.pdf"), "same size!");
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "newer text" } }), folder });
    expect(counts).toMatchObject({ alreadyThere: 1, copied: 0, short: 0 });
    expect(await readFile(join(folder, "documents", "a.pdf"), "utf8")).toBe("same size!");
  });

  it("never removes a file from the drive when it has left the school's storage", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "erased.pdf"), "kept");
    await copyToDrive({ supabase: fakeStorage({ documents: {} }), folder });
    expect(await readFile(join(folder, "documents", "erased.pdf"), "utf8")).toBe("kept");
  });

  it("counts a file erased while the copy ran as erased, not as a failure", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "gone soon" } }, { gone: ["a.pdf"] }), folder });
    expect(counts).toMatchObject({ vanished: 1, failed: 0, copied: 0 });
    expect(problemReport(counts)).toBe("Problem report: none");
  });

  it("counts a refused download as failed and still copies the others", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "one", "b.pdf": "two" } }, { refuse: ["a.pdf"] }), folder });
    expect(counts).toMatchObject({ failed: 1, copied: 1 });
    expect(await readFile(join(folder, "documents", "b.pdf"), "utf8")).toBe("two");
  });

  it("counts a short download as failed and leaves no file under the real name", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "whole file" } }, { shortRead: true }), folder });
    expect(counts.failed).toBe(1);
    expect(await readdir(folder)).not.toContain("documents");
  });

  it("counts an empty download as failed when the listing does not say the file is empty", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "has bytes" } }, { noSizes: true, emptyRead: true }), folder });
    expect(counts).toMatchObject({ failed: 1, copied: 0 });
  });

  it("counts a short file already on the drive, lists its path and does not overwrite it", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "a.pdf"), "");
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "whole file" } }), folder });
    expect(counts).toMatchObject({ short: 1, alreadyThere: 0, copied: 0, shortPaths: ["documents/a.pdf"] });
    expect(await readFile(join(folder, "documents", "a.pdf"), "utf8")).toBe("");
    expect(problemReport(counts)).toMatch(/short-files\.txt/);
  });

  it("counts an empty file already on the drive as short when the listing gave no size", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "a.pdf"), "");
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "has bytes" } }, { noSizes: true }), folder });
    expect(counts).toMatchObject({ short: 1, alreadyThere: 0 });
  });

  it("counts a failure when a file stands where a folder is needed", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "school-1"), "a file, not a folder");
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "school-1/form.pdf": "scan" } }), folder });
    expect(counts).toMatchObject({ failed: 1, copied: 0 });
  });

  it("leaves no temporary file behind when a copy completes or the move fails", async () => {
    const folder = await drive();
    await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "scan" } }), folder });
    expect(await readdir(join(folder, "documents"))).toEqual(["a.pdf"]);
    const target = join(folder, "documents", "a-folder");
    await mkdir(target);
    await writeFile(join(target, "inside"), "x");
    await expect(placeFile(target, new Uint8Array([1, 2, 3]))).rejects.toThrow();
    expect((await readdir(join(folder, "documents"))).sort()).toEqual(["a-folder", "a.pdf"]);
    expect((await stat(target)).isDirectory()).toBe(true);
  });

  it("counts a bucket whose list could not be read and carries on with the others", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ "school-guides": { "g.pdf": "guide" } }, { listFails: "documents" }), folder });
    expect(counts.listFailed).toBe(1);
    expect(counts.copied).toBe(1);
  });

  it("refuses a key that cannot see all five file buckets", async () => {
    const all = [...BUCKETS];
    await expect(checkBucketsVisible(fakeStorage({}, { visible: all.slice(0, 4) }))).rejects.toThrow(DriveRefusal);
    await expect(checkBucketsVisible(fakeStorage({}, { visible: [] }))).rejects.toThrow(DriveRefusal);
    await expect(checkBucketsVisible(fakeStorage({}, { visible: all }))).resolves.toBeUndefined();
  });

  it("refuses a folder that does not exist, as an unplugged drive leaves it", async () => {
    await expect(checkFolder("/Volumes/not-plugged-in/rahat-files")).rejects.toThrow(DriveRefusal);
    await expect(checkFolder(undefined)).rejects.toThrow(DriveRefusal);
    const folder = await drive();
    await writeFile(join(folder, "a-file"), "x");
    await expect(checkFolder(join(folder, "a-file"))).rejects.toThrow(DriveRefusal);
  });

  it("refuses a stored name that would climb out of the folder", () => {
    for (const bad of ["../x", "a/../../x", "/etc/passwd", "a//b", "a\\b", ""]) {
      expect(() => destinationFor("/Volumes/d/files", "documents", bad)).toThrow(DriveRefusal);
    }
  });

  it("ends with a problem report that names what failed", () => {
    const none = { copied: 3, alreadyThere: 1, vanished: 0, short: 0, failed: 0, listFailed: 0, shortPaths: [] };
    expect(problemReport(none)).toBe("Problem report: none");
    expect(problemReport({ ...none, failed: 2, listFailed: 1 })).toMatch(/1 bucket listing.*2 file\(s\) failed/);
  });
});
