import React from 'react';
import { LEGAL_LINKS, NAV_LINKS } from '../data/homepageTextAndFaqs';
import { GrowXLogo } from './BrandIcons';

interface FooterProps {
  currentPath: string;
  onNavigate: (to: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ currentPath, onNavigate }) => {
  const isHome = currentPath === '/';

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    to: string,
  ) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate(to);
  };

  return (
    <footer className="bg-gradient-to-b from-[#2E1065] to-[#1E0A47] text-white border-t border-white/10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-9 sm:py-11">
        <div className="flex flex-col lg:flex-row items-center lg:items-center justify-between gap-7">
          {/* Left: Original GrowX Logo unmodified on clean crisp light background */}
          <div className="shrink-0">
            <a
              href={isHome ? '#top' : '/'}
              onClick={(e) => handleLinkClick(e, isHome ? '/#top' : '/')}
              aria-label="GrowX by Wavorz Services — Back to top"
              className="inline-block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#2E1065]"
            >
              <GrowXLogo surface="on-dark" />
            </a>
          </div>

          {/* Right: Compact 2-row Navigation & ONLY 2 Active Legal Links */}
          <div className="flex flex-col items-center lg:items-end gap-3.5">
            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap items-center justify-center lg:justify-end gap-x-4 sm:gap-x-5 gap-y-2 text-sm font-medium text-white/95"
            >
              {NAV_LINKS.map((item, idx) => {
                const targetHref = isHome ? item.href : `/${item.href}`;
                return (
                  <React.Fragment key={item.href}>
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className="hidden sm:inline text-white/25"
                      >
                        |
                      </span>
                    )}
                    <a
                      href={targetHref}
                      onClick={(e) =>
                        handleLinkClick(e, `/${item.href}`)
                      }
                      className="hover:text-[#EDE9FE] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:underline"
                    >
                      {item.label}
                    </a>
                  </React.Fragment>
                );
              })}
            </nav>

            <nav
              aria-label="Legal pages"
              className="flex flex-wrap items-center justify-center lg:justify-end gap-x-4 sm:gap-x-5 gap-y-2 text-xs sm:text-[13px] text-[#EDE9FE]/90"
            >
              {LEGAL_LINKS.map((item, idx) => {
                const isActive = currentPath === item.href;
                return (
                  <React.Fragment key={item.key}>
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className="hidden sm:inline text-white/25"
                      >
                        |
                      </span>
                    )}
                    <a
                      href={item.href}
                      onClick={(e) => handleLinkClick(e, item.href)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:underline ${
                        isActive ? 'text-white font-semibold underline underline-offset-4' : ''
                      }`}
                    >
                      {item.label}
                    </a>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="mt-7 pt-5 border-t border-white/10 text-center lg:text-left text-xs text-[#EDE9FE]/75">
          © 2026 GrowX by Wavorz Services. All rights reserved.
        </div>
      </div>
    </footer>
  );
};
