import { describe, expect, it } from "vitest";
import { fileCopyOutcome, fileCopySettings, FILES_PER_RUN, runFileCopyClock, TRIES_PER_RUN } from "./clock";
import { S3Failed, type S3Client, type S3Object } from "./s3";

const settings = {
  source: { endpoint: "https://a.example/s3", region: "r", accessKeyId: "id", secretAccessKey: "secret" },
  target: { endpoint: "https://b.example", region: "auto", accessKeyId: "id", secretAccessKey: "secret" },
  targetBucket: "copy",
};

/** A stand-in store holding files in memory; counts what it was asked to do. */
function store(files: Record<string, Record<string, { bytes: string; modified: number }>>, options: { failRead?: Set<string>; vanish?: Set<string>; failList?: string } = {}) {
  const calls = { writes: [] as string[], other: [] as string[] };
  const client = {
    async list(bucket: string): Promise<S3Object[]> {
      if (options.failList === bucket) throw new S3Failed(500);
      return Object.entries(files[bucket] ?? {}).map(([key, f]) => ({ key, size: f.bytes.length, modified: f.modified }));
    },
    async read(bucket: string, key: string) {
      if (options.vanish?.has(key)) throw new S3Failed(404);
      if (options.failRead?.has(key)) throw new S3Failed(500);
      return { bytes: new TextEncoder().encode(files[bucket][key].bytes), contentType: "application/pdf" };
    },
    async writeNew(bucket: string, key: string, bytes: Uint8Array) {
      calls.writes.push(`${bucket}/${key}`);
      (files[bucket] ??= {})[key] = { bytes: new TextDecoder().decode(bytes), modified: 0 };
      return "written" as const;
    },
  } satisfies S3Client;
  return { client, calls, files };
}

