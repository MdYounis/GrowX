import React from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  Gift,
  GraduationCap,
  Laptop,
  Layers,
  Rocket,
} from 'lucide-react';
import {
  BENEFIT_CARDS,
  FREE_PROGRAMMES,
  PAID_PROGRAMMES,
  type BenefitCardItem,
} from '../data/homepageTextAndFaqs';

function renderBenefitIcon(id: BenefitCardItem['id']) {
  const iconClass = 'w-8 h-8 text-[#6D28D9]';
  switch (id) {
    case 'scholarships':
      return <GraduationCap className={iconClass} strokeWidth={1.75} aria-hidden="true" />;
    case 'internships':
      return <Briefcase className={iconClass} strokeWidth={1.75} aria-hidden="true" />;
    case 'courses':
      return <BookOpen className={iconClass} strokeWidth={1.75} aria-hidden="true" />;
    case 'ebooks':
      return <Laptop className={iconClass} strokeWidth={1.75} aria-hidden="true" />;
    case 'side-hustle':
      return <Rocket className={iconClass} strokeWidth={1.75} aria-hidden="true" />;
    case 'giveaways':
      return <Gift className={iconClass} strokeWidth={1.75} aria-hidden="true" />;
  }
}

export const BenefitsAndProgrammes: React.FC = () => {
  return (
    <>
      {/* SECTION 04: Everything You Get with GrowX (3x2 grid) */}
      <section id="benefits" className="py-14 sm:py-18 bg-[#F8F5FF]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#30145C] text-balance">
              Everything You Get with{' '}
              <span className="growx-text-gradient">GrowX</span>
            </h2>
            <p className="mt-3 text-base sm:text-[17px] text-[#2B2040]/85">
              A complete ecosystem to{' '}
              <strong className="font-semibold text-[#30145C]">
                Learn, Apply, Earn and Grow.
              </strong>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {BENEFIT_CARDS.map((card) => (
              <article
                key={card.id}
                className="growx-card relative rounded-3xl p-6 sm:p-7 flex flex-col items-center text-center transition-transform duration-200 hover:-translate-y-0.5"
              >
                {card.badge && (
                  <span className="absolute top-4 right-4 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-3 py-0.5 text-[11px] font-bold tracking-wider uppercase text-white shadow-sm">
                    {card.badge}
                  </span>
                )}

                <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDE9FE] border border-[#8B5CF6]/15 mb-4">
                  {renderBenefitIcon(card.id)}
                </div>

                <h3 className="text-lg sm:text-[19px] font-bold text-[#30145C] leading-snug">
                  {card.title}
                </h3>
                <p className="mt-2.5 text-sm sm:text-[15px] leading-relaxed text-[#2B2040]/80">
                  {card.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 05: Free & Paid Programmes on GrowX */}
      <section
        id="programmes"
        className="py-14 sm:py-18 bg-gradient-to-b from-[#F2ECFF]/70 via-[#F8F5FF] to-[#F8F5FF]"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#30145C] text-balance">
              Free &amp; Paid Programmes on{' '}
              <span className="growx-text-gradient">GrowX</span>
            </h2>
            <p className="mt-3 text-base sm:text-[17px] text-[#2B2040]/85">
              Learn at your pace — from free resources to advanced,
              career-focused programmes.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left Card: FREE Programmes */}
            <article className="growx-card rounded-3xl p-5 sm:p-8 flex flex-col">
              <div className="flex flex-nowrap items-center gap-2.5 sm:gap-3.5 pb-5 border-b border-[#EDE9FE]">
                <span className="inline-flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-[#EDE9FE] text-[#6D28D9] shrink-0">
                  <Gift className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={1.85} aria-hidden="true" />
                </span>
                <h3 className="inline-flex items-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-4 sm:px-5 py-1.5 text-[13px] sm:text-base font-bold text-white shadow-sm whitespace-nowrap">
                  FREE Programmes
                </h3>
              </div>

              <ul className="mt-5 space-y-3.5" aria-label="Free programmes list">
                {FREE_PROGRAMMES.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <CheckCircle2
                      className="w-5 h-5 text-[#6D28D9] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-[15px] leading-relaxed text-[#2B2040]">
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            </article>

            {/* Right Card: PAID Programmes (Optional) */}
            <article className="growx-card rounded-3xl p-5 sm:p-8 flex flex-col">
              <div className="flex flex-nowrap items-center gap-2.5 sm:gap-3.5 pb-5 border-b border-[#EDE9FE]">
                <span className="inline-flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-[#EDE9FE] text-[#6D28D9] shrink-0">
                  <Layers className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={1.85} aria-hidden="true" />
                </span>
                <h3 className="inline-flex items-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-3.5 sm:px-5 py-1.5 text-[13px] sm:text-base font-bold text-white shadow-sm whitespace-nowrap">
                  PAID Programmes (Optional)
                </h3>
              </div>

              <ul
                className="mt-5 space-y-3.5"
                aria-label="Paid optional programmes list"
              >
                {PAID_PROGRAMMES.map((item, idx) => (
                  <li key={item} className="flex items-start gap-3">
                    <CheckCircle2
                      className="w-5 h-5 text-[#6D28D9] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span
                      className={`text-[15px] leading-relaxed ${
                        idx === PAID_PROGRAMMES.length - 1
                          ? 'font-semibold text-[#30145C]'
                          : 'text-[#2B2040]'
                      }`}
                    >
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>
    </>
  );
};
