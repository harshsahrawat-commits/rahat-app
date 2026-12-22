/**
 * The decoders PDF.js needs for pictures an office copier makes: black and
 * white scans (JBIG2 and fax) and JPEG 2000. PDF.js asks for each by name only
 * when a file holds such a picture; without them the page is drawn empty.
 * They are built from the package, so nothing loads from another site.
 */

const DECODERS: Record<string, () => URL> = {
  "jbig2.wasm": () => new URL("pdfjs-dist/wasm/jbig2.wasm", import.meta.url),
  "openjpeg.wasm": () => new URL("pdfjs-dist/wasm/openjpeg.wasm", import.meta.url),
};

/** Handed to PDF.js as its BinaryDataFactory. */
export class PdfDecoders {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const from = DECODERS[filename];
    if (!from) throw new Error(`Rahat serves no ${filename}`);
    const got = await fetch(from());
    if (!got.ok) throw new Error(`${filename}: ${got.status}`);
    return new Uint8Array(await got.arrayBuffer());
  }
}
