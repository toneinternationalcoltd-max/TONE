import React from 'react';
import type { IconStyleMode } from '../types/erp';

type IconTone = 'ocean' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate';

const TONE_MAP: Record<
  IconTone,
  {
    glass: string;
    gradient: string;
    minimal: string;
  }
> = {
  ocean: {
    glass:
      'bg-sky-500/12 text-sky-700 border-sky-200/70 dark:bg-sky-400/15 dark:text-sky-300 dark:border-sky-400/25',
    gradient:
      'bg-gradient-to-br from-sky-400/25 via-cyan-500/20 to-blue-600/25 text-sky-700 border-sky-300/60 dark:from-sky-400/30 dark:to-blue-600/30 dark:text-sky-200 dark:border-sky-400/30',
    minimal: 'text-sky-600 dark:text-sky-400',
  },
  emerald: {
    glass:
      'bg-emerald-500/12 text-emerald-700 border-emerald-200/70 dark:bg-emerald-400/15 dark:text-emerald-300 dark:border-emerald-400/25',
    gradient:
      'bg-gradient-to-br from-emerald-400/25 via-teal-500/20 to-cyan-600/20 text-emerald-700 border-emerald-300/60 dark:from-emerald-400/30 dark:to-teal-600/30 dark:text-emerald-200 dark:border-emerald-400/30',
    minimal: 'text-emerald-600 dark:text-emerald-400',
  },
  indigo: {
    glass:
      'bg-indigo-500/12 text-indigo-700 border-indigo-200/70 dark:bg-indigo-400/15 dark:text-indigo-300 dark:border-indigo-400/25',
    gradient:
      'bg-gradient-to-br from-indigo-400/25 via-violet-500/20 to-blue-600/25 text-indigo-700 border-indigo-300/60 dark:from-indigo-400/30 dark:to-violet-600/30 dark:text-indigo-200 dark:border-indigo-400/30',
    minimal: 'text-indigo-600 dark:text-indigo-400',
  },
  amber: {
    glass:
      'bg-amber-500/12 text-amber-700 border-amber-200/70 dark:bg-amber-400/15 dark:text-amber-300 dark:border-amber-400/25',
    gradient:
      'bg-gradient-to-br from-amber-400/25 via-orange-400/20 to-yellow-500/20 text-amber-700 border-amber-300/60 dark:from-amber-400/30 dark:to-orange-500/30 dark:text-amber-200 dark:border-amber-400/30',
    minimal: 'text-amber-600 dark:text-amber-400',
  },
  rose: {
    glass:
      'bg-rose-500/12 text-rose-700 border-rose-200/70 dark:bg-rose-400/15 dark:text-rose-300 dark:border-rose-400/25',
    gradient:
      'bg-gradient-to-br from-rose-400/25 via-pink-500/20 to-red-500/20 text-rose-700 border-rose-300/60 dark:from-rose-400/30 dark:to-pink-600/30 dark:text-rose-200 dark:border-rose-400/30',
    minimal: 'text-rose-600 dark:text-rose-400',
  },
  slate: {
    glass:
      'bg-slate-500/10 text-slate-700 border-slate-200/75 dark:bg-slate-400/15 dark:text-slate-200 dark:border-slate-400/20',
    gradient:
      'bg-gradient-to-br from-slate-300/35 to-sky-200/25 text-slate-700 border-slate-300/70 dark:from-slate-600/35 dark:to-slate-700/35 dark:text-slate-200 dark:border-slate-500/30',
    minimal: 'text-slate-600 dark:text-slate-300',
  },
};

interface ModernIconProps {
  children: React.ReactNode;
  styleMode?: IconStyleMode;
  tone?: IconTone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ModernIcon: React.FC<ModernIconProps> = ({
  children,
  styleMode = 'glass-container',
  tone = 'ocean',
  size = 'md',
  className = '',
}) => {
  const dims =
    size === 'sm' ? 'h-7 w-7 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-2xl' : 'h-9 w-9 rounded-xl';

  if (styleMode === 'minimal') {
    return (
      <span className={`inline-flex shrink-0 items-center justify-center ${TONE_MAP[tone].minimal} ${className}`}>
        {children}
      </span>
    );
  }

  const toneCls = styleMode === 'soft-gradient' ? TONE_MAP[tone].gradient : TONE_MAP[tone].glass;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_6px_14px_-8px_rgba(15,23,42,0.22)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_6px_14px_-8px_rgba(0,0,0,0.6)] ${dims} ${toneCls} ${className}`}
    >
      {children}
    </span>
  );
};
