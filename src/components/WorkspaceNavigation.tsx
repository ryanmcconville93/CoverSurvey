import React from 'react';
import {
  ClipboardList,
  Ruler,
  AlertOctagon,
  ShieldCheck,
  FileSpreadsheet,
} from 'lucide-react';
import { SurveyMode, WorkspaceTab } from '../types/survey';

interface WorkspaceNavigationProps {
  surveyMode: SurveyMode;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
}

interface NavItem {
  id: WorkspaceTab;
  label: string;
  phaseNote?: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  quickSupported?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'setup', label: 'Setup', icon: ClipboardList, quickSupported: true },
  { id: 'readings', label: 'Readings', icon: Ruler, quickSupported: true },
  { id: 'defects', label: 'Defects', icon: AlertOctagon, quickSupported: false },
  { id: 'review', label: 'Review', icon: ShieldCheck, quickSupported: false },
  { id: 'export', label: 'Export', icon: FileSpreadsheet, quickSupported: true },
];

export const WorkspaceNavigation: React.FC<WorkspaceNavigationProps> = ({
  surveyMode,
  activeTab,
  onSelectTab,
}) => {
  const visibleItems =
    surveyMode === 'quick'
      ? NAV_ITEMS.filter((item) => item.quickSupported)
      : NAV_ITEMS;

  return (
    <>
      {/* Desktop / Tablet horizontal workspace navigation */}
      <nav
        aria-label="Survey sections"
        className="hidden border-b border-[#D5D9D5] bg-white md:block"
      >
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-6">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[46px] items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#225A40]'
                    : 'text-[#555555] hover:bg-[#F2F2F2] hover:text-[#222222]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden={true} />
                <span>{item.label}</span>
                {item.phaseNote ? (
                  <span className="text-[11px] font-normal text-[#6B726E]">
                    ({item.phaseNote})
                  </span>
                ) : null}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#8EC63F]"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile fixed bottom tab bar */}
      <nav
        aria-label="Survey sections mobile"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#D5D9D5] bg-white pb-safe md:hidden"
      >
        <div
          className={`grid h-[56px] items-stretch ${
            visibleItems.length === 3 ? 'grid-cols-3' : 'grid-cols-5'
          }`}
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  isActive
                    ? 'bg-[#F2F6F3] text-[#225A40]'
                    : 'text-[#555555] hover:bg-[#F2F2F2]'
                }`}
              >
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1 right-1 h-[3px] bg-[#8EC63F]"
                  />
                ) : null}
                <Icon className="h-5 w-5" aria-hidden={true} />
                <span className="text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
