import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { buildCsvZipArchive, CsvFileArtifact } from '../services/csvExport';
import { generateSurveyPdfReport } from '../services/pdfReport';
import {
  loadSurveyExportBundle,
  SurveyExportBundle,
} from '../services/surveyExportData';
import { Survey, SurveyDraftInput } from '../types/survey';
import {
  formatSurveyModeLabel,
  formatSurveyStatusLabel,
  formatUkDate,
} from '../utils/formatting';
import { WorksheetSection } from './WorksheetPrimitives';

interface ExportWorkspaceProps {
  survey: Survey | null;
  draft: SurveyDraftInput;
  ensureSurveyPersisted: () => Promise<string>;
  onGoToReview: () => void;
  onGoToVerification: () => void;
  onGoToSetup: () => void;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function fetchMurphyLogoPngBytes(): Promise<Uint8Array | null> {
  try {
    const response = await fetch(
      `${import.meta.env.BASE_URL}assets/aistudio/murphy-logo_3e4a2712.png`
    );
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export const ExportWorkspace: React.FC<ExportWorkspaceProps> = ({
  survey,
  draft,
  ensureSurveyPersisted,
  onGoToReview,
  onGoToVerification,
  onGoToSetup,
}) => {
  const [bundle, setBundle] = useState<SurveyExportBundle | null>(null);
  const [csvArtifacts, setCsvArtifacts] = useState<CsvFileArtifact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingCsv, setIsGeneratingCsv] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const surveyId = survey ? survey.id : await ensureSurveyPersisted();
      const loadedBundle = await loadSurveyExportBundle(surveyId);
      const { artifacts } = buildCsvZipArchive(loadedBundle);
      setBundle(loadedBundle);
      setCsvArtifacts(artifacts);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to prepare survey data for export.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [survey?.id, survey?.updatedAt, ensureSurveyPersisted]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleGeneratePdf = async () => {
    if (!bundle) return;
    setIsGeneratingPdf(true);
    setExportNotice(null);
    setExportProgress(
      bundle.photos.length > 0
        ? `Building Murphy A4 PDF report and embedding ${bundle.photos.length} photograph(s)…`
        : 'Building Murphy A4 PDF report…'
    );
    try {
      // Reload fresh read-only snapshot right before export so output matches IndexedDB exactly
      const freshBundle = await loadSurveyExportBundle(bundle.survey.id);
      const logoBytes = await fetchMurphyLogoPngBytes();
      const result = await generateSurveyPdfReport(freshBundle, {
        logoPngBytes: logoBytes,
      });

      const pdfBlob = new Blob([new Uint8Array(result.pdfBytes)], {
        type: 'application/pdf',
      });
      triggerBlobDownload(pdfBlob, result.filename);

      setBundle(freshBundle);
      setExportNotice({
        type: 'success',
        text: `PDF report downloaded (${result.filename}, ${result.pageCount} page${
          result.pageCount === 1 ? '' : 's'
        }). Survey and review status remain unchanged.`,
      });
    } catch (err) {
      setExportNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to generate PDF report in this browser.',
      });
    } finally {
      setExportProgress(null);
      setIsGeneratingPdf(false);
    }
  };

