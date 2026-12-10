import React from 'react';
import { AlertCircle, Check, ChevronDown, Info } from 'lucide-react';

interface FieldShellProps {
  id?: string;
  questionNumber?: number | string;
  label: string;
  required?: boolean;
  helperText?: string;
  error?: string;
  children: React.ReactNode;
}

export const FieldShell: React.FC<FieldShellProps> = ({
  id,
  questionNumber,
  label,
  required,
  helperText,
  error,
  children,
}) => (
  <div className="space-y-1.5">
    {id ? (
      <label
        htmlFor={id}
        className="block text-[14.5px] sm:text-[15.5px] font-bold leading-snug text-[#2D1B69]"
      >
        {questionNumber !== undefined && (
          <span className="text-[#6D28D9] mr-1.5">{questionNumber}.</span>
        )}
        {label}
        {required && (
          <span className="text-[#DC2626] ml-1" aria-hidden="true">
            *
          </span>
        )}
      </label>
    ) : (
      <div className="block text-[14.5px] sm:text-[15.5px] font-bold leading-snug text-[#2D1B69]">
        {questionNumber !== undefined && (
          <span className="text-[#6D28D9] mr-1.5">{questionNumber}.</span>
        )}
        {label}
        {required && (
          <span className="text-[#DC2626] ml-1" aria-hidden="true">
            *
          </span>
        )}
      </div>
    )}

    {helperText && (
      <p className="text-[13px] sm:text-[13.5px] leading-relaxed text-[#2D1B69]/75">
        {helperText}
      </p>
    )}

    {children}

    {error && (
      <p
        role="alert"
        className="flex items-start gap-1.5 text-[13px] font-medium text-[#DC2626]"
      >
        <AlertCircle
          className="w-4 h-4 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>{error}</span>
      </p>
    )}
  </div>
);

interface LavenderInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  icon?: React.ReactNode;
  hasError?: boolean;
  onValueChange: (value: string) => void;
}

export const LavenderInput: React.FC<LavenderInputProps> = ({
  icon,
  hasError,
  onValueChange,
  className = '',
  ...rest
}) => (
  <div
    className={`flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#F3EEFF] border px-3 sm:px-3.5 min-h-[46px] transition-all ${
      hasError
        ? 'border-[#DC2626] ring-2 ring-[#DC2626]/15'
        : 'border-[#B794F4]/75 focus-within:border-[#6D28D9] focus-within:ring-2 focus-within:ring-[#8B5CF6]/25'
    }`}
  >
    {icon && <span className="text-[#6D28D9] shrink-0">{icon}</span>}
    <input
      {...rest}
      aria-invalid={Boolean(hasError)}
      onChange={(e) => onValueChange(e.target.value)}
      className={`w-full min-w-0 bg-transparent py-2.5 text-[15px] sm:text-[15.5px] text-[#2D1B69] placeholder:text-[#2D1B69]/50 focus:outline-none ${className}`}
    />
  </div>
);

interface LavenderSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  icon?: React.ReactNode;
  hasError?: boolean;
  placeholder: string;
  options: readonly string[];
  onValueChange: (value: string) => void;
}

export const LavenderSelect: React.FC<LavenderSelectProps> = ({
  icon,
  hasError,
  placeholder,
  options,
  value,
  onValueChange,
  ...rest
}) => (
  <div
    className={`relative flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#F3EEFF] border px-3 sm:px-3.5 min-h-[46px] transition-all ${
      hasError
        ? 'border-[#DC2626] ring-2 ring-[#DC2626]/15'
        : 'border-[#B794F4]/75 focus-within:border-[#6D28D9] focus-within:ring-2 focus-within:ring-[#8B5CF6]/25'
    }`}
  >
    {icon && <span className="text-[#6D28D9] shrink-0">{icon}</span>}
    <select
      {...rest}
      value={value}
      aria-invalid={Boolean(hasError)}
      onChange={(e) => onValueChange(e.target.value)}
      className={`w-full appearance-none bg-transparent py-2.5 pr-7 text-[15px] sm:text-[15.5px] focus:outline-none cursor-pointer ${
        value ? 'text-[#2D1B69]' : 'text-[#2D1B69]/55'
      }`}
    >
      <option value="">{placeholder}</option>
      {options.map((opt) => (
        <option key={opt} value={opt} className="text-[#2D1B69]">
          {opt}
        </option>
      ))}
    </select>
    <ChevronDown
      className="pointer-events-none absolute right-3.5 w-5 h-5 text-[#6D28D9]"
      strokeWidth={2.1}
      aria-hidden="true"
    />
  </div>
);

