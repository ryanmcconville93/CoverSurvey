import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Link2,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  assessCoverReading,
  calculateScreeningThreshold,
  formatReliabilityLabel,
  summariseReadings,
} from '../services/assessment';
import { evaluateInstrumentVerification } from '../services/reviewAssessment';
import {
  defectRepository,
  formatReadingRef,
  readingRepository,
  verificationRepository,
  zoneRepository,
} from '../services/surveyRepository';
import {
  CoverReading,
  CoverReadingInput,
  Defect,
  InstrumentVerification,
  ReadingReliability,
  ReviewNavigationTarget,
  ScreeningAssessmentStatus,
  Survey,
  SurveyDraftInput,
  SurveyZone,
  SurveyZoneInput,
} from '../types/survey';
import { formatDefectTypeLabel } from '../utils/formatting';
import { ConfirmDialog } from './ConfirmDialog';
import { ReadingFormPanel } from './ReadingFormPanel';
import { WorksheetSection } from './WorksheetPrimitives';
import { ZoneManagerPanel } from './ZoneManagerPanel';

type ReadingsNavTarget = Extract<ReviewNavigationTarget, { tab: 'readings' }>;

interface ReadingsWorkspaceProps {
  survey: Survey | null;
  draft: SurveyDraftInput;
  ensureSurveyPersisted: () => Promise<string>;
  onGoToSetup: () => void;
  onGoToVerification?: () => void;
  onSurveyMutated: () => Promise<void>;
  initialTarget?: ReadingsNavTarget | null;
  onConsumeTarget?: () => void;
}

