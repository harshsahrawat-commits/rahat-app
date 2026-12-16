// Trust & data in the phone design: the three commitments as cards, the services behind Rahat as a list of
// links, the policies as cards. Join Waitlist is in the pinned header, as on every phone page (#344). The
// words are the laptop page's (phone-words.test.ts).
import LinkArrow from "../LinkArrow";
import Link from "next/link";
import Icon from "./Icon";

const PROVIDERS = [["Supabase ", "https://supabase.com/security"], ["Anthropic ", "https://trust.anthropic.com/"], ["Vercel ", "https://vercel.com/security"], ["Supermemory ", "https://supermemory.ai/privacy"], ["Resend ", "https://resend.com/security"]] as const;

export default function PhoneTrust() {
  return <main id="main" className="phone-page">
    <div className="phone-hero">
      <p className="phone-eyebrow">{"Trust & data"}</p>
      <h1>{"Your school’s information deserves care."}</h1>
      <p className="phone-lead">{"We don’t sell school data or use it to train AI models. School records are kept private."}</p>{/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
      <p className="phone-status">{"In development"}</p>
    </div>
    <section className="phone-section" aria-labelledby="approach-heading">
      <h2 id="approach-heading">{"Our approach to your data."}</h2>
      <p className="phone-sub">{"Simple commitments about the information schools, staff and families place in Rahat."}</p>
      <div className="phone-stack">
        <article className="phone-card"><span className="phone-badge"><Icon name="ban" /></span><h3>{"Not for sale."}</h3><p>{"We don’t sell school, student or family information."}</p></article>
        <article className="phone-card"><span className="phone-badge"><Icon name="brain" /></span><h3>{"Not used to train AI."}</h3>{/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}<p>{"Rahat does not use your school’s information to train AI models."}</p>{/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}</article>
        <article className="phone-card"><span className="phone-badge"><Icon name="lock" /></span><h3>{"Kept private."}</h3><p>{"School records and uploaded documents are not published on the open web."}</p></article>
      </div>
      <p className="phone-fine" style={{ marginTop: 14 }}>{"Some information is processed by service providers so Rahat can work. This is different from selling data or making it public."}</p>
    </section>
    <section className="phone-section" aria-labelledby="services-heading">
      <h2 id="services-heading">{"The services behind Rahat."}</h2>
      <p className="phone-sub">{"Security and privacy information from our technology providers."}</p>
      <div className="phone-rows">
        {PROVIDERS.map(([name, href]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">{name}<Icon name="arrow-up-right" className="icon phone-arrow" /></a>)}
      </div>
    </section>
    <section className="phone-section" aria-labelledby="details-heading">
      <h2 id="details-heading">{"Read the details."}</h2>
      <p className="phone-sub">{"Our current website and waitlist policies."}</p>
      <div className="phone-stack">
        <Link className="phone-card" href="/privacy"><span className="phone-badge"><Icon name="file-text" /></span><h3>{"Privacy"}</h3><p>{"What information we collect and how it is used."}</p><span className="phone-more">{"Read "}<LinkArrow /></span></Link>
        <Link className="phone-card" href="/terms"><span className="phone-badge"><Icon name="file-text" /></span><h3>{"Terms"}</h3><p>{"What using the website and joining the waitlist means."}</p><span className="phone-more">{"Read "}<LinkArrow /></span></Link>
      </div>
    </section>
    <section className="phone-next" aria-labelledby="question-heading">
      <h2 id="question-heading">{"A question about your information?"}</h2>
      <p>{"Contact Harsh directly. We’ll help you understand the current position."}</p>
      <a className="phone-link" href="mailto:harsh@userahat.com"><Icon name="mail" className="icon phone-link-icon" />{"Write to Harsh "}<Icon name="arrow-up-right" className="icon phone-arrow" /></a>
    </section>
  </main>;
}
