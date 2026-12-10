import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  FileText,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';

interface LegalPageProps {
  onNavigate: (to: string) => void;
}

const TERMS_TOC_ITEMS = [
  { id: 'acceptance-of-terms', label: '1. Acceptance of Terms' },
  { id: 'eligibility', label: '2. Eligibility' },
  { id: 'scope-of-products', label: '3. Scope of Digital Products & Memberships' },
  { id: 'pricing-and-payments', label: '4. Pricing and Payments' },
  {
    id: 'refund-cancellation',
    label: '5. Cancellation, Refund & UPI AutoPay Policy',
    highlighted: true,
  },
  { id: 'intellectual-property', label: '6. Intellectual Property & Anti-Piracy' },
  { id: 'user-conduct', label: '7. User Conduct' },
  { id: 'limitation-of-liability', label: '8. Limitation of Liability' },
  { id: 'governing-law', label: '9. Governing Law & Jurisdiction' },
  { id: 'contact-support', label: '10. Contact & Support Information' },
] as const;

export const PrivacyPolicyPage: React.FC<LegalPageProps> = ({ onNavigate }) => {
  useEffect(() => {
    document.title = 'Privacy Policy — Wavorz Services (GrowX)';
  }, []);

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    to: string,
  ) => {
    event.preventDefault();
    onNavigate(to);
  };

  return (
    <div className="bg-gradient-to-b from-[#FFFFFF] via-[#F8F5FF] to-[#F3ECFF]/70 py-10 sm:py-14">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        {/* Back to Home link */}
        <div className="mb-6">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#6D28D9] hover:text-[#30145C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </a>
        </div>

        {/* Page Hero Header Card */}
        <header className="rounded-[28px] bg-white border border-[#E5D7FE] shadow-[0_16px_40px_-16px_rgba(109,40,217,0.16)] p-6 sm:p-10 mb-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EDE9FE] px-3.5 py-1.5 text-xs sm:text-[13px] font-semibold text-[#6D28D9] mb-4">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Legal &amp; Data Protection</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#30145C]">
            Privacy Policy
          </h1>

          <dl className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-[#F8F5FF] border border-[#EDE9FE] p-4 text-xs sm:text-sm">
            <div>
              <dt className="font-semibold text-[#6D28D9]">Effective Date</dt>
              <dd className="mt-0.5 font-medium text-[#30145C]">
                December 10, 2026
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-[#6D28D9]">Website</dt>
              <dd className="mt-0.5 font-medium text-[#30145C]">
                <a
                  href="https://wavorzservices.com"
                  className="underline decoration-[#C4B5FD] underline-offset-2 hover:text-[#6D28D9]"
                >
                  https://wavorzservices.com
                </a>
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-[#6D28D9]">Entity</dt>
              <dd className="mt-0.5 font-medium text-[#30145C]">
                Wavorz Services (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;)
              </dd>
            </div>
          </dl>
        </header>

        {/* Policy Body */}
        <article className="rounded-[28px] bg-white border border-[#E5D7FE] shadow-[0_14px_34px_-16px_rgba(109,40,217,0.14)] p-6 sm:p-10 space-y-8 text-[15px] sm:text-base leading-relaxed text-[#2B2040]/90">
          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              1. Introduction &amp; Legal Compliance
            </h2>
            <p>
              Wavorz Services respects your privacy and is committed to protecting
              the personal data you share with us. This Privacy Policy explains how
              we collect, use, store, and protect your information when you visit{' '}
              <strong className="font-semibold text-[#30145C]">
                wavorzservices.com
              </strong>
              , purchase our digital products, or subscribe to our
              memberships/services.
            </p>
            <p>
              This Policy is drafted in accordance with the Information Technology
              Act, 2000, the Information Technology (Reasonable Security Practices
              and Procedures and Sensitive Personal Data or Information) Rules,
              2011, and the Digital Personal Data Protection (DPDP) Act, 2023 of
              India.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              2. Information We Collect
            </h2>
            <p>
              We collect only the information necessary to deliver our digital
              products, memberships, and support:
            </p>
            <ul className="list-disc pl-5 space-y-2.5 marker:text-[#6D28D9]">
              <li>
                <strong className="font-semibold text-[#30145C]">
                  Personal Details:
                </strong>{' '}
                Name, email address, phone number/WhatsApp number, and billing
                details provided during signup, checkout, or inquiry.
              </li>
              <li>
                <strong className="font-semibold text-[#30145C]">
                  Payment &amp; Mandate Information:
                </strong>{' '}
                All payments and recurring UPI AutoPay mandates are processed
                securely through RBI-compliant third-party payment gateways (such
                as Razorpay). Wavorz Services does NOT store your credit/debit card
                numbers, CVV, bank passwords, or UPI PINs on our servers.
              </li>
              <li>
                <strong className="font-semibold text-[#30145C]">
                  Technical &amp; Usage Data:
                </strong>{' '}
                IP address, browser type, device information, and website
                interaction data collected via cookies and analytics tools to
                improve site performance.
              </li>
            </ul>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              3. How We Use Your Information
            </h2>
            <p>We use your data strictly for lawful purposes, including:</p>
            <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
              <li>
                Delivering digital products, eBooks, membership access, and alerts
                (via Email, WhatsApp, or SMS).
              </li>
              <li>
                Processing one-time payments and recurring UPI AutoPay
                subscriptions authorized by you.
              </li>
              <li>
                Sending order confirmations, invoices, service updates, and
                customer support responses.
              </li>
              <li>
                Preventing fraud, unauthorized sharing of digital content, and
                complying with applicable Indian laws.
              </li>
            </ul>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              4. Cookies and Tracking Technologies
            </h2>
            <p>
              We use cookies to enhance browsing experience, remember user
              preferences, and analyze traffic. You may disable cookies in your
              browser settings, though certain website features may not work
              optimally.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              5. Data Sharing and Disclosure
            </h2>
            <p>
              We do not sell, rent, or trade your personal data to third parties.
              We share data only with:
            </p>
            <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
              <li>
                Authorized third-party service providers (payment gateways, hosting
                providers, email/WhatsApp/SMS delivery partners) strictly to
                fulfill our services.
              </li>
              <li>
                Law enforcement or regulatory authorities if mandated by Indian law
                or a valid court order.
              </li>
            </ul>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              6. Data Security &amp; Retention
            </h2>
            <p>
              We implement reasonable technical and organizational safeguards to
              protect your personal data against unauthorized access or loss. We
              retain your data only for as long as necessary to provide our
              services or comply with statutory accounting and legal requirements.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              7. Your Rights Under the DPDP Act, 2023
            </h2>
            <p>As a Data Principal, you have the right to:</p>
            <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
              <li>
                Request access to a summary of your personal data held by us.
              </li>
              <li>
                Request correction, completion, or updating of inaccurate personal
                data.
              </li>
              <li>
                Request erasure of your personal data (subject to legal retention
                obligations).
              </li>
              <li>
                Withdraw consent for promotional communications at any time.
              </li>
            </ul>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              8. Cancellations &amp; Refunds Reference
            </h2>
            <div className="rounded-2xl bg-[#F8F5FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-3">
              <p>
                For complete details regarding membership cancellations, UPI
                AutoPay mandate revocation, and our No-Refund Policy on digital
                products and memberships, please refer to the{' '}
                <strong className="font-semibold text-[#30145C]">
                  &ldquo;Cancellation, Refund &amp; UPI AutoPay Policy&rdquo;
                </strong>{' '}
                section on our Terms and Conditions page.
              </p>
              <a
                href="/terms-and-conditions#refund-cancellation"
                onClick={(e) =>
                  handleLinkClick(e, '/terms-and-conditions#refund-cancellation')
                }
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105 transition-all"
              >
                <span>View Cancellation, Refund &amp; UPI AutoPay Policy</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              9. Changes to This Policy
            </h2>
            <p>
              We may update this Privacy Policy periodically. Any changes will be
              posted on this page with an updated effective date.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section className="space-y-4">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              10. Grievance Officer &amp; Contact Details
            </h2>
            <p>
              In accordance with the Information Technology Act, 2000 and DPDP Act,
              2023, any questions, data requests, or grievances may be directed to
              our Grievance Officer:
            </p>
            <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-5 space-y-2.5 text-sm sm:text-[15px]">
              <p className="font-bold text-[#30145C]">
                Business Name: Wavorz Services
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>
                  Support Email:{' '}
                  <a
                    href="mailto:support@wavorzservices.com"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    support@wavorzservices.com
                  </a>
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>
                  Team Email:{' '}
                  <a
                    href="mailto:team@wavorzservices.com"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    team@wavorzservices.com
                  </a>
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>
                  Phone:{' '}
                  <a
                    href="tel:+919858960633"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    +91 9858960633
                  </a>
                </span>
              </p>
              <p className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#6D28D9] shrink-0 mt-1" aria-hidden="true" />
                <span>
                  Address: Office Address, 182221, Doda, Jammu &amp; Kashmir, India
                </span>
              </p>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
};

export const TermsAndConditionsPage: React.FC<LegalPageProps> = ({
  onNavigate,
}) => {
  useEffect(() => {
    document.title = 'Terms and Conditions — Wavorz Services (GrowX)';
  }, []);

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    to: string,
  ) => {
    event.preventDefault();
    onNavigate(to);
  };

  return (
    <div className="bg-gradient-to-b from-[#FFFFFF] via-[#F8F5FF] to-[#F3ECFF]/70 py-10 sm:py-14">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        {/* Back to Home link */}
        <div className="mb-6">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#6D28D9] hover:text-[#30145C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </a>
        </div>

        {/* Page Hero Header Card */}
        <header className="rounded-[28px] bg-white border border-[#E5D7FE] shadow-[0_16px_40px_-16px_rgba(109,40,217,0.16)] p-6 sm:p-10 mb-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EDE9FE] px-3.5 py-1.5 text-xs sm:text-[13px] font-semibold text-[#6D28D9] mb-4">
            <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Terms, Refunds &amp; UPI AutoPay</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#30145C] text-balance">
            Terms and Conditions (Including Cancellation, Refund &amp; UPI
            AutoPay Policy)
          </h1>

          <dl className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-[#F8F5FF] border border-[#EDE9FE] p-4 text-xs sm:text-sm">
            <div>
              <dt className="font-semibold text-[#6D28D9]">Effective Date</dt>
              <dd className="mt-0.5 font-medium text-[#30145C]">
                December 10, 2026
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-[#6D28D9]">Website</dt>
              <dd className="mt-0.5 font-medium text-[#30145C]">
                <a
                  href="https://wavorzservices.com"
                  className="underline decoration-[#C4B5FD] underline-offset-2 hover:text-[#6D28D9]"
                >
                  https://wavorzservices.com
                </a>
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-[#6D28D9]">Entity</dt>
              <dd className="mt-0.5 font-medium text-[#30145C]">
                Wavorz Services (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;)
              </dd>
            </div>
          </dl>

          {/* Table of Contents / Quick Jump Links */}
          <nav
            aria-label="Terms and Conditions Table of Contents"
            className="mt-6 rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
              <h2 className="inline-flex items-center gap-2 text-sm sm:text-base font-bold text-[#30145C]">
                <BookOpen className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>Table of Contents</span>
              </h2>
              <a
                href="#refund-cancellation"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-4 py-1.5 text-xs sm:text-[13px] font-bold text-white shadow-sm hover:brightness-105 transition-all"
              >
                <span>Jump to Cancellation, Refund &amp; UPI AutoPay Policy</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>

            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {TERMS_TOC_ITEMS.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className={`inline-flex items-center gap-1.5 transition-colors hover:underline ${
                      'highlighted' in item && item.highlighted
                        ? 'font-bold text-[#6D28D9]'
                        : 'font-medium text-[#30145C] hover:text-[#6D28D9]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </header>

        {/* Terms Body */}
        <article className="rounded-[28px] bg-white border border-[#E5D7FE] shadow-[0_14px_34px_-16px_rgba(109,40,217,0.14)] p-6 sm:p-10 space-y-8 text-[15px] sm:text-base leading-relaxed text-[#2B2040]/90">
          <section id="acceptance-of-terms" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing{' '}
              <strong className="font-semibold text-[#30145C]">
                wavorzservices.com
              </strong>
              , purchasing any digital product, or subscribing to any membership
              or service offered by Wavorz Services, you agree to be legally bound
              by these Terms and Conditions. This document is an electronic record
              under the Information Technology Act, 2000 and constitutes a valid,
              binding contract under the Indian Contract Act, 1872.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="eligibility" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              2. Eligibility
            </h2>
            <p>
              You must be at least 18 years of age and legally competent to
              contract under the Indian Contract Act, 1872 to purchase products or
              subscribe to memberships on this website.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="scope-of-products" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              3. Scope of Digital Products &amp; Memberships
            </h2>
            <p>
              Wavorz Services offers digital products (such as eBooks, guides,
              templates, digital downloads) and recurring/one-time memberships
              (such as alerts, resources, and community/digital access). We
              reserve the right to update, modify, or discontinue any product,
              feature, or pricing at any time without prior notice. Changes in
              pricing will not affect already completed payments.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="pricing-and-payments" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              4. Pricing and Payments
            </h2>
            <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
              <li>
                All prices are listed in Indian Rupees (INR / ₹) unless stated
                otherwise.
              </li>
              <li>
                Payments are processed securely via authorized payment gateways
                (including UPI, cards, net banking, and UPI AutoPay).
              </li>
              <li>
                By completing a purchase, you confirm that you are authorized to
                use the chosen payment method.
              </li>
            </ul>
          </section>

          {/* CLEARLY HIGHLIGHTED SECTION 5: CANCELLATION, REFUND & UPI AUTOPAY POLICY */}
          <section
            id="refund-cancellation"
            className="scroll-mt-24 rounded-[24px] bg-gradient-to-br from-[#F6F0FF] via-[#FBF8FF] to-[#EFE6FF] border-2 border-[#8B5CF6]/55 shadow-[0_14px_34px_-12px_rgba(109,40,217,0.2)] p-5 sm:p-8 space-y-6"
          >
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white shadow-xs">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Important Policy Disclosure</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#30145C]">
                5. Cancellation, Refund &amp; UPI AutoPay Policy
              </h2>
              <p className="text-[#2B2040]">
                Please read this section carefully before making any purchase or
                activating a membership. In compliance with the Consumer
                Protection (E-Commerce) Rules, 2020, all terms regarding refunds,
                cancellations, and recurring mandates are transparently disclosed
                below:
              </p>
            </div>

            <div className="space-y-5">
              {/* 5.1 */}
              <div className="rounded-2xl bg-white/95 border border-[#DDD6FE] p-4 sm:p-5 space-y-2.5">
                <h3 className="text-base sm:text-lg font-bold text-[#30145C]">
                  5.1 Strict No-Refund Policy (Digital Products &amp; Memberships)
                </h3>
                <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
                  <li>
                    All sales of digital products (eBooks, downloads, digital
                    resources) and membership subscriptions are FINAL and strictly
                    NON-REFUNDABLE.
                  </li>
                  <li>
                    Because digital products and membership benefits are
                    delivered/accessed immediately upon payment, once a purchase is
                    completed, no refunds—full or partial—will be issued under any
                    circumstances, including change of mind or non-usage.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#30145C]">
                      Feedback &amp; Reviews:
                    </strong>{' '}
                    After going through our digital product or membership, if you
                    find value in it, we welcome your positive review. If you feel
                    it did not meet your expectations, you are completely free to
                    share honest or critical feedback/reviews, which helps us
                    improve—however, dissatisfaction does not qualify for a
                    refund.
                  </li>
                </ul>
              </div>

              {/* 5.2 */}
              <div className="rounded-2xl bg-white/95 border border-[#DDD6FE] p-4 sm:p-5 space-y-2.5">
                <h3 className="text-base sm:text-lg font-bold text-[#30145C]">
                  5.2 Membership Cancellation Policy
                </h3>
                <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
                  <li>You are free to cancel your membership at any time.</li>
                  <li>
                    Cancelling a membership stops future recurring billing cycles;
                    however, cancellation does NOT entitle you to a refund for the
                    current active billing period or any previously billed periods.
                  </li>
                  <li>
                    Upon cancellation, you will continue to have access until the
                    end of your current paid billing cycle (where applicable),
                    after which access will automatically expire.
                  </li>
                </ul>
              </div>

              {/* 5.3 */}
              <div className="rounded-2xl bg-white/95 border border-[#DDD6FE] p-4 sm:p-5 space-y-2.5">
                <h3 className="text-base sm:text-lg font-bold text-[#30145C]">
                  5.3 UPI AutoPay / Recurring E-Mandate Policy (RBI Compliant)
                </h3>
                <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
                  <li>
                    <strong className="font-semibold text-[#30145C]">
                      Voluntary Consent:
                    </strong>{' '}
                    Enabling UPI AutoPay (or any recurring e-mandate) for a
                    membership is completely optional and is activated strictly
                    upon your explicit consent and authentication via your UPI PIN.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#30145C]">
                      Full User Control:
                    </strong>{' '}
                    You have complete control over your AutoPay mandate at all
                    times. You can pause, revoke, or disconnect the UPI AutoPay
                    mandate anytime directly from your UPI app (such as Google Pay,
                    PhonePe, Paytm, BHIM, or your bank&apos;s UPI app) under the
                    &ldquo;AutoPay&rdquo; / &ldquo;Mandates&rdquo; section before
                    the next billing date.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#30145C]">
                      Responsibility:
                    </strong>{' '}
                    To avoid being charged for the next billing cycle, you must
                    revoke the AutoPay mandate or cancel your subscription at
                    least 24 hours before the renewal date. Once a renewal payment
                    is debited, it is non-refundable.
                  </li>
                </ul>
              </div>

              {/* 5.4 */}
              <div className="rounded-2xl bg-white/95 border border-[#DDD6FE] p-4 sm:p-5 space-y-2.5">
                <h3 className="text-base sm:text-lg font-bold text-[#30145C]">
                  5.4 Exception for Technical / Duplicate Payment Errors
                </h3>
                <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
                  <li>
                    The only exception to our No-Refund Policy is a verified
                    technical billing error—specifically, if your account is
                    debited twice for the exact same order/billing cycle due to a
                    payment gateway glitch.
                  </li>
                  <li>
                    In such verified duplicate-debit cases, please email us within
                    7 days with your Transaction ID and payment proof. Approved
                    duplicate-charge reversals will be processed to your original
                    payment method within 5 to 7 business days.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <section id="intellectual-property" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              6. Intellectual Property &amp; Anti-Piracy
            </h2>
            <p>
              All digital products, eBooks, text, graphics, logos, branding, and
              content provided by Wavorz Services are protected under the
              Copyright Act, 1957 and applicable Indian intellectual property laws.
            </p>
            <ul className="list-disc pl-5 space-y-2 marker:text-[#6D28D9]">
              <li>
                Purchasing a digital product or membership grants you a limited,
                personal, non-transferable, non-exclusive license for individual
                use only.
              </li>
              <li>
                You strictly agree NOT to copy, resell, redistribute, upload
                publicly, or share our paid digital products or membership content
                without prior written permission. Violation may result in
                immediate termination of access without refund and legal action.
              </li>
            </ul>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="user-conduct" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              7. User Conduct
            </h2>
            <p>
              You agree not to misuse the website, submit false information,
              attempt unauthorized access, or engage in fraudulent chargebacks
              after receiving digital access.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="limitation-of-liability" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              8. Limitation of Liability
            </h2>
            <p>
              All digital products, informational alerts, and memberships are
              provided on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo;
              basis. Wavorz Services does not guarantee specific financial,
              academic, or career outcomes. To the maximum extent permitted under
              Indian law, our total liability for any claim shall not exceed the
              amount actually paid by you for the specific product or current
              membership cycle.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="governing-law" className="scroll-mt-24 space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              9. Governing Law &amp; Jurisdiction
            </h2>
            <p>
              These Terms and Conditions shall be governed by and construed in
              accordance with the laws of India. Any disputes arising out of or in
              connection with these terms shall be subject to the exclusive
              jurisdiction of the competent courts in Doda, Jammu &amp; Kashmir,
              India.
            </p>
          </section>

          <hr className="border-[#EDE9FE]" />

          <section id="contact-support" className="scroll-mt-24 space-y-4">
            <h2 className="text-xl sm:text-2xl font-bold text-[#30145C]">
              10. Contact &amp; Support Information
            </h2>
            <p>
              For any queries regarding these Terms, cancellations, or technical
              payment issues, please contact us:
            </p>
            <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-5 space-y-2.5 text-sm sm:text-[15px]">
              <p className="font-bold text-[#30145C]">
                Business Name: Wavorz Services
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>
                  Support Email:{' '}
                  <a
                    href="mailto:support@wavorzservices.com"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    support@wavorzservices.com
                  </a>
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>
                  Team Email:{' '}
                  <a
                    href="mailto:team@wavorzservices.com"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    team@wavorzservices.com
                  </a>
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                <span>
                  Phone:{' '}
                  <a
                    href="tel:+919858960633"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    +91 9858960633
                  </a>
                </span>
              </p>
              <p className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#6D28D9] shrink-0 mt-1" aria-hidden="true" />
                <span>
                  Address: Office Address, 182221, Doda, Jammu &amp; Kashmir, India
                </span>
              </p>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
};
