// The first-visit loader's script (InkLoader.tsx, #362). The browser runs it while it is still reading the page, so
// the loader is on screen from the first frame, long before the page's own code arrives: it shows the loader, then
// lifts it once "Rahat" has been written, the page's drawing has arrived and its words have their typeface. It shows
// once in a browsing session: by the next page the visitor opens in full, the pictures are already in the browser. It is
// written out from a real function, so it is type-checked and linted like the rest of the code rather than kept as a
// string, where a stray quote once broke it; it reaches for nothing but the browser, because it runs on its own.

export type InkOptions = {
  // The loader never stays longer than this, counted from when it appears, whatever has not arrived.
  cap: number;
  // How long "Rahat" takes to be written (marketing.css, "The first-visit loader").
  motion: number;
  // The paper the page is drawn on, which the loader waits for as well.
  paper: string;
  // Where the browser remembers, for this browsing session, that the loader has been shown.
  remember: string;
};

export function writeInk(options: InkOptions) {
  const loader = document.getElementById("ink-loader");
  if (!loader) return;
  try {
    if (sessionStorage.getItem(options.remember)) return;
    sessionStorage.setItem(options.remember, "shown");
  } catch {
    // A browser that keeps nothing for the session shows the loader on each page it opens in full.
  }
  const shown = loader;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The written word, the page's pictures and its typeface.
  let waiting = 3;
  shown.setAttribute("data-state", "writing");
  function lift() {
    if (shown.getAttribute("data-state") === "gone") return;
    shown.setAttribute("data-state", "gone");
  }
  function ready() {
    waiting -= 1;
    if (waiting === 0) lift();
  }
  setTimeout(lift, options.cap);
  setTimeout(ready, still ? 0 : options.motion);

  function whenRead() {
    const frame = document.querySelector("main .scene-frame");
    // The drawing, and the scene's own small pictures (the home page's plants), which sit in its SVG. A picture in an
    // SVG may have arrived already and does not say so afterwards, so each is asked for again as a plain picture: the
    // browser hands over the file it has or is fetching, without a second download.
    const sources = frame ? Array.from(frame.querySelectorAll("img.scene-drawing, image[href]")) : [];
    const pictures = sources.map(function (source) {
      if (source instanceof HTMLImageElement) return source;
      const picture = new Image();
      picture.src = source.getAttribute("href") || "";
      return picture;
    });
    const paper = new Image();
    paper.src = options.paper;
    pictures.push(paper);
    let pending = pictures.length;
    function one() {
      pending -= 1;
      if (pending === 0) ready();
    }
    pictures.forEach(function (picture) {
      // decode() also waits for the file, and makes sure the picture is ready to be shown the moment the loader lifts.
      if (picture.decode) picture.decode().then(one, one);
      else if (picture.complete) one();
      else picture.onload = picture.onerror = one;
    });
    // The typefaces are asked for once the page is first laid out, under the loader.
    requestAnimationFrame(function () {
      if (document.fonts) document.fonts.ready.then(ready, ready);
      else ready();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", whenRead);
  else whenRead();
}

export function inkLoaderScript(options: InkOptions) {
  return `(${writeInk.toString()})(${JSON.stringify(options)})`;
}
