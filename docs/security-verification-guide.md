<!-- Founder-requested research, not a declaration that Rahat has passed an audit. -->
# Security verification for Rahat

Prepared 26 September 2026. The founder confirmed that Rahat/TaskOrbit has not completed a security certification. This guide explains the available checks and how to commission them. Legal applicability and audit scope need qualified review against the actual school service; this document is not a legal opinion or certification.

**My recommended next step: commission a scoped independent security and data-handling readiness review before the first real school is onboarded.** Ask for a written gap report and evidence of retesting. It should establish what needs fixing and which assurance a prospective school actually requires before paying for a certification programme.

## The differences that matter

| Check | What it gives a school | How TaskOrbit obtains it |
| --- | --- | --- |
| Independent application security assessment / penetration test | A dated report showing what was tested, weaknesses found, fixes and retest results. It is not proof that every future release is secure. | Agree the application, API, accounts, uploads, infrastructure and test environment in scope with an independent security firm. Authorize testing, fix the findings, then obtain a retest report. If a buyer asks for a CERT-In-empanelled auditor, verify the firm against the [official CERT-In list](https://www.cert-in.org.in/s2cMainServlet?pageid=CERTEMPANEL). Empanelment belongs to the auditing firm, not to Rahat. |
| ISO/IEC 27001 | Certification of a defined information-security management system: the people, processes and technology used to manage information risk. | Define a scope that explicitly includes Rahat; assess risks; implement and operate controls; keep records; perform internal review; apply to an independent certification body. The audit has readiness/documentation and implementation stages, followed by continuing surveillance. Check the certificate's scope and issuer, not just its logo. [ISO overview](https://www.iso.org/standard/27001), [ISO certification guidance](https://committee.iso.org/certification.html), [BSI process](https://www.bsigroup.com/en-US/products-and-services/assessment-and-certification/) |
| SOC 2 | An independent CPA assurance report about specified service controls. This is an audit report, not a government product licence. | Engage an independent CPA firm; agree the system and applicable trust-services criteria; prepare the system description and evidence; operate and test the controls over the agreed scope/period; address findings and obtain the report. Ask the auditor which report type and observation period fit the customer's need. [AICPA SOC resources](https://www.aicpa-cima.com/resources/landing/system-and-organization-controls-soc-suite-of-services) |
| iKeepSafe COPPA Safe Harbor / FERPA certification | Education-specific assessment against iKeepSafe's privacy, safety and security requirements associated with US children's and student-record laws. | Contact iKeepSafe for an applicability and scope discussion, submit the actual product and data practices, complete its assessment and remediation requirements, and maintain the programme requirements. These may be useful for US school sales; do not treat them as a substitute for Indian legal compliance. [iKeepSafe programmes](https://ikeepsafe.org/certifications/) |
| Indian privacy-law readiness, including DPDP | Evidence that the actual data handling, notices, permissions, contracts and response procedures have been reviewed against applicable Indian requirements. | Have qualified Indian privacy counsel map the school's and TaskOrbit's responsibilities and the applicable commencement dates, including children's data. Review notices, permissions, vendor agreements, requests, retention/deletion and incident handling; implement and test what the review requires. DPDP is a legal framework, not a badge automatically inherited from a cloud provider. The notified rules have phased commencement. [MeitY rules and notifications](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digit), [notified Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) |
| GDPR readiness, if the business falls within its scope | Evidence of compliance with relevant EU data-protection duties. | Establish applicability and controller/processor roles, then review lawful processing, notices, rights, contracts, transfers, retention and security. Approved certification mechanisms can be voluntary evidence; they do not remove the underlying duties. [European Commission: applicability](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en), [accountability and certification](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/principles-gdpr_en) |

ISO publishes the standards; external bodies issue certificates. A consultant or compliance-software subscription can help prepare evidence but does not by itself certify TaskOrbit. For any certificate, ask for the legal entity, covered product/service, standard and version, issuer, scope, expiry and verification route. [ISO certification guidance](https://committee.iso.org/certification.html)

## What the first review should cover

This is a proposed Rahat scope, not a claim that these checks are complete:

- Sign-in, invitations, session expiry and permission boundaries for the school's different users.
- APIs, uploaded documents and temporary document links, including negative tests for unauthorized access.
- Production account access, deployment permissions, secrets and dependency management.
- What information leaves Rahat, which provider receives it, why, where it is retained, who can access it and how it is deleted.
- Backup coverage and a demonstrated restore; incident handling and a clear contact for the school.
- Whether the website's privacy promises match the application, provider contracts, account settings and operating procedures.

Use an agreed non-production environment and made-up data for the assessment where possible. A production test needs an explicitly agreed scope and authorization. Request the report, remediation list and retest evidence; a badge without scope and evidence is insufficient.

Costs and timescales depend on the scope, team, maturity and selected scheme. Obtain written quotes covering initial assessment, retesting, renewal/surveillance and any excluded work. No assessor has been contacted, no assessment commissioned and no certification purchased in this task.

## What Cuepilot actually publishes

Cuepilot lists COPPA and FERPA certification by iKeepSafe, GDPR verification by Scrut, DPDPA and ISO 27001 certification labels, and SOC 2 as in progress. I independently found iKeepSafe's announcement confirming Cuepilot's COPPA Safe Harbor and FERPA awards. I did not independently validate the other certificates or their scope. [Cuepilot Trust](https://www.cuepilot.ai/trust), [iKeepSafe's confirmation](https://ikeepsafe.org/cuepilot-ai-earns-ikeepsafe-coppa-safe-harbor-and-ferpa-certifications/)

Its useful presentation pattern is to separate assurance claims, provider information, policies and a named contact. The footer identifies the company behind the product. For Rahat we adopted the company attribution and policy/provider structure, without copying certificates, regions, encryption versions or audit promises.

The policy set also shows why a short marketing page is only the entry point:

- [Privacy](https://www.cuepilot.ai/trust/privacy) contains more detailed data uses and retention periods. Its durations are Cuepilot's choices, not values to copy into Rahat.
- [Terms](https://www.cuepilot.ai/trust/terms) sets the service relationship and usage conditions.
- [Child Data Safety](https://www.cuepilot.ai/trust/child-safety) describes responsibilities around children's information, consent and rights.
- [DPA](https://www.cuepilot.ai/trust/dpa) describes controller/processor obligations, third-party processing and data transfers.
- [Cookie policy](https://www.cuepilot.ai/trust/cookie-policy) identifies cookies and choices about them.
- [Messaging privacy](https://www.cuepilot.ai/trust/messaging-privacy) distinguishes marketing disclosures from processing needed to deliver messages. That is a useful example of why “we never share any data” is too absolute.

## Keeping Rahat's public promises honest

The founder's direction is: school information is private, is not sold, and is not used by Rahat to train models. The local Trust draft says this plainly and also acknowledges service-provider processing. It does not claim certification, completed audits, a specific hosting location or zero retention.

There is a real distinction between **model training**, **using a model to perform a requested task**, and **retaining data**. A no-training promise does not, on its own, prove zero retention or no authorized provider access.

Current source evidence and terms checked:

- Rahat currently calls Anthropic's API for bounded tasks and Google Document AI for document text extraction. `lib/ai-models.ts`, `lib/ingestion/identity-form.ts`, `lib/ingestion/ocr/document-ai.ts` and `app/api/draft-parent-remark/route.ts` show processing, not a model-training pipeline. This source review is not an audit of provider account settings.
- Anthropic's commercial API terms restrict training on customer content. This is distinct from consumer-product terms and optional feedback arrangements. [Anthropic commercial terms](https://www.anthropic.com/legal/commercial-terms)
- Google says it does not use customer content to train Document AI models. [Document AI data-use information](https://cloud.google.com/document-ai/docs/security)
- OpenAI says API data is not used for training by default unless the customer opts in. Retention depends on the feature and controls. Check organization/project sharing settings and the actual endpoints before connecting school data. [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data)
- OpenAI was added to the public provider list at the founder's request; no OpenAI application integration was added in this task. Supermemory remains a selected future capability, not a school-data integration verified here. Obtain and review its applicable business terms and data-processing arrangements before sending real school records.

Before onboarding, keep a private provider register containing the actual service, data fields, purpose, retention, region, terms/DPA and no-training controls. The public name list is not a replacement for that record. Avoid submitting real school information through consumer tools, feedback or training opt-ins unless the school's agreement and the stated policy permit it.

This readiness work belongs with the existing pre-pilot checklist in issue #135. The public website revision remains on #163; the older marketing-claim inventory remains #103.
