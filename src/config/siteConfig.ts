import { resolveSafeUrl } from '../utils/validation';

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
    // Original transparent GrowX logo (unmodified)
    logo: '/assets/aistudio/file_00000000fd9882118caf087a22cd8e5c_107513d7.png',
    // Three-student hero group with upward purple arrow (transparent PNG)
    heroStudents: '/assets/aistudio/file_0000000037ec8211abe1bad6fbbb2df4_c90825c3.png',
    // Three student testimonial portraits sprite (2172x724, exact 3:1 transparent PNG)
    testimonialPortraits:
      '/assets/aistudio/file_00000000d68c82118555de0a03a1d1e0_5283dda2.png',
    // Excited student girl holding chocolate bar (transparent PNG)
    membershipGirl: '/assets/aistudio/file_00000000da088211bf302f747733711b_131892ae.png',
    // Chocolate pieces splash graphic (transparent PNG)
    chocolatePieces:
      '/assets/aistudio/file_000000005ca8821194b6fc118108a793_a168815f.png',
    // Celebrating solo male student with raised fist (transparent PNG)
    finalCtaStudent:
      '/assets/aistudio/file_0000000061748211a1fac6a7478ee57f_ac1b4b04.png',
    // Smiling male student giving thumbs-up in purple hoodie for registration popup (transparent PNG)
    popupStudent:
      '/assets/aistudio/file_000000001098821183c5c3cd86bad72d_f948a7c8.png',
  },
  // Central configurable membership checkout URL (used by ALL "Join GrowX" CTAs)
  checkoutUrl: resolveSafeUrl(import.meta.env.VITE_CHECKOUT_URL),
  // Configurable "Watch How It Works (1 Min)" video URL
  howItWorksVideoUrl: resolveSafeUrl(import.meta.env.VITE_HOW_IT_WORKS_VIDEO_URL),
  // Configurable Google Form URL for post-payment profile completion on /thank-you
  googleFormUrl: resolveSafeUrl(import.meta.env.VITE_GOOGLE_FORM_URL),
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

/**
 * Configurable Google Form link for the /thank-you "Complete Your Profile Now" CTA.
 * Set VITE_GOOGLE_FORM_URL or GOOGLE_FORM_URL in environment variables when ready.
 */
export const GOOGLE_FORM_URL: string = SITE_CONFIG.googleFormUrl;
