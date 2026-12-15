import React, { useState } from 'react';
import { Calendar, CheckCircle2, Info, Star, UserRound } from 'lucide-react';
import { SITE_CONFIG } from '../config/websiteSettings';
import {
  MEMBERSHIP_BENEFITS,
  MEMBERSHIP_BILLING_DISCLOSURE,
  STUDENT_REVIEWS,
} from '../data/homepageTextAndFaqs';
import { MembershipCrownIcon } from './BrandIcons';

interface ReviewsAndMembershipProps {
  onJoinClick: () => void;
}

const PORTRAIT_OFFSET_CLASS: Record<0 | 1 | 2, string> = {
  0: 'translate-x-0',
  1: '-translate-x-1/3',
  2: '-translate-x-2/3',
};

export const ReviewsAndMembership: React.FC<ReviewsAndMembershipProps> = ({
  onJoinClick,
}) => {
  const [portraitsFailed, setPortraitsFailed] = useState(false);
  const [girlFailed, setGirlFailed] = useState(false);

  return (
    <>
      {/* SECTION 06: Student Reviews */}
      <section id="reviews" className="py-14 sm:py-18 bg-[#F8F5FF]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#30145C] text-balance">
              What Our Students Say About{' '}
              <span className="growx-text-gradient">GrowX</span>
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {STUDENT_REVIEWS.map((review, index) => (
              <article
                key={review.id}
                className={`growx-card relative rounded-3xl p-6 flex flex-col justify-between overflow-hidden ${
                  index === 2
                    ? 'md:col-span-2 md:w-full md:max-w-[calc(50%-0.75rem)] md:mx-auto lg:col-span-1 lg:max-w-none lg:mx-0'
                    : ''
                }`}
              >
                <div className="flex items-start gap-4">
                  {/* Individual student portrait cropped from the 3:1 transparent portrait sheet */}
                  <div className="relative h-[74px] w-[74px] shrink-0 rounded-full overflow-hidden bg-gradient-to-br from-[#EDE9FE] to-[#DDD6FE] border-2 border-white shadow-sm">
                    {!portraitsFailed ? (
                      <img
                        src={SITE_CONFIG.assets.testimonialPortraits}
                        alt={review.alt}
                        width={900}
                        height={300}
                        fetchPriority="low"
                        decoding="async"
                        className={`w-[300%] max-w-none h-full object-cover ${PORTRAIT_OFFSET_CLASS[review.slotIndex]}`}
                        referrerPolicy="no-referrer"
                        onError={() => setPortraitsFailed(true)}
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[#6D28D9]">
                        <UserRound className="w-8 h-8" aria-hidden="true" />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {/* Five purple stars */}
                    <div
                      className="flex items-center gap-0.5 text-[#8B5CF6] mb-2"
                      aria-label="5 out of 5 stars"
                    >
                      {[0, 1, 2, 3, 4].map((starIdx) => (
                        <Star
                          key={starIdx}
                          className="w-4 h-4 fill-[#8B5CF6] text-[#8B5CF6]"
                          aria-hidden="true"
                        />
                      ))}
                    </div>

                    <blockquote className="text-sm leading-relaxed text-[#2B2040]">
                      &ldquo;{review.quote}&rdquo;
                    </blockquote>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-[#EDE9FE] flex items-end justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#30145C]">
                      {review.name}
                    </p>
                    <p className="text-xs font-medium text-[#6D28D9]">
                      {review.courseLocation}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="font-serif text-5xl leading-[0.6] text-[#DDD6FE] select-none"
                  >
                    &rdquo;
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 07: Membership Highlight (Girl Left + Membership Offer Right + Connected Benefits Panel) */}
      <section
        id="membership"
        className="py-14 sm:py-18 bg-gradient-to-b from-[#F3EDFF]/75 via-[#F8F5FF] to-[#F8F5FF]"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {/* Top Highlight Composition: Girl Top | Headline, Button & Disclosure Below (All Modes) */}
          <div className="relative rounded-t-[32px] bg-gradient-to-br from-[#FFFFFF] via-[#FBF8FF] to-[#F3ECFF] border border-[#DDD6FE] border-b-0 shadow-[0_14px_36px_-14px_rgba(109,40,217,0.18)] px-5 sm:px-10 pt-8 pb-7 overflow-hidden">
            <div className="flex flex-col items-center text-center gap-5">
              {/* Top: Supplied excited girl holding chocolate bar */}
              <div className="w-full flex items-end justify-center">
                {!girlFailed ? (
                  <img
                    src={SITE_CONFIG.assets.membershipGirl}
                    alt="Excited Indian college student holding a chocolate bar representing affordable GrowX Membership"
                    width={760}
                    height={599}
                    fetchPriority="low"
                    decoding="async"
                    className="w-full max-w-[260px] sm:max-w-[310px] lg:max-w-[340px] h-auto object-contain select-none"
                    referrerPolicy="no-referrer"
                    onError={() => setGirlFailed(true)}
                  />
                ) : (
                  <div className="h-56 w-full max-w-sm rounded-2xl bg-[#EDE9FE]/60 flex items-center justify-center text-sm font-semibold text-[#6D28D9]">
                    GrowX Membership
                  </div>
                )}
              </div>

              {/* Below Image: Badge, Headline, ₹99/ month Join Now button, and recurring disclosure */}
              <div className="flex flex-col items-center text-center z-10">
                <span className="inline-flex items-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-6 py-1.5 text-sm sm:text-base font-bold text-white shadow-sm">
                  GrowX Membership —
                </span>

                <h2 className="mt-4 text-3xl sm:text-[2.35rem] font-extrabold leading-[1.15] tracking-tight text-[#30145C] text-balance">
                  Costs Less Than a Chocolate!
                </h2>

                <button
                  type="button"
                  onClick={onJoinClick}
                  className="growx-gradient-btn growx-wave-btn mt-5 inline-flex items-center justify-center gap-2.5 sm:gap-3 rounded-full px-6 sm:px-8 py-3.5 text-white whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
                  aria-label="Join GrowX Membership for ₹99 per month — Join Now"
                >
                  <Calendar className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" aria-hidden="true" />
                  <span className="inline-flex items-baseline tabular-nums">
                    <span className="text-xl sm:text-2xl font-extrabold tracking-tight">
                      {SITE_CONFIG.priceLabel}/
                    </span>
                    <span className="ml-1 text-base sm:text-lg font-semibold text-white/95">
                      {SITE_CONFIG.billingInterval}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-5 w-px bg-white/35 shrink-0"
                  />
                  <span className="text-base sm:text-lg font-extrabold tracking-tight">
                    Join Now
                  </span>
                </button>

                <div className="mt-5 max-w-lg flex items-start gap-2.5 text-left text-xs sm:text-[13px] leading-relaxed text-[#2B2040]/85 bg-white/85 rounded-2xl border border-[#EDE9FE] px-4 py-3">
                  <Info
                    className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p>{MEMBERSHIP_BILLING_DISCLOSURE}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Separate Connected Membership Benefits Panel */}
          <div className="rounded-b-[32px] bg-white border border-[#DDD6FE] shadow-[0_14px_34px_-14px_rgba(109,40,217,0.16)] px-6 py-7 sm:px-10 sm:py-8">
            <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-6">
              {/* Left Crown Emblem & Heading */}
              <div className="md:col-span-4 flex flex-col items-center text-center md:border-r md:border-[#EDE9FE] md:pr-6">
                <MembershipCrownIcon className="w-12 h-12 text-[#6D28D9] mb-2" />
                <h3 className="text-xl sm:text-2xl font-extrabold text-[#30145C] leading-tight">
                  Membership
                  <br />
                  Benefits
                </h3>
              </div>

              {/* Right 5 Benefits Checklist */}
              <div className="md:col-span-8 md:pl-4">
                <ul
                  className="space-y-3"
                  aria-label="GrowX membership benefits"
                >
                  {MEMBERSHIP_BENEFITS.map((benefit) => (
                    <li key={benefit} className="flex items-start gap-3">
                      <CheckCircle2
                        className="w-5 h-5 text-[#6D28D9] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="text-[15px] sm:text-base font-medium text-[#2B2040]">
                        {benefit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
