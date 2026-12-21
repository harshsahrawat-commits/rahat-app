import { describe, expect, it } from "vitest";
import { s3Client, type S3Fetch } from "./s3";

const settings = { endpoint: "https://s3.example", region: "ap-south-2", accessKeyId: "id", secretAccessKey: "secret" };

describe("The client for the second copy's store", () => {
  it("reads keys that the store wrote with numeric character codes, and pages through a long listing", async () => {
    const pages = [
      '<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>t1</NextContinuationToken><Contents><Key>a&amp;b&#13;.pdf</Key><Size>3</Size><LastModified>2026-12-01T00:00:00.000Z</LastModified></Contents></ListBucketResult>',
      "<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>s/c.pdf</Key><Size>4</Size><LastModified>2026-12-02T00:00:00.000Z</LastModified></Contents></ListBucketResult>",
    ];
    const urls: string[] = [];
    const fake: S3Fetch = async (url) => {
      urls.push(url);
      return new Response(pages[urls.length - 1]);
    };
    const found = await s3Client(settings, fake).list("bucket");
    expect(found.map((o) => o.key)).toEqual(["a&b\r.pdf", "s/c.pdf"]);
    expect(urls[1]).toContain("continuation-token=t1");
  });

  it("writes a new file with a checksum and the do-not-overwrite header, and calls an existing name done", async () => {
    const seen: Record<string, string>[] = [];
    const fake: S3Fetch = async (_url, init) => {
      seen.push(init.headers);
      return new Response("", { status: seen.length === 1 ? 200 : 412 });
    };
    const client = s3Client(settings, fake);
    expect(await client.writeNew("b", "k", new Uint8Array([1, 2, 3]), "application/pdf")).toBe("written");
    expect(await client.writeNew("b", "k", new Uint8Array([1, 2, 3]), "application/pdf")).toBe("already-there");
    expect(seen[0]["if-none-match"]).toBe("*");
    expect(seen[0]["x-amz-checksum-sha256"]).toBe("A5BYxvLAy0ksUzsKTRTvd8wPeKvMztUofYShogEc+4E=");
    expect(seen[0].authorization).toContain("x-amz-checksum-sha256");
  });
});
