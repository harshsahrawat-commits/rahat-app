// An upload button works out a file's kind from its name when the browser
// gives none, and the storage takes a file only under its own type (#1693).

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { fileAs } from "./rules";

/** The type the storage is told for a file handed to the real client. */
async function typeSent(file: File, contentType: string): Promise<string> {
  let sent = "";
  const db = createClient("http://storage.test", "key", {
    global: {
      fetch: async (_url, init) => {
        sent = ((init!.body as FormData).get("") as File).type;
        return Response.json({ Key: "k" });
      },
    },
  });
  await db.storage.from("workspace").uploadToSignedUrl("a/b.pdf", "token", file, { contentType });
  return sent;
}

describe("a file whose type the browser does not know", () => {
  it.each([["no type at all", ""], ["an unusual type", "application/x-pdf"]])("reaches the storage as a PDF when the browser gave it %s", async (_, given) => {
    const file = new File(["%PDF-1.7"], "Page 12.pdf", { type: given });
    const typed = fileAs(file, "application/pdf");
    expect(await typeSent(typed, "application/pdf")).toBe("application/pdf");
    expect([typed.name, typed.size]).toEqual(["Page 12.pdf", file.size]);
  });

  it("is left as it is when its type is already the right one", () => {
    const file = new File(["x"], "a.pdf", { type: "application/pdf" });
    expect(fileAs(file, "application/pdf")).toBe(file);
  });
});

describe("every upload button that works out a file's kind sends the file under that kind", () => {
  it.each([
    ["the Workspace's upload", "app/[school]/workspace/useUploads.ts"],
    ["a school document's upload", "app/[school]/admin/documents/SchoolDocuments.tsx"],
    ["the letterhead picture's upload", "app/[school]/admin/documents/LetterheadRead.tsx"],
    ["a school's own report card upload", "app/[school]/admin/documents/report-cards/[stage]/SchoolCardUpload.tsx"],
    ["a signature photo's upload", "app/[school]/me/SignaturePhoto.tsx"],
    ["the Rahat team's upload", "app/team/[school]/UploadFiles.tsx"],
  ])("%s", (_, path) => {
    const source = readFileSync(path, "utf8");
    expect(source).toMatch(/fileAs\((file|chosen|picture), type!?\)/);
  });
});
