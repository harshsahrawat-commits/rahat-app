"use client";

import { useState } from "react";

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

type Facet = { k: string; v: string; s: string };

const FACETS: Facet[] = [
  { k: "Fees", v: "₹42,000 paid", s: "₹6,000 due in March" },
  { k: "Marks", v: "88% average", s: "Term 1, six subjects" },
  { k: "Attendance", v: "94% present", s: "3 absences this term" },
  { k: "Report card", v: "Term 1 ready", s: "Generated, awaiting sign off" },
  { k: "Remarks", v: "Strong in Math", s: "Needs focus on spelling" },
  { k: "Documents", v: "7 on file", s: "Birth certificate, Aadhaar, TC" },
  { k: "Exports", v: "UDISE+ ready", s: "One review, one click" },
];

export default function Solution() {
  const [active, setActive] = useState<number | null>(null);
  const f = active != null ? FACETS[active] : null;
  const N = FACETS.length,
    cx = 50,
    cy = 50,
    rx = 40,
    ry = 38;
  const pts = FACETS.map((_, i) => {
    const a = ((-90 + (i * 360) / N) * Math.PI) / 180;
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
  });
  const meshD =
    pts
      .map((p, i) => (i ? "L" : "M") + p.x.toFixed(2) + " " + p.y.toFixed(2))
      .join(" ") + " Z";
  return (
    <section className="section" id="solution">
      <div className="wrap">
        <div className="measure">
          <p className="eyebrow">The solution</p>
          <h2 className="h2 measure" style={{ marginTop: "18px" }}>
            Enter it <Mk w="once" tail="." /> Never enter it again.
          </h2>
        </div>
        <p className="lede measure" style={{ marginTop: "24px" }}>
          Rahat is the one system a school runs on. Every student, teacher and
          staff member is a single connected record. Ask about a student and it
          all comes back together: fees, marks, attendance, report card,
          remarks. One entry, shared across the whole school.
        </p>

        <div className="net">
          <svg
            className="netedges"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path className="mesh" d={meshD} vectorEffect="non-scaling-stroke" />
            {pts.map((p, i) => (
              <line
                key={i}
                className={"spoke" + (active === i ? " on" : "")}
                x1="50"
                y1="50"
                x2={p.x}
                y2={p.y}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          <div className="netcenter">
            <div
              className="record-swap"
              key={active == null ? "p" : active}
            >
              {f ? (
                <>
                  <div className="k">{f.k}</div>
                  <div className="v">{f.v}</div>
                  <div className="s">{f.s}</div>
                </>
              ) : (
                <>
                  <div className="k">Student record</div>
                  <div className="v">Aarav · 6B</div>
                  <div className="s">Tap a node</div>
                </>
              )}
            </div>
          </div>
          <div className="nodes" role="group" aria-label="Student record facets">
            {FACETS.map((x, i) => (
              <button
                type="button"
                key={i}
                className={"node" + (active === i ? " on" : "")}
                aria-pressed={active === i}
                style={
                  {
                    "--x": pts[i].x + "%",
                    "--y": pts[i].y + "%",
                  } as React.CSSProperties
                }
                onClick={() => setActive(active === i ? null : i)}
              >
                {x.k}
              </button>
            ))}
          </div>
        </div>
        <p className="record-hint">
          {f
            ? "One entry, shared across the whole school."
            : "Tap any node. It all comes back together."}
        </p>

        <div
          className="panel panel-accent"
          style={{ marginTop: "clamp(48px,6vw,72px)", maxWidth: "760px" }}
        >
          <p className="h3">Every feature passes one test.</p>
          <p
            style={{
              margin: "12px 0 0",
              fontSize: "17px",
              color: "var(--text)",
            }}
          >
            Would the school have hired admin staff to do this, if it could? If
            yes, Rahat does it. If no, Rahat stays out. We build for the person
            doing the work, never the office that buys the seats.{" "}
            <span className="deva" style={{ color: "var(--primary)" }}>
              राहत
            </span>{" "}
            means <em>relief</em>, and relief is not only for the teacher. The
            clerk, the counselor and the office all keep a school running too.
          </p>
        </div>
      </div>
    </section>
  );
}
