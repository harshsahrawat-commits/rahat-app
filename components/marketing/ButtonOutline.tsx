// The approved hand-drawn outline stays decorative and cannot change a button's name.
export default function ButtonOutline() {
  return (
    <svg className="button-outline" viewBox="0 0 220 62" preserveAspectRatio="none" aria-hidden="true">
      <path className="base" d="M8 8Q101 3 211 7L214 53Q111 58 7 55Z" vectorEffect="non-scaling-stroke" />
      <path className="trace" pathLength="1" d="M8 8Q101 3 211 7L214 53Q111 58 7 55Z" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
