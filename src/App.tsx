import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { SITE_CONFIG } from './config/websiteSettings';
import {
  INITIAL_REGISTRATION_DRAFT,
  type RegistrationFormDraft,
} from './utils/popupFormValidation';
import { Navbar } from './components/WebsiteHeader';
import { HeroSection } from './components/HomeHeroSection';
import { BenefitsAndProgrammes } from './components/HomeBenefitsAndProgrammes';
import { ReviewsAndMembership } from './components/HomeReviewsAndPricing';
import { StepsFaqAndCta } from './components/HomeHowItWorksAndFaqs';
import { Footer } from './components/WebsiteFooter';
import { HowItWorksVideoModal } from './components/HowItWorksVideoPopup';
import { RegistrationPopup } from './components/PopupForm';
import { ThankYouPage } from './components/PaymentThankYouPage';
import {
  PrivacyPolicyPage,
  TermsAndConditionsPage,
} from './components/PrivacyAndTermsPages';
import { FamilyProfileFormPage } from './components/StudentProfileForm';
import { pushPermittedAdEvent } from './utils/adTracking';

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

const HOME_TITLE = 'GrowX by Wavorz Services – Student Opportunity Platform';

export default function App() {
  const [locationState, setLocationState] = useState<{
    pathname: string;
    hash: string;
  }>(() =>
    typeof window !== 'undefined'
      ? {
          pathname: normalizePath(window.location.pathname),
          hash: window.location.hash || '',
        }
      : { pathname: '/', hash: '' },
  );

  // Sync browser back/forward buttons cleanly
  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: normalizePath(window.location.pathname),
        hash: window.location.hash || '',
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Scroll smoothly to hash anchor (e.g., #refund-cancellation, #benefits) or immediately to top on route change
  useEffect(() => {
    if (locationState.hash) {
      const targetId = locationState.hash.replace(/^#/, '');
      const timer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 40);
      return () => window.clearTimeout(timer);
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [locationState.pathname, locationState.hash]);

  // Keep canonical link, Open Graph URL, and home document title synced to active route
  useEffect(() => {
    const { pathname } = locationState;
    const canonicalHref = `${window.location.origin}${pathname === '/' ? '/' : pathname}`;

    if (pathname === '/') {
      document.title = HOME_TITLE;
      pushPermittedAdEvent('growx_landing_page_view', { page_path: '/' });
    }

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
  }, [locationState.pathname]);

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    const nextPathname = normalizePath(url.pathname);
    const nextHash = url.hash || '';
    const nextFull = `${nextPathname}${nextHash}`;

    if (
      nextPathname === normalizePath(window.location.pathname) &&
      nextHash === (window.location.hash || '')
    ) {
      if (nextHash) {
        const el = document.getElementById(nextHash.replace(/^#/, ''));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    window.history.pushState({}, '', nextFull);
    setLocationState({ pathname: nextPathname, hash: nextHash });
  }, []);

  const { pathname } = locationState;

  if (pathname === '/thank-you') {
    return <ThankYouPage />;
  }

  if (pathname === '/family-profile' || pathname === '/profile-form') {
    return <FamilyProfileFormPage />;
  }

  if (
    pathname !== '/' &&
    pathname !== '/privacy-policy' &&
    pathname !== '/terms-and-conditions'
  ) {
    return <NotFoundPage onNavigate={navigate} />;
  }

  return <GrowXShell currentPath={pathname} onNavigate={navigate} />;
}

function NotFoundPage({ onNavigate }: { onNavigate: (to: string) => void }) {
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
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNavigate('/');
          }}
          className="growx-gradient-btn mt-7 inline-flex items-center justify-center gap-2 rounded-full px-8 py-3.5 text-sm sm:text-base font-bold text-white shadow-[0_12px_28px_-8px_rgba(109,40,217,0.48)]"
        >
          <span>Return to GrowX Home</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </main>
  );
}

interface GrowXShellProps {
  currentPath: string;
  onNavigate: (to: string) => void;
}

function GrowXShell({ currentPath, onNavigate }: GrowXShellProps) {
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registrationDraft, setRegistrationDraft] =
    useState<RegistrationFormDraft>(INITIAL_REGISTRATION_DRAFT);
  const [videoOpen, setVideoOpen] = useState(false);
  const triggerElementRef = useRef<HTMLElement | null>(null);

  const handleJoinClick = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      triggerElementRef.current = document.activeElement;
    }
    pushPermittedAdEvent('growx_join_now_click', {
      page_path: currentPath,
      cta_source: 'join_growx_button',
    });
    setRegistrationOpen(true);
  }, [currentPath]);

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
    setRegistrationOpen(false);
    onNavigate('/privacy-policy');
  }, [onNavigate]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F5FF] text-[#2B2040]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#6D28D9] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* SECTION 01: Shared Header */}
      <Navbar
        currentPath={currentPath}
        onNavigate={onNavigate}
        onJoinClick={handleJoinClick}
      />

      <main id="main-content" className="flex-1">
        {currentPath === '/privacy-policy' ? (
          <PrivacyPolicyPage onNavigate={onNavigate} />
        ) : currentPath === '/terms-and-conditions' ? (
          <TermsAndConditionsPage onNavigate={onNavigate} />
        ) : (
          <>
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
          </>
        )}
      </main>

      {/* SECTION 12: Shared Deep-Purple Footer with ONLY 2 Legal Links */}
      <Footer currentPath={currentPath} onNavigate={onNavigate} />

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
    </div>
  );
}
