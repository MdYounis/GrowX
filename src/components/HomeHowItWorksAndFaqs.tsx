import React, { useState } from 'react';
import {
  ArrowRight,
  Gift,
  Layers,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/websiteSettings';
import {
  BOTTOM_TRUST_STRIP,
  FAQ_ITEMS,
  HOW_IT_WORKS_STEPS,
  type BottomTrustItem,
  type StepItem,
} from '../data/homepageTextAndFaqs';

interface StepsFaqAndCtaProps {
  onJoinClick: () => void;
}

function renderStepIcon(id: StepItem['id']) {
  const iconClass = 'w-7 h-7 text-[#6D28D9]';
  switch (id) {
    case 'profile':
      return <UserRound className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'matched':
      return <Target className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'grow':
      return <TrendingUp className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
  }
}

function renderBottomTrustIcon(id: BottomTrustItem['id']) {
  const iconClass = 'w-6 h-6 text-[#6D28D9] shrink-0';
  switch (id) {
    case 'verified':
      return <ShieldCheck className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'upskill':
      return <Layers className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'rewards':
      return <Gift className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
    case 'career':
      return <TrendingUp className={iconClass} strokeWidth={1.85} aria-hidden="true" />;
  }
}

export const StepsFaqAndCta: React.FC<StepsFaqAndCtaProps> = ({
  onJoinClick,
}) => {
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [ctaImgFailed, setCtaImgFailed] = useState(false);

  const toggleFaq = (id: string) => {
    setOpenFaqId((current) => (current === id ? null : id));
  };

  return (
    <>
      {/* SECTION 08: How GrowX Works */}
      <section id="how-it-works" className="py-14 sm:py-18 bg-[#F8F5FF]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#30145C]">
              How <span className="growx-text-gradient">GrowX</span> Works
            </h2>
            <p className="mt-2.5 text-base sm:text-[17px] text-[#2B2040]/85">
              Get started in 3 simple steps.
            </p>
          </div>

          <div className="mt-10 flex flex-col lg:flex-row items-stretch justify-center gap-4 lg:gap-3">
            {HOW_IT_WORKS_STEPS.map((step, index) => (
              <React.Fragment key={step.id}>
                <article className="growx-card flex-1 rounded-3xl p-6 sm:p-7 flex flex-col items-center text-center relative">
                  <div className="w-full flex items-center justify-between mb-4">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] text-sm font-bold text-white tabular-nums shadow-sm">
                      {step.number}
                    </span>
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDE9FE]">
                      {renderStepIcon(step.id)}
                    </span>
                    <span className="w-8" aria-hidden="true" />
                  </div>

                  <h3 className="text-lg sm:text-xl font-bold text-[#30145C]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm sm:text-[15px] leading-relaxed text-[#2B2040]/80 max-w-xs">
                    {step.description}
                  </p>
                </article>

                {index < HOW_IT_WORKS_STEPS.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="hidden lg:flex items-center justify-center px-1 text-[#8B5CF6]"
                  >
                    <ArrowRight className="w-6 h-6" strokeWidth={2.2} />
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 09: FAQs (5 Exact Expandable Accordions) */}
      <section
        id="faqs"
        className="py-12 sm:py-16 bg-gradient-to-b from-[#F3ECFF]/60 via-[#F8F5FF] to-[#F8F5FF]"
      >
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#30145C]">
              Frequently{' '}
              <span className="growx-text-gradient">Asked Questions</span>
            </h2>
          </div>

          <div className="mt-8 sm:mt-10 space-y-3">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaqId === item.id;
              const panelId = `faq-panel-${item.id}`;
              const buttonId = `faq-trigger-${item.id}`;

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl bg-white border transition-colors ${
                    isOpen
                      ? 'border-[#8B5CF6]/45 shadow-[0_10px_26px_-12px_rgba(109,40,217,0.2)]'
                      : 'border-[#EDE9FE] shadow-[0_6px_16px_-10px_rgba(109,40,217,0.12)]'
                  }`}
                >
                  <h3>
                    <button
                      id={buttonId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleFaq(item.id)}
                      className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9]"
                    >
                      <span className="text-[15px] sm:text-base font-semibold text-[#30145C]">
                        {item.question}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                          isOpen
                            ? 'bg-[#6D28D9] text-white'
                            : 'bg-[#EDE9FE] text-[#6D28D9]'
                        }`}
                      >
                        {isOpen ? (
                          <Minus className="w-4 h-4" strokeWidth={2.4} />
                        ) : (
                          <Plus className="w-4 h-4" strokeWidth={2.4} />
                        )}
                      </span>
                    </button>
                  </h3>

                  {isOpen && (
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      className="px-5 sm:px-6 pb-5 pt-0 text-[15px] leading-relaxed text-[#2B2040]/85 border-t border-[#EDE9FE]/70"
                    >
                      <p className="pt-3.5">{item.answer}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 10: Bottom Trust Strip */}
      <section aria-label="Platform highlights" className="py-8 sm:py-10 bg-[#F8F5FF]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-white border border-[#EDE9FE] shadow-[0_10px_26px_-12px_rgba(109,40,217,0.14)] px-4 py-5 sm:px-6">
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-4 gap-x-4 lg:gap-0 lg:divide-x lg:divide-[#EDE9FE]">
              {BOTTOM_TRUST_STRIP.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-start sm:justify-center gap-3 px-2 lg:px-4"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F8F5FF] border border-[#EDE9FE] shrink-0">
                    {renderBottomTrustIcon(item.id)}
                  </span>
                  <span className="text-sm font-semibold text-[#30145C] leading-snug">
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION 11: Final CTA Banner */}
      <section className="pb-14 sm:pb-18 pt-2 bg-[#F8F5FF]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-r from-[#5B21B6] via-[#6D28D9] to-[#8B5CF6] shadow-[0_22px_50px_-16px_rgba(109,40,217,0.45)] grid grid-cols-1 lg:grid-cols-12 items-end">
            {/* Subtle soft glow behind student */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 left-6 h-64 w-64 rounded-full bg-[#C4B5FD]/30 blur-3xl"
            />

            {/* Left: Supplied solo celebrating male student PNG (uncropped, raised fist intact) */}
            <div className="lg:col-span-5 relative flex items-end justify-center lg:justify-start pt-6 lg:pt-4 px-4 lg:pl-6 lg:pr-0">
              {!ctaImgFailed ? (
                <img
                  src={SITE_CONFIG.assets.finalCtaStudent}
                  alt="Celebrating Indian college student in a purple hoodie raising his fist in excitement"
                  width={760}
                  height={507}
                  fetchPriority="low"
                  decoding="async"
                  className="w-full max-w-[340px] sm:max-w-[380px] lg:max-w-[430px] h-auto object-contain object-bottom select-none"
                  referrerPolicy="no-referrer"
                  onError={() => setCtaImgFailed(true)}
                />
              ) : (
                <div className="w-full min-h-[220px] flex flex-col items-center justify-center p-8 text-white/90 text-center">
                  <Sparkles className="w-10 h-10 mb-2" aria-hidden="true" />
                  <p className="font-semibold">GrowX by Wavorz Services</p>
                </div>
              )}
            </div>

            {/* Right: Headline, supporting text, and white/lavender CTA button */}
            <div className="lg:col-span-7 p-7 sm:p-10 lg:py-12 lg:pr-12 lg:pl-4 flex flex-col justify-center items-center lg:items-start text-center lg:text-left text-white relative z-10">
              <h2 className="text-2xl sm:text-3xl lg:text-[2.25rem] font-extrabold leading-tight tracking-tight text-white text-balance">
                Ready to Learn, Upskill &amp; Discover More?
              </h2>
              <p className="mt-3.5 text-[15px] sm:text-[17px] leading-relaxed text-[#EDE9FE] max-w-xl">
                Join GrowX and get personalised updates, learning programmes,
                opportunities and exciting rewards.
              </p>

              <div className="mt-7 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onJoinClick}
                  className="growx-wave-btn-light w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-3.5 text-base font-bold text-[#6D28D9] shadow-[0_12px_28px_-8px_rgba(48,20,92,0.38)] hover:bg-[#F8F5FF] hover:-translate-y-0.5 transition-all whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#6D28D9]"
                >
                  <span>Join GrowX – ₹99/month</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
