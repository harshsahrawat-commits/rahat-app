// Privacy in the phone design: plain sections divided by a line. The words are the laptop page's
// (phone-words.test.ts).
import LinkArrow from "../LinkArrow";
import Link from "next/link";
import ButtonOutline from "../ButtonOutline";

export default function PhonePrivacy() {
  return <main id="main" className="phone-page">
    <div className="phone-hero">
      <p className="phone-eyebrow">{"Privacy"}</p>
      <h1>{"What joining the waitlist means."}</h1>
      <p className="phone-lead">{"Rahat is in development. This explains the current waitlist; the full school-data policy will be provided before onboarding."}</p>
    </div>
    <div className="phone-policy">
      <section><h2>{"What the form collects."}</h2><p>{"Your name, email, role and school, plus your city if you choose to share it. The waitlist form does not ask for student records."}</p></section>
      <section><h2>{"Why we collect it."}</h2><p>{"To record your interest and contact you about Rahat and when your school can try it. Joining does not create a school account."}</p></section>
      <section><h2>{"How the form works."}</h2><p>{"Entries are saved through Rahat’s server into Supabase. Confirmation emails can be sent through Resend when configured. These services process information needed for their role."}</p></section>
      <section><h2>{"Questions or changes."}</h2><p>{"To ask about information you have shared, including a correction or removal request, write to "}<a href="mailto:harsh@userahat.com">{"harsh@userahat.com"}</a>{"."}</p></section>
      <p className="phone-policy-note">{"The full privacy policy, retention periods and school-data arrangements are still being finalised."}</p>
    </div>
    <section className="phone-next" aria-labelledby="approach-heading">
      <h2 id="approach-heading">{"Understand the wider approach."}</h2>
      <p>{"How we approach school information."}</p>
      <Link className="phone-link" href="/trust">{"Trust & data "}<span aria-hidden="true"><LinkArrow /></span></Link>
      <button className="phone-cta" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />{"Join Waitlist"}</button>
    </section>
  </main>;
}
