/* Rahat marketing — The problem. Static server section. */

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

type Step = { t: string; l: string; peak?: boolean };

export default function Problem() {
  const steps: Step[] = [
    { t: "7:00 a.m.", l: "school begins" },
    { t: "3:30 p.m.", l: "returns home" },
    { t: "5:00 p.m.", l: "admin work begins" },
    { t: "12:00 a.m.", l: "sometimes 1 a.m.", peak: true },
  ];
  return (
    <section className="section" id="problem">
      <div className="wrap">
        <div>
          <p className="eyebrow">The problem</p>
          <h2 className="h2 measure" style={{ marginTop: "18px" }}>
            None of that evening work is <Mk w="teaching" tail="." />
          </h2>
        </div>
        <p className="lede measure" style={{ marginTop: "26px" }}>
          A teacher leaves home at 7 a.m., teaches a full school day, returns at 3:30, then sits
          back down at 5 and works until midnight. Data entry. Result analysis. Forty student remarks
          by hand. ID card forms. Inspection charts. Replying to parents at 10 p.m.{" "}
          <strong>She was hired to teach, not to do this.</strong>
        </p>

        <div style={{ marginTop: "56px" }}>
          <p className="eyebrow" style={{ marginBottom: "20px" }}>Her day</p>
          <div className="timeline">
            {steps.map((s, i) => (
              <div className={"tl-step" + (s.peak ? " peak" : "")} key={i}>
                <div className="tl-time tnum">{s.t}</div>
                <div className="tl-label">{s.l}</div>
              </div>
            ))}
          </div>
        </div>

        <hr className="rule" style={{ margin: "clamp(56px,7vw,84px) 0" }} />

        <div className="cost">
          <div className="bignum tnum">248,000,000</div>
          <p className="cost-cap">Indian students attend school every day.</p>
          <p className="cost-body">
            Their teachers are also their data entry operators, their inspection chart makers, their
            portal clerks. The work that is not teaching follows her home and keeps her at the desk
            past midnight. It has been normalised into one of the largest invisible labour problems
            in Indian education.
          </p>
          <p className="eyebrow">Source · UDISE+ 2023 to 2024</p>
        </div>
      </div>
    </section>
  );
}
