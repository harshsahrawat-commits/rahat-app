// The arrow after a website link's words: Lucide's ArrowRight at line weight 2,
// sized and coloured by the words beside it, as docs/product-look.md asks of
// icons. It replaces the text arrow character, which Lexend lacks, so the browser drew
// it from the stand-in font, a different typeface from the words (#318).
import { ArrowRight } from "lucide-react";

export default function LinkArrow() {
  return <ArrowRight aria-hidden="true" size="1em" strokeWidth={2} style={{ display: "inline-block", verticalAlign: "-0.125em" }} />;
}