describe("The second copy of uploaded files", () => {
  it("copies a file Supabase has and the copy lacks, and copies nothing on the second run", async () => {
    const source = store({ "workspace-files": { "s1/a.pdf": { bytes: "A", modified: 1 } } });
    const target = store({});
    const run = () => runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["workspace-files"] });
    expect((await run()).copied).toBe(1);
    expect(target.files.copy["workspace-files/s1/a.pdf"].bytes).toBe("A");
    expect((await run()).copied).toBe(0);
    expect(target.calls.writes).toHaveLength(1);
  });

  it("leaves out a photo that has only come up, still with the place in it, and does not wait for it", async () => {
    const source = store({ "workspace-files": { "arriving/s1/uploads/mrs-rao/a.jpg": { bytes: "with the place", modified: 2 }, "s1/uploads/mrs-rao/a.jpg": { bytes: "clean", modified: 3 } } });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["workspace-files"] });
    expect(target.calls.writes).toEqual(["copy/workspace-files/s1/uploads/mrs-rao/a.jpg"]);
    expect(counts).toMatchObject({ copied: 1, waiting: 0, overdue: 0 });
  });

  it("copies the newest files first when more wait than one run may copy, and says how many still wait", async () => {
    const many: Record<string, { bytes: string; modified: number }> = {};
    for (let i = 0; i < FILES_PER_RUN + 5; i += 1) many[`f${i}`] = { bytes: "x", modified: i };
    const source = store({ documents: many });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(counts.copied).toBe(FILES_PER_RUN);
    expect(counts.waiting).toBe(5);
    expect(target.calls.writes[0]).toBe(`copy/documents/f${FILES_PER_RUN + 4}`);
    expect(target.files.copy["documents/f0"]).toBeUndefined();
  });

  it("counts one file that failed and still copies the others", async () => {
    const source = store({ documents: { a: { bytes: "A", modified: 2 }, b: { bytes: "B", modified: 1 } } }, { failRead: new Set(["a"]) });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(counts).toMatchObject({ copied: 1, failed: 1, waiting: 1 });
    expect(fileCopyOutcome(counts)).toBe("partial");
  });

  it("does not call a file erased at Supabase a failure", async () => {
    const source = store({ documents: { a: { bytes: "A", modified: 1 } } }, { vanish: new Set(["a"]) });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(counts).toMatchObject({ vanished: 1, failed: 0, waiting: 0 });
    expect(fileCopyOutcome(counts)).toBe("ok");
  });

  it("does nothing and says it was skipped while the keys are not set", async () => {
    const counts = await runFileCopyClock({ settings: fileCopySettings({}) });
    expect(counts).toMatchObject({ skipped: true, copied: 0 });
    expect(fileCopyOutcome(counts)).toBe("ok");
  });

  it("reads the settings only when every one is set", () => {
    const env = {
      FILE_COPY_SOURCE_ENDPOINT: "https://a", FILE_COPY_SOURCE_REGION: "r", FILE_COPY_SOURCE_ACCESS_KEY_ID: "i", FILE_COPY_SOURCE_SECRET_ACCESS_KEY: "s",
      FILE_COPY_TARGET_ENDPOINT: "https://b", FILE_COPY_TARGET_REGION: "auto", FILE_COPY_TARGET_ACCESS_KEY_ID: "i", FILE_COPY_TARGET_SECRET_ACCESS_KEY: "s",
      FILE_COPY_TARGET_BUCKET: "copy",
    };
    expect(fileCopySettings(env)?.targetBucket).toBe("copy");
    expect(fileCopySettings({ ...env, FILE_COPY_TARGET_SECRET_ACCESS_KEY: " " })).toBeNull();
  });

  it("reports a failed run when the copy's own listing cannot be read", async () => {
    const source = store({ documents: { a: { bytes: "A", modified: 1 } } });
    const target = store({}, { failList: "copy" });
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(counts).toMatchObject({ listFailed: true, copied: 0 });
    expect(fileCopyOutcome(counts)).toBe("failed");
  });

  it("never writes a name it already holds, so a stored file is never overwritten", async () => {
    const source = store({ documents: { a: { bytes: "NEW", modified: 1 } } });
    const target = store({ copy: { "documents/a": { bytes: "OLD", modified: 1 } } });
    await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(target.calls.writes).toEqual([]);
    expect(target.files.copy["documents/a"].bytes).toBe("OLD");
  });

  it("puts only counts in what it reports, never a file name", async () => {
    const source = store({ documents: { "secret-school/child-name.pdf": { bytes: "A", modified: 1 } } });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(JSON.stringify(counts)).not.toContain("child-name");
  });

  it("reaches older files when the newest ones keep failing", async () => {
    const many: Record<string, { bytes: string; modified: number }> = {};
    const bad = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      many[`f${i}`] = { bytes: "x", modified: i };
      if (i >= 60) bad.add(`f${i}`);
    }
    const source = store({ documents: many }, { failRead: bad });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"] });
    expect(TRIES_PER_RUN).toBeGreaterThan(FILES_PER_RUN);
    expect(counts.copied).toBe(FILES_PER_RUN);
    expect(counts.failed).toBe(40);
  });

  it("calls a run failed when nothing could be copied and files failed", () => {
    expect(fileCopyOutcome({ skipped: false, copied: 0, waiting: 5, overdue: 0, vanished: 0, failed: 5, listFailed: false })).toBe("failed");
  });

  it("does not start while the moment to stop has passed", async () => {
    const source = store({ documents: { a: { bytes: "A", modified: 1 } } });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"], stopBy: 0, now: () => 1 });
    expect(counts.copied).toBe(0);
    expect(target.calls.writes).toEqual([]);
  });

  it("calls the copy behind, and the run partial, when a file that arrived over a day ago is still waiting", async () => {
    const now = Date.parse("2026-12-21T12:00:00Z");
    const files: Record<string, { bytes: string; modified: number }> = { old: { bytes: "A", modified: now - 25 * 3_600_000 }, fresh: { bytes: "B", modified: now - 3_600_000 } };
    const source = store({ documents: files }, { failRead: new Set(["old"]) });
    const target = store({});
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: target.client }, buckets: ["documents"], now: () => now });
    expect(counts).toMatchObject({ copied: 1, waiting: 1, overdue: 1 });
    expect(fileCopyOutcome({ ...counts, failed: 0 })).toBe("partial");
  });

  it("does not call the copy behind for a file that arrived under a day ago and is waiting", async () => {
    const now = Date.parse("2026-12-21T12:00:00Z");
    const many: Record<string, { bytes: string; modified: number }> = {};
    for (let i = 0; i < FILES_PER_RUN + 3; i += 1) many[`f${i}`] = { bytes: "x", modified: now - 3_600_000 + i };
    const source = store({ documents: many });
    const counts = await runFileCopyClock({ settings, clients: { source: source.client, target: store({}).client }, buckets: ["documents"], now: () => now });
    expect(counts).toMatchObject({ waiting: 3, overdue: 0 });
    expect(fileCopyOutcome(counts)).toBe("ok");
  });
});
