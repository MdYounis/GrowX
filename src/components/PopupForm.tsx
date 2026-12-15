import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  GraduationCap,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/websiteSettings';
import {
  COUNTRY_CODE_OPTIONS,
  STUDENTS_IN_FAMILY_OPTIONS,
  extractUtmParams,
  getMaxPhoneDigitsForCountry,
  sanitizePhoneNumberInput,
  validateRegistrationInput,
  type RegistrationFormDraft,
  type RegistrationValidationErrors,
  type UserType,
} from '../utils/popupFormValidation';
import { isSafeHttpUrl } from '../utils/safeLinkHelper';
import { pushPermittedAdEvent } from '../utils/adTracking';
import {
  buildStatusPollUrl,
  clearPendingPayment,
  isVerifiedThankYouRedirectUrl,
  retryPaymentCheck,
  savePendingPayment,
} from '../utils/pendingPaymentStorage';
import {
  AccentRaysIcon,
  CheckSpeechBubbleIcon,
  WhatsAppOutlineIcon,
} from './BrandIcons';

interface RazorpayCheckoutConfig {
  key_id: string;
  subscription_id: string | null;
  order_id: string | null;
  amount: number;
  currency: 'INR';
}

interface RazorpayHandlerResponse {
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature?: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, cb: () => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface SubmittedRegistrationSummary {
  registration_id: string;
  member_id?: string | null;
  payment_status: 'pending_payment' | 'active' | 'payment_failed';
  membership_active: boolean;
  already_member?: boolean;
  profile_completed?: boolean;
  redirect_url?: string | null;
  status_message?: string;
  checkout_url: string | null;
  razorpay_configured: boolean;
  razorpay_checkout: RazorpayCheckoutConfig | null;
  recurring_disclosure: string;
  full_name: string;
  email: string;
  contact: string;
}

interface RegistrationPopupProps {
  open: boolean;
  draft: RegistrationFormDraft;
  onDraftChange: (next: RegistrationFormDraft) => void;
  onResetDraft: () => void;
  onClose: () => void;
  onPrivacyPolicyClick: () => void;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `gx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const RegistrationPopup: React.FC<RegistrationPopupProps> = ({
  open,
  draft,
  onDraftChange,
  onResetDraft,
  onClose,
  onPrivacyPolicyClick,
}) => {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const submittingRef = useRef(false);

  const [errors, setErrors] = useState<RegistrationValidationErrors>({});
  const [submitError, setSubmitError] = useState<string>('');
  const [paymentMessage, setPaymentMessage] = useState<string>('');
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isReverifyingFromForm, setIsReverifyingFromForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] =
    useState<SubmittedRegistrationSummary | null>(null);
  const [studentImgFailed, setStudentImgFailed] = useState(false);
  const redirectedRef = useRef(false);

  const checkRegistrationPaymentStatus = async (
    summary: SubmittedRegistrationSummary,
    syncWithRazorpay: boolean,
  ): Promise<boolean> => {
    if (redirectedRef.current) return true;
    try {
      const statusUrl = buildStatusPollUrl(
        {
          registration_id: summary.registration_id,
          subscription_id: summary.razorpay_checkout?.subscription_id ?? null,
          full_name: summary.full_name,
          email: summary.email,
          contact: summary.contact,
        },
        syncWithRazorpay,
      );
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
        redirectedRef.current = true;
        clearPendingPayment();
        window.location.assign(body.redirect_url);
        return true;
      }
    } catch {
      // Ignore transient poll errors
    }
    return false;
  };

  // Automatically poll backend & Razorpay status while user completes UPI / Checkout payment
  // and immediately re-check the instant a mobile user switches back from PhonePe / GPay / Paytm.
  useEffect(() => {
    if (
      !open ||
      !submittedRecord ||
      submittedRecord.already_member ||
      submittedRecord.membership_active ||
      !submittedRecord.razorpay_configured
    ) {
      return;
    }
    redirectedRef.current = false;

    let cancelled = false;
    let pollCount = 0;
    const MAX_POLLS = 72; // ~3 minutes at 2.5s intervals

    const runImmediateSync = () => {
      if (cancelled || redirectedRef.current) return;
      void checkRegistrationPaymentStatus(submittedRecord, true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runImmediateSync();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', runImmediateSync);
    window.addEventListener('pageshow', runImmediateSync);

    const timer = window.setInterval(async () => {
      if (cancelled || redirectedRef.current) {
        window.clearInterval(timer);
        return;
      }
      pollCount += 1;
      if (pollCount > MAX_POLLS) {
        window.clearInterval(timer);
        return;
      }
      // Sync with Razorpay on poll #1 and every 2nd poll so delayed webhooks never block redirect
      const synced = await checkRegistrationPaymentStatus(
        submittedRecord,
        pollCount === 1 || pollCount % 2 === 0,
      );
      if (synced) {
        window.clearInterval(timer);
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', runImmediateSync);
      window.removeEventListener('pageshow', runImmediateSync);
    };
  }, [open, submittedRecord]);

  // Lock background scroll & restore exact scroll position on close
  useEffect(() => {
    if (!open) return;

    const previousScrollY = window.scrollY;
    const previousOverflow = document.body.style.overflow;
    const previousPosition = document.body.style.position;
    const previousTop = document.body.style.top;
    const previousWidth = document.body.style.width;

    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${previousScrollY}px`;
    document.body.style.width = '100%';