  const handleExportCsvZip = async () => {
    if (!bundle) return;
    setIsGeneratingCsv(true);
    setExportNotice(null);
    setExportProgress('Preparing UTF-8 CSV files and packaging ZIP archive…');
    try {
      const freshBundle = await loadSurveyExportBundle(bundle.survey.id);
      const { zipBytes, zipFilename, artifacts } = buildCsvZipArchive(freshBundle);

      const zipBlob = new Blob([new Uint8Array(zipBytes)], {
        type: 'application/zip',
      });
      triggerBlobDownload(zipBlob, zipFilename);

      setBundle(freshBundle);
      setCsvArtifacts(artifacts);
      setExportNotice({
        type: 'success',
        text: `CSV ZIP archive downloaded (${zipFilename}, ${artifacts.length} CSV files).`,
      });
    } catch (err) {
      setExportNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to generate CSV ZIP archive.',
      });
    } finally {
      setExportProgress(null);
      setIsGeneratingCsv(false);
    }
  };

  const handleDownloadSingleCsv = (artifact: CsvFileArtifact) => {
    setExportNotice(null);
    try {
      const csvBlob = new Blob([artifact.content], {
        type: 'text/csv;charset=utf-8',
      });
      triggerBlobDownload(csvBlob, artifact.filename);
      setExportNotice({
        type: 'success',
        text: `Downloaded ${artifact.filename} (${artifact.rowCount} data row${
          artifact.rowCount === 1 ? '' : 's'
        }).`,
      });
    } catch (err) {
      setExportNotice({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to download CSV file.',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
        <div className="rounded-[4px] border border-[#D5D9D5] bg-white p-6 text-sm text-[#4A544F]">
          Preparing offline PDF and CSV export summary…
        </div>
      </div>
    );
  }

  if (loadError || !bundle) {
    return (
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
        <div
          role="alert"
          className="rounded-[4px] border border-[#B42318] bg-white p-4 text-sm font-semibold text-[#B42318]"
        >
          {loadError ?? 'Survey data is not available for export.'}
        </div>
      </div>
    );
  }

  const {
    survey: currentSurvey,
    zones,
    readings,
    defects,
    photos,
    reviews,
    reviewSummary,
    reportReference,
  } = bundle;
  const { verificationEvaluation, readingSummary, countsBySeverity } =
    reviewSummary;

  const isQuickMode = currentSurvey.surveyMode === 'quick';
  const isDraftOrUnreviewed =
    currentSurvey.status === 'draft' ||
    (!isQuickMode && !reviewSummary.latestReview);
  const hasHighWarnings =
    verificationEvaluation.preSurveyHoldPointActive ||
    verificationEvaluation.postSurveyUnsatisfactory ||
    verificationEvaluation.isCalibrationExpired ||
    (!isQuickMode && reviewSummary.isLatestReviewStale) ||
    readingSummary.belowThresholdCount > 0 ||
    readingSummary.unreliableCount > 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 pb-24 sm:px-6 md:pb-8">
      {/* Section 1: Survey Completeness & Export Warnings */}
      <WorksheetSection
        title="SURVEY COMPLETENESS & EXPORT CHECKS"
        subtitle={`${formatSurveyModeLabel(currentSurvey.surveyMode)} · Report Ref: ${reportReference}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">Survey status</p>
              <p className="mt-1 text-base font-bold text-[#222222]">
                {formatSurveyStatusLabel(currentSurvey.status)}
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                {formatSurveyModeLabel(currentSurvey.surveyMode)}
              </p>
            </div>

            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">Records included</p>
              {isQuickMode ? (
                <>
                  <p className="mt-1 text-base font-bold text-[#222222] tabular-nums">
                    {readings.length} reading{readings.length === 1 ? '' : 's'}
                  </p>
                  <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
                    {readingSummary.belowThresholdCount} below threshold ·{' '}
                    {readingSummary.unreliableCount} unreliable
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1 text-base font-bold text-[#222222] tabular-nums">
                    {readings.length} readings · {defects.length} defects
                  </p>
                  <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
                    {zones.length} zones · {photos.length} photos · {reviews.length}{' '}
                    reviews
                  </p>
                </>
              )}
            </div>

            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">
                Verification &amp; calibration
              </p>
              <p
                className={`mt-1 text-base font-bold ${
                  verificationEvaluation.preSurveyHoldPointActive ||
                  verificationEvaluation.isCalibrationExpired ||
                  verificationEvaluation.postSurveyUnsatisfactory
                    ? 'text-[#B42318]'
                    : verificationEvaluation.hasAnyFlag
                    ? 'text-[#9A5B00]'
                    : 'text-[#225A40]'
                }`}
              >
                {verificationEvaluation.preSurveyHoldPointActive ||
                verificationEvaluation.isCalibrationExpired ||
                verificationEvaluation.postSurveyUnsatisfactory
                  ? 'Hold point / Flagged'
                  : verificationEvaluation.hasAnyFlag
                  ? 'Incomplete checks'
                  : 'Verified'}
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                Included transparently in exports
              </p>
            </div>

            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">
                {isQuickMode ? 'Open checks' : 'Review findings'}
              </p>
              <p className="mt-1 text-base font-bold text-[#222222] tabular-nums">
                {countsBySeverity.high} high · {countsBySeverity.medium} medium
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                {isQuickMode
                  ? 'Setup, calibration & reading flags'
                  : reviewSummary.isLatestReviewStale
                  ? 'Review outdated (data changed)'
                  : reviewSummary.latestReview
                  ? `Latest: ${reviewSummary.latestReview.reviewRef}`
                  : 'No review entry recorded'}
              </p>
            </div>
          </div>

          {/* Prominent Draft / Hold Point / Stale Review Warning */}
          {isDraftOrUnreviewed || hasHighWarnings || countsBySeverity.medium > 0 ? (
            <div
              role="status"
              className={`rounded-[4px] border p-4 ${
                hasHighWarnings
                  ? 'border-[#B42318] bg-[#FEF2F2]'
                  : 'border-[#9A5B00] bg-[#FFFBEB]'
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-2.5">
                  {hasHighWarnings ? (
                    <ShieldAlert
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#B42318]"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#9A5B00]"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1 text-xs leading-relaxed text-[#222222]">
                    <p
                      className={`text-sm font-bold ${
                        hasHighWarnings ? 'text-[#B42318]' : 'text-[#9A5B00]'
                      }`}
                    >
                      Draft &amp; outstanding item warnings will be stamped on
                      exports
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {currentSurvey.status === 'draft' ? (
                        <li>
                          Survey status is <strong>Draft</strong> (survey date{' '}
                          {formatUkDate(draft.surveyDate)}).
                        </li>
                      ) : null}
                      {verificationEvaluation.preSurveyHoldPointActive ? (
                        <li>
                          Pre-survey instrument verification check is{' '}
                          {verificationEvaluation.preSurveyUnsatisfactory
                            ? 'Unsatisfactory'
                            : 'Not Completed'}
                          .
                        </li>
                      ) : null}
                      {verificationEvaluation.isCalibrationExpired ? (
                        <li>
                          Instrument calibration expiry date has passed.
                        </li>
                      ) : null}
                      {!isQuickMode && reviewSummary.isLatestReviewStale ? (
                        <li>
                          Latest engineering review is outdated because survey
                          data changed afterwards.
                        </li>
                      ) : null}
                      {readingSummary.belowThresholdCount > 0 ||
                      readingSummary.unreliableCount > 0 ||
                      readingSummary.questionableCount > 0 ? (
                        <li>
                          Reading flags: {readingSummary.belowThresholdCount}{' '}
                          below threshold, {readingSummary.unreliableCount}{' '}
                          unreliable, {readingSummary.questionableCount}{' '}
                          questionable.
                        </li>
                      ) : null}
                      {countsBySeverity.medium > 0 ? (
                        <li>
                          {countsBySeverity.medium} medium completeness or
                          follow-up item(s) remain open.
                        </li>
                      ) : null}
                    </ul>
                    <p className="pt-1 font-semibold text-[#4A544F]">
                      Incomplete surveys can still be exported. All raw readings,
                      hold points, and limitations are preserved without altering
                      survey status.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 sm:flex-col sm:shrink-0">
                  <button
                    type="button"
                    onClick={isQuickMode ? onGoToVerification : onGoToReview}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3.5 py-2 text-xs font-bold text-[#225A40] hover:bg-[#E9ECE9] whitespace-nowrap"
                  >
                    <span>
                      {isQuickMode ? 'Instrument Checks' : 'Inspect Review'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onGoToSetup}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3.5 py-2 text-xs font-semibold text-[#222222] hover:bg-[#E9ECE9] whitespace-nowrap"
                  >
                    <span>Edit Setup</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-[4px] border border-[#225A40] bg-[#FAFAFA] p-3.5 text-sm font-semibold text-[#225A40]">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                Verification checks and survey setup details are populated and
                ready for export.
              </span>
            </div>
          )}
        </div>
      </WorksheetSection>

      {/* Progress & Status Feedback */}
      {exportProgress ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[4px] border border-[#225A40] bg-white px-4 py-3 text-sm font-semibold text-[#225A40]"
        >
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          <span>{exportProgress}</span>
        </div>
      ) : null}

      {exportNotice ? (
        <div
          role={exportNotice.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-[4px] border bg-white px-4 py-3 text-sm ${
            exportNotice.type === 'error'
              ? 'border-[#B42318] text-[#B42318]'
              : 'border-[#225A40] text-[#225A40]'
          }`}
        >
          <div className="flex items-start gap-2 font-semibold">
            {exportNotice.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{exportNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="min-h-[36px] px-2 text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Section 2: PDF & CSV Exports */}
      <WorksheetSection
        title="REPORT & DATA EXPORTS"
        subtitle="Generated 100% offline from local IndexedDB records"
      >
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Generate PDF Report */}
          <div className="flex flex-col justify-between rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-4 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-[#225A40]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[#222222]">
                  Murphy A4 PDF Report
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-[#4A544F]">
                {isQuickMode
                  ? 'Generates a streamlined Murphy Quick Cover Survey A4 report: logo header, project/asset details, instrument calibration and verification checks, reading statistics and measurement table, screening warnings, limitations, and page numbering.'
                  : 'Generates a formatted A4 report echoing the Murphy worksheet: logo header, project/survey metadata, zones, instrument calibration and verification checks, reading statistics and full measurement table, defects with embedded photographs, engineering review history, warnings, and page numbering.'}
              </p>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={isGeneratingPdf || isGeneratingCsv}
                onClick={() => {
                  void handleGeneratePdf();
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60"
              >
                {isGeneratingPdf ? (
                  <Loader2
                    className="h-5 w-5 animate-spin text-[#8EC63F]"
                    aria-hidden="true"
                  />
                ) : (
                  <FileText
                    className="h-5 w-5 text-[#8EC63F]"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {isGeneratingPdf
                    ? 'Generating PDF Report…'
                    : 'Generate PDF Report'}
                </span>
              </button>
              <p className="text-[11px] text-[#555555]">
                Screening flags identify readings for engineering review only;
                they are not automated compliance decisions.
              </p>
            </div>
          </div>

          {/* Export CSV Data */}
          <div className="flex flex-col justify-between rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-4 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet
                  className="h-5 w-5 text-[#225A40]"
                  aria-hidden="true"
                />
                <h3 className="text-base font-bold text-[#222222]">
                  Structured CSV Data
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-[#4A544F]">
                Exports Excel-compatible UTF-8 CSV files with stable IDs, UK
                dates (DD/MM/YYYY), explicit mm units, and spreadsheet
                formula-injection protection across{' '}
                {isQuickMode
                  ? `all ${csvArtifacts.length} Quick Survey tables`
                  : `all ${csvArtifacts.length} survey tables`}
                .
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                disabled={isGeneratingPdf || isGeneratingCsv}
                onClick={() => {
                  void handleExportCsvZip();
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60"
              >
                {isGeneratingCsv ? (
                  <Loader2
                    className="h-5 w-5 animate-spin text-[#8EC63F]"
                    aria-hidden="true"
                  />
                ) : (
                  <Archive
                    className="h-5 w-5 text-[#8EC63F]"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {isGeneratingCsv
                    ? 'Preparing CSV Archive…'
                    : 'Export CSV Data (ZIP Bundle)'}
                </span>
              </button>

              <div className="border-t border-[#D5D9D5] pt-3">
                <p className="mb-2 text-xs font-bold text-[#4A544F]">
                  Or download individual CSV tables:
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {csvArtifacts.map((artifact) => (
                    <button
                      key={artifact.id}
                      type="button"
                      onClick={() => handleDownloadSingleCsv(artifact)}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-left text-xs font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9]"
                    >
                      <span className="truncate">{artifact.label}</span>
                      <span className="inline-flex items-center gap-1 text-[#225A40] tabular-nums shrink-0">
                        <span>({artifact.rowCount})</span>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </WorksheetSection>
    </div>
  );
};
