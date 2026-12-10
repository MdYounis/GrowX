import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { SITE_CONFIG } from './config/siteConfig';
import { LEGAL_LINKS, type LegalLinkItem } from './data/landingContent';
import {
  INITIAL_REGISTRATION_DRAFT,
  type RegistrationFormDraft,
} from './utils/registrationValidation';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { BenefitsAndProgrammes } from './components/BenefitsAndProgrammes';
import { ReviewsAndMembership } from './components/ReviewsAndMembership';
import { StepsFaqAndCta } from './components/StepsFaqAndCta';
import { Footer } from './components/Footer';
import { HowItWorksVideoModal, LegalConfigModal } from './components/Modals';
import { RegistrationPopup } from './components/RegistrationPopup';
import { ThankYouPage } from './components/ThankYouPage';

export default function App() {
  const normalizedPath =
    typeof window !== 'undefined'
      ? window.location.pathname.replace(/\/+$/, '') || '/'
      : '/';

  // Keep canonical link and Open Graph URL synced to the active custom domain
  useEffect(() => {
    const canonicalHref = `${window.location.origin}${normalizedPath === '/' ? '/' : normalizedPath}`;

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;

    let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = canonicalHref;
  }, [normalizedPath]);

  if (normalizedPath === '/thank-you') {
    return <ThankYouPage />;
  }

  if (normalizedPath !== '/') {
    return <NotFoundPage />;
  }

  return <GrowXLandingPage />;
}

function NotFoundPage() {
  useEffect(() => {
    document.title = 'Page Not Found — GrowX by Wavorz Services';
    const robotsMeta = document.createElement('meta');
    robotsMeta.name = 'robots';
    robotsMeta.content = 'noindex, nofollow';
    document.head.appendChild(robotsMeta);

    return () => {
      robotsMeta.remove();
    };
  }, []);

  return (
    <main className="min-h-screen bg-gradient-to-b from-[#F5EEFF] via-[#FBF8FF] to-[#F4ECFF] flex flex-col items-center justify-center px-4 py-12 text-center">
      <img
        src={SITE_CONFIG.assets.logo}
        alt="GrowX by Wavorz Services"
        width={2172}
        height={724}
        decoding="async"
        className="h-11 sm:h-13 w-auto object-contain select-none mb-8"
        referrerPolicy="no-referrer"
      />
      <div className="w-full max-w-md rounded-[28px] bg-white/95 border border-[#E5D7FE] shadow-[0_20px_50px_-16px_rgba(109,40,217,0.2)] p-7 sm:p-9">
        <p className="text-sm font-bold uppercase tracking-wider text-[#6D28D9]">
          404 Error
        </p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#30145C] tracking-tight">
          Page Not Found
        </h1>
        <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-[#2B2040]/85">
          The page you are looking for does not exist or may have moved.
        </p>
        <a
          href="/"
          className="growx-gradient-btn mt-7 inline-flex items-center justify-center gap-2 rounded-full px-8 py-3.5 text-sm sm:text-base font-bold text-white shadow-[0_12px_28px_-8px_rgba(109,40,217,0.48)]"
        >
          <span>Return to GrowX Home</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </main>
  );
}

function GrowXLandingPage() {
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registrationDraft, setRegistrationDraft] =
    useState<RegistrationFormDraft>(INITIAL_REGISTRATION_DRAFT);
  const [videoOpen, setVideoOpen] = useState(false);
  const [unconfiguredLegal, setUnconfiguredLegal] =
    useState<LegalLinkItem | null>(null);
  const triggerElementRef = useRef<HTMLElement | null>(null);

  const handleJoinClick = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      triggerElementRef.current = document.activeElement;
    }
    setRegistrationOpen(true);
  }, []);

  const handleCloseRegistration = useCallback(() => {
    setRegistrationOpen(false);
    const trigger = triggerElementRef.current;
    if (trigger && trigger.isConnected) {
      window.setTimeout(() => {
        trigger.focus();
      }, 20);
    }
  }, []);

  const handleWatchVideoClick = useCallback(() => {
    if (SITE_CONFIG.howItWorksVideoUrl) {
      window.location.assign(SITE_CONFIG.howItWorksVideoUrl);
      return;
    }
    setVideoOpen(true);
  }, []);

  const handlePrivacyPolicyClick = useCallback(() => {
    const privacyItem = LEGAL_LINKS.find((item) => item.key === 'privacy');
    if (privacyItem) {
      setUnconfiguredLegal(privacyItem);
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F5FF] text-[#2B2040]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#6D28D9] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* SECTION 01: Header */}
      <Navbar onJoinClick={handleJoinClick} />

      <main id="main-content" className="flex-1">
        {/* SECTIONS 02 & 03: Hero + Top Trust Strip */}
        <HeroSection
          onJoinClick={handleJoinClick}
          onWatchVideoClick={handleWatchVideoClick}
        />

        {/* SECTIONS 04 & 05: Everything You Get (6 cards) + Free & Paid Programmes */}
        <BenefitsAndProgrammes />

        {/* SECTIONS 06 & 07: Student Reviews + Chocolate Membership Highlight */}
        <ReviewsAndMembership onJoinClick={handleJoinClick} />

        {/* SECTIONS 08, 09, 10 & 11: How GrowX Works + 5 FAQs + Bottom Trust Strip + Final CTA */}
        <StepsFaqAndCta onJoinClick={handleJoinClick} />
      </main>

      {/* SECTION 12: Compact Deep-Purple Footer */}
      <Footer onUnconfiguredLegalClick={(item) => setUnconfiguredLegal(item)} />

      {/* Reusable Registration Popup connected to every Join GrowX membership CTA */}
      <RegistrationPopup
        open={registrationOpen}
        draft={registrationDraft}
        onDraftChange={setRegistrationDraft}
        onResetDraft={() => setRegistrationDraft(INITIAL_REGISTRATION_DRAFT)}
        onClose={handleCloseRegistration}
        onPrivacyPolicyClick={handlePrivacyPolicyClick}
      />

      <HowItWorksVideoModal
        open={videoOpen}
        onClose={() => setVideoOpen(false)}
      />

      <LegalConfigModal
        item={unconfiguredLegal}
        onClose={() => setUnconfiguredLegal(null)}
      />
    </div>
  );
}
