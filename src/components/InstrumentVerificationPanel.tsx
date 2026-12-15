import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { evaluateInstrumentVerification } from '../services/reviewAssessment';
import {
  createDefaultInstrumentVerification,
  verificationRepository,
} from '../services/surveyRepository';
import {
  InstrumentVerification,
  InstrumentVerificationInput,
  VerificationCheckRecord,
  VerificationCheckStatus,
} from '../types/survey';
import {
  formatUkDate,
  formatUkDateTime,
  formatVerificationCheckStatusLabel,
  getTodayIsoDate,
} from '../utils/formatting';
import {
  validateInstrumentVerification,
  VerificationFieldErrors,
} from '../utils/validation';
import { WorksheetField, WorksheetSection } from './WorksheetPrimitives';

interface InstrumentVerificationPanelProps {
  surveyId: string | null;
  surveyDate: string;
  ensureSurveyPersisted: () => Promise<string>;
  initialVerification?: InstrumentVerification | null;
  onVerificationChange?: (nextInput: InstrumentVerificationInput) => void;
  onVerificationSaved?: (saved: InstrumentVerification) => Promise<void> | void;
  title?: string;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none';

const CHECK_STATUS_OPTIONS: ReadonlyArray<{
  value: VerificationCheckStatus;
  label: string;
}> = [
  { value: 'satisfactory', label: 'Satisfactory' },
  { value: 'unsatisfactory', label: 'Unsatisfactory' },
  { value: 'not_completed', label: 'Not Completed' },
];

function getNowHhMm(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function toVerificationInput(
  ver: InstrumentVerificationInput
): InstrumentVerificationInput {
  return {
    manufacturer: ver.manufacturer,
    model: ver.model,
    serialNumber: ver.serialNumber,
    calibrationReference: ver.calibrationReference,
    calibrationExpiryDate: ver.calibrationExpiryDate,
    calibrationNotes: ver.calibrationNotes,
    verificationBlockRef: ver.verificationBlockRef,
    preSurveyCheck: { ...ver.preSurveyCheck },
    postSurveyCheck: { ...ver.postSurveyCheck },
  };
}

export const InstrumentVerificationPanel: React.FC<
  InstrumentVerificationPanelProps
> = ({
  surveyId,
  surveyDate,
  ensureSurveyPersisted,
  initialVerification,
  onVerificationChange,
  onVerificationSaved,
  title = 'INSTRUMENT CHECKS',
}) => {
  const [form, setForm] = useState<InstrumentVerificationInput>(() =>
    toVerificationInput(
      initialVerification ?? createDefaultInstrumentVerification('')
    )
  );
  const [updatedAt, setUpdatedAt] = useState<string>(
    initialVerification?.updatedAt ?? ''
  );
  const [errors, setErrors] = useState<VerificationFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const autosaveTimerRef = useRef<number | null>(null);
  const lastLoadedSurveyIdRef = useRef<string | null>(
    initialVerification?.surveyId ?? null
  );

  // Sync from initialVerification if passed from parent (e.g. ReviewWorkspace)
  useEffect(() => {
    if (!initialVerification) return;
    setForm(toVerificationInput(initialVerification));
    setUpdatedAt(initialVerification.updatedAt);
    lastLoadedSurveyIdRef.current = initialVerification.surveyId;
  }, [initialVerification]);

  // Self-load when rendered standalone (e.g. Quick Survey Setup)
  useEffect(() => {
    if (initialVerification !== undefined || !surveyId) return;
    if (lastLoadedSurveyIdRef.current === surveyId) return;

    let cancelled = false;
    void verificationRepository.getOrDefault(surveyId).then((loaded) => {
      if (cancelled) return;
      lastLoadedSurveyIdRef.current = surveyId;
      const input = toVerificationInput(loaded);
      setForm(input);
      setUpdatedAt(loaded.updatedAt);
      onVerificationChange?.(input);
    });
    return () => {
      cancelled = true;
    };
  }, [surveyId, initialVerification, onVerificationChange]);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  const persistVerification = useCallback(
    async (nextInput: InstrumentVerificationInput, showSavedBanner: boolean) => {
      const validation = validateInstrumentVerification(nextInput);
      setErrors(validation);
      if (Object.keys(validation).length > 0) {
        return;
      }
      setIsSaving(true);
      try {
        const targetId = surveyId ?? (await ensureSurveyPersisted());
        const saved = await verificationRepository.upsert(targetId, nextInput);
        lastLoadedSurveyIdRef.current = targetId;
        setUpdatedAt(saved.updatedAt);
        if (showSavedBanner) {
          setNotice('Instrument verification details saved locally.');
        }
        await onVerificationSaved?.(saved);
      } catch (err) {
        setNotice(
          err instanceof Error
            ? err.message
            : 'Failed to save instrument verification.'
        );
      } finally {
        setIsSaving(false);
      }
    },
    [surveyId, ensureSurveyPersisted, onVerificationSaved]
  );

  const scheduleAutosave = (nextInput: InstrumentVerificationInput) => {
    setNotice(null);
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void persistVerification(nextInput, false);
    }, 400);
  };

