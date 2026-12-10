import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  GraduationCap,
  Link2,
  Mail,
  MessageCircleMore,
  PlayCircle,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/websiteSettings';
import { TOP_TRUST_STRIP, type TrustStripItem } from '../data/homepageTextAndFaqs';
import { WhatsAppOutlineIcon } from './BrandIcons';

interface HeroSectionProps {
  onJoinClick: () => void;
  onWatchVideoClick: () => void;
}

function renderTrustIcon(id: TrustStripItem['id']) {
  const iconClass = 'w-6 h-6 text-[#6D28D9] shrink-0';
  switch (id) {
    case 'links':
      return <Link2 className={iconClass} strokeWidth={1.9} aria-hidden="true" />;
    case 'eligibility':
      return <ShieldCheck className={iconClass} strokeWidth={1.9} aria-hidden="true" />;
    case 'profile':
      return <Target className={iconClass} strokeWidth={1.9} aria-hidden="true" />;
    case 'deadlines':
      return <CalendarCheck className={iconClass} strokeWidth={1.9} aria-hidden="true" />;
  }
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onJoinClick,
  onWatchVideoClick,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <section
      id="top"
      className="relative overflow-hidden bg-gradient-to-b from-[#FFFFFF] via-[#F8F5FF] to-[#F1EAFF] pt-7 sm:pt-10 lg:pt-12 pb-10 sm:pb-14"
    >
      {/* Subtle decorative lavender radial curves echoing the reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-[-8%] h-[480px] w-[480px] rounded-full bg-[#EDE9FE]/70 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-12 -left-24 h-[360px] w-[360px] rounded-full bg-[#EDE9FE]/55 blur-3xl"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* SECTION 02: Centered Hero Composition with Student Image Above Subheading */}
        <div className="flex flex-col items-center text-center relative z-10">
          {/* Small purple pill */}
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EDE9FE] px-3.5 py-1.5 text-xs sm:text-[13px] font-semibold text-[#6D28D9] mb-4">
            <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Student Opportunity &amp; Skill Growth Platform</span>
          </div>

          {/* Main Headline */}
          <h1 className="max-w-4xl text-[1.9rem] sm:text-[2.5rem] lg:text-[2.85rem] font-extrabold leading-[1.15] tracking-tight text-[#30145C] text-balance">
            Scholarships, Internships, Skill Courses &amp; Growth
            Opportunities&nbsp;—
            <span className="block mt-2.5">
              <span className="inline-block rounded-2xl bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-4 sm:px-5 py-1 text-white shadow-[0_10px_24px_-8px_rgba(109,40,217,0.45)]">
                All in One Platform.
              </span>
            </span>
          </h1>

          {/* Supplied Transparent Three-Student Group Image — Positioned Above Subheading */}
          <div className="mt-4 sm:mt-5 w-full flex items-end justify-center">
            {!heroImgFailed ? (
              <img
                src={SITE_CONFIG.assets.heroStudents}
                alt="Three smiling Indian college students carrying notebooks and a laptop with the purple GrowX upward growth arrow"
                width={1755}
                height={896}
                fetchPriority="high"
                decoding="async"
                className="w-full max-w-[310px] sm:max-w-[460px] lg:max-w-[520px] h-auto object-contain select-none drop-shadow-[0_14px_26px_rgba(109,40,217,0.14)]"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
              />
            ) : (
              <div className="w-full max-w-[460px] aspect-[16/9] rounded-3xl flex flex-col items-center justify-center bg-[#EDE9FE]/70 p-8 text-center">
                <Users className="w-12 h-12 text-[#6D28D9] mb-3" aria-hidden="true" />
                <p className="font-semibold text-[#30145C]">
                  GrowX Student Community
                </p>
              </div>
            )}
          </div>

          {/* Supporting Text (Subheading) */}
          <p className="mt-4 sm:mt-5 max-w-2xl text-[15px] sm:text-base lg:text-[17px] leading-relaxed text-[#2B2040]/90">
            Personalised updates based on your interests, education level,
            location and goals — delivered individually through WhatsApp, Email
            and SMS.
          </p>

          {/* Three Communication Channels (Purple Outline Icons — NOT green WhatsApp) */}
          <div
            className="mt-4 sm:mt-5 w-full max-w-md grid grid-cols-3 divide-x divide-[#DDD6FE] py-2"
            aria-label="Communication channels"
          >
            <div className="flex flex-col items-center text-center px-2">
              <WhatsAppOutlineIcon className="w-7 h-7 text-[#6D28D9] mb-1.5" />
              <span className="text-xs sm:text-[13px] font-semibold leading-snug text-[#30145C]">
                WhatsApp
                <br />
                Updates
              </span>
            </div>
            <div className="flex flex-col items-center text-center px-2">
              <Mail
                className="w-7 h-7 text-[#6D28D9] mb-1.5"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span className="text-xs sm:text-[13px] font-semibold leading-snug text-[#30145C]">
                Email
                <br />
                Guidance
              </span>
            </div>
            <div className="flex flex-col items-center text-center px-2">
              <MessageCircleMore
                className="w-7 h-7 text-[#6D28D9] mb-1.5"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span className="text-xs sm:text-[13px] font-semibold leading-snug text-[#30145C]">
                SMS
                <br />
                Alerts
              </span>
            </div>
          </div>

          {/* Limited-Time Offer Card Directly Below Channels */}
          <div className="mt-3 sm:mt-4 w-full flex flex-col items-center">
            <div className="relative w-full max-w-[780px] pt-3.5">
              {/* Top-left overlapping purple badge */}
              <div className="absolute top-0 left-4 sm:left-6 z-20">
                <span className="inline-flex items-center rounded-full bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#8B5CF6] px-4 sm:px-5 py-1 sm:py-1.5 text-[11px] sm:text-[13px] font-extrabold uppercase tracking-[0.08em] text-white shadow-[0_8px_18px_-6px_rgba(109,40,217,0.52)]">
                  LIMITED-TIME OFFER
                </span>
              </div>

              {/* Soft lavender pricing card */}
              <div
                aria-label="Limited-time membership offer: ₹99 per month, 83% off regular price of ₹599"
                className="rounded-[22px] sm:rounded-[26px] bg-gradient-to-r from-[#FAF7FF] via-[#F3ECFF] to-[#FAF7FF] border border-[#DDD6FE] shadow-[0_14px_34px_-12px_rgba(109,40,217,0.2)] px-4 sm:px-8 pt-6 pb-4 sm:pt-7 sm:pb-5"
              >
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-x-3 gap-y-2.5 sm:gap-x-6">
                  {/* Original Price with Clear Strikethrough */}
                  <span className="text-[1.3rem] sm:text-[1.75rem] font-extrabold text-[#5B4D70] tabular-nums line-through decoration-[#4A3B63] decoration-[2.5px]">
                    <span className="sr-only">Regular price </span>
                    ₹599
                  </span>

                  {/* Most Prominent Offer Price */}
                  <span className="inline-flex items-baseline font-extrabold tracking-tight tabular-nums leading-none">
                    <span className="text-[2rem] sm:text-[2.75rem] bg-gradient-to-r from-[#5B21B6] via-[#6D28D9] to-[#7C3AED] bg-clip-text text-transparent">
                      ₹99
                    </span>
                    <span className="text-[1.25rem] sm:text-[1.75rem] text-[#4C1D95]">
                      /month
                    </span>
                  </span>

                  {/* Subtle Vertical Divider */}
                  <span
                    aria-hidden="true"
                    className="hidden sm:block h-9 w-[1.5px] bg-[#C4B5FD]/85 shrink-0"
                  />

                  {/* Separate Purple 83% OFF Badge */}
                  <span className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#8B5CF6] px-4 sm:px-6 py-1.5 sm:py-2 text-sm sm:text-xl font-extrabold tracking-wide text-white whitespace-nowrap shadow-[0_10px_22px_-8px_rgba(109,40,217,0.48)]">
                    83% OFF
                  </span>
                </div>
              </div>
            </div>

            {/* Hero CTA Buttons Directly Below Offer Card */}
            <div className="mt-4 sm:mt-5 w-full max-w-[780px] flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-5">
              <button
                type="button"
                onClick={onJoinClick}
                className="growx-gradient-btn growx-wave-btn min-h-[50px] sm:min-h-[54px] sm:min-w-[270px] inline-flex items-center justify-center gap-2 rounded-full px-8 py-3 text-base sm:text-lg font-bold text-white whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
              >
                <span>Join GrowX</span>
                <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onWatchVideoClick}
                className="min-h-[50px] sm:min-h-[54px] sm:min-w-[270px] inline-flex items-center justify-center gap-2 rounded-full border-2 border-[#8B5CF6]/55 bg-white/95 px-7 py-3 text-[15px] sm:text-base font-bold text-[#30145C] hover:border-[#6D28D9] hover:text-[#6D28D9] hover:bg-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
              >
                <PlayCircle
                  className="w-5 h-5 text-[#6D28D9] shrink-0"
                  aria-hidden="true"
                />
                <span>Watch How It Works (1 Min)</span>
              </button>
            </div>
          </div>
        </div>

        {/* SECTION 03: Trust / Value Strip */}
        <div className="mt-6 sm:mt-8 relative z-10">
          <div className="rounded-2xl bg-white/95 border border-[#EDE9FE] shadow-[0_14px_34px_-12px_rgba(109,40,217,0.16)] px-4 py-4 sm:px-6 sm:py-5">
            <ul className="grid grid-cols-2 lg:grid-cols-4 gap-y-4 gap-x-4 lg:gap-0 lg:divide-x lg:divide-[#EDE9FE]">
              {TOP_TRUST_STRIP.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-start sm:justify-center gap-3 px-2 lg:px-5"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F8F5FF] border border-[#EDE9FE] shrink-0">
                    {renderTrustIcon(item.id)}
                  </span>
                  <span className="text-sm sm:text-[15px] font-semibold text-[#30145C] leading-snug">
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};
