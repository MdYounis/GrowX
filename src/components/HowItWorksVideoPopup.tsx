import React, { useEffect } from 'react';
import { Info, PlayCircle, X } from 'lucide-react';
import { HOW_IT_WORKS_STEPS } from '../data/homepageTextAndFaqs';

interface HowItWorksVideoModalProps {
  open: boolean;
  onClose: () => void;
}

export const HowItWorksVideoModal: React.FC<HowItWorksVideoModalProps> = ({
  open,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#30145C]/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-white border border-[#EDE9FE] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] px-6 py-4 text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <PlayCircle className="w-5 h-5" aria-hidden="true" />
            <h2 id="video-modal-title" className="text-lg font-bold text-white">
              How GrowX Works (1 Min Overview)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close How It Works overview"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <ol className="space-y-3.5">
            {HOW_IT_WORKS_STEPS.map((step) => (
              <li
                key={step.id}
                className="flex items-start gap-3.5 rounded-2xl bg-[#F8F5FF] border border-[#EDE9FE] p-4"
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] text-sm font-bold text-white">
                  {step.number}
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#30145C]">
                    {step.title}
                  </h3>
                  <p className="mt-0.5 text-sm text-[#2B2040]/85">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="rounded-2xl bg-[#EDE9FE]/65 border border-[#8B5CF6]/20 p-3.5 flex items-start gap-2.5 text-xs sm:text-[13px] text-[#30145C]">
            <Info
              className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>
              No external explainer video URL has been linked yet. Configure{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-[#6D28D9]">
                VITE_HOW_IT_WORKS_VIDEO_URL
              </code>{' '}
              to link this button directly to your hosted 1-minute video.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
