import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Info,
  ShieldAlert,
} from 'lucide-react';
import {
  evaluateSurveyReview,
  ReviewFinding,
  ReviewFindingSeverity,
} from '../services/reviewAssessment';
import {
  createDefaultInstrumentVerification,
  defectRepository,
  engineeringReviewRepository,
  photoRepository,
  readingRepository,
  verificationRepository,
  zoneRepository,
} from '../services/surveyRepository';
import {
  CoverReading,
  Defect,
  DefectPhoto,
  EngineeringReviewEntry,
  EngineeringReviewOutcome,
  InstrumentVerification,
  ReviewNavigationTarget,
  Survey,
  SurveyDraftInput,
  SurveyZone,
} from '../types/survey';
import {
  formatEngineeringReviewOutcomeLabel,
  formatUkDate,
  formatUkDateTime,
  getTodayIsoDate,
} from '../utils/formatting';
import {
  EngineeringReviewFieldErrors,
  validateEngineeringReviewRaw,
} from '../utils/validation';
import { WorksheetField, WorksheetSection } from './WorksheetPrimitives';

interface ReviewWorkspaceProps {
  survey: Survey | null;
  draft: SurveyDraftInput;
  ensureSurveyPersisted: () => Promise<string>;
  onSurveyMutated: () => Promise<void>;
  onNavigateTarget: (target: ReviewNavigationTarget) => void;
  focusSection?: 'engineering-review' | null;
  onClearFocusSection?: () => void;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none';

const OUTCOME_OPTIONS: ReadonlyArray<{
  value: EngineeringReviewOutcome;
  label: string;
}> = [
  { value: 'draft', label: 'Draft' },
  { value: 'ready_for_review', label: 'Ready for Review' },
  {
    value: 'further_investigation_required',
    label: 'Further Investigation Required',
  },
  { value: 'reviewed', label: 'Reviewed' },
];

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  survey,
  draft,
  ensureSurveyPersisted,
  onSurveyMutated,
  onNavigateTarget,
  focusSection,
  onClearFocusSection,
}) => {
  const [zones, setZones] = useState<SurveyZone[]>([]);
  const [readings, setReadings] = useState<CoverReading[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [photos, setPhotos] = useState<DefectPhoto[]>([]);
  const [reviews, setReviews] = useState<EngineeringReviewEntry[]>([]);
  const [verification, setVerification] = useState<InstrumentVerification>(() =>
    createDefaultInstrumentVerification('')
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Dashboard severity filter
  const [severityFilter, setSeverityFilter] = useState<
    'all' | ReviewFindingSeverity
  >('all');

  // Engineering review entry form state
  const [reviewerName, setReviewerName] = useState<string>(
    survey?.checkedBy ?? draft.checkedBy ?? ''
  );
  const [reviewDate, setReviewDate] = useState<string>(getTodayIsoDate());
  const [reviewOutcome, setReviewOutcome] =
    useState<EngineeringReviewOutcome>('ready_for_review');
  const [reviewComments, setReviewComments] = useState<string>('');
  const [reviewFollowUpActions, setReviewFollowUpActions] = useState<string>('');
  const [reviewErrors, setReviewErrors] = useState<EngineeringReviewFieldErrors>(
    {}
  );
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const engineeringReviewSectionRef = useRef<HTMLDivElement | null>(null);

  const effectiveSurvey = useMemo(
    () =>
      survey ?? {
        ...draft,
        id: 'unsaved-draft',
        schemaVersion: 5,
        createdAt: '',
        updatedAt: '',
      },
    [survey, draft]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const surveyId = survey ? survey.id : await ensureSurveyPersisted();
      const [
        ensuredZones,
        loadedReadings,
        loadedDefects,
        loadedPhotos,
        loadedVerification,
        loadedReviews,
      ] = await Promise.all([
        zoneRepository.ensureDefaultsForSurvey(surveyId, draft.surveyedFace),
        readingRepository.listBySurvey(surveyId),
        defectRepository.listBySurvey(surveyId),
        photoRepository.listBySurvey(surveyId),
        verificationRepository.getOrDefault(surveyId),
        engineeringReviewRepository.listBySurvey(surveyId),
      ]);

      setZones(ensuredZones);
      setReadings(loadedReadings);
      setDefects(loadedDefects);
      setPhotos(loadedPhotos);
      setVerification(loadedVerification);
      setReviews(loadedReviews);

      if (loadedReviews[0]) {
        setReviewerName(
          (prev) =>
            prev.trim() ||
            loadedReviews[0].reviewerName ||
            draft.checkedBy.trim() ||
            ''
        );
        setReviewOutcome(loadedReviews[0].outcome);
      } else {
        setReviewerName((prev) => prev.trim() || draft.checkedBy.trim() || '');
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load review and instrument verification data.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [survey?.id, ensureSurveyPersisted, draft.surveyedFace, draft.checkedBy]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (isLoading || focusSection !== 'engineering-review') return;
    const targetEl = engineeringReviewSectionRef.current;
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    onClearFocusSection?.();
  }, [isLoading, focusSection, onClearFocusSection]);

  const reviewSummary = useMemo(
    () =>
      evaluateSurveyReview({
        survey: effectiveSurvey,
        verification,
        zones,
        readings,
        defects,
        photos,
        reviews,
      }),
    [effectiveSurvey, verification, zones, readings, defects, photos, reviews]
  );

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewNotice(null);

    const errors = validateEngineeringReviewRaw({
      reviewerName,
      reviewDate,
      outcome: reviewOutcome,
      comments: reviewComments,
      followUpActions: reviewFollowUpActions,
    });
    setReviewErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmittingReview(true);
    try {
      const surveyId = survey ? survey.id : await ensureSurveyPersisted();

      const created = await engineeringReviewRepository.create(surveyId, {
        reviewerName,
        reviewDate,
        outcome: reviewOutcome,
        comments: reviewComments,
        followUpActions: reviewFollowUpActions,
      });

      setReviews((prev) => [created, ...prev]);
      setReviewComments('');
      setReviewFollowUpActions('');
      setReviewNotice(
        `${created.reviewRef} recorded as "${formatEngineeringReviewOutcomeLabel(
          created.outcome
        )}". Review history preserved.`
      );
      await onSurveyMutated();
    } catch (err) {
      setReviewNotice(
        err instanceof Error ? err.message : 'Unable to save engineering review.'
      );
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleInternalOrExternalNavigation = (target: ReviewNavigationTarget) => {
    if (target.tab === 'review') {
      engineeringReviewSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return;
    }
    onNavigateTarget(target);
  };

  const visibleFindings = useMemo(() => {
    if (severityFilter === 'all') return reviewSummary.findings;
    return reviewSummary.findings.filter((f) => f.severity === severityFilter);
  }, [reviewSummary.findings, severityFilter]);

  const groupedFindings: ReadonlyArray<{
    severity: ReviewFindingSeverity;
    heading: string;
    items: ReviewFinding[];
  }> = useMemo(() => {
    const groups: Array<{
      severity: ReviewFindingSeverity;
      heading: string;
      items: ReviewFinding[];
    }> = [
      {
        severity: 'high',
        heading: 'High — Engineer review & hold points',
        items: visibleFindings.filter((f) => f.severity === 'high'),
      },
      {
        severity: 'medium',
        heading: 'Medium — Incomplete details & follow-up actions',
        items: visibleFindings.filter((f) => f.severity === 'medium'),
      },
      {
        severity: 'low',
        heading: 'Advisory — Completeness notes',
        items: visibleFindings.filter((f) => f.severity === 'low'),
      },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [visibleFindings]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
        <div className="rounded-[4px] border border-[#D5D9D5] bg-white p-6 text-sm text-[#4A544F]">
          Loading survey review and review history…
        </div>
      </div>
    );
  }

  const { verificationEvaluation } = reviewSummary;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 pb-24 sm:px-6 md:pb-8">
      {loadError ? (
        <div
          role="alert"
          className="rounded-[4px] border border-[#B42318] bg-white p-4 text-sm font-semibold text-[#B42318]"
        >
          {loadError}
        </div>
      ) : null}

      {/* Pre-use Hold Point / Calibration Advisory */}
      {verificationEvaluation.preSurveyHoldPointActive ||
      verificationEvaluation.isCalibrationExpired ||
      verificationEvaluation.postSurveyUnsatisfactory ? (
        <div
          role="status"
          className="rounded-[4px] border border-[#B42318] bg-white p-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-[#B42318]"
                aria-hidden="true"
              />
              <div className="space-y-1 text-sm">
                <p className="font-bold text-[#B42318]">
                  Instrument Verification Hold Point Active
                </p>
                <p className="text-xs leading-relaxed text-[#222222]">
                  {verificationEvaluation.preSurveyUnsatisfactory
                    ? 'Pre-survey check is marked Unsatisfactory.'
                    : verificationEvaluation.preSurveyHoldPointActive
                    ? 'Pre-survey verification check has not been completed as Satisfactory.'
                    : null}{' '}
                  {verificationEvaluation.isCalibrationExpired
                    ? `Calibration expiry date (${formatUkDate(
                        verification.calibrationExpiryDate
                      )}) has passed.`
                    : null}{' '}
                  {verificationEvaluation.postSurveyUnsatisfactory
                    ? 'Post-survey verification check is marked Unsatisfactory.'
                    : null}{' '}
                  All recorded readings remain preserved in local storage, but
                  quantitative assessments require satisfactory instrument
                  verification and engineering review.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigateTarget({ tab: 'setup', section: 'instrument' })
              }
              className="min-h-[44px] rounded-[4px] border border-[#B42318] bg-white px-3.5 py-2 text-xs font-bold text-[#B42318] hover:bg-[#FEF2F2] whitespace-nowrap shrink-0"
            >
              Open instrument checks
            </button>
          </div>
        </div>
      ) : null}

      {/* Stale Review Alert Banner */}
      {reviewSummary.isLatestReviewStale && reviewSummary.latestReview ? (
        <div
          role="alert"
          className="rounded-[4px] border border-[#9A5B00] bg-white p-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-[#9A5B00]"
                aria-hidden="true"
              />
              <div className="space-y-1 text-sm">
                <p className="font-bold text-[#9A5B00]">
                  Previous review flagged: underlying survey data has changed
                </p>
                <p className="text-xs leading-relaxed text-[#222222]">
                  {reviewSummary.latestReview.reviewRef} (
                  {formatEngineeringReviewOutcomeLabel(
                    reviewSummary.latestReview.outcome
                  )}{' '}
                  on {formatUkDate(reviewSummary.latestReview.reviewDate)} by{' '}
                  {reviewSummary.latestReview.reviewerName}) was recorded before
                  subsequent edits to setup, verification checks, readings,
                  defects, or photographs. Record an updated review entry after
                  re-checking the findings below.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                engineeringReviewSectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                })
              }
              className="min-h-[44px] rounded-[4px] border border-[#9A5B00] bg-white px-3.5 py-2 text-xs font-bold text-[#9A5B00] hover:bg-[#FFFBEB] whitespace-nowrap shrink-0"
            >
              Update engineering review
            </button>
          </div>
        </div>
      ) : null}

      {/* Section 1: SURVEY REVIEW DASHBOARD */}
      <WorksheetSection
        title="SURVEY REVIEW DASHBOARD"
        subtitle="Supports engineering judgement — does not determine structural compliance"
      >
        <div className="space-y-4">
          {/* 4-column Summary Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">High severity</p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  reviewSummary.countsBySeverity.high > 0
                    ? 'text-[#B42318]'
                    : 'text-[#225A40]'
                }`}
              >
                {reviewSummary.countsBySeverity.high}
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                Hold points, below-threshold, unreliable &amp; investigation items
              </p>
            </div>

            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">
                Medium / incomplete
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  reviewSummary.countsBySeverity.medium > 0
                    ? 'text-[#9A5B00]'
                    : 'text-[#225A40]'
                }`}
              >
                {reviewSummary.countsBySeverity.medium}
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                Missing setup, post-checks, questionable &amp; open follow-ups
              </p>
            </div>

            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">
                Flagged readings
              </p>
              <p className="mt-1 text-xl font-bold text-[#222222] tabular-nums">
                {reviewSummary.readingSummary.belowThresholdCount +
                  reviewSummary.readingSummary.questionableCount +
                  reviewSummary.readingSummary.unreliableCount}{' '}
                <span className="text-xs font-semibold text-[#4A544F]">
                  of {reviewSummary.readingSummary.totalCount}
                </span>
              </p>
              <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
                {reviewSummary.readingSummary.belowThresholdCount} below ·{' '}
                {reviewSummary.readingSummary.questionableCount} quest. ·{' '}
                {reviewSummary.readingSummary.unreliableCount} unrel.
              </p>
            </div>

            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
              <p className="text-xs font-bold text-[#4A544F]">
                Open defect actions
              </p>
              <p className="mt-1 text-2xl font-bold text-[#222222] tabular-nums">
                {reviewSummary.outstandingDefectActionsCount}
              </p>
              <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
                {reviewSummary.furtherInvestigationDefectsCount} marked further
                investigation
              </p>
            </div>
          </div>

          {/* Severity Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E9ECE9] pt-3">
            <div
              role="group"
              aria-label="Filter findings by severity"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  {
                    id: 'all',
                    label: `All (${reviewSummary.countsBySeverity.total})`,
                  },
                  {
                    id: 'high',
                    label: `High (${reviewSummary.countsBySeverity.high})`,
                  },
                  {
                    id: 'medium',
                    label: `Medium (${reviewSummary.countsBySeverity.medium})`,
                  },
                  {
                    id: 'low',
                    label: `Advisory (${reviewSummary.countsBySeverity.low})`,
                  },
                ] as const
              ).map((tab) => {
                const active = severityFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSeverityFilter(tab.id)}
                    aria-pressed={active}
                    className={`min-h-[40px] rounded-[4px] border px-3 py-1.5 text-xs font-bold transition-colors tabular-nums ${
                      active
                        ? 'border-[#225A40] bg-[#225A40] text-white'
                        : 'border-[#BFBFBF] bg-white text-[#222222] hover:bg-[#E9ECE9]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-[#4A544F]">
              Screening threshold:{' '}
              <strong className="text-[#222222] tabular-nums">
                {reviewSummary.thresholdMm !== null
                  ? `${reviewSummary.thresholdMm} mm`
                  : 'Not set'}
              </strong>
            </p>
          </div>

          {/* Grouped Findings */}
          {reviewSummary.findings.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-[4px] border border-[#225A40] bg-[#FAFAFA] p-4 text-sm text-[#225A40]">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold">
                  All completeness and verification checks satisfied
                </p>
                <p className="mt-0.5 text-xs text-[#222222]">
                  No missing setup details, verification flags, flagged readings,
                  or open defect follow-up actions detected. Engineering
                  judgement remains required before concluding the review.
                </p>
              </div>
            </div>
          ) : groupedFindings.length === 0 ? (
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-4 text-sm text-[#4A544F]">
              No findings in the selected severity group.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedFindings.map((group) => (
                <div key={group.severity} className="space-y-2">
                  <h3
                    className={`text-xs font-bold tracking-wide ${
                      group.severity === 'high'
                        ? 'text-[#B42318]'
                        : group.severity === 'medium'
                        ? 'text-[#9A5B00]'
                        : 'text-[#4A544F]'
                    }`}
                  >
                    {group.heading}
                  </h3>
                  <div className="divide-y divide-[#E9ECE9] rounded-[4px] border border-[#D5D9D5] bg-white">
                    {group.items.map((finding) => (
                      <div
                        key={finding.id}
                        className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-2.5">
                          {finding.severity === 'high' ? (
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#B42318]"
                              aria-hidden="true"
                            />
                          ) : finding.severity === 'medium' ? (
                            <AlertTriangle
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5B00]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Info
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#4A544F]"
                              aria-hidden="true"
                            />
                          )}
                          <div className="space-y-0.5">
                            <p className="text-sm font-bold text-[#222222]">
                              {finding.title}
                            </p>
                            <p className="text-xs leading-relaxed text-[#4A544F]">
                              {finding.detail}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            handleInternalOrExternalNavigation(finding.target)
                          }
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-[#FAFAFA] px-3 py-2 text-xs font-bold text-[#225A40] transition-colors hover:bg-[#E9ECE9] sm:shrink-0 whitespace-nowrap"
                        >
                          <span>{finding.actionLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </WorksheetSection>

      {/* Section 2: ENGINEERING REVIEW */}
      <div ref={engineeringReviewSectionRef} id="engineering-review-section">
        <WorksheetSection
          title="ENGINEERING REVIEW"
          subtitle="Record engineering disposition & preserve chronological review history"
        >
          <div className="space-y-6">
            {/* Current Disposition Bar */}
            <div className="flex flex-col gap-2 rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-[#4A544F]">
                  Current Recorded Outcome
                </p>
                <p className="text-base font-bold text-[#222222]">
                  {reviewSummary.latestReview
                    ? `${formatEngineeringReviewOutcomeLabel(
                        reviewSummary.latestReview.outcome
                      )} (${reviewSummary.latestReview.reviewRef})`
                    : 'No engineering review entry recorded yet'}
                </p>
              </div>
              <div className="text-xs font-semibold">
                {reviewSummary.latestReview ? (
                  reviewSummary.isLatestReviewStale ? (
                    <span className="inline-flex items-center gap-1.5 text-[#9A5B00]">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Data modified since latest review</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[#225A40]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Matches current survey data</span>
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[#4A544F]">
                    <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Awaiting initial review entry</span>
                  </span>
                )}
              </div>
            </div>

            {/* New Review Entry Form */}
            <form
              onSubmit={(e) => {
                void handleSubmitReview(e);
              }}
              noValidate
              className="space-y-4 rounded-[4px] border border-[#D5D9D5] bg-white p-4"
            >
              <div className="flex items-center gap-2 border-b border-[#E9ECE9] pb-2.5">
                <ClipboardCheck
                  className="h-4 w-4 text-[#225A40]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-[#222222]">
                  Record Review Entry
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <WorksheetField
                  id="review-reviewer"
                  label="Reviewer Name"
                  required={true}
                  error={reviewErrors.reviewerName}
                >
                  <input
                    id="review-reviewer"
                    type="text"
                    value={reviewerName}
                    onChange={(e) => {
                      setReviewerName(e.target.value);
                      if (reviewErrors.reviewerName) {
                        setReviewErrors((prev) => ({
                          ...prev,
                          reviewerName: undefined,
                        }));
                      }
                    }}
                    placeholder="Reviewing engineer name"
                    className={INPUT_CLASS}
                  />
                </WorksheetField>

                <WorksheetField
                  id="review-date"
                  label="Review Date"
                  required={true}
                  hint={
                    reviewDate
                      ? `UK format: ${formatUkDate(reviewDate)}`
                      : undefined
                  }
                  error={reviewErrors.reviewDate}
                >
                  <input
                    id="review-date"
                    type="date"
                    value={reviewDate}
                    onChange={(e) => {
                      setReviewDate(e.target.value);
                      if (reviewErrors.reviewDate) {
                        setReviewErrors((prev) => ({
                          ...prev,
                          reviewDate: undefined,
                        }));
                      }
                    }}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </WorksheetField>
              </div>

              <div>
                <span className="mb-1.5 block rounded-[3px] border border-[#D5D9D5] bg-[#E9ECE9] px-2.5 py-1.5 text-sm font-bold text-[#222222]">
                  Review Outcome <span className="text-[#B42318]">*</span>
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {OUTCOME_OPTIONS.map((opt) => {
                    const selected = reviewOutcome === opt.value;
                    const activeStyle =
                      opt.value === 'further_investigation_required'
                        ? 'border-[#B42318] bg-[#B42318] text-white'
                        : opt.value === 'reviewed'
                        ? 'border-[#225A40] bg-[#225A40] text-white'
                        : opt.value === 'ready_for_review'
                        ? 'border-[#9A5B00] bg-[#9A5B00] text-white'
                        : 'border-[#225A40] bg-[#4A544F] text-white';
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setReviewOutcome(opt.value)}
                        aria-pressed={selected}
                        className={`min-h-[44px] rounded-[4px] border px-3 py-2 text-xs font-bold transition-colors ${
                          selected
                            ? activeStyle
                            : 'border-[#BFBFBF] bg-white text-[#222222] hover:bg-[#E9ECE9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <WorksheetField
                  id="review-comments"
                  label="Engineering Comments"
                  error={reviewErrors.comments}
                >
                  <textarea
                    id="review-comments"
                    rows={3}
                    value={reviewComments}
                    onChange={(e) => {
                      setReviewComments(e.target.value);
                      if (reviewErrors.comments) {
                        setReviewErrors((prev) => ({
                          ...prev,
                          comments: undefined,
                        }));
                      }
                    }}
                    placeholder="Record engineering assessment notes, assumptions, or limitations observed…"
                    className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none"
                  />
                </WorksheetField>

                <WorksheetField
                  id="review-followup"
                  label="Follow-up Actions"
                >
                  <textarea
                    id="review-followup"
                    rows={3}
                    value={reviewFollowUpActions}
                    onChange={(e) => {
                      setReviewFollowUpActions(e.target.value);
                      if (reviewErrors.comments) {
                        setReviewErrors((prev) => ({
                          ...prev,
                          comments: undefined,
                        }));
                      }
                    }}
                    placeholder="Specify intrusive breakout, structural check, re-measurement, or monitoring actions…"
                    className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none"
                  />
                </WorksheetField>
              </div>

              {reviewNotice ? (
                <div
                  role="status"
                  className="rounded-[4px] border border-[#225A40] bg-[#FAFAFA] px-4 py-2.5 text-sm font-semibold text-[#225A40]"
                >
                  {reviewNotice}
                </div>
              ) : null}

              <div className="flex flex-col gap-3 border-t border-[#E9ECE9] pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[#4A544F]">
                  Review outcomes document engineering judgement only and never
                  automatically determine structural compliance or approval.
                </p>
                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <ClipboardCheck
                    className="h-4 w-4 text-[#8EC63F]"
                    aria-hidden="true"
                  />
                  <span>
                    {isSubmittingReview
                      ? 'Recording…'
                      : 'Record engineering review'}
                  </span>
                </button>
              </div>
            </form>

            {/* Review History */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#222222]">
                  <History className="h-4 w-4 text-[#225A40]" aria-hidden="true" />
                  <span>Review History ({reviews.length})</span>
                </h3>
              </div>

              {reviews.length === 0 ? (
                <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-5 text-center text-xs text-[#4A544F]">
                  No engineering review entries recorded yet. Use the form above
                  to log Draft, Ready for Review, Further Investigation
                  Required, or Reviewed entries.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {reviews.map((entry, idx) => {
                    const isEntryStale =
                      entry.dataFingerprint !== reviewSummary.currentFingerprint;
                    const isLatest = idx === 0;
                    return (
                      <article
                        key={entry.id}
                        className="overflow-hidden rounded-[4px] border border-[#D5D9D5] bg-white"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D9D5] bg-[#E9ECE9] px-3.5 py-2 text-xs text-[#222222]">
                          <span className="font-bold tabular-nums">
                            {entry.reviewRef} ·{' '}
                            {formatEngineeringReviewOutcomeLabel(entry.outcome)}
                            {isLatest ? ' (Latest)' : ''}
                          </span>
                          <span className="font-medium text-[#4A544F] tabular-nums">
                            {formatUkDate(entry.reviewDate)} ·{' '}
                            {entry.reviewerName}
                          </span>
                        </div>

                        <div className="space-y-2 p-3.5 text-xs">
                          {isEntryStale ? (
                            <p className="inline-flex items-center gap-1.5 font-bold text-[#9A5B00]">
                              <AlertTriangle
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                Flagged: underlying survey data changed after this
                                review entry
                              </span>
                            </p>
                          ) : (
                            <p className="inline-flex items-center gap-1.5 font-bold text-[#225A40]">
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Matches current survey data</span>
                            </p>
                          )}

                          {entry.comments.trim() ? (
                            <p className="text-sm leading-relaxed text-[#222222]">
                              <strong className="text-xs text-[#4A544F]">
                                Comments:{' '}
                              </strong>
                              {entry.comments}
                            </p>
                          ) : null}

                          {entry.followUpActions.trim() ? (
                            <p className="text-xs leading-relaxed text-[#222222]">
                              <strong className="text-[#4A544F]">
                                Follow-up actions:{' '}
                              </strong>
                              {entry.followUpActions}
                            </p>
                          ) : null}

                          <p className="text-[11px] text-[#555555] tabular-nums">
                            Logged {formatUkDateTime(entry.createdAt)}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </WorksheetSection>
      </div>
    </div>
  );
};
