import React from 'react';
import { ArrowLeft, Check, CloudOff, AlertTriangle } from 'lucide-react';
import { SaveIndicatorState, Survey } from '../types/survey';
import {
  formatSurveyModeLabel,
  formatSurveyStatusLabel,
} from '../utils/formatting';
import { PWAInstallButton } from './PWAInstallButton';

interface AppHeaderProps {
  activeSurvey: Survey | null;
  saveState: SaveIndicatorState;
  isOnline: boolean;
  onBackToDashboard?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeSurvey,
  saveState,
  isOnline,
  onBackToDashboard,
}) => {
  const renderSaveText = () => {
    if (saveState === 'saving') return 'Saving…';
    if (saveState === 'error') return 'Save failed';
    if (saveState === 'saved') return 'Saved locally';
    return 'Local storage';
  };

  return (
    <header className="sticky top-0 z-30 border-b-2 border-[#8EC63F] bg-[#225A40] text-white">
      <div className="mx-auto flex h-[54px] max-w-6xl items-center justify-between gap-3 px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          {activeSurvey && onBackToDashboard ? (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="flex min-h-[44px] min-w-[44px] -ml-1.5 items-center justify-center rounded-[4px] text-white transition-colors hover:bg-[#194430]"
              aria-label="Back to survey dashboard"
              title="Back to surveys"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}

          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/murphy-logo_3e4a2712.png`}
            alt="Murphy — World-Class Infrastructure"
            width={350}
            height={121}
            className="h-10 w-auto shrink-0 rounded-[3px] bg-white p-[2px] object-contain"
            referrerPolicy="no-referrer"
          />

          {activeSurvey ? (
            <div className="hidden min-w-0 border-l border-white/25 pl-3 sm:block">
              <p className="truncate text-sm font-bold leading-tight text-white">
                {activeSurvey.assetId.trim() || 'New survey'}
              </p>
              <p className="truncate text-xs text-white/85">
                {formatSurveyModeLabel(activeSurvey.surveyMode)} ·{' '}
                {formatSurveyStatusLabel(activeSurvey.status)}
                {activeSurvey.testReference.trim()
                  ? ` · ${activeSurvey.testReference.trim()}`
                  : ''}
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {activeSurvey ? (
            <div
              className="flex items-center gap-1.5 text-xs font-medium text-white/90 whitespace-nowrap"
              aria-live="polite"
            >
              {saveState === 'error' ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[#FDE047]" aria-hidden="true" />
              ) : (
                <Check className="h-3.5 w-3.5 text-[#8EC63F]" aria-hidden="true" />
              )}
              <span>{renderSaveText()}</span>
            </div>
          ) : null}

          {!isOnline ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FDE047] whitespace-nowrap">
              <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Offline</span>
            </span>
          ) : null}

          <PWAInstallButton />
        </div>
      </div>

      {activeSurvey ? (
        <div className="border-t border-white/15 bg-[#194430] px-3 py-1 text-[11px] font-medium text-white/90 sm:hidden">
          <p className="truncate">
            <strong className="text-[#8EC63F]">
              {formatSurveyModeLabel(activeSurvey.surveyMode)}
            </strong>{' '}
            · {activeSurvey.assetId.trim() || 'New survey'}
            {activeSurvey.testReference.trim()
              ? ` (${activeSurvey.testReference.trim()})`
              : ''}
          </p>
        </div>
      ) : null}
    </header>
  );
};
