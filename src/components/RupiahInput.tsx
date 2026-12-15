import React from 'react';
import { formatNumberDots } from '../lib/format';

interface RupiahInputProps {
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export const RupiahInput: React.FC<RupiahInputProps> = ({
  value,
  onChange,
  placeholder = '0',
  ariaLabel,
  className = '',
}) => {
  const displayValue = value > 0 ? formatNumberDots(value) : '';

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawDigits = e.target.value.replace(/\D/g, '');
    if (!rawDigits) {
      onChange(0);
      return;
    }
    const numeric = Number.parseInt(rawDigits, 10);
    onChange(Number.isFinite(numeric) ? numeric : 0);
  };

  const handleAppendThousands = () => {
    if (value <= 0) {
      onChange(1000);
      return;
    }
    if (value > 100_000_000) return;
    onChange(value * 1000);
  };

  return (
    <div
      className={`flex h-10 w-full items-center overflow-hidden rounded-md border border-slate-300 bg-white focus-within:border-blue-700 dark:border-slate-700 dark:bg-slate-950 ${className}`}
    >
      <input
        type="text"
        inputMode="numeric"
        value={displayValue}
        onChange={handleInputChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-right font-mono text-sm text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
      />
      <button
        type="button"
        onClick={handleAppendThousands}
        title="Tambah .000 (ribuan)"
        className="h-full shrink-0 border-l border-slate-200 bg-slate-50 px-2 font-mono text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
      >
        .000
      </button>
    </div>
  );
};
