// Approved public copy and artwork, rendered on the server for accessible first paint.
import LinkArrow from "./LinkArrow";
import ButtonOutline from "./ButtonOutline";
import Link from "next/link";

export default function TermsContent() {
  return (
    <>
    <main id="main" className="inner-page">
      <section className="text-hero">
        <p className="page-eyebrow">
          {"Terms"}
        </p>
        <h1>
          {"Rahat is still being built."}
        </h1>
        <p className="lead">
          {"The website shares the direction of the product and lets schools register their interest."}
        </p>
        <svg className="panorama policy-drawing" id="terms-paper" data-ambient-scene="" data-animated="false" viewBox="0 0 240 200" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M51 35L165 25L186 157L69 169Z">
            </path>
            <path d="M68 25L184 32L175 175L61 169Z">
            </path>
            <path d="M82 71Q119 69 154 74M80 91L159 95M79 112L146 115M77 133L134 136">
            </path>
            <g className="ambient-part">
              <path d="M147 30L182 33L177 66Q164 47 147 30Z">
              </path>
            </g>
          </g>
        </svg>
      </section>
      <div className="policy-content">
        <section>
          <h2>
            {"Joining the waitlist."}
          </h2>
          <p>
            {"Joining records your interest so we can contact you. The form does not start a paid plan or create a school account. No availability date is guaranteed."}
          </p>
        </section>
        <section>
          <h2>
            {"Planned capabilities."}
          </h2>
          <p>
            {"Capabilities labelled as planned are in development. They may change as we build and learn from schools."}
          </p>
        </section>
        <section>
          <h2>
            {"Illustrations."}
          </h2>
          <p>
            {"The drawings explain the intended experience. They are illustrations, not screenshots of the product."}
          </p>
        </section>
        <section>
          <h2>
            {"Before your school starts."}
          </h2>
          <p>
            {"Full terms for using Rahat will be provided before onboarding. For questions, write to "}
            <a href="mailto:harsh@userahat.com">
              {"harsh@userahat.com"}
            </a>
            {"."}
          </p>
        </section>
      </div>
      <section className="next-page">
        <div>
          <h2>
            {"Get to know Rahat."}
          </h2>
          <p>
            {"Explore the planned capabilities for your school."}
          </p>
        </div>
        <div className="actions">
          <Link className="text-link" href="/meet-rahat">
            {"Meet Rahat "}
            <span aria-hidden="true">
              <LinkArrow />
            </span>
          </Link>
          <button className="action hand-outline" type="button" data-waitlist="" aria-haspopup="dialog">
            <ButtonOutline />
            {"Join Waitlist"}
          </button>
        </div>
      </section>
    </main>
    </>
  );
}
