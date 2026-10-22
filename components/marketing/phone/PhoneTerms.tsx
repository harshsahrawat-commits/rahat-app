// Terms in the phone design: plain sections divided by a line. The words are the laptop page's
// (phone-words.test.ts).
import Link from "next/link";
import ButtonOutline from "../ButtonOutline";

export default function PhoneTerms() {
  return <main id="main" className="phone-page">
    <div className="phone-hero">
      <p className="phone-eyebrow">{"Terms"}</p>
      <h1>{"Rahat is still being built."}</h1>
      <p className="phone-lead">{"The website shares the direction of the product and lets schools register their interest."}</p>
    </div>
    <div className="phone-policy">
      <section><h2>{"Joining the waitlist."}</h2><p>{"Joining records your interest so we can contact you. The form does not start a paid plan or create a school account. No availability date is guaranteed."}</p></section>
      <section><h2>{"Planned capabilities."}</h2><p>{"Capabilities labelled as planned are in development. They may change as we build and learn from schools."}</p></section>
      <section><h2>{"Illustrations."}</h2><p>{"The drawings explain the intended experience. They are illustrations, not screenshots of the product."}</p></section>
      <section><h2>{"Before your school starts."}</h2><p>{"Full terms for using Rahat will be provided before onboarding. For questions, write to "}<a href="mailto:harsh@userahat.com">{"harsh@userahat.com"}</a>{"."}</p></section>
    </div>
    <section className="phone-next" aria-labelledby="know-heading">
      <h2 id="know-heading">{"Get to know Rahat."}</h2>
      <p>{"Explore the planned capabilities for your school."}</p>
      <Link className="phone-link" href="/meet-rahat">{"Meet Rahat "}<span aria-hidden="true">{"→"}</span></Link>
      <button className="phone-cta" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />{"Join Waitlist"}</button>
    </section>
  </main>;
}
