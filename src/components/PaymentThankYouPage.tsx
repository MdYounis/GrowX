import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Gift,
  GraduationCap,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/websiteSettings';
import { pushPermittedAdEvent } from '../utils/adTracking';
import {
  buildStatusPollUrl,
  clearPendingPayment,
  loadPendingPayment,
  retryPaymentCheck,
} from '../utils/pendingPaymentStorage';

interface ThankYouBenefitItem {
  id: 'alerts' | 'resources' | 'giveaways' | 'reminders';
  line1: string;
  line2: string;
}

const THANK_YOU_BENEFITS: readonly ThankYouBenefitItem[] = [
  {
    id: 'alerts',
    line1: 'Personalised',
    line2: 'Opportunity Alerts',
  },
  {
    id: 'resources',
    line1: 'Learning',
    line2: 'Resources',
  },
  {
    id: 'giveaways',
    line1: 'Exclusive',
    line2: 'Giveaways',
  },
  {
    id: 'reminders',
    line1: 'Timely',
    line2: 'Reminders',
  },
];

function renderBenefitIcon(id: ThankYouBenefitItem['id']) {
  const iconClass = 'w-6 h-6 sm:w-8 sm:h-8 text-[#7C3AED] shrink-0';
  switch (id) {
    case 'alerts':
      return <GraduationCap className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'resources':
      return <Layers className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'giveaways':
      return <Gift className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'reminders':
      return <Bell className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
  }
}

/**
 * Purple scalloped confirmation badge with white checkmark and symmetrical burst rays
 * matching the exact top emblem in the GrowX Thank You page reference.
 */
const VerifiedSealEmblem: React.FC = () => (
  <div className="inline-flex items-center justify-center gap-2 sm:gap-4" aria-hidden="true">
    {/* Left burst rays */}
    <svg viewBox="0 0 38 52" fill="none" className="w-5 h-7 sm:w-9 sm:h-12 text-[#8B5CF6]">
      <path d="M33 15L14 4" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M29 27L5 25" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M33 38L15 48" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
    </svg>

    {/* Scalloped purple badge with bold white checkmark */}
    <div className="relative flex items-center justify-center drop-shadow-[0_10px_20px_rgba(109,40,217,0.36)]">
      <svg viewBox="0 0 100 100" className="w-[54px] h-[54px] sm:w-[84px] sm:h-[84px]">
        <defs>
          <linearGradient id="growx-seal-grad" x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#9B5CF6" />
            <stop offset="50%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#5B21B6" />
          </linearGradient>
        </defs>
        <path
          fill="url(#growx-seal-grad)"
          d="M50 4c4.8 0 8.5 4.2 13.1 5.4 4.7 1.2 10.1-.8 13.7 2.4 3.6 3.2 3.2 8.9 5.5 13.1 2.4 4.2 7.6 6.7 8.9 11.4 1.2 4.7-2.2 9.4-2.2 14.2s3.4 9.5 2.2 14.2c-1.3 4.7-6.5 7.2-8.9 11.4-2.3 4.2-1.9 9.9-5.5 13.1-3.6 3.2-9 1.2-13.7 2.4C58.5 92.8 54.8 97 50 97s-8.5-4.2-13.1-5.4c-4.7-1.2-10.1.8-13.7-2.4-3.6-3.2-3.2-8.9-5.5-13.1-2.4-4.2-7.6-6.7-8.9-11.4C7.6 60 11 55.3 11 50.5S7.6 41 8.8 36.3c1.3-4.7 6.5-7.2 8.9-11.4 2.3-4.2 1.9-9.9 5.5-13.1 3.6-3.2 9-1.2 13.7-2.4C41.5 8.2 45.2 4 50 4z"
        />
        <path
          d="M32.5 51.5L44.5 63.5L68.5 38.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>

    {/* Right burst rays */}
    <svg viewBox="0 0 38 52" fill="none" className="w-5 h-7 sm:w-9 sm:h-12 text-[#8B5CF6]">
      <path d="M5 15L24 4" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M9 27L33 25" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M5 38L23 48" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
    </svg>
  </div>
);

type VerificationState =
  | { status: 'loading' }
  | {
      status: 'verified';
      profileFormUrl: string;
      registrationId?: string;
    }
  | {
      status: 'unverified';
      reason?: string;
    };

