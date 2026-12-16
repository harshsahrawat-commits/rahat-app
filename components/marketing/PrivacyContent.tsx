// Approved public copy and artwork, rendered on the server for accessible first paint.
import LinkArrow from "./LinkArrow";
import ButtonOutline from "./ButtonOutline";
import Link from "next/link";

export default function PrivacyContent() {
  return (
    <>
    <main id="main" className="inner-page">
      <section className="text-hero">
        <p className="page-eyebrow">
          {"Privacy"}
        </p>
        <h1>
          {"What joining the waitlist means."}
        </h1>
        <p className="lead">
          {"Rahat is in development. This explains the current waitlist; the full school-data policy will be provided before onboarding."}
        </p>
        <svg className="panorama policy-drawing" id="privacy-paper" data-ambient-scene="" data-animated="false" viewBox="0 0 240 200" aria-hidden="true">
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
            {"What the form collects."}
          </h2>
          <p>
            {"Your name, email, role and school, plus your city if you choose to share it. The waitlist form does not ask for student records."}
          </p>
        </section>
        <section>
          <h2>
            {"Why we collect it."}
          </h2>
          <p>
            {"To record your interest and contact you about Rahat and when your school can try it. Joining does not create a school account."}
          </p>
        </section>
        <section>
          <h2>
            {"How the form works."}
          </h2>
          <p>
            {"Entries are saved through Rahat’s server into Supabase. Confirmation emails can be sent through Resend when configured. These services process information needed for their role."}
          </p>
        </section>
        <section>
          <h2>
            {"Questions or changes."}
          </h2>
          <p>
            {"To ask about information you have shared, including a correction or removal request, write to "}
            <a href="mailto:harsh@userahat.com">
              {"harsh@userahat.com"}
            </a>
            {"."}
          </p>
        </section>
      </div>
      <p className="policy-note">
        {"The full privacy policy, retention periods and school-data arrangements are still being finalised."}
      </p>
      <section className="next-page">
        <div>
          <h2>
            {"Understand the wider approach."}
          </h2>
          <p>
            {"How we approach school information."}
          </p>
        </div>
        <div className="actions">
          <Link className="text-link" href="/trust">
            {"Trust & data "}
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
