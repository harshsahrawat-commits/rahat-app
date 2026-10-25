// A page's drawing, laid under the SVG scene that animates over it (#362). It is an <img> rather than the SVG's own
// <image> because only an <img> lets the browser choose between copies: the 1920-pixel one is enough for a screen up
// to 1920 pixels wide at normal density, which is most school and home laptops, and the 2880-pixel one serves sharp
// screens and wider windows. The browser also starts fetching an <img> as soon as it reads the page, at high
// priority. The files are made by scripts/build-drawings.mjs.
export type DrawingName = "home" | "meet" | "journey" | "trust";

// How wide the drawing is shown, for choosing a copy: the full width of the window, or 155% of it on the narrow
// windows where the panoramas overflow both edges (marketing.css, max-width 700px).
export const FULL_WIDTH = "100vw";
export const PANORAMA_WIDTH = "(max-width: 700px) 155vw, 100vw";

export default function SceneDrawing({ name, sizes, className }: { name: DrawingName; sizes: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- two hand-made copies (scripts/build-drawings.mjs), not the image optimiser
    <img
      className={className ? `scene-drawing ${className}` : "scene-drawing"}
      src={`/marketing/${name}-1920.webp`}
      srcSet={`/marketing/${name}-1920.webp 1920w, /marketing/${name}.webp 2880w`}
      sizes={sizes}
      width={1920}
      height={824}
      alt=""
      fetchPriority="high"
      decoding="async"
    />
  );
}