  const updateField = (
    field: keyof Omit<
      InstrumentVerificationInput,
      'preSurveyCheck' | 'postSurveyCheck'
    >,
    value: string
  ) => {
    const next = { ...form, [field]: value };
    setForm(next);
    onVerificationChange?.(next);
    scheduleAutosave(next);
  };

  const updateCheckField = (
    which: 'preSurveyCheck' | 'postSurveyCheck',
    patch: Partial<VerificationCheckRecord>,
    immediate = false
  ) => {
    const next: InstrumentVerificationInput = {
      ...form,
      [which]: {
        ...form[which],
        ...patch,
      },
    };
    setForm(next);
    onVerificationChange?.(next);
    if (immediate) {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      void persistVerification(next, false);
    } else {
      scheduleAutosave(next);
    }
  };

  const handleSaveClick = async () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    await persistVerification(form, true);
  };

  const verificationEvaluation = evaluateInstrumentVerification(form, surveyDate);

  const renderCheckPanel = (
    which: 'preSurveyCheck' | 'postSurveyCheck',
    panelTitle: string,
    idPrefix: string,
    dateError?: string,
    timeError?: string
  ) => {
    const check = form[which];
    return (
      <div className="space-y-3.5 rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D9D5] pb-2.5">
          <div>
            <h3 className="text-sm font-bold text-[#222222]">{panelTitle}</h3>
            <p className="text-xs text-[#4A544F]">
              Status: {formatVerificationCheckStatusLabel(check.status)}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateCheckField(
                which,
                { date: getTodayIsoDate(), time: getNowHhMm() },
                true
              )
            }
            className="min-h-[36px] rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1 text-xs font-semibold text-[#225A40] hover:bg-[#E9ECE9]"
          >
            Fill current date/time
          </button>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-bold text-[#222222]">
            Check Result Status
          </span>
          <div className="grid grid-cols-3 gap-2">
            {CHECK_STATUS_OPTIONS.map((opt) => {
              const selected = check.status === opt.value;
              const activeClass =
                opt.value === 'satisfactory'
                  ? 'border-[#225A40] bg-[#225A40] text-white'
                  : opt.value === 'unsatisfactory'
                  ? 'border-[#B42318] bg-[#B42318] text-white'
                  : 'border-[#9A5B00] bg-[#9A5B00] text-white';
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    updateCheckField(which, { status: opt.value }, true)
                  }
                  aria-pressed={selected}
                  className={`min-h-[44px] rounded-[4px] border px-2 py-2 text-xs font-bold transition-colors ${
                    selected
                      ? activeClass
                      : 'border-[#BFBFBF] bg-white text-[#222222] hover:bg-[#E9ECE9]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <WorksheetField
            id={`${idPrefix}-date`}
            label="Check Date"
            hint={check.date ? `UK: ${formatUkDate(check.date)}` : undefined}
            error={dateError}
          >
            <input
              id={`${idPrefix}-date`}
              type="date"
              value={check.date}
              onChange={(e) =>
                updateCheckField(which, { date: e.target.value })
              }
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </WorksheetField>

          <WorksheetField
            id={`${idPrefix}-time`}
            label="Check Time"
            error={timeError}
          >
            <input
              id={`${idPrefix}-time`}
              type="time"
              value={check.time}
              onChange={(e) =>
                updateCheckField(which, { time: e.target.value })
              }
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </WorksheetField>
        </div>

        <WorksheetField
          id={`${idPrefix}-result`}
          label="Verification Result"
          hint="Record measured value against the verification block (e.g. 40 mm on 40 mm block)."
        >
          <input
            id={`${idPrefix}-result`}
            type="text"
            value={check.result}
            onChange={(e) =>
              updateCheckField(which, { result: e.target.value })
            }
            placeholder="e.g. 40 mm read on 40 mm reference block"
            className={INPUT_CLASS}
          />
        </WorksheetField>

        <WorksheetField id={`${idPrefix}-observations`} label="Observations">
          <textarea
            id={`${idPrefix}-observations`}
            rows={2}
            value={check.observations}
            onChange={(e) =>
              updateCheckField(which, { observations: e.target.value })
            }
            placeholder="Note zeroing, battery level, temperature, or any drift observed…"
            className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none"
          />
        </WorksheetField>
      </div>
    );
  };

  return (
    <WorksheetSection
      title={title}
      subtitle={
        updatedAt
          ? `Last saved ${formatUkDateTime(updatedAt)}`
          : 'Cover meter identity, calibration & pre/post verification'
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <WorksheetField id="inst-manufacturer" label="Manufacturer">
            <input
              id="inst-manufacturer"
              type="text"
              value={form.manufacturer}
              onChange={(e) => updateField('manufacturer', e.target.value)}
              placeholder="e.g. Proceq / Elcometer"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField id="inst-model" label="Model">
            <input
              id="inst-model"
              type="text"
              value={form.model}
              onChange={(e) => updateField('model', e.target.value)}
              placeholder="e.g. Profometer 630 AI"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField id="inst-serial" label="Serial Number">
            <input
              id="inst-serial"
              type="text"
              value={form.serialNumber}
              onChange={(e) => updateField('serialNumber', e.target.value)}
              placeholder="Instrument serial number"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField
            id="inst-block-ref"
            label="Verification Block / Reference"
          >
            <input
              id="inst-block-ref"
              type="text"
              value={form.verificationBlockRef}
              onChange={(e) =>
                updateField('verificationBlockRef', e.target.value)
              }
              placeholder="e.g. 40 mm test block BLK-02"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField
            id="inst-cal-ref"
            label="Calibration Certificate / Reference"
          >
            <input
              id="inst-cal-ref"
              type="text"
              value={form.calibrationReference}
              onChange={(e) =>
                updateField('calibrationReference', e.target.value)
              }
              placeholder="Certificate ID or lab reference"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField
            id="inst-cal-expiry"
            label="Calibration Expiry Date"
            hint={
              form.calibrationExpiryDate
                ? `UK format: ${formatUkDate(form.calibrationExpiryDate)}${
                    verificationEvaluation.isCalibrationExpired
                      ? ' — EXPIRED'
                      : ''
                  }`
                : 'Select calibration due/expiry date'
            }
            error={errors.calibrationExpiryDate}
          >
            <input
              id="inst-cal-expiry"
              type="date"
              value={form.calibrationExpiryDate}
              onChange={(e) =>
                updateField('calibrationExpiryDate', e.target.value)
              }
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </WorksheetField>

          <div className="md:col-span-2">
            <WorksheetField
              id="inst-cal-notes"
              label="Calibration Details & Notes"
            >
              <input
                id="inst-cal-notes"
                type="text"
                value={form.calibrationNotes}
                onChange={(e) =>
                  updateField('calibrationNotes', e.target.value)
                }
                placeholder="Optional calibration house, range checked, or probe details"
                className={INPUT_CLASS}
              />
            </WorksheetField>
          </div>
        </div>

        {verificationEvaluation.isCalibrationExpired ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[4px] border border-[#B42318] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#B42318]"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              Calibration expiry date (
              {formatUkDate(form.calibrationExpiryDate)}) is expired. Recorded
              measurements are retained and flagged for engineering review.
            </span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {renderCheckPanel(
            'preSurveyCheck',
            'Pre-Survey Verification Check (Hold Point)',
            'pre-check',
            errors.preSurveyDate,
            errors.preSurveyTime
          )}
          {renderCheckPanel(
            'postSurveyCheck',
            'Post-Survey Verification Check',
            'post-check',
            errors.postSurveyDate,
            errors.postSurveyTime
          )}
        </div>

        {notice ? (
          <div
            role="status"
            className="rounded-[4px] border border-[#225A40] bg-white px-4 py-2.5 text-sm font-semibold text-[#225A40]"
          >
            {notice}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E9ECE9] pt-4">
          <p className="text-xs text-[#4A544F]">
            Changes save automatically to IndexedDB. Missing or unsatisfactory
            checks flag records without deleting readings.
          </p>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              void handleSaveClick();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
            <span>{isSaving ? 'Saving…' : 'Save instrument checks'}</span>
          </button>
        </div>
      </div>
    </WorksheetSection>
  );
};
