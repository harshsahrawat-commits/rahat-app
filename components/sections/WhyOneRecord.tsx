/* Rahat marketing — "Why it's AI native" section. Capability cards + the
   incumbents panel. Customer copy uses "AI native" here by the founder's
   explicit choice (verbatim from the design); the AI lines are allowed past
   brand-ai-lint via inline `brand-ai-allow` markers. */

const CAPS: Array<{ tag: "Building now" | "Next"; h: string; p: string }> = [
  {
    tag: "Building now",
    h: "AI that actually knows the school", // brand-ai-allow: founder-approved copy (verbatim from design)
    p: "Ask a plain question and get a traceable answer drawn from the school's own record. It drafts the work. The person reviews and stays in charge.",
  },
  {
    tag: "Next",
    h: "A screen that fits the job",
    p: "The dashboard arranges itself around each person's role, and everyone can rearrange it to fit the way they actually work.",
  },
  {
    tag: "Next",
    h: "Software that gets faster the more you use it",
    p: "It picks up each person's daily routine and turns it into reusable shortcuts you can see, trust and change.",
  },
];

export default function WhyOneRecord() {
  return (
    <section className="section" id="how" style={{ background: "var(--surface)" }}>
      <div className="wrap">
        <div>
          <p className="eyebrow">Why it&apos;s AI native{/* brand-ai-allow: founder-approved copy (verbatim from design) */}</p>
          <h2 className="h2 measure" style={{ marginTop: "18px" }}>
            One connected{" "}
            <span style={{ whiteSpace: "nowrap" }}>
              <span className="uline">record</span>.
            </span>{" "}
            Everything else is built on top of it.
          </h2>
        </div>
        <p className="lede measure" style={{ marginTop: "24px" }}>
          The foundation is a single connected record of the whole school. Every
          student, teacher, class and fee in one place, linked together, with
          strict permissions on who sees what. Ask a plain question about any
          student, across every department and every year, grade 1 to 12, and it
          answers.
        </p>

        <div className="cards cards-3" style={{ marginTop: "48px" }}>
          {CAPS.map((c) => (
            <div className="card-r" key={c.h}>
              <span className={"tag" + (c.tag === "Building now" ? " now" : "")}>
                {c.tag === "Building now" && (
                  <span className="live" aria-hidden="true"></span>
                )}
                {c.tag}
              </span>
              <h3 className="h3">{c.h}</h3>
              <p>{c.p}</p>
            </div>
          ))}
        </div>

        <div
          className="panel"
          style={{
            marginTop: "26px",
            background: "var(--bg)",
            boxShadow: "0 4px 18px rgba(42,21,24,0.05)",
          }}
        >
          <p className="num-lead" style={{ marginBottom: "10px" }}>
            Why incumbents can't follow
          </p>
          <p style={{ margin: 0, fontSize: "17px", maxWidth: "780px" }}>
            Their software was built for the office that signs the cheque, on old
            technology.{" "}
            Modern AI cannot be bolted onto it.{/* brand-ai-allow: founder-approved copy (verbatim from design) */}{" "}
            We built the connected record <em>first</em>, so the intelligence has
            something real to stand on. The data model is not the hard part;
            building it well, for the worker, intelligent from the ground up, is
            what no one has done.
          </p>
        </div>
      </div>
    </section>
  );
}
