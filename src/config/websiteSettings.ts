import { resolveSafeUrl } from '../utils/safeLinkHelper';

export type LegalPageKey = 'privacy' | 'terms';

/**
 * Central configuration for GrowX by Wavorz Services.
 * Update the VITE_* environment variables (or replace the fallback strings below)
 * when your checkout link and 1-minute explainer video are live.
 */
export const SITE_CONFIG = {
  brandName: 'GrowX',
  endorsement: 'by Wavorz Services',
  priceLabel: '₹99',
  billingInterval: 'month',
  assets: {
    // Optimized transparent WebP GrowX logo (600x200, 22 KB — 96.5% smaller than raw PNG)
    logo: '/assets/web/growx-logo.webp',
    // Three-student hero group with upward purple arrow (1100x562 transparent WebP, 100 KB)
    heroStudents: '/assets/web/growx-hero-students.webp',
    // Three student testimonial portraits sprite (900x300, exact 3:1 transparent WebP, 59 KB)
    testimonialPortraits: '/assets/web/growx-testimonials.webp',
    // Excited student girl holding chocolate bar (760x599 transparent WebP, 95 KB)
    membershipGirl: '/assets/web/growx-membership-girl.webp',
    // Chocolate pieces splash graphic (640x427 transparent WebP, 43 KB)
    chocolatePieces: '/assets/web/growx-chocolate-splash.webp',
    // Celebrating solo male student with raised fist (760x507 transparent WebP, 61 KB)
    finalCtaStudent: '/assets/web/growx-cta-student.webp',
    // Smiling male student giving thumbs-up in purple hoodie for registration popup (540x360 transparent WebP, 33 KB)
    popupStudent: '/assets/web/growx-popup-student.webp',
  },
  // Central configurable membership checkout URL (used by ALL "Join GrowX" CTAs)
  checkoutUrl: resolveSafeUrl(import.meta.env.VITE_CHECKOUT_URL),
  // Configurable "Watch How It Works (1 Min)" video URL
  howItWorksVideoUrl: resolveSafeUrl(import.meta.env.VITE_HOW_IT_WORKS_VIDEO_URL),
  // Internal custom-coded Family & Student Profile Form route (opens from /thank-you CTA)
  profileFormPath: '/family-profile',
  // Configurable Google Apps Script Web App URL for Family & Student Profile Form (Sheet 1)
  googleSheetsWebAppUrl: resolveSafeUrl(
    import.meta.env.VITE_GOOGLE_SHEETS_WEBAPP_URL,
  ),
  // Configurable Google Apps Script Web App URL for Signup Popup Form Leads (Sheet 2)
  popupGoogleSheetsWebAppUrl: resolveSafeUrl(
    import.meta.env.VITE_POPUP_GOOGLE_SHEETS_WEBAPP_URL,
  ),
  // Active internal legal routes (only Privacy Policy and Terms and Conditions)
  legalUrls: {
    privacy: '/privacy-policy',
    terms: '/terms-and-conditions',
  } as Record<LegalPageKey, string>,
} as const;
