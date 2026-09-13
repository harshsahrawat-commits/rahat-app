/* Rahat marketing — The vision. Static server section. */

/* Mk: a marigold-underlined phrase that keeps its trailing punctuation
   attached (so a period never orphans onto the next line). */
function Mk({ w, tail }: { w: string; tail?: string }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      <span className="uline">{w}</span>
      {tail || ""}
    </span>
  );
}

type Fig = { n: string; l: string };

export default function Vision() {
  const figs: Fig[] = [
    { n: "1M", l: "teachers using Rahat every day" },
    { n: "~20M", l: "students whose records live in it" },
    { n: "~10%", l: "of all of India's teachers" },
  ];
  return (
    <section className="section" id="vision" style={{ background: "var(--surface)" }}>
      <div className="wrap">
        <div>
          <p className="eyebrow">The vision</p>
          <h2 className="h2 measure" style={{ marginTop: "18px" }}>
            April 2031. The workday <Mk w="ends" /> when the school day does.
          </h2>
        </div>
        <p className="lede measure" style={{ marginTop: "24px" }}>
          The teacher goes home with her evenings. The clerk is not entering the same admission
          record into a fourth screen at 8 p.m. When a government submission is due, the data is
          already clean and exports in the right shape: a review and a click, not a fortnight of
          typing.
        </p>
        <div className="figs">
          {figs.map((f, i) => (
            <div className="fig" key={i}>
              <div className="n tnum">{f.n}</div>
              <div className="l">{f.l}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
