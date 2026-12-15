import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  PlusCircle,
  Save,
  X,
} from 'lucide-react';
import {
  assessCoverReading,
  calculateRepeatDifference,
} from '../services/assessment';
import {
  CoverReading,
  CoverReadingInput,
  Defect,
  ReadingReliability,
  SurveyMode,
  SurveyZone,
} from '../types/survey';
import { formatDefectTypeLabel } from '../utils/formatting';
import {
  parseNonNegativeMm,
  parsePositiveMm,
  parseSignedFiniteMm,
  ReadingFieldErrors,
  validateCoverReadingRaw,
} from '../utils/validation';
import { WorksheetField, WorksheetSection } from './WorksheetPrimitives';

interface ReadingFormPanelProps {
  surveyMode?: SurveyMode;
  zones: SurveyZone[];
  defects: Defect[];
  nextReadingRef: string;
  editingReading: CoverReading | null;
  initialLinkedDefectIds: string[];
  defaultZoneId: string;
  thresholdMm: number | null;
  onSaveReading: (
    input: CoverReadingInput,
    options: {
      addNext: boolean;
      editingId: string | null;
      linkedDefectIds: string[];
    }
  ) => Promise<void>;
  onCancel: () => void;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none';

const RELIABILITY_OPTIONS: ReadonlyArray<{
  value: ReadingReliability;
  label: string;
}> = [
  { value: 'reliable', label: 'Reliable' },
  { value: 'questionable', label: 'Questionable' },
  { value: 'unreliable', label: 'Unreliable' },
];

export const ReadingFormPanel: React.FC<ReadingFormPanelProps> = ({
  surveyMode = 'detailed',
  zones,
  defects,
  nextReadingRef,
  editingReading,
  initialLinkedDefectIds,
  defaultZoneId,
  thresholdMm,
  onSaveReading,
  onCancel,
}) => {
  const isQuickMode = surveyMode === 'quick';
  const [zoneId, setZoneId] = useState<string>(
    editingReading?.zoneId ?? defaultZoneId
  );
  const [locationRef, setLocationRef] = useState<string>(
    editingReading?.locationRef ?? ''
  );
  const [barId, setBarId] = useState<string>(editingReading?.barId ?? '');
  const [barDirection, setBarDirection] = useState<string>(
    editingReading?.barDirection ?? ''
  );
  const [xCoordRaw, setXCoordRaw] = useState<string>(
    editingReading?.xCoordMm !== null && editingReading?.xCoordMm !== undefined
      ? String(editingReading.xCoordMm)
      : ''
  );
  const [yCoordRaw, setYCoordRaw] = useState<string>(
    editingReading?.yCoordMm !== null && editingReading?.yCoordMm !== undefined
      ? String(editingReading.yCoordMm)
      : ''
  );
  const [assumedBarDiameterRaw, setAssumedBarDiameterRaw] = useState<string>(
    editingReading?.assumedBarDiameterMm !== null &&
      editingReading?.assumedBarDiameterMm !== undefined
      ? String(editingReading.assumedBarDiameterMm)
      : ''
  );
  const [primaryCoverRaw, setPrimaryCoverRaw] = useState<string>(
    editingReading ? String(editingReading.primaryCoverMm) : ''
  );
  const [repeatCoverRaw, setRepeatCoverRaw] = useState<string>(
    editingReading?.repeatCoverMm !== null &&
      editingReading?.repeatCoverMm !== undefined
      ? String(editingReading.repeatCoverMm)
      : ''
  );
  const [reliability, setReliability] = useState<ReadingReliability>(
    editingReading?.reliability ?? 'reliable'
  );
  const [interferenceNotes, setInterferenceNotes] = useState<string>(
    editingReading?.interferenceNotes ?? ''
  );
  const [linkedDefectIds, setLinkedDefectIds] = useState<string[]>(
    initialLinkedDefectIds
  );
  const [errors, setErrors] = useState<ReadingFieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const primaryInputRef = useRef<HTMLInputElement | null>(null);
  const xCoordInputRef = useRef<HTMLInputElement | null>(null);
  const locationInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingReading) {
      setZoneId(editingReading.zoneId ?? '');
      setLocationRef(editingReading.locationRef ?? '');
      setBarId(editingReading.barId);
      setBarDirection(editingReading.barDirection);
      setXCoordRaw(
        editingReading.xCoordMm !== null ? String(editingReading.xCoordMm) : ''
      );
      setYCoordRaw(
        editingReading.yCoordMm !== null ? String(editingReading.yCoordMm) : ''
      );
      setAssumedBarDiameterRaw(
        editingReading.assumedBarDiameterMm !== null
          ? String(editingReading.assumedBarDiameterMm)
          : ''
      );
      setPrimaryCoverRaw(String(editingReading.primaryCoverMm));
      setRepeatCoverRaw(
        editingReading.repeatCoverMm !== null
          ? String(editingReading.repeatCoverMm)
          : ''
      );
      setReliability(editingReading.reliability);
      setInterferenceNotes(editingReading.interferenceNotes);
      setLinkedDefectIds(initialLinkedDefectIds);
      setErrors({});
      setSavedBanner(null);
    }
  }, [editingReading, initialLinkedDefectIds]);

  // Keep selected zone valid if zones list changes in Detailed mode
  useEffect(() => {
    if (!isQuickMode && !zones.some((z) => z.id === zoneId) && zones.length > 0) {
      setZoneId(zones[0].id);
    }
  }, [isQuickMode, zones, zoneId]);

  const selectedZone = zones.find((z) => z.id === zoneId);

  const parsedPrimaryPreview = parseNonNegativeMm(primaryCoverRaw, 'Primary cover');
  const parsedRepeatPreview = parseNonNegativeMm(repeatCoverRaw, 'Repeat cover');
  const liveRepeatDiff =
    parsedPrimaryPreview.value !== null && parsedRepeatPreview.value !== null
      ? calculateRepeatDifference(parsedPrimaryPreview.value, parsedRepeatPreview.value)
      : null;

  const liveAssessment =
    parsedPrimaryPreview.value !== null && !parsedPrimaryPreview.error
      ? assessCoverReading(
          {
            primaryCoverMm: parsedPrimaryPreview.value,
            repeatCoverMm: parsedRepeatPreview.value,
            reliability,
          },
          thresholdMm
        )
      : null;

  const submitReading = async (addNext: boolean) => {
    const fieldErrors = validateCoverReadingRaw(
      {
        zoneId: isQuickMode ? null : zoneId,
        xCoordRaw: isQuickMode ? '' : xCoordRaw,
        yCoordRaw: isQuickMode ? '' : yCoordRaw,
        assumedBarDiameterRaw,
        primaryCoverRaw,
        repeatCoverRaw,
        reliability,
      },
      { requireZone: !isQuickMode }
    );
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) {
      return;
    }

    const xVal = isQuickMode
      ? editingReading?.xCoordMm ?? null
      : parseSignedFiniteMm(xCoordRaw, 'X coordinate').value;
    const yVal = isQuickMode
      ? editingReading?.yCoordMm ?? null
      : parseSignedFiniteMm(yCoordRaw, 'Y coordinate').value;
    const diaVal = parsePositiveMm(assumedBarDiameterRaw, 'Assumed bar diameter').value;
    const primaryVal = parseNonNegativeMm(primaryCoverRaw, 'Primary cover').value!;
    const repeatVal = parseNonNegativeMm(repeatCoverRaw, 'Repeat cover').value;

    const payload: CoverReadingInput = {
      zoneId: isQuickMode ? null : zoneId || null,
      locationRef,
      barId,
      barDirection,
      xCoordMm: xVal,
      yCoordMm: yVal,
      assumedBarDiameterMm: diaVal,
      primaryCoverMm: primaryVal,
      repeatCoverMm: repeatVal,
      reliability,
      interferenceNotes,
    };

    setIsSaving(true);
    try {
      const savedRef = editingReading ? editingReading.readingRef : nextReadingRef;
      await onSaveReading(payload, {
        addNext,
        editingId: editingReading ? editingReading.id : null,
        linkedDefectIds: isQuickMode ? [] : linkedDefectIds,
      });

      if (addNext) {
        // Retain selected zone, bar ID, direction, and assumed diameter; clear measured values
        setLocationRef('');
        setXCoordRaw('');
        setYCoordRaw('');
        setPrimaryCoverRaw('');
        setRepeatCoverRaw('');
        setInterferenceNotes('');
        setLinkedDefectIds([]);
        setReliability('reliable');
        setErrors({});
        setSavedBanner(`${savedRef} saved. Ready for next reading.`);
        window.setTimeout(() => {
          if (isQuickMode) {
            locationInputRef.current?.focus();
          } else {
            xCoordInputRef.current?.focus();
          }
        }, 40);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const displayRef = editingReading ? editingReading.readingRef : nextReadingRef;

  return (
    <WorksheetSection
      title={
        editingReading
          ? `EDIT COVER READING · ${editingReading.readingRef}`
          : `RECORD COVER READING · ${nextReadingRef}`
      }
      subtitle="Raw values in mm; repeat readings are never silently averaged"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitReading(!editingReading);
        }}
        noValidate
        className="space-y-4"
      >
        {savedBanner ? (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-[4px] border border-[#225A40] bg-[#F2F6F3] px-3 py-2 text-sm font-semibold text-[#225A40]"
          >
            <span>{savedBanner}</span>
            <button
              type="button"
              onClick={() => setSavedBanner(null)}
              className="text-xs underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {isQuickMode ? (
            <WorksheetField
              id="reading-location-ref"
              label="Measurement Location / Reference"
              hint="Gridline, face, or local feature (e.g. Grid A / Column C2)"
            >
              <input
                ref={locationInputRef}
                id="reading-location-ref"
                type="text"
                value={locationRef}
                onChange={(e) => setLocationRef(e.target.value)}
                placeholder="e.g. North Face / Pier 2"
                className={INPUT_CLASS}
              />
            </WorksheetField>
          ) : (
            <WorksheetField
              id="reading-zone"
              label="Survey Zone"
              required={true}
              hint={
                selectedZone?.coordinateOrigin
                  ? `Origin: ${selectedZone.coordinateOrigin}`
                  : selectedZone?.surveyedFace
                  ? `Face: ${selectedZone.surveyedFace}`
                  : undefined
              }
              error={errors.zoneId}
            >
              <select
                id="reading-zone"
                value={zoneId}
                onChange={(e) => {
                  setZoneId(e.target.value);
                  setErrors((prev) => ({ ...prev, zoneId: undefined }));
                }}
                className={INPUT_CLASS}
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.code} — {z.name}
                  </option>
                ))}
              </select>
            </WorksheetField>
          )}

          <WorksheetField id="reading-ref" label="Reading Reference">
            <input
              id="reading-ref"
              type="text"
              readOnly
              value={displayRef}
              className="min-h-[44px] w-full rounded-[4px] border border-[#D5D9D5] bg-[#F2F2F2] px-3 py-2 text-base font-bold text-[#222222] tabular-nums"
            />
          </WorksheetField>

          <WorksheetField id="reading-bar-id" label="Bar ID">
            <input
              id="reading-bar-id"
              type="text"
              value={barId}
              onChange={(e) => setBarId(e.target.value)}
              placeholder="e.g. B1, T1, L1"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField id="reading-bar-direction" label="Reinforcement Direction">
            <input
              id="reading-bar-direction"
              type="text"
              list="bar-direction-options"
              value={barDirection}
              onChange={(e) => setBarDirection(e.target.value)}
              placeholder="e.g. Horizontal, Vertical, Outer layer"
              className={INPUT_CLASS}
            />
            <datalist id="bar-direction-options">
              <option value="Horizontal" />
              <option value="Vertical" />
              <option value="Longitudinal" />
              <option value="Transverse" />
              <option value="Outer layer" />
              <option value="Inner layer" />
            </datalist>
          </WorksheetField>
        </div>

        {/* X/Y Coordinates (Detailed mode) & Assumed Bar Diameter */}
        <div
          className={
            isQuickMode
              ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
              : 'grid grid-cols-2 gap-3 md:grid-cols-3'
          }
        >
          {!isQuickMode ? (
            <>
              <WorksheetField
                id="reading-x"
                label="X Coord"
                unit="mm"
                error={errors.xCoordMm}
              >
                <div className="flex items-stretch">
                  <input
                    ref={xCoordInputRef}
                    id="reading-x"
                    type="text"
                    inputMode="decimal"
                    value={xCoordRaw}
                    onChange={(e) => {
                      setXCoordRaw(e.target.value);
                      setErrors((prev) => ({ ...prev, xCoordMm: undefined }));
                    }}
                    placeholder="0"
                    className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
                  />
                  <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                    mm
                  </span>
                </div>
              </WorksheetField>

              <WorksheetField
                id="reading-y"
                label="Y Coord"
                unit="mm"
                error={errors.yCoordMm}
              >
                <div className="flex items-stretch">
                  <input
                    id="reading-y"
                    type="text"
                    inputMode="decimal"
                    value={yCoordRaw}
                    onChange={(e) => {
                      setYCoordRaw(e.target.value);
                      setErrors((prev) => ({ ...prev, yCoordMm: undefined }));
                    }}
                    placeholder="0"
                    className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
                  />
                  <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                    mm
                  </span>
                </div>
              </WorksheetField>
            </>
          ) : null}

          <div className={isQuickMode ? '' : 'col-span-2 md:col-span-1'}>
            <WorksheetField
              id="reading-bar-dia"
              label="Assumed Bar Dia"
              unit="mm"
              error={errors.assumedBarDiameterMm}
            >
              <div className="flex items-stretch">
                <input
                  id="reading-bar-dia"
                  type="text"
                  inputMode="decimal"
                  list="bar-diameter-options"
                  value={assumedBarDiameterRaw}
                  onChange={(e) => {
                    setAssumedBarDiameterRaw(e.target.value);
                    setErrors((prev) => ({
                      ...prev,
                      assumedBarDiameterMm: undefined,
                    }));
                  }}
                  placeholder="e.g. 16"
                  className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
                />
                <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                  mm
                </span>
              </div>
              <datalist id="bar-diameter-options">
                <option value="8" />
                <option value="10" />
                <option value="12" />
                <option value="16" />
                <option value="20" />
                <option value="25" />
                <option value="32" />
                <option value="40" />
              </datalist>
            </WorksheetField>
          </div>
        </div>

        {/* Cover Measurements */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <WorksheetField
            id="reading-primary-cover"
            label="Primary Cover Reading"
            required={true}
            unit="mm"
            error={errors.primaryCoverMm}
          >
            <div className="flex items-stretch">
              <input
                ref={primaryInputRef}
                id="reading-primary-cover"
                type="text"
                inputMode="decimal"
                value={primaryCoverRaw}
                onChange={(e) => {
                  setPrimaryCoverRaw(e.target.value);
                  setErrors((prev) => ({ ...prev, primaryCoverMm: undefined }));
                }}
                placeholder="e.g. 42"
                aria-invalid={Boolean(errors.primaryCoverMm)}
                className={`${INPUT_CLASS} rounded-r-none border-r-0 font-bold tabular-nums`}
              />
              <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-3 text-sm font-bold text-[#222222]">
                mm
              </span>
            </div>
          </WorksheetField>

          <WorksheetField
            id="reading-repeat-cover"
            label="Repeat Cover Reading (Optional)"
            unit="mm"
            hint={
              liveRepeatDiff !== null
                ? `Repeat difference: ${liveRepeatDiff} mm`
                : 'Optional check reading at same point'
            }
            error={errors.repeatCoverMm}
          >
            <div className="flex items-stretch">
              <input
                id="reading-repeat-cover"
                type="text"
                inputMode="decimal"
                value={repeatCoverRaw}
                onChange={(e) => {
                  setRepeatCoverRaw(e.target.value);
                  setErrors((prev) => ({ ...prev, repeatCoverMm: undefined }));
                }}
                placeholder="Optional"
                aria-invalid={Boolean(errors.repeatCoverMm)}
                className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
              />
              <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-3 text-sm font-bold text-[#222222]">
                mm
              </span>
            </div>
          </WorksheetField>
        </div>

        {/* Reliability Selector */}
        <div>
          <span className="mb-1.5 block rounded-[3px] border border-[#D5D9D5] bg-[#E9ECE9] px-2.5 py-1.5 text-sm font-bold text-[#222222]">
            Reading Reliability <span className="text-[#B42318]">*</span>
          </span>
          <div
            role="radiogroup"
            aria-label="Reading reliability"
            className="grid grid-cols-3 gap-2"
          >
            {RELIABILITY_OPTIONS.map((option) => {
              const selected = reliability === option.value;
              let activeStyle = 'border-[#225A40] bg-[#225A40] text-white';
              if (option.value === 'questionable') {
                activeStyle = 'border-[#9A5B00] bg-[#9A5B00] text-white';
              } else if (option.value === 'unreliable') {
                activeStyle = 'border-[#B42318] bg-[#B42318] text-white';
              }
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setReliability(option.value)}
                  className={`min-h-[44px] rounded-[4px] border px-2 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    selected
                      ? activeStyle
                      : 'border-[#BFBFBF] bg-white text-[#222222] hover:bg-[#F2F2F2]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Screening Preview */}
        {liveAssessment ? (
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] px-3.5 py-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#4A544F]">
                Live screening preview
              </span>
              {liveAssessment.status === 'below_threshold' ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-[#B42318]">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{liveAssessment.reason}</span>
                </span>
              ) : liveAssessment.status === 'at_or_above_threshold' ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-[#225A40]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{liveAssessment.reason}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-bold text-[#9A5B00]">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{liveAssessment.reason}</span>
                </span>
              )}
            </div>
          </div>
        ) : null}

        <WorksheetField
          id="reading-interference"
          label="Interference & Observation Notes"
        >
          <textarea
            id="reading-interference"
            rows={2}
            value={interferenceNotes}
            onChange={(e) => setInterferenceNotes(e.target.value)}
            placeholder="Record adjacent steel, tie wire, congested bars, or surface irregularity…"
            className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none"
          />
        </WorksheetField>

        {!isQuickMode && defects.length > 0 ? (
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#222222]">
              Linked Defects ({linkedDefectIds.length} selected)
            </p>
            <div className="mt-2 grid max-h-40 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {defects.map((defect) => {
                const checked = linkedDefectIds.includes(defect.id);
                return (
                  <label
                    key={defect.id}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[4px] border px-2.5 py-1.5 text-xs ${
                      checked
                        ? 'border-[#225A40] bg-[#F2F6F3] text-[#222222]'
                        : 'border-[#D5D9D5] bg-white text-[#222222] hover:bg-[#F2F2F2]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setLinkedDefectIds((prev) =>
                          prev.includes(defect.id)
                            ? prev.filter((id) => id !== defect.id)
                            : [...prev, defect.id]
                        )
                      }
                      className="h-5 w-5 accent-[#225A40]"
                    />
                    <span className="truncate">
                      <strong className="tabular-nums">{defect.defectRef}</strong> ·{' '}
                      {formatDefectTypeLabel(defect.defectType)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex flex-col gap-2.5 border-t border-[#D5D9D5] pt-3 sm:flex-row sm:items-center">
          {!editingReading ? (
            <>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60 sm:flex-none"
              >
                <PlusCircle className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
                <span>Save &amp; add next</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  void submitReading(false);
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] border border-[#225A40] bg-white px-4 py-2.5 text-sm font-bold text-[#225A40] transition-colors hover:bg-[#F2F6F3] disabled:opacity-60"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Save &amp; close</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                void submitReading(false);
              }}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60"
            >
              <Save className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
              <span>Save changes</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-4 py-2 text-sm font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      </form>
    </WorksheetSection>
  );
};
