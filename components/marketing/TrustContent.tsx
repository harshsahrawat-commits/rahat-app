// Approved public copy and artwork, rendered on the server for accessible first paint.
import Link from "next/link";

export default function TrustContent() {
  return (
    <>
    <main id="main" className="inner-page">
      <section className="scene-hero scene-trust">
        <div className="scene-hero-copy">
          <p className="page-eyebrow">
            {"Trust & data"}
          </p>
          <h1>
            {"Your school’s information deserves care."}
          </h1>
          <p className="lead">
            {"We don’t sell school data or use it to train AI models. School records are kept private."} {/* brand-ai-allow: Founder-approved development positioning or no-training commitment; existing remark drafting and document processing use models. */}
          </p>
          <div className="scene-meta">
            <p className="status-label">
              {"In development"}
            </p>
          </div>
        </div>
        <svg className="panorama" id="trust-scene" data-ambient-scene="" data-animated="false" viewBox="0 0 2048 879" width="3840" height="1648" role="img" aria-labelledby="trust-scene-title trust-scene-desc">
          <title id="trust-scene-title">
            {"School records handled with care"}
          </title>
          <desc id="trust-scene-desc">
            {"Separate closed registers, an envelope and a key lie across the paper canvas. The loose end of the key ribbon moves gently."}
          </desc>
          <defs>
            <clipPath id="trust-ribbon">
              <path d="M1903 477H2048V827H1858V565L1903 522Z">
              </path>
            </clipPath>
            <mask id="trust-static" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="879">
              <rect width="2048" height="879" fill="white">
              </rect>
              <path d="M1903 477H2048V827H1858V565L1903 522Z" fill="black">
              </path>
            </mask>
          </defs>
          <image href="/marketing/trust.webp" width="2048" height="879" mask="url(#trust-static)">
          </image>
          <g transform="translate(1903 495)" aria-hidden="true">
            <g className="ambient-part ambient-ribbon" style={{"transformOrigin": "0 0"}}>
              <g transform="translate(-1903 -495)">
                <image href="/marketing/trust.webp" width="2048" height="879" clipPath="url(#trust-ribbon)">
                </image>
              </g>
            </g>
          </g>
        </svg>
      </section>
      <section className="page-section" aria-labelledby="privacy-promises">
        <div className="section-heading">
          <h2 id="privacy-promises">
            {"Our approach to your data."}
          </h2>
          <p>
            {"Simple commitments about the information schools, staff and families place in Rahat."}
          </p>
        </div>
        <div className="principle-grid trust-promises">
          <article className="principle">
            <h3>
              {"Not for sale."}
            </h3>
            <p>
              {"We don’t sell school, student or family information."}
            </p>
          </article>
          <article className="principle">
            <h3>
              {"Not used to train AI."} {/* brand-ai-allow: Founder-approved development positioning or no-training commitment; existing remark drafting and document processing use models. */}
            </h3>
            <p>
              {"Rahat does not use your school’s information to train AI models."} {/* brand-ai-allow: Founder-approved development positioning or no-training commitment; existing remark drafting and document processing use models. */}
            </p>
          </article>
          <article className="principle">
            <h3>
              {"Kept private."}
            </h3>
            <p>
              {"School records and uploaded documents are not published on the open web."}
            </p>
          </article>
        </div>
        <p className="processing-note">
          {"Some information is processed by service providers so Rahat can work. This is different from selling data or making it public."}
        </p>
      </section>
      <section className="page-section" aria-labelledby="providers-heading">
        <div className="section-heading">
          <h2 id="providers-heading">
            {"The services behind Rahat."}
          </h2>
          <p>
            {"Security and privacy information from our technology providers."}
          </p>
        </div>
        <div className="provider-names">
          <a href="https://supabase.com/security" target="_blank" rel="noopener noreferrer">
            {"Supabase "}
            <span aria-hidden="true">
              {"↗"}
            </span>
          </a>
          <a href="https://trust.anthropic.com/" target="_blank" rel="noopener noreferrer">
            {"Anthropic "}
            <span aria-hidden="true">
              {"↗"}
            </span>
          </a>
          <a href="https://trust.openai.com/" target="_blank" rel="noopener noreferrer">
            {"OpenAI "}
            <span aria-hidden="true">
              {"↗"}
            </span>
          </a>
          <a href="https://cloud.google.com/security" target="_blank" rel="noopener noreferrer">
            {"Google Cloud "}
            <span aria-hidden="true">
              {"↗"}
            </span>
          </a>
          <a href="https://vercel.com/security" target="_blank" rel="noopener noreferrer">
            {"Vercel "}
            <span aria-hidden="true">
              {"↗"}
            </span>
          </a>
          <a href="https://supermemory.ai/privacy" target="_blank" rel="noopener noreferrer">
            {"Supermemory "}
            <span aria-hidden="true">
              {"↗"}
            </span>
          </a>
        </div>
      </section>
      <section className="page-section" aria-labelledby="policy-links">
        <div className="section-heading">
          <h2 id="policy-links">
            {"Read the details."}
          </h2>
          <p>
            {"Our current website and waitlist policies."}
          </p>
        </div>
        <div className="policy-link-grid">
          <Link href="/privacy">
            <h3>
              {"Privacy"}
            </h3>
            <p>
              {"What information we collect and how it is used."}
            </p>
            <span aria-hidden="true">
              {"Read →"}
            </span>
          </Link>
          <Link href="/terms">
            <h3>
              {"Terms"}
            </h3>
            <p>
              {"What using the website and joining the waitlist means."}
            </p>
            <span aria-hidden="true">
              {"Read →"}
            </span>
          </Link>
        </div>
      </section>
      <section className="trust-contact">
        <div>
          <h2>
            {"A question about your information?"}
          </h2>
          <p>
            {"Contact Harsh directly. We’ll help you understand the current position."}
          </p>
        </div>
        <a className="text-link" href="mailto:harsh@userahat.com">
          {"Write to Harsh "}
          <span aria-hidden="true">
            {"↗"}
          </span>
        </a>
      </section>
    </main>
    </>
  );
}
