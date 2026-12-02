'use client';

import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StudentPageHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  iconClassName?: string;
  className?: string;
  children?: React.ReactNode;
}

export function StudentPageHeader({
  icon: Icon,
  title,
  subtitle,
  iconClassName,
  className,
  children
}: StudentPageHeaderProps) {
  return (
    <header className={`flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6 sm:mb-8 ${className || ''}`}>
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-3 text-slate-900 dark:text-white">
          <Icon className={`w-7 h-7 sm:w-8 sm:h-8 shrink-0 ${
            iconClassName || 'text-indigo-600 dark:text-indigo-400'
          }`} />
          <span>{title}</span>
        </h1>
        {subtitle && (
          <p className="mt-2 text-xs sm:text-sm max-w-2xl leading-relaxed text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        )}
      </div>
      {children && (
        <div className="flex items-center gap-3 shrink-0">
          {children}
        </div>
      )}
    </header>
  );
}

export default StudentPageHeader;
