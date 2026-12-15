import React from 'react';
import { SITE_CONFIG } from '../config/websiteSettings';

interface IconProps {
  className?: string;
}

/**
 * Purple WhatsApp-style outline icon matching the GrowX palette (#6D28D9 / #8B5CF6).
 * Explicitly avoids the default green WhatsApp colour per brand guidelines.
 */
export const WhatsAppOutlineIcon: React.FC<IconProps> = ({
  className = 'w-6 h-6',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    {/* Crisp circular speech bubble with symmetrical bottom-left tail */}
    <path
      d="M3 21l1.37-4.23A9 9 0 1 1 7.23 19.63L3 21z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Crisp, unmistakably recognisable WhatsApp telephone receiver centered inside */}
    <path
      d="M9.08 7.18c-.35 0-.7.1-.98.38-.52.5-.92 1.24-.92 2.15 0 1.48.95 3.1 2.48 4.62 1.52 1.53 3.14 2.48 4.62 2.48.91 0 1.65-.4 2.15-.92.28-.28.38-.63.38-.98 0-.25-.14-.46-.37-.58l-2.06-1.01c-.27-.13-.59-.08-.8.14l-.65.66c-.18.18-.46.22-.69.1-.95-.5-1.97-1.52-2.47-2.47-.12-.23-.08-.51.1-.69l.66-.65c.22-.21.27-.53.14-.8l-1.01-2.06c-.12-.23-.33-.37-.58-.37z"
      fill="currentColor"
    />
  </svg>
);

/**
 * Purple crown outline emblem matching the Membership Benefits panel in the reference.
 */
export const MembershipCrownIcon: React.FC<IconProps> = ({
  className = 'w-11 h-11',
}) => (
  <svg
    viewBox="0 0 48 38"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.3"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M8 30h32l3-17-9 7-10-13-10 13-9-7 3 17z" />
    <line x1="9" y1="35" x2="39" y2="35" />
    <circle cx="24" cy="4.5" r="2" fill="currentColor" stroke="none" />
    <circle cx="5" cy="10.5" r="2" fill="currentColor" stroke="none" />
    <circle cx="43" cy="10.5" r="2" fill="currentColor" stroke="none" />
  </svg>
);

/**
 * Purple circular speech-bubble checkmark icon shown beside "Right Decision!" in the popup header.
 */
export const CheckSpeechBubbleIcon: React.FC<IconProps> = ({
  className = 'w-10 h-10',
}) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M5.5 30.5l2.2-6.4A13.2 13.2 0 1 1 12.2 28.6l-6.7 1.9z"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M12.5 18.2l3.8 3.8 7.5-7.8"
      stroke="currentColor"
      strokeWidth="2.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Decorative three purple burst rays shown to the right of the "Fill Form" gradient pill.
 */
export const AccentRaysIcon: React.FC<IconProps> = ({
  className = 'w-6 h-7',
}) => (
  <svg
    viewBox="0 0 28 34"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M4 11.5L13.5 3.5"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <path
      d="M6.5 18.5L22.5 16.5"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <path
      d="M5 25L15.5 30"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);

interface GrowXLogoProps {
  surface?: 'light' | 'on-dark';
  className?: string;
}

/**
 * Renders the exact supplied transparent GrowX logo file without modification.
 * On dark backgrounds, places the unmodified logo inside a crisp white surface
 * so its dark wordmark and "by Wavorz Services" endorsement remain clearly readable.
 */
export const GrowXLogo: React.FC<GrowXLogoProps> = ({
  surface = 'light',
  className = '',
}) => {
  if (surface === 'on-dark') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-white px-3.5 py-2 ${className}`}
      >
        <img
          src={SITE_CONFIG.assets.logo}
          alt="GrowX by Wavorz Services"
          width={600}
          height={200}
          loading="lazy"
          decoding="async"
          className="h-8 sm:h-9 w-auto object-contain select-none"
          referrerPolicy="no-referrer"
        />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center ${className}`}>
      <img
        src={SITE_CONFIG.assets.logo}
        alt="GrowX by Wavorz Services"
        width={600}
        height={200}
        fetchPriority="high"
        decoding="async"
        className="h-9 sm:h-10 md:h-11 w-auto object-contain select-none"
        referrerPolicy="no-referrer"
      />
    </span>
  );
};
