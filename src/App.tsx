import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, RefreshCw, X } from 'lucide-react';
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
import { pushPermittedAdEvent } from './utils/adTracking';
import {
  buildStatusPollUrl,
  clearPendingPayment,
  isVerifiedThankYouRedirectUrl,
  loadPendingPayment,
  type PendingPaymentContext,
} from './utils/pendingPaymentStorage';

const loadRegistrationPopup = () =>
  import('./components/PopupForm').then((m) => ({ default: m.RegistrationPopup }));
const RegistrationPopup = lazy(loadRegistrationPopup);

const HowItWorksVideoModal = lazy(() =>
  import('./components/HowItWorksVideoPopup').then((m) => ({
    default: m.HowItWorksVideoModal,
  })),
);

const ThankYouPage = lazy(() =>
  import('./components/PaymentThankYouPage').then((m) => ({
    default: m.ThankYouPage,
  })),
);

const FamilyProfileFormPage = lazy(() =>
  import('./components/StudentProfileForm').then((m) => ({
    default: m.FamilyProfileFormPage,
  })),
);

const PrivacyPolicyPage = lazy(() =>
  import('./components/PrivacyAndTermsPages').then((m) => ({
    default: m.PrivacyPolicyPage,
  })),
);

const TermsAndConditionsPage = lazy(() =>
  import('./components/PrivacyAndTermsPages').then((m) => ({
    default: m.TermsAndConditionsPage,
  })),
);

function PageLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[60vh] bg-gradient-to-b from-[#F5EEFF] via-[#FBF8FF] to-[#F4ECFF] flex flex-col items-center justify-center px-4 py-16 text-center"
    >
      <img
        src={SITE_CONFIG.assets.logo}
        alt="GrowX by Wavorz Services"
        width={600}
        height={200}
        fetchPriority="high"
        decoding="async"
        className="h-10 sm:h-12 w-auto object-contain select-none mb-5"
        referrerPolicy="no-referrer"
      />
      <Loader2 className="w-7 h-7 text-[#6D28D9] animate-spin" aria-hidden="true" />
      <span className="sr-only">Loading GrowX…</span>
    </div>
  );
}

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
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <ThankYouPage />
      </Suspense>
    );
  }

  if (pathname === '/family-profile' || pathname === '/profile-form') {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <FamilyProfileFormPage />
      </Suspense>
    );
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
        width={600}
        height={200}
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
  const [hasOpenedRegistration, setHasOpenedRegistration] = useState(false);
  const [registrationDraft, setRegistrationDraft] =
    useState<RegistrationFormDraft>(INITIAL_REGISTRATION_DRAFT);
  const [videoOpen, setVideoOpen] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentContext | null>(() =>
    typeof window !== 'undefined' ? loadPendingPayment() : null,
  );
  const [isCheckingPending, setIsCheckingPending] = useState(false);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const resumeRedirectedRef = useRef(false);

  // Gently warm the signup popup chunk once the main landing page is idle so clicking "Join GrowX" feels instant
  useEffect(() => {
    if (currentPath !== '/' || hasOpenedRegistration) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(
        () => {
          void loadRegistrationPopup();
        },
        { timeout: 2500 },
      );
      return () => {
        if (typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleId);
        }
      };
    }
    const timer = window.setTimeout(() => {
      void loadRegistrationPopup();
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [currentPath, hasOpenedRegistration]);

  const checkPendingPaymentStatus = useCallback(
    async (ctx: PendingPaymentContext): Promise<boolean> => {
      if (resumeRedirectedRef.current) return true;
      setIsCheckingPending(true);
      try {
        const statusUrl = buildStatusPollUrl(ctx, true);
        const res = await fetch(statusUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return false;
        const body = (await res.json()) as {
          ok?: boolean;
          membership_active?: boolean;
          redirect_url?: string | null;
        };
        if (
          body.ok &&
          body.membership_active &&
          isVerifiedThankYouRedirectUrl(body.redirect_url)
        ) {
          resumeRedirectedRef.current = true;
          clearPendingPayment();
          setPendingPayment(null);
          window.location.assign(body.redirect_url);
          return true;
        }
      } catch {
        // Ignore transient network errors while polling
      } finally {
        setIsCheckingPending(false);
      }
      return false;
    },
    [],
  );

  // Global Pending Payment Auto-Resume Watcher:
  // Catches mobile UPI app-switches (PhonePe / GPay / Paytm) where Chrome reloads or
  // closes the popup modal before Razorpay's webhook settles, and auto-redirects to /thank-you.
  useEffect(() => {
    if (currentPath !== '/') return;

    const refreshFromStorage = () => {
      const fresh = loadPendingPayment();
      setPendingPayment(fresh);
      return fresh;
    };

    const initial = refreshFromStorage();
    let cancelled = false;
    let pollCount = 0;
    const MAX_POLLS = 30;

    if (initial && !registrationOpen) {
      void checkPendingPaymentStatus(initial);
    }

    const handleResumeEvent = () => {
      if (cancelled || resumeRedirectedRef.current) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const active = refreshFromStorage();
      if (active) {
        void checkPendingPaymentStatus(active);
      }
    };

    document.addEventListener('visibilitychange', handleResumeEvent);
    window.addEventListener('focus', handleResumeEvent);
    window.addEventListener('pageshow', handleResumeEvent);

    const timer = window.setInterval(() => {
      if (cancelled || resumeRedirectedRef.current || registrationOpen) return;
      const active = loadPendingPayment();
      if (!active) {
        setPendingPayment(null);
        return;
      }
      pollCount += 1;
      if (pollCount > MAX_POLLS) {
        window.clearInterval(timer);
        return;
      }
      void checkPendingPaymentStatus(active);
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleResumeEvent);
      window.removeEventListener('focus', handleResumeEvent);
      window.removeEventListener('pageshow', handleResumeEvent);
    };
  }, [currentPath, registrationOpen, checkPendingPaymentStatus]);

  const handleJoinClick = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      triggerElementRef.current = document.activeElement;
    }
    pushPermittedAdEvent('growx_join_now_click', {
      page_path: currentPath,
      cta_source: 'join_growx_button',
    });
    setHasOpenedRegistration(true);
    setRegistrationOpen(true);
  }, [currentPath]);

  const handleCloseRegistration = useCallback(() => {
    setRegistrationOpen(false);
    // Sync pending payment banner immediately if user closed popup while UPI payment is settling
    const fresh = loadPendingPayment();
    setPendingPayment(fresh);
    if (fresh) {
      void checkPendingPaymentStatus(fresh);
    }
    const trigger = triggerElementRef.current;
    if (trigger && trigger.isConnected) {
      window.setTimeout(() => {
        trigger.focus();
      }, 20);
    }
  }, [checkPendingPaymentStatus]);

  const handleDismissPendingBanner = useCallback(() => {
    clearPendingPayment();
    setPendingPayment(null);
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
          <Suspense fallback={<PageLoadingFallback />}>
            <PrivacyPolicyPage onNavigate={onNavigate} />
          </Suspense>
        ) : currentPath === '/terms-and-conditions' ? (
          <Suspense fallback={<PageLoadingFallback />}>
            <TermsAndConditionsPage onNavigate={onNavigate} />
          </Suspense>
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

      {/* Reusable Registration Popup connected to every Join GrowX membership CTA (lazy-loaded) */}
      {hasOpenedRegistration && (
        <Suspense fallback={null}>
          <RegistrationPopup
            open={registrationOpen}
            draft={registrationDraft}
            onDraftChange={setRegistrationDraft}
            onResetDraft={() => setRegistrationDraft(INITIAL_REGISTRATION_DRAFT)}
            onClose={handleCloseRegistration}
            onPrivacyPolicyClick={handlePrivacyPolicyClick}
          />
        </Suspense>
      )}

      {videoOpen && (
        <Suspense fallback={null}>
          <HowItWorksVideoModal
            open={videoOpen}
            onClose={() => setVideoOpen(false)}
          />
        </Suspense>
      )}

      {/* Non-intrusive Auto-Resume Banner when returning from mobile UPI app after checkout */}
      {currentPath === '/' && pendingPayment && !registrationOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-lg rounded-2xl bg-[#2D1B69] text-white border border-[#A78BFA]/50 shadow-[0_18px_40px_-10px_rgba(45,27,105,0.55)] px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2
              className={`w-4 h-4 text-[#DDD6FE] shrink-0 ${isCheckingPending ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold leading-snug">
                Confirming your recent Razorpay payment…
              </p>
              <p className="text-[11px] sm:text-xs text-[#EDE9FE]/85 truncate">
                Paid via UPI? Redirecting to your Thank You page automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void checkPendingPaymentStatus(pendingPayment)}
              disabled={isCheckingPending}
              className="inline-flex items-center gap-1 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] px-3 py-1.5 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isCheckingPending ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Check Now</span>
            </button>
            <button
              type="button"
              onClick={handleDismissPendingBanner}
              aria-label="Dismiss payment confirmation check"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
