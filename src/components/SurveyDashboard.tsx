import React, { useRef, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  FolderOpen,
  Download,
  Upload,
  FileText,
  AlertCircle,
  ClipboardCheck,
  Zap,
  X,
} from 'lucide-react';
import { Survey, SurveyMode } from '../types/survey';
import {
  formatSurveyModeLabel,
  formatSurveyStatusLabel,
  formatUkDate,
  formatUkDateTime,
} from '../utils/formatting';
import type {
  BackupRestoreMode,
  BackupRestoreResult,
} from '../services/surveyRepository';
import { ConfirmDialog } from './ConfirmDialog';

interface SurveyDashboardProps {
  surveys: Survey[];
  isLoading: boolean;
  loadError: string | null;
  onCreateNew: (mode: SurveyMode) => void;
  onOpenSurvey: (surveyId: string) => void;
  onDeleteSurvey: (surveyId: string) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (
    file: File,
    mode: BackupRestoreMode
  ) => Promise<BackupRestoreResult>;
}

export const SurveyDashboard: React.FC<SurveyDashboardProps> = ({
  surveys,
  isLoading,
  loadError,
  onCreateNew,
  onOpenSurvey,
  onDeleteSurvey,
  onExportBackup,
  onImportBackup,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showModeChooser, setShowModeChooser] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Survey | null>(null);
  const [backupRestoreMode, setBackupRestoreMode] =
    useState<BackupRestoreMode>('merge');
  const [backupNotice, setBackupNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredSurveys = surveys.filter((survey) => {
    if (!normalizedQuery) return true;
    return [
      survey.projectName,
      survey.assetId,
      survey.testReference,
      survey.locationSection,
      survey.testedBy,
      formatSurveyModeLabel(survey.surveyMode),
    ]
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const targetId = pendingDelete.id;
    setPendingDelete(null);
    await onDeleteSurvey(targetId);
  };

  const handleBackupFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (
      backupRestoreMode === 'replace' &&
      !window.confirm(
        'Replace all local surveys and related records with this backup? This cannot be undone.'
      )
    ) {
      return;
    }
    try {
      const result = await onImportBackup(file, backupRestoreMode);
      setBackupNotice({
        type: 'success',
        text: `${
          result.mode === 'replace' ? 'Local data replaced' : 'Backup merged'
        }: ${result.imported} survey(s) added, ${result.updated} updated; ${
          result.recordsValidated
        } record(s) validated and 0 skipped (${result.zonesRestored} zone(s), ${
          result.readingsRestored
        } reading(s), ${result.defectsRestored} defect(s), ${
          result.photosRestored
        } photo(s), ${result.verificationsRestored} verification(s), ${
          result.reviewsRestored
        } review(s)).`,
      });
    } catch (err) {
      setBackupNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to restore backup file.',
      });
    }
  };

  const handleExportClick = async () => {
    try {
      await onExportBackup();
      setBackupNotice({
        type: 'success',
        text: 'Local JSON backup downloaded.',
      });
    } catch (err) {
      setBackupNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export local backup.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-6 sm:py-6">
      {/* Page Header & Primary Action */}
      <div className="flex flex-col gap-4 border-b border-[#D5D9D5] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#222222] text-balance">
            Cover Meter Surveys
          </h1>
          <p className="mt-1 text-sm text-[#4A544F]">
            Local site records stored offline on this device. Open a draft to continue or start a
            new survey.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowModeChooser(true)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] sm:w-auto whitespace-nowrap shrink-0"
          >
            <Plus className="h-5 w-5 text-[#8EC63F]" aria-hidden="true" />
            <span>Create new survey</span>
          </button>
        </div>
      </div>

      {/* Backup / Restore Toolbar & Search */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <label htmlFor="survey-search" className="sr-only">
            Search surveys
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#555555]"
            aria-hidden="true"
          />
          <input
            id="survey-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by project, asset ID, or reference…"
            className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white pl-9 pr-3 text-base text-[#222222] placeholder:text-[#6B726E]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-[44px] items-center gap-2 rounded-[4px] border border-[#BFBFBF] bg-white px-3 text-sm font-semibold text-[#222222]">
            <span>Restore mode</span>
            <select
              value={backupRestoreMode}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'merge' || value === 'replace') {
                  setBackupRestoreMode(value);
                }
              }}
              className="max-w-[190px] bg-transparent py-2 text-sm"
              aria-label="JSON backup restore mode"
            >
              <option value="merge">Merge (keep other surveys)</option>
              <option value="replace">Replace all local data</option>
            </select>
          </label>
          {surveys.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                void handleExportClick();
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3.5 py-2 text-sm font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4 text-[#225A40]" aria-hidden="true" />
              <span>Export backup</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3.5 py-2 text-sm font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9] whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 text-[#225A40]" aria-hidden="true" />
            <span>Restore backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              void handleBackupFileSelected(e);
            }}
            className="hidden"
            aria-label="Restore JSON survey backup"
          />
        </div>
      </div>
      <p className="mt-2 text-xs text-[#4A544F]">
        Merge adds or updates matching records and keeps other local data. Replace deletes all
        local surveys and related records before restoring this backup.
      </p>

      {backupNotice ? (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between gap-3 rounded-[4px] border px-4 py-3 text-sm ${
            backupNotice.type === 'error'
              ? 'border-[#B42318] bg-white text-[#B42318]'
              : 'border-[#225A40] bg-white text-[#225A40]'
          }`}
        >
          <span className="font-semibold">{backupNotice.text}</span>
          <button
            type="button"
            onClick={() => setBackupNotice(null)}
            className="min-h-[36px] px-2 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="mt-5 flex items-start gap-3 rounded-[4px] border border-[#B42318] bg-white p-4 text-sm text-[#B42318]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">Unable to load local surveys</p>
            <p className="mt-1 text-[#222222]">{loadError}</p>
          </div>
        </div>
      ) : null}

      {/* Survey List / Empty State */}
      <div className="mt-5">
        {isLoading ? (
          <div className="rounded-[4px] border border-[#D5D9D5] bg-white p-8 text-center text-sm text-[#555555]">
            Loading locally saved surveys…
          </div>
        ) : surveys.length === 0 ? (
          <div className="overflow-hidden rounded-[4px] border border-[#D5D9D5] bg-white">
            <div className="border-b-2 border-[#8EC63F] bg-[#225A40] px-4 py-2.5 text-sm font-bold tracking-wide text-white">
              SURVEY REGISTER
            </div>
            <div className="p-6 sm:p-8">
              <div className="max-w-xl">
                <h2 className="text-lg font-bold text-[#222222]">No surveys recorded yet</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#4A544F]">
                  Create a new survey to record project details, structure identification, and cover
                  parameters. Records are saved automatically to IndexedDB on this device for
                  offline use.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setShowModeChooser(true)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430]"
                  >
                    <Plus className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
                    <span>Start first survey</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : filteredSurveys.length === 0 ? (
          <div className="rounded-[4px] border border-[#D5D9D5] bg-white p-6 text-center">
            <p className="text-sm font-semibold text-[#222222]">
              No surveys match &ldquo;{searchQuery}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-3 min-h-[44px] rounded-[4px] border border-[#BFBFBF] px-4 py-2 text-sm font-semibold text-[#225A40] hover:bg-[#F2F2F2]"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredSurveys.map((survey) => {
              const titleText = survey.assetId.trim() || 'Untitled asset';
              const projectText = survey.projectName.trim() || 'Project name not set';

              return (
                <article
                  key={survey.id}
                  className="flex flex-col justify-between overflow-hidden rounded-[4px] border border-[#D5D9D5] bg-white"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-[#D5D9D5] bg-[#E9ECE9] px-4 py-2 text-xs font-bold text-[#222222]">
                      <span className="truncate">
                        {survey.testReference.trim() || 'No test ref'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#9A5B00] whitespace-nowrap shrink-0">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{formatSurveyStatusLabel(survey.status)}</span>
                      </span>
                    </div>

                    <div className="p-4">
                      <h2 className="text-base font-bold text-[#222222]">{titleText}</h2>
                      <p className="mt-0.5 text-sm text-[#4A544F]">{projectText}</p>

                      <dl className="mt-3 space-y-1.5 border-t border-[#E9ECE9] pt-3 text-xs text-[#444444]">
                        <div className="flex justify-between gap-2">
                          <dt className="font-semibold text-[#555555]">Workflow mode</dt>
                          <dd
                            className={`font-bold ${
                              survey.surveyMode === 'quick'
                                ? 'text-[#225A40]'
                                : 'text-[#222222]'
                            }`}
                          >
                            {formatSurveyModeLabel(survey.surveyMode)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="font-semibold text-[#555555]">Survey date</dt>
                          <dd className="tabular-nums font-medium text-[#222222]">
                            {formatUkDate(survey.surveyDate)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="font-semibold text-[#555555]">Tested by</dt>
                          <dd className="truncate font-medium text-[#222222]">
                            {survey.testedBy.trim() || '—'}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="font-semibold text-[#555555]">Location</dt>
                          <dd className="truncate font-medium text-[#222222]">
                            {survey.locationSection.trim() || '—'}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="font-semibold text-[#555555]">Updated</dt>
                          <dd className="tabular-nums text-[#555555]">
                            {formatUkDateTime(survey.updatedAt)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 border-t border-[#D5D9D5] bg-[#FAFAFA] px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenSurvey(survey.id)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#194430]"
                    >
                      <FolderOpen className="h-4 w-4" aria-hidden="true" />
                      <span>Open survey</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(survey)}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#D5D9D5] bg-white px-3 text-[#B42318] transition-colors hover:bg-[#FEF2F2]"
                      aria-label={`Delete survey ${titleText}`}
                      title="Delete survey"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Local Storage Notice */}
      <footer className="mt-8 border-t border-[#D5D9D5] pt-4 text-xs leading-relaxed text-[#555555]">
        Data is stored locally in this browser&apos;s IndexedDB. Clearing browser site data or
        uninstalling the app can permanently remove unexported drafts. Use{' '}
        <strong>Export backup</strong> regularly to save a local copy.
      </footer>

      {showModeChooser ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="choose-survey-mode-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-[4px] border border-[#BFBFBF] bg-white shadow-lg">
            <div className="flex items-center justify-between border-b-2 border-[#8EC63F] bg-[#225A40] px-4 py-3 text-white">
              <h2 id="choose-survey-mode-title" className="text-base font-bold">
                Select Survey Workflow Mode
              </h2>
              <button
                type="button"
                onClick={() => setShowModeChooser(false)}
                aria-label="Close mode selector"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[4px] text-white hover:bg-[#194430]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 p-4 sm:p-5">
              <p className="text-xs leading-relaxed text-[#4A544F]">
                Choose the workflow that matches the site task. Existing records
                always preserve their selected mode.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowModeChooser(false);
                    onCreateNew('quick');
                  }}
                  className="flex min-h-[120px] flex-col items-start justify-between rounded-[4px] border-2 border-[#225A40] bg-[#FAFAFA] p-4 text-left transition-colors hover:bg-[#F2F6F3]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#225A40]">
                      <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Quick Cover Survey</span>
                    </div>
                    <p className="text-xs font-semibold text-[#222222]">
                      Setup → Readings → Export
                    </p>
                    <p className="text-xs leading-relaxed text-[#4A544F]">
                      Streamlined routine cover measurements with instrument
                      verification. No survey zones or defect recording.
                    </p>
                  </div>
                  <span className="mt-3 text-xs font-bold text-[#225A40]">
                    Start Quick Survey →
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowModeChooser(false);
                    onCreateNew('detailed');
                  }}
                  className="flex min-h-[120px] flex-col items-start justify-between rounded-[4px] border border-[#BFBFBF] bg-white p-4 text-left transition-colors hover:border-[#225A40] hover:bg-[#FAFAFA]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#222222]">
                      <ClipboardCheck
                        className="h-4 w-4 shrink-0 text-[#225A40]"
                        aria-hidden="true"
                      />
                      <span>Detailed Investigation</span>
                    </div>
                    <p className="text-xs font-semibold text-[#222222]">
                      Setup → Readings → Defects → Review → Export
                    </p>
                    <p className="text-xs leading-relaxed text-[#4A544F]">
                      Full structural survey with zones, defect register,
                      photographs, and engineering review workflow.
                    </p>
                  </div>
                  <span className="mt-3 text-xs font-bold text-[#225A40]">
                    Start Detailed Investigation →
                  </span>
                </button>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#E9ECE9] bg-[#FAFAFA] px-4 py-3">
              <button
                type="button"
                onClick={() => setShowModeChooser(false)}
                className="min-h-[44px] rounded-[4px] border border-[#BFBFBF] bg-white px-4 py-2 text-sm font-semibold text-[#222222] hover:bg-[#E9ECE9]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete survey record?"
        message={
          pendingDelete
            ? `This will permanently remove the survey for "${
                pendingDelete.assetId.trim() || pendingDelete.projectName.trim() || 'Untitled survey'
              }" from this device.`
            : ''
        }
        confirmLabel="Delete survey"
        cancelLabel="Keep survey"
        destructive={true}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
