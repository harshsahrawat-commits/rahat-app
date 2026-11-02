// What leaves the editor for the server (plain-body.ts): ProseMirror's own
// JSON carries attributes React's server action packing cannot send, and the
// plain copy sends every value. Packed here with the encoder Next.js uses
// for a server action's arguments, so this fails the way the page did.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { plainBody } from "./plain-body";
import { checkDocumentBody, documentSchema } from "./schema";

type Encoder = {
  encodeReply: (value: unknown, options: { temporaryReferences: unknown }) => Promise<string | FormData>;
  createTemporaryReferenceSet: () => unknown;
};
const { encodeReply, createTemporaryReferenceSet } = createRequire(import.meta.url)(
  "next/dist/compiled/react-server-dom-webpack/client.edge",
) as Encoder;

/** A server action's arguments as the browser sends them. */
async function packed(args: unknown[]): Promise<string> {
  const out = await encodeReply(args, { temporaryReferences: createTemporaryReferenceSet() });
  if (typeof out !== "string") throw new Error("expected the arguments packed as text");
  return out;
}

/** The body as the editor's getJSON() gives it: ProseMirror's own toJSON. */
function editorJson() {
  const doc = documentSchema().nodeFromJSON({
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1, id: "h1" }, content: [{ type: "text", text: "Class 4-A trip" }] },
      {
        type: "paragraph",
        attrs: { id: "p1" },
        content: [{ type: "text", text: "नमस्ते, अभिभावक", marks: [{ type: "bold" }] }],
      },
    ],
  });
  return doc.toJSON() as { type: string; content: { attrs: object }[] };
}

describe("plainBody", () => {
  it("is needed: the editor's attributes have no prototype, and pack as a placeholder", async () => {
    const json = editorJson();
    expect(Object.getPrototypeOf(json.content[0]!.attrs)).toBeNull();
    expect(await packed(["school", { documentId: "d", body: json }])).toContain('"$T"');
  });

  it("sends every value, and the server's check takes it", async () => {
    const body = plainBody(editorJson());
    const sent = await packed(["school", { documentId: "d", body }]);
    expect(sent).not.toContain('"$T"');
    expect(JSON.parse(sent)[1].body).toEqual(JSON.parse(JSON.stringify(editorJson())));
    expect(checkDocumentBody(JSON.parse(sent)[1].body).ok).toBe(true);
  });

  it("is what the editor hands the page each time it saves", () => {
    const editor = readFileSync("components/documents/editor/RahatEditor.tsx", "utf8");
    expect(editor).toContain("getBody: () => plainBody(editor.getJSON())");
    expect(editor.match(/getJSON\(\)/g)).toHaveLength(1);
  });
});
