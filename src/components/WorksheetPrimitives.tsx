import React from 'react';

interface SectionBandProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const WorksheetSection: React.FC<SectionBandProps> = ({ title, subtitle, children }) => {
  return (
    <section className="overflow-hidden rounded-[4px] border border-[#D5D9D5] bg-white">
      <div className="border-b-2 border-[#8EC63F] bg-[#225A40] px-4 py-2.5 text-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold tracking-wide text-white">{title}</h2>
          {subtitle ? <span className="text-xs text-white/85">{subtitle}</span> : null}
        </div>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
};

interface WorksheetFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  unit?: string;
  children: React.ReactNode;
}

export const WorksheetField: React.FC<WorksheetFieldProps> = ({
  id,
  label,
  required = false,
  hint,
  error,
  unit,
  children,
}) => {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="flex items-center justify-between gap-2 rounded-[3px] border border-[#D5D9D5] bg-[#E9ECE9] px-2.5 py-1.5 text-sm font-bold text-[#222222]"
      >
        <span>
          {label}
          {required ? (
            <span className="ml-1 text-[#B42318]" aria-hidden="true">
              *
            </span>
          ) : null}
        </span>
        {unit ? (
          <span className="text-xs font-semibold text-[#4A544F] tabular-nums">{unit}</span>
        ) : null}
      </label>

      {children}

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-semibold text-[#B42318]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[#555555]">{hint}</p>
      ) : null}
    </div>
  );
};