    // Move focus into the dialog cleanly on open (without stealing focus if user already clicked an input)
    const focusTimer = window.setTimeout(() => {
      if (dialogRef.current?.contains(document.activeElement)) return;
      if (submittedRecord) {
        closeBtnRef.current?.focus();
      } else {
        nameInputRef.current?.focus();
      }
    }, 30);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.body.style.position = previousPosition;
      document.body.style.top = previousTop;
      document.body.style.width = previousWidth;
      window.scrollTo(0, previousScrollY);
    };
  }, [open, submittedRecord]);

  // Escape key & focus trap inside modal
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const maxPhoneDigits = getMaxPhoneDigitsForCountry(draft.country_code);

  const updateField = <K extends keyof RegistrationFormDraft>(
    field: K,
    value: RegistrationFormDraft[K],
  ) => {
    // Rotate idempotency key when user edits form details for a fresh attempt
    idempotencyKeyRef.current = createIdempotencyKey();
    if (field === 'country_code') {
      const nextCode = String(value);
      onDraftChange({
        ...draft,
        country_code: nextCode,
        whatsapp_number: sanitizePhoneNumberInput(draft.whatsapp_number, nextCode),
      });
    } else {
      onDraftChange({ ...draft, [field]: value });
    }

    if (field in errors) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field as keyof RegistrationValidationErrors];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || isSubmitting) return;

    const validation = validateRegistrationInput({
      full_name: draft.full_name,
      email: draft.email,
      country_code: draft.country_code,
      whatsapp_number: draft.whatsapp_number,
      students_in_family: draft.students_in_family,
      user_type: draft.user_type,
      marketing_consent: draft.marketing_consent,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      setSubmitError('Please fill in all required fields correctly.');
      return;
    }

    setErrors({});
    setSubmitError('');
    setIsSubmitting(true);
    submittingRef.current = true;

    try {
      const nowIso = new Date().toISOString();
      const utmParams = extractUtmParams(window.location.search);

      const response = await fetch('/api/registrations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: draft.full_name.trim(),
          email: draft.email.trim(),
          country_code: draft.country_code,
          whatsapp_number: draft.whatsapp_number.trim(),
          students_in_family: draft.students_in_family,
          user_type: draft.user_type,
          marketing_consent: draft.marketing_consent,
          marketing_consent_timestamp: draft.marketing_consent ? nowIso : null,
          submission_timestamp: nowIso,
          landing_page_source: window.location.pathname || '/',
          utm_params: utmParams,
          idempotency_key: idempotencyKeyRef.current,
        }),
      });

      const body = (await response.json()) as {
        ok?: boolean;
        already_member?: boolean;
        profile_completed?: boolean;
        message?: string;
        errors?: RegistrationValidationErrors;
        record?: {
          registration_id: string;
          member_id?: string | null;
          payment_status: 'pending_payment' | 'active' | 'payment_failed';
          membership_active: boolean;
          already_member?: boolean;
          profile_completed?: boolean;
          redirect_url?: string | null;
          checkout_url: string | null;
          razorpay_configured: boolean;
          razorpay_checkout: RazorpayCheckoutConfig | null;
          recurring_disclosure: string;
        };
      };

      if (!response.ok || !body.ok || !body.record) {
        if (body.errors) {
          setErrors(body.errors);
        }
        setSubmitError(
          body.message ||
            'Could not save your registration right now. Please try again.',
        );
        return;
      }

      const isAlreadyActiveMember = Boolean(
        body.already_member ||
          body.record.already_member ||
          (body.record.membership_active && body.record.payment_status === 'active'),
      );

      // Check server-returned checkout URL first, then configured VITE_CHECKOUT_URL
      const candidateCheckoutUrl =
        body.record.checkout_url || SITE_CONFIG.checkoutUrl || '';
      const safeCheckoutUrl = isSafeHttpUrl(candidateCheckoutUrl)
        ? candidateCheckoutUrl
        : null;
      const safeRedirectUrl =
        typeof body.record.redirect_url === 'string' &&
        body.record.redirect_url.startsWith('/thank-you?token=')
          ? body.record.redirect_url
          : null;

      const summary: SubmittedRegistrationSummary = {
        registration_id: body.record.registration_id,
        member_id: body.record.member_id ?? null,
        payment_status: body.record.payment_status,
        membership_active: body.record.membership_active,
        already_member: isAlreadyActiveMember,
        profile_completed: Boolean(
          body.profile_completed ?? body.record.profile_completed,
        ),
        redirect_url: safeRedirectUrl,
        status_message: body.message,
        checkout_url: isAlreadyActiveMember ? null : safeCheckoutUrl,
        razorpay_configured: isAlreadyActiveMember
          ? false
          : Boolean(safeCheckoutUrl || body.record.razorpay_checkout),
        razorpay_checkout: isAlreadyActiveMember
          ? null
          : (body.record.razorpay_checkout ?? null),
        recurring_disclosure: body.record.recurring_disclosure,
        full_name: draft.full_name.trim(),
        email: draft.email.trim(),
        contact: `${draft.country_code}${draft.whatsapp_number.replace(/\D/g, '')}`,
      };

      setPaymentMessage('');
      setSubmittedRecord(summary);

      if (isAlreadyActiveMember) {
        // Never double-charge an existing active GrowX member
        clearPendingPayment();
        idempotencyKeyRef.current = createIdempotencyKey();
        return;
      }

      // Persist pending checkout before launching Razorpay so mobile UPI app switches
      // or tab reloads automatically resume verification and redirect to /thank-you
      if (summary.razorpay_checkout || safeCheckoutUrl) {
        savePendingPayment({
          registration_id: summary.registration_id,
          subscription_id: summary.razorpay_checkout?.subscription_id ?? null,
          order_id: summary.razorpay_checkout?.order_id ?? null,
          full_name: summary.full_name,
          email: summary.email,
          contact: summary.contact,
        });
      }

      pushPermittedAdEvent('growx_signup_submitted', {
        user_type: draft.user_type,
        students_bucket: draft.students_in_family,
        currency: 'INR',
        value: 99,
        plan_code: 'GROWX_MONTHLY_99',
      });

      onResetDraft();
      idempotencyKeyRef.current = createIdempotencyKey();

      // Prefer Razorpay Standard Checkout modal when server created an order/subscription
      if (summary.razorpay_checkout) {
        pushPermittedAdEvent('growx_checkout_initiated', {
          currency: 'INR',
          value: 99,
          plan_code: 'GROWX_MONTHLY_99',
        });
        await launchRazorpayCheckout(summary);
      } else if (safeCheckoutUrl) {
        pushPermittedAdEvent('growx_checkout_initiated', {
          currency: 'INR',
          value: 99,
          plan_code: 'GROWX_MONTHLY_99',
        });
        window.setTimeout(() => {
          window.location.assign(safeCheckoutUrl);
        }, 900);
      }
    } catch {
      setSubmitError(
        'Network error while submitting your registration. Please check your connection and try again.',
      );
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  };

  const handleReverifyFromForm = async () => {
    if (isSubmitting || isReverifyingFromForm) return;

    const cleanEmail = draft.email.trim().toLowerCase();
    const cleanDigits = draft.whatsapp_number.replace(/\D/g, '');
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
    const nextErrors: RegistrationValidationErrors = {};
    if (!emailValid) {
      nextErrors.email = 'Apna registered email address enter karein.';
    }
    if (cleanDigits.length < 10) {
      nextErrors.whatsapp_number = 'Apna 10-digit registered WhatsApp number enter karein.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(
        'Payment verify karne ke liye apna registered Email aur 10-digit WhatsApp number enter karein.',
      );
      return;
    }

    setErrors({});
    setSubmitError('');
    setIsReverifyingFromForm(true);

    try {
      const res = await fetch('/api/payments/reverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          whatsapp_number: cleanDigits,
          country_code: draft.country_code,
          full_name: draft.full_name.trim() || undefined,
        }),
      });

      const body = (await res.json()) as {
        ok?: boolean;
        already_member?: boolean;
        membership_active?: boolean;
        profile_completed?: boolean;
        registration_id?: string;
        member_id?: string | null;
        full_name?: string;
        redirect_url?: string | null;
        message?: string;
      };

      const safeRedirectUrl =
        typeof body.redirect_url === 'string' &&
        body.redirect_url.startsWith('/thank-you?token=')
          ? body.redirect_url
          : null;

      if (res.ok && body.ok && body.membership_active && safeRedirectUrl) {
        setSubmittedRecord({
          registration_id: body.registration_id || 'GROWX-MEMBER',
          member_id: body.member_id ?? null,
          payment_status: 'active',
          membership_active: true,
          already_member: true,
          profile_completed: Boolean(body.profile_completed),
          redirect_url: safeRedirectUrl,
          status_message: body.message,
          checkout_url: null,
          razorpay_configured: false,
          razorpay_checkout: null,
          recurring_disclosure: '',
          full_name: body.full_name || draft.full_name.trim() || 'GrowX Member',
          email: cleanEmail,
          contact: `${draft.country_code}${cleanDigits}`,
        });
        return;
      }

      setSubmitError(
        body.message ||
          'Aapki verified payment abhi confirm nahi hui hai. Aage badhne ke liye kripya payment complete karein.',
      );
    } catch {
      setSubmitError(
        'Verification check karte waqt network error aaya. Kripya dobara try karein.',
      );
    } finally {
      setIsReverifyingFromForm(false);
    }
  };

  const handleReverifyFromCheckout = async (summary: SubmittedRegistrationSummary) => {
    setIsCheckingStatus(true);
    setPaymentMessage('');
    try {
      const res = await fetch('/api/payments/reverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registration_id: summary.registration_id,
          subscription_id: summary.razorpay_checkout?.subscription_id || undefined,
          email: summary.email,
          whatsapp_number: summary.contact,
          full_name: summary.full_name,
        }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        membership_active?: boolean;
        profile_completed?: boolean;
        registration_id?: string;
        member_id?: string | null;
        full_name?: string;
        redirect_url?: string | null;
        message?: string;
      };
      const safeRedirectUrl =
        typeof body.redirect_url === 'string' &&
        body.redirect_url.startsWith('/thank-you?token=')
          ? body.redirect_url
          : null;

      if (res.ok && body.ok && body.membership_active && safeRedirectUrl) {
        clearPendingPayment();
        if (body.profile_completed) {
          setSubmittedRecord({
            ...summary,
            registration_id: body.registration_id || summary.registration_id,
            member_id: body.member_id ?? null,
            payment_status: 'active',
            membership_active: true,
            already_member: true,
            profile_completed: true,
            redirect_url: safeRedirectUrl,
            status_message: body.message,
            razorpay_configured: false,
            razorpay_checkout: null,
          });
          return;
        }
        redirectedRef.current = true;
        window.location.assign(safeRedirectUrl);
        return;
      }

      setPaymentMessage(
        body.message ||
          'Payment abhi confirm nahi hui hai. Agar UPI/Bank se paise kat chuke hain toh 1 minute baad dobara "Already Paid? Verify & Continue" click karein.',
      );
    } catch {
      const fallbackConfirmed = await checkRegistrationPaymentStatus(summary, true);
      if (!fallbackConfirmed) {
        setPaymentMessage(
          'Network error aaya. Kripya dobara "Already Paid? Verify & Continue" click karein.',
        );
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const launchRazorpayCheckout = async (summary: SubmittedRegistrationSummary) => {
    const cfg = summary.razorpay_checkout;
    if (!cfg) return;

    savePendingPayment({
      registration_id: summary.registration_id,
      subscription_id: cfg.subscription_id ?? null,
      order_id: cfg.order_id ?? null,
      full_name: summary.full_name,
      email: summary.email,
      contact: summary.contact,
    });

    setPaymentMessage('');
    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || !window.Razorpay) {
      setPaymentMessage(
        'Unable to load Razorpay Checkout right now. Please check your connection and try again.',
      );
      return;
    }

    const options: Record<string, unknown> = {
      key: cfg.key_id,
      name: 'GrowX by Wavorz Services',
      description: 'GrowX Membership — ₹99/month',
      prefill: {
        name: summary.full_name,
        email: summary.email,
        contact: summary.contact,
      },
      notes: {
        registration_id: summary.registration_id,
      },
      theme: {
        color: '#6D28D9',
      },
      modal: {
        ondismiss: async () => {
          if (redirectedRef.current) return;
          setIsVerifyingPayment(true);
          setPaymentMessage('Confirming your payment with Razorpay…');
          // UPI Autopay webhooks & status transitions often take 2–6s after returning from PhonePe/GPay
          const confirmed = await retryPaymentCheck(
            () => checkRegistrationPaymentStatus(summary, true),
            [600, 1800, 2500, 3000],
            { shouldAbort: () => redirectedRef.current },
          );
          setIsVerifyingPayment(false);
          if (!confirmed && !redirectedRef.current) {
            setPaymentMessage(
              'Payment window closed before completion. If you already paid via UPI, click "Already Paid? Verify & Continue" below, or retry payment.',
            );
          }
        },
      },
      handler: async (rzResponse: RazorpayHandlerResponse) => {
        setIsVerifyingPayment(true);
        setPaymentMessage('Payment received — confirming with Razorpay…');
        try {
          const paymentId = rzResponse.razorpay_payment_id?.trim() || '';
          const subscriptionId = (
            rzResponse.razorpay_subscription_id ||
            cfg.subscription_id ||
            ''
          ).trim();
          const orderId = (
            rzResponse.razorpay_order_id ||
            cfg.order_id ||
            ''
          ).trim();
          const signature = rzResponse.razorpay_signature?.trim() || '';

          const verifyRes = await fetch('/api/payments/verify-razorpay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              registration_id: summary.registration_id,
              razorpay_payment_id: paymentId,
              razorpay_subscription_id: subscriptionId || undefined,
              razorpay_order_id: orderId || undefined,
              razorpay_signature: signature,
              full_name: summary.full_name,
              email: summary.email,
              whatsapp_number: summary.contact,
            }),
          });
          const verifyBody = (await verifyRes.json()) as {
            ok?: boolean;
            message?: string;
            redirect_url?: string;
          };

          if (
            verifyRes.ok &&
            verifyBody.ok &&
            isVerifiedThankYouRedirectUrl(verifyBody.redirect_url)
          ) {
            redirectedRef.current = true;
            clearPendingPayment();
            window.location.assign(verifyBody.redirect_url);
            return;
          }

          // Progressive reconciliation against Razorpay API / Supabase webhook status (bridges 2–6s UPI settlement delay)
          const reconciled = await retryPaymentCheck(
            () => checkRegistrationPaymentStatus(summary, true),
            [1000, 2000, 2500, 3000, 3500],
            { shouldAbort: () => redirectedRef.current },
          );
          if (reconciled || redirectedRef.current) return;

          setPaymentMessage(
            verifyBody.message ||
              'Payment confirmation is taking a few seconds. Click "Already Paid? Verify & Continue" below.',
          );
        } catch {
          const reconciled = await retryPaymentCheck(
            () => checkRegistrationPaymentStatus(summary, true),
            [1000, 2000, 2500, 3000],
            { shouldAbort: () => redirectedRef.current },
          );
          if (reconciled || redirectedRef.current) return;
          setPaymentMessage(
            'Network error while verifying payment. Please click "Already Paid? Verify & Continue" below.',
          );
        } finally {
          setIsVerifyingPayment(false);
        }
      },
    };

    if (cfg.subscription_id) {
      options.subscription_id = cfg.subscription_id;
    } else if (cfg.order_id) {
      options.order_id = cfg.order_id;
      options.amount = cfg.amount;
      options.currency = cfg.currency;
    }

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', () => {
      setPaymentMessage(
        'Payment failed on Razorpay. Your GrowX membership is not active yet — please retry payment.',
      );
    });
    rzp.open();
  };

  const handleClose = () => {
    if (submittedRecord) {
      setSubmittedRecord(null);
      setPaymentMessage('');
    }
    onClose();
  };

  const privacyUrl = SITE_CONFIG.legalUrls.privacy;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F0E3B]/65 backdrop-blur-md p-2 sm:p-3 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={handleClose}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        className="relative w-[95%] sm:w-full max-w-[640px] max-h-[94dvh] flex flex-col rounded-[26px] bg-[#FAF6FF] border border-white/80 shadow-[0_28px_80px_-14px_rgba(32,12,68,0.58)] overflow-hidden my-auto"
      >
        {/* Top-right Circular Close Button */}
        <button
          ref={closeBtnRef}
          type="button"
          onClick={handleClose}
          aria-label="Close registration form"
          className="absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 z-30 inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-white/95 text-[#30145C] shadow-[0_6px_18px_-4px_rgba(48,20,92,0.28)] border border-[#EDE9FE] hover:bg-white hover:text-[#6D28D9] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9]"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={2.3} aria-hidden="true" />
        </button>

        {/* Scrollable Popup Content */}
        <div className="overflow-y-auto overscroll-contain flex-1">
          {/* POPUP HEADER — Exact Visual Match to Reference */}
          <div className="relative overflow-hidden bg-gradient-to-br from-[#F4EBFF] via-[#E9DAFE] to-[#DEC7FD] pt-10 sm:pt-3 px-3 sm:px-5 pb-0">
            {/* Soft decorative lavender glow shapes */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -left-10 h-44 w-44 rounded-full bg-white/45 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-10 right-6 h-40 w-40 rounded-full bg-[#C4B5FD]/40 blur-2xl"
            />

            <div className="relative z-10 grid grid-cols-12 items-end gap-1 sm:gap-2">
              {/* Upper-Left: Uploaded Transparent Student Image (Uncropped, Thumbs-Up Intact) */}
              <div className="col-span-5 flex items-end justify-start">
                {!studentImgFailed ? (
                  <img
                    src={SITE_CONFIG.assets.popupStudent}
                    alt="Smiling Indian student in purple hoodie giving a thumbs up"
                    width={540}
                    height={360}
                    fetchPriority="high"
                    decoding="async"
                    className="w-full max-w-[165px] sm:max-w-[285px] -ml-1 sm:-ml-2 h-auto object-contain object-bottom select-none drop-shadow-[0_10px_20px_rgba(48,20,92,0.14)]"
                    referrerPolicy="no-referrer"
                    onError={() => setStudentImgFailed(true)}
                  />
                ) : (
                  <div className="h-28 sm:h-40 w-full flex items-center justify-center text-[#6D28D9]">
                    <GraduationCap className="w-12 h-12" aria-hidden="true" />
                  </div>
                )}
              </div>

              {/* Upper-Right: Checkmark Icon + Right Decision! + Fill Form Pill + Rays + Subtitle */}
              <div className="col-span-7 flex flex-col items-center text-center pb-4 sm:pb-5 pr-2 sm:pr-8 pt-1 sm:pt-4">
                <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                  <CheckSpeechBubbleIcon className="w-6 h-6 sm:w-9 sm:h-9 text-[#6D28D9] shrink-0" />
                  <h2
                    id={titleId}
                    className="text-[1.08rem] sm:text-[1.85rem] font-extrabold leading-none tracking-tight text-[#30145C] whitespace-nowrap"
                  >
                    Right Decision!
                  </h2>
                </div>

                {/* Purple Gradient "Fill Form" Pill + Decorative Purple Rays */}
                <div className="mt-1.5 sm:mt-2 flex items-center justify-center gap-1.5 sm:gap-2">
                  <span className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#8B5CF6] px-5 sm:px-7 py-0.5 sm:py-1 text-[0.98rem] sm:text-[1.45rem] font-extrabold leading-tight text-white shadow-[0_10px_22px_-6px_rgba(109,40,217,0.52)]">
                    Fill Form
                  </span>
                  <AccentRaysIcon className="w-4 h-5 sm:w-5 sm:h-6 text-[#6D28D9] shrink-0" />
                </div>

                <p
                  id={descId}
                  className="mt-1.5 sm:mt-2 text-[11px] sm:text-[13.5px] font-medium leading-snug text-[#2B2040] max-w-[290px]"
                >
                  Join GrowX and get personalised updates, learning programmes and
                  exciting rewards.
                </p>
              </div>
            </div>
          </div>

          {/* FORM BODY / POST-SUBMIT CARD */}
          <div className="relative z-10 -mt-2 rounded-t-[24px] bg-white px-4 sm:px-8 pt-4 sm:pt-5 pb-5 sm:pb-6 shadow-[0_-10px_28px_-14px_rgba(109,40,217,0.16)]">
            {submittedRecord && submittedRecord.already_member ? (
              /* VERIFIED EXISTING GROWX MEMBER STATE — Never double-charges! */
              <div className="py-2 space-y-5" role="status" aria-live="polite">
                <div className="flex flex-col items-center text-center">
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#EDE9FE] text-[#6D28D9] mb-3">
                    <CheckCircle2 className="w-8 h-8" strokeWidth={2.2} aria-hidden="true" />
                  </span>
                  <h3 className="text-xl sm:text-2xl font-extrabold text-[#30145C]">
                    You are already a GrowX Member!
                  </h3>
                  <p className="mt-1.5 text-sm text-[#2B2040]/85 max-w-md">
                    Welcome back, <strong className="text-[#30145C]">{submittedRecord.full_name}</strong>.
                    {submittedRecord.member_id ? (
                      <>
                        {' '}Member ID:{' '}
                        <span className="inline-block rounded-md bg-[#EDE9FE] px-2 py-0.5 font-mono text-xs font-bold text-[#6D28D9]">
                          {submittedRecord.member_id}
                        </span>
                      </>
                    ) : (
                      <>
                        {' '}Reference:{' '}
                        <span className="inline-block rounded-md bg-[#EDE9FE] px-2 py-0.5 font-mono text-xs font-bold text-[#6D28D9]">
                          {submittedRecord.registration_id}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F8F5FF] border border-[#DDD6FE] p-4 space-y-2 text-xs sm:text-[13.5px] leading-relaxed text-[#2B2040]">
                  <div className="flex items-center gap-2 font-bold text-[#30145C]">
                    <ShieldCheck className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                    <span>
                      {submittedRecord.profile_completed
                        ? 'Status: Active GrowX Member • Detailed Profile Completed'
                        : 'Status: Verified Paid Member • No Need to Pay Again'}
                    </span>
                  </div>
                  <p className="text-[#2B2040]/85">
                    {submittedRecord.status_message ||
                      (submittedRecord.profile_completed
                        ? 'Aapki payment aur Detailed Family Profile dono already verified & saved hain. Dobara pay karne ki zaroorat nahi hai.'
                        : 'Aapki payment Razorpay par verified hai — dobara pay karne ki zaroorat nahi hai. Neeche click karke aage continue karein aur apna Detailed Family Profile complete karein.')}
                  </p>
                </div>

                {submittedRecord.redirect_url && (
                  <a
                    href={submittedRecord.redirect_url}
                    className="growx-gradient-btn growx-wave-btn w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(109,40,217,0.52)]"
                  >
                    <span>Complete Profile</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </a>
                )}

                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-full border border-[#DDD6FE] bg-white px-6 py-2.5 text-sm font-semibold text-[#30145C] hover:border-[#6D28D9] hover:text-[#6D28D9] transition-colors cursor-pointer"
                  >
                    Return to GrowX
                  </button>
                </div>
              </div>
            ) : submittedRecord ? (
              /* POST-SUBMISSION STATE — Never claims membership is active before verified payment */
              <div className="py-2 space-y-5" role="status" aria-live="polite">
                <div className="flex flex-col items-center text-center">
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#EDE9FE] text-[#6D28D9] mb-3">
                    <CheckCircle2 className="w-8 h-8" strokeWidth={2} aria-hidden="true" />
                  </span>
                  <h3 className="text-xl sm:text-2xl font-extrabold text-[#30145C]">
                    {submittedRecord.razorpay_configured
                      ? 'Registration Saved — Opening Checkout'
                      : 'Registration Details Saved'}
                  </h3>
                  <p className="mt-1.5 text-sm text-[#2B2040]/85 max-w-md">
                    Thank you, <strong className="text-[#30145C]">{submittedRecord.full_name}</strong>.
                    Your registration reference is{' '}
                    <span className="inline-block rounded-md bg-[#EDE9FE] px-2 py-0.5 font-mono text-xs font-bold text-[#6D28D9]">
                      {submittedRecord.registration_id}
                    </span>
                    .
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F8F5FF] border border-[#DDD6FE] p-4 space-y-2.5 text-xs sm:text-[13.5px] leading-relaxed text-[#2B2040]">
                  <div className="flex items-center gap-2 font-bold text-[#30145C]">
                    <ShieldCheck className="w-4 h-4 text-[#6D28D9] shrink-0" aria-hidden="true" />
                    <span>Status: Pending Payment Verification</span>
                  </div>
                  <div className="flex items-start gap-2 text-[#2B2040]/85">
                    <RefreshCw className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{submittedRecord.recurring_disclosure}</p>
                  </div>
                </div>

                {paymentMessage && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] px-3.5 py-2.5 flex items-start gap-2.5 text-xs sm:text-sm text-[#9F1239]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{paymentMessage}</span>
                  </div>
                )}

                {submittedRecord.razorpay_checkout ? (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={isVerifyingPayment || isCheckingStatus}
                      onClick={() => launchRazorpayCheckout(submittedRecord)}
                      className="growx-gradient-btn growx-wave-btn w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-bold text-white cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      {isVerifyingPayment ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                          <span>Verifying Payment…</span>
                        </>
                      ) : (
                        <>
                          <span>
                            Pay ₹
                            {Math.max(
                              1,
                              Math.round((submittedRecord.razorpay_checkout.amount || 9900) / 100),
                            )}{' '}
                            via Razorpay Checkout
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isVerifyingPayment || isCheckingStatus}
                      onClick={() => handleReverifyFromCheckout(submittedRecord)}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full border border-[#C4B5FD] bg-[#F8F5FF] px-5 py-2.5 text-sm font-bold text-[#6D28D9] hover:bg-[#EFE6FF] hover:border-[#6D28D9] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isCheckingStatus ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                          <span>Verifying Payment with Razorpay…</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Already Paid? Verify &amp; Continue</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : submittedRecord.checkout_url ? (
                  <div className="space-y-2.5">
                    <a
                      href={submittedRecord.checkout_url}
                      className="growx-gradient-btn growx-wave-btn w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-bold text-white"
                    >
                      <span>Proceed to Razorpay Checkout</span>
                      <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      disabled={isCheckingStatus}
                      onClick={() => handleReverifyFromCheckout(submittedRecord)}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full border border-[#C4B5FD] bg-[#F8F5FF] px-5 py-2.5 text-sm font-bold text-[#6D28D9] hover:bg-[#EFE6FF] hover:border-[#6D28D9] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isCheckingStatus ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                          <span>Verifying Payment with Razorpay…</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Already Paid? Verify &amp; Continue</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#EDE9FE]/65 border border-[#8B5CF6]/25 p-4 text-xs sm:text-[13px] leading-relaxed text-[#30145C]">
                    Razorpay checkout is not connected yet. Your details have been
                    recorded with status <strong>Pending Payment</strong> — membership
                    is activated only after verified Razorpay payment confirmation.
                  </div>
                )}

                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-full border border-[#DDD6FE] bg-white px-6 py-2.5 text-sm font-semibold text-[#30145C] hover:border-[#6D28D9] hover:text-[#6D28D9] transition-colors cursor-pointer"
                  >
                    Return to GrowX
                  </button>
                </div>
              </div>
            ) : (
              /* EXACT FIVE-FIELD REGISTRATION FORM */
              <form onSubmit={handleSubmit} noValidate className="space-y-3">
                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] px-3.5 py-2 flex items-start gap-2.5 text-xs sm:text-sm text-[#9F1239]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* FIELD 1 — NAME */}
                <div>
                  <label
                    htmlFor="growx-reg-name"
                    className="block text-[13.5px] sm:text-[14.5px] font-bold text-[#30145C] mb-1"
                  >
                    1. Name <span className="text-[#9F1239]" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#F3EEFF] border px-3 sm:px-3.5 min-h-[42px] sm:min-h-[44px] transition-all ${
                      errors.full_name
                        ? 'border-[#BE123C] ring-2 ring-[#BE123C]/15'
                        : 'border-[#B794F4]/75 focus-within:border-[#6D28D9] focus-within:ring-2 focus-within:ring-[#8B5CF6]/25'
                    }`}
                  >
                    <User
                      className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#6D28D9] shrink-0"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <input
                      ref={nameInputRef}
                      id="growx-reg-name"
                      name="full_name"
                      type="text"
                      autoComplete="name"
                      maxLength={100}
                      required
                      value={draft.full_name}
                      onChange={(e) => updateField('full_name', e.target.value)}
                      placeholder="Enter your full name"
                      aria-invalid={Boolean(errors.full_name)}
                      aria-describedby={errors.full_name ? 'growx-err-name' : undefined}
                      className="w-full bg-transparent py-2 text-[14px] sm:text-[15px] text-[#30145C] placeholder:text-[#2B2040]/55 focus:outline-none"
                    />
                  </div>
                  {errors.full_name && (
                    <p id="growx-err-name" className="mt-1 text-xs font-medium text-[#9F1239]">
                      {errors.full_name}
                    </p>
                  )}
                </div>

                {/* FIELD 2 — EMAIL */}
                <div>
                  <label
                    htmlFor="growx-reg-email"
                    className="block text-[13.5px] sm:text-[14.5px] font-bold text-[#30145C] mb-1"
                  >
                    2. Email <span className="text-[#9F1239]" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#F3EEFF] border px-3 sm:px-3.5 min-h-[42px] sm:min-h-[44px] transition-all ${
                      errors.email
                        ? 'border-[#BE123C] ring-2 ring-[#BE123C]/15'
                        : 'border-[#B794F4]/75 focus-within:border-[#6D28D9] focus-within:ring-2 focus-within:ring-[#8B5CF6]/25'
                    }`}
                  >
                    <Mail
                      className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#6D28D9] shrink-0"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <input
                      id="growx-reg-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={160}
                      required
                      value={draft.email}
                      onChange={(e) =>
                        updateField('email', e.target.value.replace(/\s+/g, ''))
                      }
                      placeholder="Enter your email address"
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? 'growx-err-email' : undefined}
                      className="w-full bg-transparent py-2 text-[14px] sm:text-[15px] text-[#30145C] placeholder:text-[#2B2040]/55 focus:outline-none"
                    />
                  </div>
                  {errors.email && (
                    <p id="growx-err-email" className="mt-1 text-xs font-medium text-[#9F1239]">
                      {errors.email}
                    </p>
                  )}
                </div>

                {/* FIELD 3 — WHATSAPP NO. */}
                <div>
                  <label
                    htmlFor="growx-reg-whatsapp"
                    className="block text-[13.5px] sm:text-[14.5px] font-bold text-[#30145C] mb-1"
                  >
                    3. WhatsApp No.{' '}
                    <span className="text-[#9F1239]" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`flex items-center gap-1.5 sm:gap-2 rounded-xl bg-[#F3EEFF] border px-2.5 sm:px-3.5 min-h-[42px] sm:min-h-[44px] transition-all ${
                      errors.whatsapp_number || errors.country_code
                        ? 'border-[#BE123C] ring-2 ring-[#BE123C]/15'
                        : 'border-[#B794F4]/75 focus-within:border-[#6D28D9] focus-within:ring-2 focus-within:ring-[#8B5CF6]/25'
                    }`}
                  >
                    <WhatsAppOutlineIcon className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#6D28D9] shrink-0" />
                    <select
                      aria-label="Country code"
                      name="country_code"
                      value={draft.country_code}
                      onChange={(e) => updateField('country_code', e.target.value)}
                      className="bg-transparent py-1.5 pr-0.5 text-[13px] sm:text-[14px] font-semibold text-[#30145C] focus:outline-none cursor-pointer shrink-0 border-r border-[#C4B5FD]"
                    >
                      {COUNTRY_CODE_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.code}
                        </option>
                      ))}
                    </select>
                    <input
                      id="growx-reg-whatsapp"
                      name="whatsapp_number"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={maxPhoneDigits}
                      required
                      value={draft.whatsapp_number}
                      onChange={(e) =>
                        updateField(
                          'whatsapp_number',
                          sanitizePhoneNumberInput(e.target.value, draft.country_code),
                        )
                      }
                      placeholder={`Enter ${maxPhoneDigits}-digit WhatsApp number`}
                      aria-invalid={Boolean(errors.whatsapp_number)}
                      aria-describedby={
                        errors.whatsapp_number ? 'growx-err-whatsapp' : undefined
                      }
                      className="w-full min-w-0 bg-transparent py-2 pl-0.5 sm:pl-1 text-[13.5px] sm:text-[15px] text-[#30145C] placeholder:text-[#2B2040]/55 focus:outline-none"
                    />
                  </div>
                  {(errors.whatsapp_number || errors.country_code) && (
                    <p
                      id="growx-err-whatsapp"
                      className="mt-1 text-xs font-medium text-[#9F1239]"
                    >
                      {errors.whatsapp_number || errors.country_code}
                    </p>
                  )}
                </div>

                {/* FIELD 4 — NO. OF STUDENTS IN FAMILY */}
                <div>
                  <label
                    htmlFor="growx-reg-students"
                    className="block text-[13.5px] sm:text-[14.5px] font-bold text-[#30145C] mb-1"
                  >
                    4. No. of Students in Family{' '}
                    <span className="text-[#9F1239]" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`relative flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#F3EEFF] border px-3 sm:px-3.5 min-h-[42px] sm:min-h-[44px] transition-all ${
                      errors.students_in_family
                        ? 'border-[#BE123C] ring-2 ring-[#BE123C]/15'
                        : 'border-[#B794F4]/75 focus-within:border-[#6D28D9] focus-within:ring-2 focus-within:ring-[#8B5CF6]/25'
                    }`}
                  >
                    <Users
                      className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#6D28D9] shrink-0"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <select
                      id="growx-reg-students"
                      name="students_in_family"
                      required
                      value={draft.students_in_family}
                      onChange={(e) =>
                        updateField('students_in_family', e.target.value)
                      }
                      aria-invalid={Boolean(errors.students_in_family)}
                      aria-describedby={
                        errors.students_in_family ? 'growx-err-students' : undefined
                      }
                      className={`w-full appearance-none bg-transparent py-2 pr-7 text-[14px] sm:text-[15px] focus:outline-none cursor-pointer ${
                        draft.students_in_family
                          ? 'text-[#30145C]'
                          : 'text-[#2B2040]/55'
                      }`}
                    >
                      <option value="" disabled>
                        Select number of students
                      </option>
                      {STUDENTS_IN_FAMILY_OPTIONS.map((option) => (
                        <option
                          key={option}
                          value={option}
                          className="text-[#30145C]"
                        >
                          {option}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3.5 w-5 h-5 text-[#6D28D9]"
                      strokeWidth={2.1}
                      aria-hidden="true"
                    />
                  </div>
                  {errors.students_in_family && (
                    <p
                      id="growx-err-students"
                      className="mt-1 text-xs font-medium text-[#9F1239]"
                    >
                      {errors.students_in_family}
                    </p>
                  )}
                </div>

                {/* FIELD 5 — WHO YOU ARE? (Neither preselected) */}
                <fieldset>
                  <legend className="block text-[13.5px] sm:text-[14.5px] font-bold text-[#30145C] mb-1.5">
                    5. Who You Are?{' '}
                    <span className="text-[#9F1239]" aria-hidden="true">*</span>
                  </legend>
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3"
                    role="radiogroup"
                    aria-label="Who You Are?"
                    aria-invalid={Boolean(errors.user_type)}
                    aria-describedby={
                      errors.user_type ? 'growx-err-usertype' : undefined
                    }
                  >
                    {(
                      [
                        {
                          value: 'student' as UserType,
                          label: 'Student',
                          icon: GraduationCap,
                        },
                        {
                          value: 'parent' as UserType,
                          label: 'Parent',
                          icon: Users,
                        },
                      ] as const
                    ).map(({ value, label, icon: Icon }) => {
                      const selected = draft.user_type === value;
                      return (
                        <label
                          key={value}
                          className={`relative flex items-center gap-3 rounded-2xl border px-4 py-2.5 sm:py-3 min-h-[50px] sm:min-h-[54px] cursor-pointer transition-all select-none ${
                            selected
                              ? 'border-[#6D28D9] bg-[#EFE6FF] shadow-[0_8px_20px_-10px_rgba(109,40,217,0.4)] ring-1 ring-[#6D28D9]'
                              : errors.user_type
                                ? 'border-[#BE123C]/70 bg-[#FAF7FF] hover:border-[#8B5CF6]'
                                : 'border-[#D8C7FC] bg-[#FAF7FF] hover:border-[#8B5CF6] hover:bg-[#F5EEFF]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="user_type"
                            value={value}
                            checked={selected}
                            onChange={() => updateField('user_type', value)}
                            className="sr-only peer"
                          />
                          {/* Custom Purple Radio Indicator */}
                          <span
                            aria-hidden="true"
                            className={`inline-flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#6D28D9] peer-focus-visible:ring-offset-2 ${
                              selected
                                ? 'border-[#6D28D9] bg-white'
                                : 'border-[#7C3AED]/60 bg-white'
                            }`}
                          >
                            {selected && (
                              <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full bg-[#6D28D9]" />
                            )}
                          </span>

                          <Icon
                            className="w-6 h-6 sm:w-7 sm:h-7 text-[#6D28D9] shrink-0"
                            strokeWidth={1.85}
                            aria-hidden="true"
                          />
                          <span className="text-[15px] sm:text-base font-bold text-[#30145C]">
                            {label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {errors.user_type && (
                    <p
                      id="growx-err-usertype"
                      className="mt-1 text-xs font-medium text-[#9F1239]"
                    >
                      {errors.user_type}
                    </p>
                  )}
                </fieldset>

                {/* Optional Unticked Marketing Consent + Privacy Policy & Recurring Notice */}
                <div className="pt-0.5 space-y-1.5">
                  <label className="flex items-start gap-2 cursor-pointer text-[11.5px] leading-snug text-[#2B2040]/85">
                    <input
                      type="checkbox"
                      name="marketing_consent"
                      checked={draft.marketing_consent}
                      onChange={(e) =>
                        updateField('marketing_consent', e.target.checked)
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-[#B794F4] text-[#6D28D9] accent-[#6D28D9] focus:ring-[#6D28D9] cursor-pointer shrink-0"
                    />
                    <span>
                      I agree to receive opportunity updates and promotional
                      messages from GrowX via WhatsApp, Email and SMS{' '}
                      <span className="text-[#6D28D9] font-medium">(Optional)</span>.
                    </span>
                  </label>

                  <p className="text-[11px] leading-snug text-[#2B2040]/70">
                    ₹99/month recurring membership — auto-renewal begins only after
                    you authorise the Razorpay mandate. Read our{' '}
                    <a
                      href={privacyUrl || '/privacy-policy'}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        onPrivacyPolicyClick();
                      }}
                      className="font-semibold text-[#6D28D9] underline underline-offset-2 hover:text-[#30145C]"
                    >
                      Privacy Policy
                    </a>
                    .
                  </p>
                </div>

                {/* FULL-WIDTH SUBMIT BUTTON + ALREADY PAID RE-VERIFY */}
                <div className="pt-1.5 space-y-3">
                  <button
                    type="submit"
                    disabled={isSubmitting || isReverifyingFromForm}
                    className="growx-gradient-btn growx-wave-btn w-full min-h-[48px] sm:min-h-[52px] inline-flex items-center justify-center gap-2.5 rounded-full px-7 py-3 text-base sm:text-[17px] font-bold text-white shadow-[0_14px_30px_-8px_rgba(109,40,217,0.52)] disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                        <span>Checking &amp; Submitting…</span>
                      </>
                    ) : (
                      <>
                        <span>Join GrowX Now</span>
                        <ArrowRight className="w-5 h-5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting || isReverifyingFromForm}
                    onClick={handleReverifyFromForm}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-full border border-[#C4B5FD] bg-[#F8F5FF] px-5 py-2 text-xs sm:text-sm font-bold text-[#6D28D9] hover:bg-[#EFE6FF] hover:border-[#6D28D9] transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
                  >
                    {isReverifyingFromForm ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                        <span>Verifying Payment with Razorpay…</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Already Paid? Verify &amp; Continue</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
