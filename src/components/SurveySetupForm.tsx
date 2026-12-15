import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Trash2,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
} from 'lucide-react';
import { zoneRepository } from '../services/surveyRepository';
import { Survey, SurveyDraftInput } from '../types/survey';
import {
  formatSurveyModeLabel,
  formatSurveyStatusLabel,
  formatUkDate,
  formatUkDateTime,
} from '../utils/formatting';
import {
  countMissingRequiredSetupFields,
  parseNonNegativeMm,
  SurveyFieldErrors,
  validateSurveySetup,
} from '../utils/validation';
import { ConfirmDialog } from './ConfirmDialog';
import { InstrumentVerificationPanel } from './InstrumentVerificationPanel';
import { WorksheetField, WorksheetSection } from './WorksheetPrimitives';

interface SurveySetupFormProps {
  survey: Survey | null;
  draft: SurveyDraftInput;
  ensureSurveyPersisted: () => Promise<string>;
  onPersistDraft: (nextDraft: SurveyDraftInput) => Promise<void>;
  onSurveyMutated?: () => Promise<void>;
  onBackToDashboard: () => void;
  onDeleteSurvey?: (surveyId: string) => Promise<void>;
  focusSection?: 'instrument' | null;
  onClearFocusSection?: () => void;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] transition-colors focus:border-[#225A40] focus:outline-none';

export const SurveySetupForm: React.FC<SurveySetupFormProps> = ({
  survey,
  draft,
  ensureSurveyPersisted,
  onPersistDraft,
  onSurveyMutated,
  onBackToDashboard,
  onDeleteSurvey,
  focusSection,
  onClearFocusSection,
}) => {
  const [form, setForm] = useState<SurveyDraftInput>(draft);
  const [nominalCoverRaw, setNominalCoverRaw] = useState<string>(
    draft.nominalCoverMm !== null ? String(draft.nominalCoverMm) : ''
  );
  const [deviationRaw, setDeviationRaw] = useState<string>(
    draft.permittedNegativeDeviationMm !== null
      ? String(draft.permittedNegativeDeviationMm)
      : ''
  );
  const [errors, setErrors] = useState<SurveyFieldErrors>({});
  const [validationSummary, setValidationSummary] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmUpgradeOpen, setConfirmUpgradeOpen] = useState(false);

  const autosaveTimerRef = useRef<number | null>(null);
  const instrumentSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (focusSection !== 'instrument') return;
    if (
      instrumentSectionRef.current &&
      typeof instrumentSectionRef.current.scrollIntoView === 'function'
    ) {
      instrumentSectionRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
    onClearFocusSection?.();
  }, [focusSection, onClearFocusSection]);

  const scheduleAutosave = (nextForm: SurveyDraftInput) => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void onPersistDraft(nextForm);
    }, 350);
  };

  const handleTextChange = (field: keyof SurveyDraftInput, value: string) => {
    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    if (field in errors) {
      const updatedErrors = { ...errors };
      delete updatedErrors[field as keyof SurveyFieldErrors];
      setErrors(updatedErrors);
    }
    scheduleAutosave(nextForm);
  };

  const handleNominalCoverChange = (raw: string) => {
    setNominalCoverRaw(raw);
    const parsed = parseNonNegativeMm(raw, 'Nominal cover');
    const nextForm = { ...form, nominalCoverMm: parsed.value };
    setForm(nextForm);
    setErrors((prev) => ({ ...prev, nominalCoverMm: parsed.error }));
    if (!parsed.error) {
      scheduleAutosave(nextForm);
    }
  };

  const handleDeviationChange = (raw: string) => {
    setDeviationRaw(raw);
    const parsed = parseNonNegativeMm(raw, 'Permitted negative deviation');
    const nextForm = { ...form, permittedNegativeDeviationMm: parsed.value };
    setForm(nextForm);
    setErrors((prev) => ({ ...prev, permittedNegativeDeviationMm: parsed.error }));
    if (!parsed.error) {
      scheduleAutosave(nextForm);
    }
  };

  const handleValidateAndSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const fieldErrors = validateSurveySetup(form, {
      nominalCoverRaw,
      deviationRaw,
    });
    setErrors(fieldErrors);

    await onPersistDraft(form);

    const errorCount = Object.keys(fieldErrors).length;
    if (errorCount > 0) {
      setValidationSummary(
        `Draft saved, but ${errorCount} required or numeric field${
          errorCount === 1 ? ' needs' : 's need'
        } attention.`
      );
    } else {
      setValidationSummary('Survey information saved and required setup fields complete.');
    }
  };

  const handleConfirmUpgradeToDetailed = async () => {
    setConfirmUpgradeOpen(false);
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const nextForm: SurveyDraftInput = {
      ...form,
      surveyMode: 'detailed',
    };
    setForm(nextForm);
    await onPersistDraft(nextForm);
    const id = survey?.id ?? (await ensureSurveyPersisted());
    await zoneRepository.ensureDefaultsForSurvey(id, nextForm.surveyedFace);
    await onSurveyMutated?.();
    setValidationSummary(
      'Switched to Detailed Investigation. Default zones (A–D), defects, and engineering review tabs are now available.'
    );
  };

  const isQuickMode = form.surveyMode === 'quick';
  const missingRequiredCount = countMissingRequiredSetupFields(form);

  return (
    <form
      onSubmit={(e) => {
        void handleValidateAndSave(e);
      }}
      noValidate
      className="mx-auto max-w-6xl space-y-5 px-3 py-5 pb-24 sm:px-6 md:pb-8"
    >
      {/* Survey Header Summary */}
      <div className="flex flex-col gap-3 rounded-[4px] border border-[#D5D9D5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#4A544F]">
            <span className="font-bold text-[#225A40]">
              {formatSurveyModeLabel(form.surveyMode)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-bold text-[#9A5B00]">
              Status: {formatSurveyStatusLabel(form.status)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {survey
                ? `Last saved ${formatUkDateTime(survey.updatedAt)}`
                : 'New draft (saves automatically on entry)'}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-[#222222]">
            {form.assetId.trim() ||
              (isQuickMode ? 'Quick Survey Setup' : 'Survey Setup')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#4A544F]">
          {missingRequiredCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[#9A5B00]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {missingRequiredCount} required field{missingRequiredCount === 1 ? '' : 's'}{' '}
                outstanding
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[#225A40]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Required setup fields entered</span>
            </span>
          )}

          {isQuickMode ? (
            <button
              type="button"
              onClick={() => setConfirmUpgradeOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-[4px] border border-[#BFBFBF] bg-[#FAFAFA] px-2.5 py-1 text-xs font-semibold text-[#225A40] transition-colors hover:bg-[#E9ECE9]"
            >
              <span>Upgrade to Detailed Investigation</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {validationSummary ? (
        <div
          role="status"
          className={`rounded-[4px] border px-4 py-3 text-sm font-semibold ${
            Object.keys(errors).length > 0
              ? 'border-[#9A5B00] bg-white text-[#9A5B00]'
              : 'border-[#225A40] bg-white text-[#225A40]'
          }`}
        >
          {validationSummary}
        </div>
      ) : null}

      {isQuickMode ? (
        /* Quick Survey Mode: Streamlined Project, Asset & Operator Setup */
        <WorksheetSection
          title="QUICK SURVEY SETUP"
          subtitle="Project, asset, operator & drawing traceability"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <WorksheetField
              id="projectName"
              label="Project Name"
              required={true}
              error={errors.projectName}
            >
              <input
                id="projectName"
                type="text"
                value={form.projectName}
                onChange={(e) => handleTextChange('projectName', e.target.value)}
                placeholder="e.g. Substation Concrete Base Investigation"
                aria-invalid={Boolean(errors.projectName)}
                aria-describedby={errors.projectName ? 'projectName-error' : undefined}
                className={INPUT_CLASS}
              />
            </WorksheetField>

            <WorksheetField
              id="assetId"
              label="Asset / Base ID"
              required={true}
              error={errors.assetId}
            >
              <input
                id="assetId"
                type="text"
                value={form.assetId}
                onChange={(e) => handleTextChange('assetId', e.target.value)}
                placeholder="e.g. Precast Base B1"
                aria-invalid={Boolean(errors.assetId)}
                aria-describedby={errors.assetId ? 'assetId-error' : undefined}
                className={INPUT_CLASS}
              />
            </WorksheetField>

            <WorksheetField
              id="testReference"
              label="Survey Reference"
              required={true}
              error={errors.testReference}
            >
              <input
                id="testReference"
                type="text"
                value={form.testReference}
                onChange={(e) => handleTextChange('testReference', e.target.value)}
                placeholder="e.g. QCS-001"
                aria-invalid={Boolean(errors.testReference)}
                aria-describedby={errors.testReference ? 'testReference-error' : undefined}
                className={INPUT_CLASS}
              />
            </WorksheetField>

            <WorksheetField id="locationSection" label="Location / Section">
              <input
                id="locationSection"
                type="text"
                value={form.locationSection}
                onChange={(e) => handleTextChange('locationSection', e.target.value)}
                placeholder="e.g. North Gridline / Plinth Area"
                className={INPUT_CLASS}
              />
            </WorksheetField>

            <WorksheetField
              id="surveyDate"
              label="Survey Date"
              required={true}
              hint={
                form.surveyDate
                  ? `UK format: ${formatUkDate(form.surveyDate)}`
                  : 'Select survey date'
              }
              error={errors.surveyDate}
            >
              <input
                id="surveyDate"
                type="date"
                value={form.surveyDate}
                onChange={(e) => handleTextChange('surveyDate', e.target.value)}
                aria-invalid={Boolean(errors.surveyDate)}
                aria-describedby={errors.surveyDate ? 'surveyDate-error' : undefined}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </WorksheetField>

            <WorksheetField
              id="testedBy"
              label="Operator (Tested By)"
              required={true}
              error={errors.testedBy}
            >
              <input
                id="testedBy"
                type="text"
                value={form.testedBy}
                onChange={(e) => handleTextChange('testedBy', e.target.value)}
                placeholder="Engineer / technician name"
                aria-invalid={Boolean(errors.testedBy)}
                aria-describedby={errors.testedBy ? 'testedBy-error' : undefined}
                className={INPUT_CLASS}
              />
            </WorksheetField>

            <div className="md:col-span-2">
              <WorksheetField id="drawingReference" label="Drawing Reference & Revision">
                <input
                  id="drawingReference"
                  type="text"
                  value={form.drawingReference}
                  onChange={(e) => handleTextChange('drawingReference', e.target.value)}
                  placeholder="e.g. DRG-ST-102 Rev C"
                  className={INPUT_CLASS}
                />
              </WorksheetField>
            </div>
          </div>
        </WorksheetSection>
      ) : (
        <>
          {/* Section 1: PROJECT INFORMATION */}
          <WorksheetSection title="PROJECT INFORMATION" subtitle="Asset & drawing traceability">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <WorksheetField
                id="projectName"
                label="Project Name"
                required={true}
                error={errors.projectName}
              >
                <input
                  id="projectName"
                  type="text"
                  value={form.projectName}
                  onChange={(e) => handleTextChange('projectName', e.target.value)}
                  placeholder="e.g. Substation Concrete Base Investigation"
                  aria-invalid={Boolean(errors.projectName)}
                  aria-describedby={errors.projectName ? 'projectName-error' : undefined}
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField
                id="testReference"
                label="Test Reference"
                required={true}
                error={errors.testReference}
              >
                <input
                  id="testReference"
                  type="text"
                  value={form.testReference}
                  onChange={(e) => handleTextChange('testReference', e.target.value)}
                  placeholder="e.g. CMS-001"
                  aria-invalid={Boolean(errors.testReference)}
                  aria-describedby={errors.testReference ? 'testReference-error' : undefined}
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField
                id="assetId"
                label="Asset / Base ID"
                required={true}
                error={errors.assetId}
              >
                <input
                  id="assetId"
                  type="text"
                  value={form.assetId}
                  onChange={(e) => handleTextChange('assetId', e.target.value)}
                  placeholder="e.g. Precast Base B1"
                  aria-invalid={Boolean(errors.assetId)}
                  aria-describedby={errors.assetId ? 'assetId-error' : undefined}
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField id="locationSection" label="Location / Section">
                <input
                  id="locationSection"
                  type="text"
                  value={form.locationSection}
                  onChange={(e) => handleTextChange('locationSection', e.target.value)}
                  placeholder="e.g. North Gridline / Plinth Area"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField id="pourReference" label="Pour Reference">
                <input
                  id="pourReference"
                  type="text"
                  value={form.pourReference}
                  onChange={(e) => handleTextChange('pourReference', e.target.value)}
                  placeholder="e.g. Pour P-04"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField id="drawingReference" label="Drawing Reference & Revision">
                <input
                  id="drawingReference"
                  type="text"
                  value={form.drawingReference}
                  onChange={(e) => handleTextChange('drawingReference', e.target.value)}
                  placeholder="e.g. DRG-ST-102 Rev C"
                  className={INPUT_CLASS}
                />
              </WorksheetField>
            </div>
          </WorksheetSection>

          {/* Section 2: SURVEY INFORMATION */}
          <WorksheetSection title="SURVEY INFORMATION" subtitle="Personnel, face & reinforcement context">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <WorksheetField
                id="surveyDate"
                label="Survey Date"
                required={true}
                hint={
                  form.surveyDate
                    ? `UK format: ${formatUkDate(form.surveyDate)}`
                    : 'Select survey date'
                }
                error={errors.surveyDate}
              >
                <input
                  id="surveyDate"
                  type="date"
                  value={form.surveyDate}
                  onChange={(e) => handleTextChange('surveyDate', e.target.value)}
                  aria-invalid={Boolean(errors.surveyDate)}
                  aria-describedby={errors.surveyDate ? 'surveyDate-error' : undefined}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </WorksheetField>

              <WorksheetField
                id="testedBy"
                label="Tested By (Operator)"
                required={true}
                error={errors.testedBy}
              >
                <input
                  id="testedBy"
                  type="text"
                  value={form.testedBy}
                  onChange={(e) => handleTextChange('testedBy', e.target.value)}
                  placeholder="Engineer / technician name"
                  aria-invalid={Boolean(errors.testedBy)}
                  aria-describedby={errors.testedBy ? 'testedBy-error' : undefined}
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField id="checkedBy" label="Checked By / Approver">
                <input
                  id="checkedBy"
                  type="text"
                  value={form.checkedBy}
                  onChange={(e) => handleTextChange('checkedBy', e.target.value)}
                  placeholder="Reviewing structural engineer (if assigned)"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField id="surveyedFace" label="Surveyed Face">
                <input
                  id="surveyedFace"
                  type="text"
                  list="surveyed-face-options"
                  value={form.surveyedFace}
                  onChange={(e) => handleTextChange('surveyedFace', e.target.value)}
                  placeholder="e.g. Top face, North elevation, Soffit"
                  className={INPUT_CLASS}
                />
                <datalist id="surveyed-face-options">
                  <option value="Top face" />
                  <option value="Soffit" />
                  <option value="North elevation" />
                  <option value="South elevation" />
                  <option value="East elevation" />
                  <option value="West elevation" />
                </datalist>
              </WorksheetField>

              <WorksheetField id="surfaceCondition" label="Surface Condition">
                <input
                  id="surfaceCondition"
                  type="text"
                  list="surface-condition-options"
                  value={form.surfaceCondition}
                  onChange={(e) => handleTextChange('surfaceCondition', e.target.value)}
                  placeholder="e.g. Dry, trowelled, formed smooth"
                  className={INPUT_CLASS}
                />
                <datalist id="surface-condition-options">
                  <option value="Dry, smooth formed" />
                  <option value="Dry, wood-float / trowelled" />
                  <option value="Damp surface" />
                  <option value="Rough / weathered" />
                  <option value="Coated / painted" />
                </datalist>
              </WorksheetField>

              <WorksheetField
                id="barArrangement"
                label="Bar Arrangement"
                hint="Record design reinforcement layers, orientation, or mesh details where known."
              >
                <input
                  id="barArrangement"
                  type="text"
                  value={form.barArrangement}
                  onChange={(e) => handleTextChange('barArrangement', e.target.value)}
                  placeholder="e.g. T16 @ 150 c/c top & bottom mesh"
                  className={INPUT_CLASS}
                />
              </WorksheetField>
            </div>
          </WorksheetSection>
        </>
      )}

      {/* Section 3: COVER PARAMETERS & NOTES */}
      <WorksheetSection
        title="COVER PARAMETERS & NOTES"
        subtitle="Nominal cover & permitted negative deviation (mm)"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <WorksheetField
            id="nominalCoverMm"
            label="Nominal Cover"
            unit="mm"
            hint="Enter specified nominal cover from the design drawing."
            error={errors.nominalCoverMm}
          >
            <div className="flex items-stretch">
              <input
                id="nominalCoverMm"
                type="text"
                inputMode="decimal"
                value={nominalCoverRaw}
                onChange={(e) => handleNominalCoverChange(e.target.value)}
                placeholder="e.g. 50"
                aria-invalid={Boolean(errors.nominalCoverMm)}
                aria-describedby={errors.nominalCoverMm ? 'nominalCoverMm-error' : undefined}
                className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
              />
              <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-3 text-sm font-bold text-[#222222]">
                mm
              </span>
            </div>
          </WorksheetField>

          <WorksheetField
            id="permittedNegativeDeviationMm"
            label="Permitted Negative Deviation"
            unit="mm"
            hint="Enter permitted negative tolerance where specified."
            error={errors.permittedNegativeDeviationMm}
          >
            <div className="flex items-stretch">
              <input
                id="permittedNegativeDeviationMm"
                type="text"
                inputMode="decimal"
                value={deviationRaw}
                onChange={(e) => handleDeviationChange(e.target.value)}
                placeholder="e.g. 10"
                aria-invalid={Boolean(errors.permittedNegativeDeviationMm)}
                aria-describedby={
                  errors.permittedNegativeDeviationMm
                    ? 'permittedNegativeDeviationMm-error'
                    : undefined
                }
                className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
              />
              <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-3 text-sm font-bold text-[#222222]">
                mm
              </span>
            </div>
          </WorksheetField>

          <div className="md:col-span-2">
            <WorksheetField id="notes" label="Survey Notes">
              <textarea
                id="notes"
                rows={4}
                value={form.notes}
                onChange={(e) => handleTextChange('notes', e.target.value)}
                placeholder="Record site access notes, surface preparation, or preliminary observations…"
                className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2.5 text-base text-[#222222] placeholder:text-[#6B726E] transition-colors focus:border-[#225A40] focus:outline-none"
              />
            </WorksheetField>
          </div>
        </div>
      </WorksheetSection>

      {/* Section 4 (Detailed) / Section 3 (Quick): INSTRUMENT DETAILS & VERIFICATION CHECKS */}
      <div ref={instrumentSectionRef} id="instrument-verification-section">
        <InstrumentVerificationPanel
          surveyId={survey?.id ?? null}
          surveyDate={form.surveyDate}
          ensureSurveyPersisted={ensureSurveyPersisted}
          onVerificationSaved={async () => {
            await onSurveyMutated?.();
          }}
          title="INSTRUMENT DETAILS & VERIFICATION CHECKS"
        />
      </div>

      {/* Form Actions */}
      <div className="flex flex-col gap-3 border-t border-[#D5D9D5] pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="submit"
            className="min-h-[48px] rounded-[4px] bg-[#225A40] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430]"
          >
            Save survey setup
          </button>
          <button
            type="button"
            onClick={() => {
              if (autosaveTimerRef.current !== null) {
                window.clearTimeout(autosaveTimerRef.current);
                autosaveTimerRef.current = null;
                void onPersistDraft(form).then(() => onBackToDashboard());
                return;
              }
              onBackToDashboard();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] border border-[#BFBFBF] bg-white px-5 py-2.5 text-sm font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to surveys</span>
          </button>
        </div>

        {survey && onDeleteSurvey ? (
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] border border-[#D5D9D5] bg-white px-4 py-2 text-sm font-semibold text-[#B42318] transition-colors hover:bg-[#FEF2F2]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete survey</span>
          </button>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmUpgradeOpen}
        title="Upgrade to Detailed Investigation?"
        message="This will enable Survey Zones (creating default Zones A–D), the Defect Register with photographs, and the Engineering Review workflow while preserving all existing setup details, readings, and instrument checks."
        confirmLabel="Upgrade to Detailed Investigation"
        cancelLabel="Stay in Quick Survey"
        destructive={false}
        onConfirm={() => {
          void handleConfirmUpgradeToDetailed();
        }}
        onCancel={() => setConfirmUpgradeOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete survey record?"
        message={`This will permanently remove "${
          form.assetId.trim() || form.projectName.trim() || 'this survey'
        }" from local storage on this device.`}
        confirmLabel="Delete survey"
        cancelLabel="Keep survey"
        destructive={true}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          if (survey && onDeleteSurvey) {
            void onDeleteSurvey(survey.id);
          }
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </form>
  );
};