export const ThankYouPage: React.FC = () => {
  const [verification, setVerification] = useState<VerificationState>({
    status: 'loading',
  });
  const [studentImgFailed, setStudentImgFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [hasPendingLookup, setHasPendingLookup] = useState(false);

  useEffect(() => {
    document.title = 'Thank You — GrowX by Wavorz Services';

    const robotsMeta = document.createElement('meta');
    robotsMeta.name = 'robots';
    robotsMeta.content = 'noindex, nofollow';
    document.head.appendChild(robotsMeta);

    let cancelled = false;

    async function verifyPaymentWithBackend() {
      try {
        const params = new URLSearchParams(window.location.search);
        let token = params.get('token')?.trim() || '';
        const previewRequested = params.get('preview') === '1';

        // Support direct Razorpay checkout redirect callback verification when params are present
        const rzPaymentId = params.get('razorpay_payment_id')?.trim();
        const rzSubId = (
          params.get('razorpay_subscription_id') ||
          params.get('subscription_id') ||
          ''
        ).trim();
        const rzOrderId = params.get('razorpay_order_id')?.trim();
        const rzSig = params.get('razorpay_signature')?.trim();
        const regId = params.get('registration_id')?.trim();

        if (!token && rzPaymentId && (rzSubId || rzOrderId)) {
          const callbackRes = await fetch('/api/payments/verify-razorpay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              registration_id: regId || undefined,
              razorpay_payment_id: rzPaymentId,
              razorpay_subscription_id: rzSubId || undefined,
              razorpay_order_id: rzOrderId || undefined,
              razorpay_signature: rzSig || undefined,
            }),
          });

          if (callbackRes.ok) {
            const cbJson = (await callbackRes.json()) as {
              ok?: boolean;
              thank_you_token?: string;
            };
            if (cbJson.ok && cbJson.thank_you_token) {
              token = cbJson.thank_you_token;
              window.history.replaceState(
                {},
                '',
                `/thank-you?token=${encodeURIComponent(token)}`,
              );
            }
          }
        }

        // Reconcile via live Razorpay + Supabase status check (with progressive retries for UPI settlement delay)
        const storedPending = !token && !previewRequested ? loadPendingPayment() : null;
        const lookupRegId = regId || storedPending?.registration_id || '';
        const lookupSubId = rzSubId || storedPending?.subscription_id || '';
        const canLookup = Boolean(lookupRegId || lookupSubId);
        if (!cancelled) {
          setHasPendingLookup(canLookup);
        }

        if (!token && canLookup) {
          const statusUrl = buildStatusPollUrl(
            {
              registration_id: lookupRegId || lookupSubId,
              subscription_id: lookupSubId || null,
              full_name: storedPending?.full_name,
              email: storedPending?.email,
              contact: storedPending?.contact,
            },
            true,
          );

          const reconciledToken = await retryPaymentCheck<string>(
            async () => {
              const statusRes = await fetch(statusUrl, {
                method: 'GET',
                headers: { Accept: 'application/json' },
              });
              if (!statusRes.ok) return null;
              const stJson = (await statusRes.json()) as {
                ok?: boolean;
                membership_active?: boolean;
                thank_you_token?: string | null;
              };
              if (stJson.ok && stJson.membership_active && stJson.thank_you_token) {
                return stJson.thank_you_token;
              }
              return null;
            },
            [0, 1800, 2500, 3000, 3500],
            { shouldAbort: () => cancelled },
          );

          if (reconciledToken) {
            token = reconciledToken;
            window.history.replaceState(
              {},
              '',
              `/thank-you?token=${encodeURIComponent(token)}`,
            );
          }
        }

        if (!token && !previewRequested) {
          if (!cancelled) {
            setVerification({
              status: 'unverified',
              reason: canLookup ? 'pending_payment' : 'missing_token',
            });
          }
          return;
        }

        const verifyQuery = token
          ? `token=${encodeURIComponent(token)}`
          : 'preview=1';

        const res = await fetch(`/api/thank-you/verify?${verifyQuery}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });

        const body = (await res.json()) as {
          verified?: boolean;
          reason?: string;
          registration_id?: string;
          profile_form_url?: string;
        };

        if (!cancelled) {
          if (res.ok && body.verified === true) {
            clearPendingPayment();
            const candidatePath =
              typeof body.profile_form_url === 'string' &&
              body.profile_form_url.startsWith('/family-profile')
                ? body.profile_form_url
                : SITE_CONFIG.profileFormPath;
            setVerification({
              status: 'verified',
              registrationId: body.registration_id,
              profileFormUrl: candidatePath,
            });
            if (!previewRequested) {
              pushPermittedAdEvent('growx_membership_verified', {
                currency: 'INR',
                value: 99,
                plan_code: 'GROWX_MONTHLY_99',
                verified: true,
              });
            }
          } else {
            setVerification({
              status: 'unverified',
              reason: body.reason || 'unverified',
            });
          }
        }
      } catch {
        if (!cancelled) {
          setVerification({ status: 'unverified', reason: 'network_error' });
        }
      }
    }

    setVerification({ status: 'loading' });
    verifyPaymentWithBackend();

    return () => {
      cancelled = true;
      robotsMeta.remove();
    };
  }, [retryCount]);

  // Shared radiant soft lavender canvas with sweeping background waves
  const renderBackgroundDecor = () => (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full bg-[#E5D5FE]/70 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-24 h-[440px] w-[440px] rounded-full bg-[#DFCBFE]/65 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 -left-20 h-[360px] w-[360px] rounded-full bg-[#E8DAFE]/60 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-16 h-[380px] w-[380px] rounded-full bg-[#DEC7FD]/65 blur-3xl"
      />
      {/* Sweeping organic wave silhouettes matching the reference */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 left-0 w-full h-56 sm:h-72 opacity-55"
      >
        <path
          fill="#EDE1FE"
          d="M0,128C160,40,320,56,480,120C680,200,920,240,1160,160C1280,120,1370,70,1440,32L1440,0L0,0Z"
        />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 260"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 left-0 w-full h-44 sm:h-56 opacity-60"
      >
        <path
          fill="#EDE1FE"
          d="M0,96C180,210,420,245,720,220C1020,195,1240,120,1440,160L1440,260L0,260Z"
        />
      </svg>
    </>
  );

  if (verification.status === 'loading') {
    return (
      <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#F5EEFF] via-[#FBF8FF] to-[#F4ECFF] flex flex-col items-center justify-center px-4 py-12 text-center">
        {renderBackgroundDecor()}
        <div className="relative z-10 flex flex-col items-center">
          <img
            src={SITE_CONFIG.assets.logo}
            alt="GrowX by Wavorz Services"
            width={600}
            height={200}
            fetchPriority="high"
            decoding="async"
            className="h-11 sm:h-13 w-auto object-contain select-none mb-8"
            referrerPolicy="no-referrer"
          />
          <Loader2 className="w-9 h-9 text-[#6D28D9] animate-spin mb-3" aria-hidden="true" />
          <p className="text-base font-semibold text-[#30145C]">
            Verifying your Razorpay payment…
          </p>
        </div>
      </main>
    );
  }

  if (verification.status === 'unverified') {
    const isFailed = verification.reason === 'payment_failed';
    const isPending = verification.reason === 'pending_payment';

    return (
      <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#F5EEFF] via-[#FBF8FF] to-[#F4ECFF] flex flex-col items-center justify-center px-4 py-12 text-center">
        {renderBackgroundDecor()}
        <div className="relative z-10 w-full max-w-lg flex flex-col items-center">
          <img
            src={SITE_CONFIG.assets.logo}
            alt="GrowX by Wavorz Services"
            width={600}
            height={200}
            fetchPriority="high"
            decoding="async"
            className="h-11 sm:h-13 w-auto object-contain select-none mb-8"
            referrerPolicy="no-referrer"
          />

          <div className="w-full rounded-[28px] bg-white/95 border border-[#E5D7FE] shadow-[0_20px_50px_-16px_rgba(109,40,217,0.2)] p-7 sm:p-9 flex flex-col items-center">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#EDE9FE] text-[#6D28D9] mb-4">
              <ShieldAlert className="w-7 h-7" strokeWidth={2} aria-hidden="true" />
            </span>
            <h1 className="text-2xl sm:text-[1.75rem] font-extrabold text-[#30145C] tracking-tight">
              {isFailed
                ? 'Payment Could Not Be Verified'
                : isPending
                  ? 'Payment Confirmation Pending'
                  : 'Payment Verification Required'}
            </h1>
            <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-[#2B2040]/85 max-w-md">
              {isFailed
                ? 'Your Razorpay payment did not complete. Your GrowX membership is not active yet — please complete checkout from the GrowX page to activate access.'
                : isPending
                  ? 'We have not yet received verified payment confirmation from Razorpay. Once your ₹99/month payment is confirmed, your membership will be activated.'
                  : 'This confirmation page is only accessible after a verified Razorpay payment. To join GrowX, please complete registration and checkout from the main page.'}
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3 w-full">
              {hasPendingLookup && (
                <button
                  type="button"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="growx-gradient-btn growx-wave-btn inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 text-sm sm:text-base font-bold text-white shadow-[0_12px_28px_-8px_rgba(109,40,217,0.48)] cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Re-check Payment Status</span>
                </button>
              )}
              <a
                href="/"
                className={
                  hasPendingLookup
                    ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#DDD6FE] bg-[#FAF5FF] hover:bg-[#F3E8FF] px-7 py-3.5 text-sm sm:text-base font-bold text-[#30145C] transition-colors'
                    : 'growx-gradient-btn growx-wave-btn inline-flex items-center justify-center gap-2 rounded-full px-8 py-3.5 text-sm sm:text-base font-bold text-white shadow-[0_12px_28px_-8px_rgba(109,40,217,0.48)]'
                }
              >
                <span>Return to GrowX Home</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // VERIFIED PAYMENT SUCCESS — DIRECT LINK TO CUSTOM FAMILY & STUDENT PROFILE FORM
  const resolvedProfileFormUrl = verification.profileFormUrl || SITE_CONFIG.profileFormPath;

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#F5EEFF] via-[#FBF8FF] to-[#F4ECFF] px-3.5 sm:px-6 pt-4 sm:pt-8 pb-7 sm:pb-14 flex flex-col items-center justify-center">
      {renderBackgroundDecor()}

      <div className="relative z-10 w-full max-w-[860px] flex flex-col items-center text-center">
        {/* TOP: Centred Original Unmodified GrowX Logo (No navbar, no header links) */}
        <div className="mb-2.5 sm:mb-5">
          <img
            src={SITE_CONFIG.assets.logo}
            alt="GrowX by Wavorz Services"
            width={600}
            height={200}
            fetchPriority="high"
            decoding="async"
            className="h-9 sm:h-14 md:h-[64px] w-auto object-contain select-none mx-auto"
            referrerPolicy="no-referrer"
          />
        </div>

        {/* Scalloped Purple Checkmark Badge with Symmetrical Burst Rays */}
        <div className="mb-1.5 sm:mb-3.5">
          <VerifiedSealEmblem />
        </div>

        {/* Main Confirmation Headings */}
        <h1 className="text-[2.15rem] sm:text-[4rem] font-extrabold leading-[1.03] tracking-tight bg-gradient-to-b from-[#2A0E5C] to-[#4A179A] bg-clip-text text-transparent">
          Thank You!
        </h1>

        <div className="mt-2 sm:mt-3.5 inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#9A47F5] via-[#7526DF] to-[#5213B3] px-5 sm:px-11 py-1.5 sm:py-2.5 shadow-[0_10px_24px_-6px_rgba(96,32,184,0.48),inset_0_1px_1px_rgba(255,255,255,0.35)]">
          <span className="text-[13.5px] sm:text-[1.45rem] font-bold tracking-tight text-white whitespace-nowrap">
            Your Membership is Confirmed
          </span>
        </div>

        <h2 className="mt-2.5 sm:mt-4 text-[1.3rem] sm:text-[2.15rem] font-extrabold tracking-tight leading-tight text-[#190D35]">
          Welcome <span className="growx-text-gradient">to GrowX!</span>
        </h2>

        <p className="mt-1.5 sm:mt-2.5 max-w-[340px] sm:max-w-[620px] text-[12.5px] sm:text-[15.5px] font-medium leading-[1.45] sm:leading-relaxed text-[#2B2040]/90">
          Your payment of ₹99/month has been successfully verified. You&apos;re
          now set to receive personalised updates, learning opportunities and
          skill-building resources through GrowX.
        </p>

        {/* Student Group Image — Original Uploaded Asset over Soft Lavender Halo Arch */}
        <div className="relative mt-2.5 sm:mt-5 w-full max-w-[310px] sm:max-w-[600px] flex items-end justify-center">
          {/* Decorative soft semicircular lavender halo behind students */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[90%] max-w-[520px] h-[78%] rounded-t-full bg-gradient-to-b from-[#DEC8FE]/75 via-[#E9DCFE]/60 to-transparent"
          />

          {!studentImgFailed ? (
            <img
              src={SITE_CONFIG.assets.heroStudents}
              alt="Three smiling Indian college students carrying notebooks and a laptop with the purple GrowX upward growth arrow"
              width={1100}
              height={562}
              fetchPriority="high"
              decoding="async"
              className="relative z-10 w-full max-w-[270px] sm:max-w-[530px] h-auto object-contain object-bottom select-none drop-shadow-[0_12px_22px_rgba(109,40,217,0.12)]"
              referrerPolicy="no-referrer"
              onError={() => setStudentImgFailed(true)}
            />
          ) : (
            <div className="relative z-10 w-full max-w-[270px] sm:max-w-[440px] aspect-[16/9] rounded-3xl bg-[#EDE9FE]/70 flex flex-col items-center justify-center p-4">
              <Users className="w-10 h-10 text-[#6D28D9] mb-1.5" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#30145C]">Welcome to the GrowX Community</p>
            </div>
          )}
        </div>

        {/* Benefits Card — Compact & Concise Exactly Like Reference Screenshot */}
        <section
          aria-labelledby="thankyou-benefits-heading"
          className="relative z-20 -mt-1.5 sm:-mt-3 w-full rounded-[20px] sm:rounded-[28px] bg-white/95 backdrop-blur-xs border border-[#E2D2FE] shadow-[0_16px_40px_-14px_rgba(109,40,217,0.22)] px-3 sm:px-7 py-3.5 sm:py-6"
        >
          {/* Flanked Heading */}
          <div className="flex items-center justify-center gap-2 sm:gap-4 mb-3 sm:mb-5">
            <span
              aria-hidden="true"
              className="block h-[1.5px] sm:h-[2px] w-5 sm:w-auto sm:flex-1 sm:max-w-[110px] rounded-full bg-gradient-to-r from-[#C4B5FD]/40 to-[#8B5CF6]/90"
            />
            <h3
              id="thankyou-benefits-heading"
              className="text-[14.5px] sm:text-[1.45rem] font-extrabold tracking-tight text-[#190D35] whitespace-nowrap"
            >
              What You&apos;ll Get Next on{' '}
              <span className="growx-text-gradient">GrowX</span>
            </h3>
            <span
              aria-hidden="true"
              className="block h-[1.5px] sm:h-[2px] w-5 sm:w-auto sm:flex-1 sm:max-w-[110px] rounded-full bg-gradient-to-l from-[#C4B5FD]/40 to-[#8B5CF6]/90"
            />
          </div>

          {/* 4 Short Items: Compact 2x2 on Mobile, 4-Column Row with Dividers on Desktop */}
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 sm:gap-y-0">
            {THANK_YOU_BENEFITS.map((item, idx) => (
              <li
                key={item.id}
                className={`flex flex-col items-center justify-center text-center px-2 sm:px-3 py-1 ${
                  idx % 2 === 0 ? 'border-r border-[#E8DAFE]' : ''
                } ${
                  idx < 2
                    ? 'border-b border-[#E8DAFE] pb-3 sm:border-b-0 sm:pb-1'
                    : 'pt-1'
                } ${
                  idx < 3
                    ? 'sm:border-r sm:border-[#DCC7FD]'
                    : 'sm:border-r-0'
                }`}
              >
                <div className="mb-1.5 sm:mb-2 flex items-center justify-center">
                  {renderBenefitIcon(item.id)}
                </div>
                <p className="text-[12.5px] sm:text-[15.5px] font-bold leading-tight text-[#190D35]">
                  {item.line1}{' '}
                  <br />
                  {item.line2}
                </p>
              </li>
            ))}
          </ul>
        </section>

        {/* Primary CTA Button — Direct Link to Custom GrowX Family & Student Profile Form */}
        <div className="mt-4 sm:mt-7 w-full flex flex-col items-center">
          <a
            href={resolvedProfileFormUrl}
            className="growx-wave-btn inline-flex items-center justify-center gap-2 sm:gap-3 rounded-full bg-gradient-to-b from-[#9B48F6] via-[#7525E0] to-[#5112B2] hover:brightness-105 active:scale-[0.99] transition-all px-6 sm:px-11 py-2.5 sm:py-3.5 min-h-[46px] sm:min-h-[58px] sm:min-w-[420px] text-[15px] sm:text-[1.3rem] font-bold text-white whitespace-nowrap shadow-[0_12px_26px_-6px_rgba(96,32,184,0.52),inset_0_1px_1px_rgba(255,255,255,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
          >
            <span>Complete Your Profile Now</span>
            <ArrowRight className="w-4 h-4 sm:w-5.5 sm:h-5.5 shrink-0" strokeWidth={2.6} aria-hidden="true" />
          </a>

          <p className="mt-2.5 sm:mt-4 max-w-[330px] sm:max-w-[520px] text-[12px] sm:text-[15px] font-medium leading-snug sm:leading-relaxed text-[#2B2040]/90">
            Help us personalise your experience by sharing a few more details
            about your education, interests and goals.
          </p>
        </div>
      </div>
    </main>
  );
};
