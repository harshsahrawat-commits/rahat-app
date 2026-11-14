import { describe, expect, it } from "vitest";
import { descendants, intAttr, kid, kids, parseXml, textOf } from "./xml";

// The small XML reader an uploaded PowerPoint file's parts are read with (xml.ts).

describe("reading a PowerPoint part's XML", () => {
  it("reads elements, attributes and words, its escapes undone", () => {
    const root = parseXml(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:p="x" show='0'><!-- a note --><p:cSld><a:p><a:r><a:rPr b="1" sz="2400"/><a:t>Tom &amp; Diya&#x2019;s &lt;fair&gt; &#2309;</a:t></a:r></a:p></p:cSld></p:sld>`,
    );
    expect(root?.name).toBe("p:sld");
    expect(root?.attrs).toEqual({ "xmlns:p": "x", show: "0" });
    const run = kid(root, "p:cSld", "a:p", "a:r");
    expect(intAttr(kid(run, "a:rPr"), "sz")).toBe(2400);
    expect(textOf(kid(run, "a:t"))).toBe("Tom & Diya’s <fair> अ");
    expect(descendants(root, "a:t")).toHaveLength(1);
    expect(kids(root)).toHaveLength(1);
  });

  it("keeps a run's spaces, and reads nothing from a part that is not well formed", () => {
    expect(textOf(kid(parseXml("<a:p><a:t>  two  spaces </a:t></a:p>"), "a:t"))).toBe("  two  spaces ");
    expect(parseXml("<a:p><a:t>open</a:p>")).toBeNull();
    expect(parseXml("<a:p>stray < bracket</a:p>")).toBeNull();
    expect(parseXml("words outside")).toBeNull();
    expect(parseXml("")).toBeNull();
  });

  it("names what PowerPoint's namespaces hold by PowerPoint's own prefixes, whatever prefix the file chose", () => {
    const root = parseXml(
      `<sld xmlns="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:d="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><cSld><d:blip rel:embed="rId2" cstate="print"/></cSld><x:other xmlns:x="urn:else"/></sld>`,
    );
    expect(root?.name).toBe("p:sld");
    expect(kid(root, "p:cSld", "a:blip")?.attrs).toEqual({ "r:embed": "rId2", cstate: "print" });
    expect(kids(root).map((k) => k.name)).toEqual(["p:cSld", "x:other"]);
    // A prefix bound on one element is bound only inside it.
    const p = parseXml(`<a:p xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><q:r xmlns:q="http://schemas.openxmlformats.org/drawingml/2006/main"><q:t>in</q:t></q:r><q:t/></a:p>`);
    expect(kids(p).map((k) => k.name)).toEqual(["a:r", "q:t"]);
    expect(textOf(kid(p, "a:r", "a:t"))).toBe("in");
  });

  it("never expands an entity a file declares for itself", () => {
    const root = parseXml(`<!DOCTYPE a [<!ENTITY big "aaaaaaaaaa">]><a:t>&big;</a:t>`);
    // The DOCTYPE's own brackets are not XML this reader takes, so the part is refused rather than expanded.
    expect(root === null || textOf(root) === "&big;").toBe(true);
  });
});
