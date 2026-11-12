// A deck as the slide editor holds it, sent to a server action (the Mac
// check of #786). The editor reads every deck through checkDeck(), whose text
// boxes come back through ProseMirror; ProseMirror builds attributes with no
// prototype, which React's server action packing sends as a placeholder
// ("$T"), so a deck read back and saved again was refused as unreadable.
// Packed here with the encoder Next.js uses, so this fails the way the page did.

import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { changeBox, emptyDeck } from "./edit";
import { checkDeck, type Deck } from "./model";
import { textFromLines } from "./text";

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

/** A deck whose words carry attributes: a centred title and numbered points. */
function savedDeck(): Deck {
  let n = 0;
  const deck = emptyDeck(() => `id-${++n}`);
  const slide = deck.slides[0]!;
  let out = changeBox(deck, slide.id, slide.boxes[0]!.id, (b) => (b.kind === "text" ? { ...b, text: textFromLines(["Annual Day"], { align: "center" }) } : b));
  out = changeBox(out, slide.id, slide.boxes[1]!.id, (b) => (b.kind === "text" ? { ...b, text: textFromLines(["Welcome", "Prizes"], { points: "number" }) } : b));
  return JSON.parse(JSON.stringify(out)) as Deck;
}

describe("a deck read back and sent to the server", () => {
  it("packs every value, so the server's check takes it again", async () => {
    const read = checkDeck(savedDeck());
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const sent = await packed(["school", { documentId: "d", body: read.deck }]);
    expect(sent).not.toContain('"$T"');
    const body = JSON.parse(sent)[1].body;
    expect(body).toEqual(JSON.parse(JSON.stringify(read.deck)));
    expect(checkDeck(body).ok).toBe(true);
  });
});