interface RadioOptionGridProps {
  name: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  hasError?: boolean;
  columnsClass?: string;
}

export const RadioOptionGrid: React.FC<RadioOptionGridProps> = ({
  name,
  options,
  value,
  onChange,
  hasError,
  columnsClass = 'grid-cols-1 sm:grid-cols-2',
}) => (
  <div className={`grid ${columnsClass} gap-2.5`} role="radiogroup">
    {options.map((opt) => {
      const selected = value === opt;
      return (
        <label
          key={opt}
          className={`relative flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 min-h-[46px] cursor-pointer transition-all select-none ${
            selected
              ? 'border-[#6D28D9] bg-[#EFE6FF] shadow-[0_8px_20px_-10px_rgba(109,40,217,0.38)] ring-1 ring-[#6D28D9]'
              : hasError
                ? 'border-[#DC2626]/60 bg-[#FAF7FF] hover:border-[#8B5CF6]'
                : 'border-[#DDD6FE] bg-[#FAF7FF] hover:border-[#8B5CF6] hover:bg-[#F5EEFF]'
          }`}
        >
          <input
            type="radio"
            name={name}
            value={opt}
            checked={selected}
            onChange={() => onChange(opt)}
            className="sr-only peer"
          />
          <span
            aria-hidden="true"
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#6D28D9] peer-focus-visible:ring-offset-2 ${
              selected ? 'border-[#6D28D9]' : 'border-[#7C3AED]/55'
            }`}
          >
            {selected && (
              <span className="h-2.5 w-2.5 rounded-full bg-[#6D28D9]" />
            )}
          </span>
          <span className="text-[14px] sm:text-[14.5px] font-semibold leading-snug text-[#2D1B69]">
            {opt}
          </span>
        </label>
      );
    })}
  </div>
);

interface CheckboxOptionGridProps {
  options: readonly string[];
  selectedValues: string[];
  onToggle: (value: string) => void;
  hasError?: boolean;
  columnsClass?: string;
}

export const CheckboxOptionGrid: React.FC<CheckboxOptionGridProps> = ({
  options,
  selectedValues,
  onToggle,
  hasError,
  columnsClass = 'grid-cols-1 sm:grid-cols-2',
}) => (
  <div className={`grid ${columnsClass} gap-2.5`}>
    {options.map((opt) => {
      const checked = selectedValues.includes(opt);
      return (
        <label
          key={opt}
          className={`relative flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 min-h-[46px] cursor-pointer transition-all select-none ${
            checked
              ? 'border-[#6D28D9] bg-[#EFE6FF] shadow-[0_8px_20px_-10px_rgba(109,40,217,0.35)] ring-1 ring-[#6D28D9]'
              : hasError
                ? 'border-[#DC2626]/60 bg-[#FAF7FF] hover:border-[#8B5CF6]'
                : 'border-[#DDD6FE] bg-[#FAF7FF] hover:border-[#8B5CF6] hover:bg-[#F5EEFF]'
          }`}
        >
          <input
            type="checkbox"
            checked={checked}
            onChange={() => onToggle(opt)}
            className="sr-only peer"
          />
          <span
            aria-hidden="true"
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#6D28D9] peer-focus-visible:ring-offset-2 ${
              checked
                ? 'border-[#6D28D9] bg-[#6D28D9] text-white'
                : 'border-[#7C3AED]/55 bg-white text-transparent'
            }`}
          >
            <Check className="w-3.5 h-3.5" strokeWidth={3} />
          </span>
          <span className="text-[14px] sm:text-[14.5px] font-semibold leading-snug text-[#2D1B69]">
            {opt}
          </span>
        </label>
      );
    })}
  </div>
);

interface InfoBannerProps {
  title?: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
}

export const InfoBanner: React.FC<InfoBannerProps> = ({
  title,
  children,
  icon,
}) => (
  <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 flex items-start gap-3 text-[13.5px] sm:text-[14px] leading-relaxed text-[#2D1B69]/90">
    <span className="text-[#6D28D9] shrink-0 mt-0.5">
      {icon ?? <Info className="w-5 h-5" aria-hidden="true" />}
    </span>
    <div className="space-y-1">
      {title && <p className="font-bold text-[#2D1B69]">{title}</p>}
      <div>{children}</div>
    </div>
  </div>
);
