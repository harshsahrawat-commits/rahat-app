// The website's paper (#362). Every page is drawn on it, in both designs, so the browser is asked for it as soon as it
// reads the page rather than once it has read the styles: on slow 4G that brought it in at 1.1 s instead of 2 s. Until
// it arrives the page shows the paper's own average colour, #FBEBEA (marketing.css, phone.css), so its arrival adds
// only the grain and never changes the page's tone.
import { preload } from "react-dom";

export const PAPER = "/marketing/paper.webp";

export function preloadPaper() {
  preload(PAPER, { as: "image", fetchPriority: "high" });
}
