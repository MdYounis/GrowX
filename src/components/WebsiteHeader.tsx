import React, { useEffect, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { NAV_LINKS } from '../data/homepageTextAndFaqs';
import { GrowXLogo } from './BrandIcons';

interface NavbarProps {
  currentPath: string;
  onNavigate: (to: string) => void;
  onJoinClick: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentPath,
  onNavigate,
  onJoinClick,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isHome = currentPath === '/';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    to: string,
  ) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    setMobileOpen(false);
    onNavigate(to);
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[#EDE9FE] shadow-[0_4px_20px_-10px_rgba(109,40,217,0.14)]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 sm:h-[72px] items-center justify-between gap-2.5 lg:gap-8">
          {/* Left: Original transparent GrowX logo */}
          <a
            href={isHome ? '#top' : '/'}
            onClick={(e) => handleLinkClick(e, isHome ? '/#top' : '/')}
            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
            aria-label="GrowX by Wavorz Services — Back to top"
          >
            <GrowXLogo surface="light" />
          </a>

          {/* Center: 5 approved navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-3.5 lg:gap-8"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={isHome ? item.href : `/${item.href}`}
                onClick={(e) => handleLinkClick(e, `/${item.href}`)}
                className="text-sm lg:text-[15px] font-medium text-[#30145C] hover:text-[#6D28D9] transition-colors whitespace-nowrap shrink-0 py-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Right: Purple gradient CTA + Mobile menu button */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onJoinClick}
              className="growx-gradient-btn growx-wave-btn hidden sm:inline-flex items-center gap-1.5 rounded-full px-4 lg:px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
            >
              <span>Join GrowX</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#EDE9FE] bg-[#F8F5FF] text-[#6D28D9] hover:bg-[#EDE9FE]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9]"
            >
              {mobileOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Responsive mobile navigation drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="md:hidden border-t border-[#EDE9FE] bg-white shadow-lg"
        >
          <nav
            aria-label="Mobile navigation"
            className="mx-auto max-w-6xl px-4 py-4 flex flex-col gap-1"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={isHome ? item.href : `/${item.href}`}
                onClick={(e) => handleLinkClick(e, `/${item.href}`)}
                className="flex items-center min-h-[44px] px-3 rounded-xl text-base font-medium text-[#30145C] hover:bg-[#F8F5FF] hover:text-[#6D28D9] transition-colors"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-3 mt-2 border-t border-[#EDE9FE]">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onJoinClick();
                }}
                className="growx-gradient-btn w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-semibold text-white cursor-pointer"
              >
                <span>Join GrowX – ₹99/month</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
};
