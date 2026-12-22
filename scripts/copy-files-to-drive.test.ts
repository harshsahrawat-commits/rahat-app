// Proves the hard-drive copy only adds: it never overwrites or deletes, refuses
// an unplugged drive and names that climb out of the folder, and counts a short
// download as a failure. The paid-for network part is a stand-in Storage.

import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUCKETS as CLOCK_BUCKETS } from "@/lib/file-copy/buckets";
import { BUCKETS, DriveRefusal, checkFolder, copyToDrive, destinationFor, problemReport } from "./copy-files-to-drive-lib.mjs";

type Client = Parameters<typeof copyToDrive>[0]["supabase"];
type Stored = Record<string, Record<string, string>>;

function fakeStorage(stored: Stored, opts: { shortRead?: boolean; listFails?: string } = {}) {
  return {
    storage: {
      from(bucket: string) {
        return {
          async list(prefix: string) {
            if (opts.listFails === bucket) return { data: null, error: { message: "no" } };
            const names = Object.keys(stored[bucket] ?? {});
            const level = new Map<string, object>();
            for (const n of names) {
              if (prefix && !n.startsWith(`${prefix}/`)) continue;
              const rest = prefix ? n.slice(prefix.length + 1) : n;
              const [head, ...tail] = rest.split("/");
              level.set(head, tail.length ? { name: head, id: null } : { name: head, id: "x", metadata: { size: stored[bucket][n].length } });
            }
            return { data: [...level.values()], error: null };
          },
          async download(name: string) {
            const text = stored[bucket]?.[name];
            if (text === undefined) return { data: null, error: { message: "gone" } };
            return { data: new Blob([opts.shortRead ? text.slice(1) : text]), error: null };
          },
        };
      },
    },
  };
}

async function drive() {
  return mkdtemp(join(tmpdir(), "drive-copy-"));
}

describe("Copying files to the owner's hard drive", () => {
  it("keeps the same five buckets as the hourly copy to Amazon", () => {
    expect([...BUCKETS]).toEqual([...CLOCK_BUCKETS]);
  });

  it("puts a file the drive lacks at its bucket and path", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "school-1/form.pdf": "scan" } }) as unknown as Client, folder });
    expect(counts).toMatchObject({ copied: 1, failed: 0, listFailed: 0 });
    expect(await readFile(join(folder, "documents", "school-1", "form.pdf"), "utf8")).toBe("scan");
  });

  it("leaves a file the drive already holds exactly as it is", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "a.pdf"), "older copy");
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "newer text" } }) as unknown as Client, folder });
    expect(counts.alreadyThere).toBe(1);
    expect(counts.copied).toBe(0);
    expect(await readFile(join(folder, "documents", "a.pdf"), "utf8")).toBe("older copy");
  });

  it("counts a short file already on the drive as failed and does not overwrite it", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "a.pdf"), "");
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "whole file" } }) as unknown as Client, folder });
    expect(counts).toMatchObject({ failed: 1, alreadyThere: 0, copied: 0 });
    expect(await readFile(join(folder, "documents", "a.pdf"), "utf8")).toBe("");
  });

  it("leaves no temporary file behind when a copy completes", async () => {
    const folder = await drive();
    await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "scan" } }) as unknown as Client, folder });
    expect(await readdir(join(folder, "documents"))).toEqual(["a.pdf"]);
  });

  it("never removes a file from the drive when it has left the school's storage", async () => {
    const folder = await drive();
    await mkdir(join(folder, "documents"), { recursive: true });
    await writeFile(join(folder, "documents", "erased.pdf"), "kept");
    await copyToDrive({ supabase: fakeStorage({ documents: {} }) as unknown as Client, folder });
    expect(await readFile(join(folder, "documents", "erased.pdf"), "utf8")).toBe("kept");
  });

  it("counts a short download as failed and leaves no file under the real name", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ documents: { "a.pdf": "whole file" } }, { shortRead: true }) as unknown as Client, folder });
    expect(counts.failed).toBe(1);
    expect(await readdir(join(folder)).catch(() => [])).not.toContain("documents");
  });

  it("counts a bucket whose list could not be read and carries on with the others", async () => {
    const folder = await drive();
    const counts = await copyToDrive({ supabase: fakeStorage({ "school-guides": { "g.pdf": "guide" } }, { listFails: "documents" }) as unknown as Client, folder });
    expect(counts.listFailed).toBe(1);
    expect(counts.copied).toBe(1);
  });

  it("refuses a folder that does not exist, as an unplugged drive leaves it", async () => {
    await expect(checkFolder("/Volumes/not-plugged-in/rahat-files")).rejects.toThrow(DriveRefusal);
    await expect(checkFolder(undefined)).rejects.toThrow(DriveRefusal);
  });

  it("refuses a stored name that would climb out of the folder", () => {
    for (const bad of ["../x", "a/../../x", "/etc/passwd", "a//b", "a\\b", ""]) {
      expect(() => destinationFor("/Volumes/d/files", "documents", bad)).toThrow(DriveRefusal);
    }
  });

  it("ends with a problem report that names what failed", () => {
    expect(problemReport({ copied: 3, alreadyThere: 1, failed: 0, listFailed: 0 })).toBe("Problem report: none");
    expect(problemReport({ copied: 0, alreadyThere: 0, failed: 2, listFailed: 1 })).toMatch(/1 bucket listing.*2 file\(s\) failed/);
  });
});