export const ReadingsWorkspace: React.FC<ReadingsWorkspaceProps> = ({
  survey,
  draft,
  ensureSurveyPersisted,
  onGoToSetup,
  onGoToVerification,
  onSurveyMutated,
  initialTarget,
  onConsumeTarget,
}) => {
  const [zones, setZones] = useState<SurveyZone[]>([]);
  const [readings, setReadings] = useState<CoverReading[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [verification, setVerification] =
    useState<InstrumentVerification | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showZoneManager, setShowZoneManager] = useState(false);
  const [formMode, setFormMode] = useState<
    { open: false } | { open: true; editingReading: CoverReading | null }
  >({ open: false });
  const [lastUsedZoneId, setLastUsedZoneId] = useState<string>('');
  const [pendingDeleteReading, setPendingDeleteReading] =
    useState<CoverReading | null>(null);

  // Filters
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ScreeningAssessmentStatus>(
    'all'
  );
  const [reliabilityFilter, setReliabilityFilter] = useState<
    'all' | ReadingReliability
  >('all');

  const effectiveMode = survey?.surveyMode ?? draft.surveyMode ?? 'detailed';
  const isQuickMode = effectiveMode === 'quick';

  const nominalCoverMm = survey ? survey.nominalCoverMm : draft.nominalCoverMm;
  const deviationMm = survey
    ? survey.permittedNegativeDeviationMm
    : draft.permittedNegativeDeviationMm;
  const thresholdMm = calculateScreeningThreshold(nominalCoverMm, deviationMm);

  const loadSurveyData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const surveyId = survey ? survey.id : await ensureSurveyPersisted();
      const [ensuredZones, loadedReadings, loadedDefects, loadedVerification] =
        await Promise.all([
          isQuickMode
            ? Promise.resolve([])
            : zoneRepository.ensureDefaultsForSurvey(
                surveyId,
                draft.surveyedFace
              ),
          readingRepository.listBySurvey(surveyId),
          isQuickMode ? Promise.resolve([]) : defectRepository.listBySurvey(surveyId),
          verificationRepository.getOrDefault(surveyId),
        ]);
      setZones(ensuredZones);
      setReadings(loadedReadings);
      setDefects(loadedDefects);
      setVerification(loadedVerification);
      if (isQuickMode) {
        setShowZoneManager(false);
        setZoneFilter('all');
        setLastUsedZoneId('');
      } else {
        setLastUsedZoneId((prev) =>
          prev && ensuredZones.some((z) => z.id === prev)
            ? prev
            : ensuredZones[0]?.id ?? ''
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to load cover readings from local storage.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [survey?.id, ensureSurveyPersisted, draft.surveyedFace, isQuickMode]);

  useEffect(() => {
    void loadSurveyData();
  }, [loadSurveyData]);

  useEffect(() => {
    if (isLoading || !initialTarget) return;
    setZoneFilter('all');
    setStatusFilter(initialTarget.statusFilter ?? 'all');
    setReliabilityFilter(initialTarget.reliabilityFilter ?? 'all');
    if (initialTarget.editingReadingId) {
      const targetReading = readings.find(
        (r) => r.id === initialTarget.editingReadingId
      );
      if (targetReading) {
        setFormMode({ open: true, editingReading: targetReading });
      }
    }
    onConsumeTarget?.();
  }, [isLoading, initialTarget, readings, onConsumeTarget]);

  const zoneById = useMemo(() => {
    const map: Record<string, SurveyZone> = {};
    for (const z of zones) {
      map[z.id] = z;
    }
    return map;
  }, [zones]);

  const readingCountByZone = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of readings) {
      if (r.zoneId) {
        counts[r.zoneId] = (counts[r.zoneId] ?? 0) + 1;
      }
    }
    return counts;
  }, [readings]);

  const linkedDefectsByReadingId = useMemo(() => {
    const map: Record<string, Defect[]> = {};
    for (const defect of defects) {
      for (const readingId of defect.linkedReadingIds) {
        if (!map[readingId]) map[readingId] = [];
        map[readingId].push(defect);
      }
    }
    return map;
  }, [defects]);

  const nextReadingRef = useMemo(() => {
    const maxNum = readings.reduce((max, item) => {
      const m = /^R(\d+)$/i.exec(item.readingRef);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    return formatReadingRef(maxNum + 1);
  }, [readings]);

  const summary = useMemo(
    () => summariseReadings(readings, thresholdMm),
    [readings, thresholdMm]
  );

  const enrichedReadings = useMemo(
    () =>
      readings.map((reading) => ({
        reading,
        assessment: assessCoverReading(reading, thresholdMm),
      })),
    [readings, thresholdMm]
  );

  const filteredReadings = useMemo(() => {
    return enrichedReadings.filter(({ reading, assessment }) => {
      if (zoneFilter !== 'all' && reading.zoneId !== zoneFilter) return false;
      if (statusFilter !== 'all' && assessment.status !== statusFilter) return false;
      if (reliabilityFilter !== 'all' && reading.reliability !== reliabilityFilter)
        return false;
      return true;
    });
  }, [enrichedReadings, zoneFilter, statusFilter, reliabilityFilter]);

  const hasActiveFilters =
    zoneFilter !== 'all' || statusFilter !== 'all' || reliabilityFilter !== 'all';

  const handleSaveReading = async (
    input: CoverReadingInput,
    options: {
      addNext: boolean;
      editingId: string | null;
      linkedDefectIds: string[];
    }
  ) => {
    const targetSurveyId = survey ? survey.id : await ensureSurveyPersisted();
    if (input.zoneId) {
      setLastUsedZoneId(input.zoneId);
    }

    if (options.editingId) {
      const updated = await readingRepository.update(options.editingId, input);
      if (!isQuickMode) {
        await defectRepository.syncReadingLinks(
          targetSurveyId,
          updated.id,
          options.linkedDefectIds
        );
      }
      setReadings((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setFormMode({ open: false });
    } else {
      const created = await readingRepository.create(targetSurveyId, input);
      if (!isQuickMode && options.linkedDefectIds.length > 0) {
        await defectRepository.syncReadingLinks(
          targetSurveyId,
          created.id,
          options.linkedDefectIds
        );
      }
      setReadings((prev) => [...prev, created]);
      if (!options.addNext) {
        setFormMode({ open: false });
      }
    }
    if (!isQuickMode) {
      const refreshedDefects = await defectRepository.listBySurvey(targetSurveyId);
      setDefects(refreshedDefects);
    }
    await onSurveyMutated();
  };

  const handleConfirmDeleteReading = async () => {
    if (!pendingDeleteReading) return;
    const idToRemove = pendingDeleteReading.id;
    const surveyIdForReading = pendingDeleteReading.surveyId;
    setPendingDeleteReading(null);
    await readingRepository.remove(idToRemove);
    setReadings((prev) => prev.filter((r) => r.id !== idToRemove));
    const refreshedDefects = await defectRepository.listBySurvey(surveyIdForReading);
    setDefects(refreshedDefects);
    if (formMode.open && formMode.editingReading?.id === idToRemove) {
      setFormMode({ open: false });
    }
    await onSurveyMutated();
  };

  const handleCreateZone = async (input: SurveyZoneInput) => {
    const targetSurveyId = survey ? survey.id : await ensureSurveyPersisted();
    const created = await zoneRepository.create(targetSurveyId, input);
    setZones((prev) => [...prev, created]);
  };

  const handleUpdateZone = async (zoneId: string, patch: SurveyZoneInput) => {
    const updated = await zoneRepository.update(zoneId, patch);
    setZones((prev) => prev.map((z) => (z.id === updated.id ? updated : z)));
  };

  const handleDeleteZone = async (zoneId: string) => {
    await zoneRepository.remove(zoneId);
    setZones((prev) => prev.filter((z) => z.id !== zoneId));
    if (zoneFilter === zoneId) setZoneFilter('all');
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
        <div className="rounded-[4px] border border-[#D5D9D5] bg-white p-6 text-sm text-[#4A544F]">
          {isQuickMode
            ? 'Loading cover readings…'
            : 'Loading zones and cover readings…'}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 pb-24 sm:px-6 md:pb-8">
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-[4px] border border-[#B42318] bg-white p-4 text-sm font-semibold text-[#B42318]"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Threshold Advisory Banner if Setup Parameters Incomplete */}
      {thresholdMm === null ? (
        <div className="flex flex-col gap-3 rounded-[4px] border border-[#9A5B00] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-[#222222]">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#9A5B00]"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold text-[#9A5B00]">
                Screening threshold not set
              </p>
              <p className="mt-0.5 text-xs text-[#4A544F]">
                Readings can still be recorded, but will show as{' '}
                <strong>Not assessed</strong> until both Nominal Cover and Permitted
                Negative Deviation are entered in Survey Setup.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToSetup}
            className="min-h-[44px] rounded-[4px] border border-[#9A5B00] bg-white px-4 py-2 text-xs font-bold text-[#9A5B00] hover:bg-[#FFFBEB] whitespace-nowrap shrink-0"
          >
            Enter cover parameters
          </button>
        </div>
      ) : null}

      {/* Pre-use Instrument Hold Point Advisory (non-blocking) */}
      {(() => {
        if (!verification) return null;
        const verEval = evaluateInstrumentVerification(
          verification,
          survey?.surveyDate ?? draft.surveyDate
        );
        if (!verEval.preSurveyHoldPointActive && !verEval.isCalibrationExpired) {
          return null;
        }
        return (
          <div className="flex flex-col gap-3 rounded-[4px] border border-[#B42318] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-[#222222]">
              <ShieldAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-[#B42318]"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold text-[#B42318]">
                  Pre-use instrument verification hold point
                </p>
                <p className="mt-0.5 text-xs text-[#4A544F]">
                  {verEval.preSurveyUnsatisfactory
                    ? 'Pre-survey verification is marked Unsatisfactory.'
                    : verEval.preSurveyHoldPointActive
                    ? 'Pre-survey verification check is not marked Satisfactory.'
                    : 'Instrument calibration date is expired.'}{' '}
                  Measurements can still be recorded and are preserved, but
                  quantitative assessments require satisfactory instrument checks.
                </p>
              </div>
            </div>
            {onGoToVerification ? (
              <button
                type="button"
                onClick={onGoToVerification}
                className="min-h-[44px] rounded-[4px] border border-[#B42318] bg-white px-4 py-2 text-xs font-bold text-[#B42318] hover:bg-[#FEF2F2] whitespace-nowrap shrink-0"
              >
                Open Instrument Checks
              </button>
            ) : null}
          </div>
        );
      })()}

      {/* Measurement Summary */}
      <WorksheetSection
        title="MEASUREMENT SUMMARY"
        subtitle={
          thresholdMm !== null
            ? `Screening threshold: ${thresholdMm} mm (${nominalCoverMm} mm − ${deviationMm} mm)`
            : 'Screening threshold: Not set'
        }
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">Total readings</p>
            <p className="mt-1 text-2xl font-bold text-[#222222] tabular-nums">
              {summary.totalCount}
            </p>
            <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
              {summary.reliableCount} reliable · {summary.questionableCount} questionable ·{' '}
              {summary.unreliableCount} unreliable
            </p>
          </div>

          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">Assessed cover (mm)</p>
            <p className="mt-1 text-lg font-bold text-[#222222] tabular-nums sm:text-xl">
              {summary.assessedCount > 0
                ? `${summary.minAssessedCoverMm} / ${summary.meanAssessedCoverMm} / ${summary.maxAssessedCoverMm}`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-[#4A544F]">
              {summary.assessedCount > 0
                ? `Min / Mean / Max (${summary.assessedCount} reliable)`
                : summary.reliableCount > 0
                ? `Reliable range: ${summary.reliableMinCoverMm}–${summary.reliableMaxCoverMm} mm`
                : 'Excludes questionable & unreliable'}
            </p>
          </div>

          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">Below threshold</p>
            <p
              className={`mt-1 flex items-center gap-1.5 text-2xl font-bold tabular-nums ${
                summary.belowThresholdCount > 0 ? 'text-[#B42318]' : 'text-[#222222]'
              }`}
            >
              {summary.belowThresholdCount > 0 ? (
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              ) : null}
              <span>{summary.belowThresholdCount}</span>
            </p>
            <p className="mt-1 text-xs text-[#4A544F]">
              {summary.belowThresholdCount > 0
                ? 'Engineer review required'
                : 'No reliable readings below threshold'}
            </p>
          </div>

          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">
              At/above &amp; Not assessed
            </p>
            <p className="mt-1 text-lg font-bold text-[#222222] tabular-nums sm:text-xl">
              <span className="text-[#225A40]">{summary.atOrAboveThresholdCount}</span>
              <span className="mx-1.5 text-[#888888]">/</span>
              <span className="text-[#9A5B00]">{summary.notAssessedCount}</span>
            </p>
            <p className="mt-1 text-xs text-[#4A544F]">
              At/above threshold · Not assessed
            </p>
          </div>
        </div>
      </WorksheetSection>

      {/* Primary Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              setFormMode({ open: true, editingReading: null })
            }
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] sm:flex-none whitespace-nowrap"
          >
            <Plus className="h-5 w-5 text-[#8EC63F]" aria-hidden="true" />
            <span>Add reading</span>
          </button>

          {!isQuickMode ? (
            <button
              type="button"
              onClick={() => setShowZoneManager((prev) => !prev)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] border border-[#BFBFBF] bg-white px-4 py-2.5 text-sm font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9] whitespace-nowrap"
            >
              <MapPin className="h-4 w-4 text-[#225A40]" aria-hidden="true" />
              <span>
                {showZoneManager ? 'Hide zones' : `Manage zones (${zones.length})`}
              </span>
            </button>
          ) : null}
        </div>

        <p className="text-xs font-medium text-[#4A544F] tabular-nums">
          Showing {filteredReadings.length} of {readings.length} reading
          {readings.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Expandable Zone Manager (Detailed mode only) */}
      {!isQuickMode && showZoneManager ? (
        <ZoneManagerPanel
          zones={zones}
          defaultFace={survey?.surveyedFace ?? draft.surveyedFace}
          readingCountByZone={readingCountByZone}
          onCreateZone={handleCreateZone}
          onUpdateZone={handleUpdateZone}
          onDeleteZone={handleDeleteZone}
          onClose={() => setShowZoneManager(false)}
        />
      ) : null}

      {/* Add / Edit Cover Reading Form */}
      {formMode.open ? (
        <ReadingFormPanel
          surveyMode={effectiveMode}
          zones={zones}
          defects={isQuickMode ? [] : defects}
          nextReadingRef={nextReadingRef}
          editingReading={formMode.editingReading}
          initialLinkedDefectIds={
            !isQuickMode && formMode.editingReading
              ? (linkedDefectsByReadingId[formMode.editingReading.id] ?? []).map(
                  (d) => d.id
                )
              : []
          }
          defaultZoneId={isQuickMode ? '' : lastUsedZoneId || zones[0]?.id || ''}
          thresholdMm={thresholdMm}
          onSaveReading={handleSaveReading}
          onCancel={() => setFormMode({ open: false })}
        />
      ) : null}

      {/* Filter Bar & Readings Log */}
      <WorksheetSection
        title="COVER READINGS"
        subtitle="Raw readings stored separately from derived screening flags"
      >
        <div className="space-y-4">
          {/* Filters */}
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#222222]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#225A40]" aria-hidden="true" />
                <span>Filter readings</span>
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setZoneFilter('all');
                    setStatusFilter('all');
                    setReliabilityFilter('all');
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#225A40] underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              ) : null}
            </div>

            <div
              className={`grid grid-cols-1 gap-2.5 ${
                isQuickMode ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
              }`}
            >
              {!isQuickMode ? (
                <div>
                  <label htmlFor="filter-zone" className="mb-1 block text-xs font-semibold text-[#4A544F]">
                    Zone
                  </label>
                  <select
                    id="filter-zone"
                    value={zoneFilter}
                    onChange={(e) => setZoneFilter(e.target.value)}
                    className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 text-sm text-[#222222]"
                  >
                    <option value="all">All zones</option>
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.code} — {z.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label htmlFor="filter-status" className="mb-1 block text-xs font-semibold text-[#4A544F]">
                  Screening status
                </label>
                <select
                  id="filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as 'all' | ScreeningAssessmentStatus
                    )
                  }
                  className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 text-sm text-[#222222]"
                >
                  <option value="all">All statuses</option>
                  <option value="below_threshold">Below threshold</option>
                  <option value="at_or_above_threshold">At/above threshold</option>
                  <option value="not_assessed">Not assessed</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-reliability" className="mb-1 block text-xs font-semibold text-[#4A544F]">
                  Reliability
                </label>
                <select
                  id="filter-reliability"
                  value={reliabilityFilter}
                  onChange={(e) =>
                    setReliabilityFilter(
                      e.target.value as 'all' | ReadingReliability
                    )
                  }
                  className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 text-sm text-[#222222]"
                >
                  <option value="all">All reliability</option>
                  <option value="reliable">Reliable</option>
                  <option value="questionable">Questionable</option>
                  <option value="unreliable">Unreliable</option>
                </select>
              </div>
            </div>
          </div>

          {/* Reading Cards */}
          {readings.length === 0 ? (
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-6 text-center">
              <p className="text-sm font-bold text-[#222222]">
                No cover readings recorded yet
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                Tap <strong>Add reading</strong> above to record measurements with
                automatic reference numbering (R001, R002, …).
              </p>
            </div>
          ) : filteredReadings.length === 0 ? (
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-6 text-center">
              <p className="text-sm font-semibold text-[#222222]">
                No readings match the active filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredReadings.map(({ reading, assessment }) => {
                const zone = reading.zoneId ? zoneById[reading.zoneId] : undefined;
                const zoneLabel = isQuickMode
                  ? reading.locationRef.trim() || 'No location ref'
                  : zone
                  ? `Zone ${zone.code} (${zone.name})`
                  : reading.locationRef.trim() || 'No zone assigned';

                const coordsText =
                  reading.xCoordMm !== null || reading.yCoordMm !== null
                    ? `X: ${reading.xCoordMm ?? '—'} mm, Y: ${
                        reading.yCoordMm ?? '—'
                      } mm`
                    : isQuickMode
                    ? ''
                    : 'Coords not set';

                return (
                  <article
                    key={reading.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[4px] border border-[#D5D9D5] bg-white"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D9D5] bg-[#E9ECE9] px-3.5 py-2 text-xs text-[#222222]">
                        <span className="font-bold tabular-nums">
                          {reading.readingRef} · {zoneLabel}
                        </span>
                        {coordsText ? (
                          <span className="font-medium text-[#4A544F] tabular-nums">
                            {coordsText}
                          </span>
                        ) : null}
                      </div>

                      <div className="space-y-2.5 p-3.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-3">
                          <div className="flex items-baseline gap-4 tabular-nums">
                            <div>
                              <span className="block text-[11px] font-semibold text-[#555555]">
                                Cover
                              </span>
                              <span className="text-xl font-bold text-[#222222]">
                                {reading.primaryCoverMm} mm
                              </span>
                            </div>

                            {reading.repeatCoverMm !== null ? (
                              <div>
                                <span className="block text-[11px] font-semibold text-[#555555]">
                                  Repeat
                                </span>
                                <span className="text-base font-semibold text-[#222222]">
                                  {reading.repeatCoverMm} mm
                                  {assessment.repeatDifferenceMm !== null
                                    ? ` (diff ${assessment.repeatDifferenceMm} mm)`
                                    : ''}
                                </span>
                              </div>
                            ) : null}
                          </div>

                          <div className="text-right text-xs text-[#4A544F]">
                            <p className="font-semibold text-[#222222]">
                              {reading.barId.trim() || 'Bar ID —'}
                              {reading.barDirection.trim()
                                ? ` · ${reading.barDirection.trim()}`
                                : ''}
                            </p>
                            <p className="tabular-nums">
                              {reading.assumedBarDiameterMm !== null
                                ? `Assumed Ø${reading.assumedBarDiameterMm} mm`
                                : 'Dia not set'}
                              {' · '}
                              {formatReliabilityLabel(reading.reliability)}
                            </p>
                          </div>
                        </div>

                        {/* Screening Status Line */}
                        <div className="border-t border-[#E9ECE9] pt-2 text-xs font-bold">
                          {assessment.status === 'below_threshold' ? (
                            <p className="inline-flex items-center gap-1.5 text-[#B42318]">
                              <AlertTriangle
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{assessment.reason}</span>
                            </p>
                          ) : assessment.status === 'at_or_above_threshold' ? (
                            <p className="inline-flex items-center gap-1.5 text-[#225A40]">
                              <CheckCircle2
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{assessment.reason}</span>
                            </p>
                          ) : (
                            <div className="space-y-0.5 text-[#9A5B00]">
                              <p className="inline-flex items-center gap-1.5">
                                <AlertCircle
                                  className="h-4 w-4 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{assessment.reason}</span>
                              </p>
                              {assessment.isRawBelowThreshold ? (
                                <p className="pl-5 text-[#B42318]">
                                  Raw reading ({reading.primaryCoverMm} mm) is below
                                  screening threshold ({thresholdMm} mm)
                                </p>
                              ) : null}
                            </div>
                          )}
                        </div>

                        {reading.interferenceNotes.trim() ? (
                          <p className="text-xs leading-relaxed text-[#4A544F]">
                            <strong className="text-[#222222]">Notes:</strong>{' '}
                            {reading.interferenceNotes}
                          </p>
                        ) : null}

                        {!isQuickMode &&
                        (linkedDefectsByReadingId[reading.id] ?? []).length > 0 ? (
                          <p className="flex items-start gap-1.5 border-t border-[#E9ECE9] pt-2 text-xs text-[#222222]">
                            <Link2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#225A40]"
                              aria-hidden="true"
                            />
                            <span>
                              <strong>Linked defects:</strong>{' '}
                              {(linkedDefectsByReadingId[reading.id] ?? [])
                                .map(
                                  (d) =>
                                    `${d.defectRef} (${formatDefectTypeLabel(
                                      d.defectType
                                    )})`
                                )
                                .join(', ')}
                            </span>
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-[#D5D9D5] bg-[#FAFAFA] px-3 py-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormMode({ open: true, editingReading: reading })
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-1.5 text-xs font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9]"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#225A40]" aria-hidden="true" />
                        <span>Edit reading</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteReading(reading)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#D5D9D5] bg-white px-3 text-[#B42318] transition-colors hover:bg-[#FEF2F2]"
                        aria-label={`Delete reading ${reading.readingRef}`}
                        title={`Delete ${reading.readingRef}`}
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
      </WorksheetSection>

      <ConfirmDialog
        open={Boolean(pendingDeleteReading)}
        title="Delete cover reading?"
        message={
          pendingDeleteReading
            ? `Permanently delete reading ${pendingDeleteReading.readingRef} (${pendingDeleteReading.primaryCoverMm} mm)?`
            : ''
        }
        confirmLabel="Delete reading"
        cancelLabel="Keep reading"
        destructive={true}
        onConfirm={() => {
          void handleConfirmDeleteReading();
        }}
        onCancel={() => setPendingDeleteReading(null)}
      />
    </div>
  );
};
