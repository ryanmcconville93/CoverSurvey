import {
  DefectFollowUpStatus,
  DefectType,
  EngineeringReviewOutcome,
  InstrumentVerificationInput,
  OverReinforcementStatus,
  ReadingReliability,
  SurveyDraftInput,
  SurveyZone,
  SurveyZoneInput,
} from '../types/survey';

export interface SurveyFieldErrors {
  projectName?: string;
  testReference?: string;
  assetId?: string;
  surveyDate?: string;
  testedBy?: string;
  nominalCoverMm?: string;
  permittedNegativeDeviationMm?: string;
}

export interface ReadingFieldErrors {
  zoneId?: string;
  xCoordMm?: string;
  yCoordMm?: string;
  assumedBarDiameterMm?: string;
  primaryCoverMm?: string;
  repeatCoverMm?: string;
  reliability?: string;
}

export interface ZoneFieldErrors {
  code?: string;
  name?: string;
}

export interface VerificationFieldErrors {
  calibrationExpiryDate?: string;
  preSurveyDate?: string;
  preSurveyTime?: string;
  postSurveyDate?: string;
  postSurveyTime?: string;
}

export interface EngineeringReviewFieldErrors {
  reviewerName?: string;
  reviewDate?: string;
  outcome?: string;
  comments?: string;
}

export interface NumericParseResult {
  value: number | null;
  error?: string;
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12) return false;

  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    isLeapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1];
  return day >= 1 && day <= daysInMonth;
}

/**
 * Parses a raw numeric text entry in mm without inventing arbitrary structural limits.
 * Rejects malformed numbers and negative values.
 */
export function parseNonNegativeMm(raw: string, fieldLabel: string): NumericParseResult {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: null };
  }
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { value: null, error: `${fieldLabel} must be a valid number in mm.` };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { value: null, error: `${fieldLabel} must be a finite number.` };
  }
  if (parsed < 0) {
    return { value: null, error: `${fieldLabel} cannot be negative.` };
  }
  return { value: parsed };
}

/**
 * Parses a raw numeric coordinate in mm (allows positive, zero, or negative offset from origin).
 */
export function parseSignedFiniteMm(raw: string, fieldLabel: string): NumericParseResult {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: null };
  }
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { value: null, error: `${fieldLabel} must be a valid number in mm.` };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { value: null, error: `${fieldLabel} must be a finite number.` };
  }
  return { value: parsed };
}

/**
 * Parses an optional positive numeric measurement in mm (e.g. bar diameter > 0).
 */
export function parsePositiveMm(raw: string, fieldLabel: string): NumericParseResult {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: null };
  }
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { value: null, error: `${fieldLabel} must be a valid number in mm.` };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { value: null, error: `${fieldLabel} must be a finite number.` };
  }
  if (parsed <= 0) {
    return { value: null, error: `${fieldLabel} must be greater than 0 mm.` };
  }
  return { value: parsed };
}

export function validateSurveySetup(
  draft: SurveyDraftInput,
  rawInputs?: { nominalCoverRaw?: string; deviationRaw?: string }
): SurveyFieldErrors {
  const errors: SurveyFieldErrors = {};

  if (!draft.projectName.trim()) {
    errors.projectName = 'Enter the project name.';
  }
  if (!draft.testReference.trim()) {
    errors.testReference = 'Enter a test reference.';
  }
  if (!draft.assetId.trim()) {
    errors.assetId = 'Enter an asset or base ID.';
  }
  if (!isValidIsoDate(draft.surveyDate.trim())) {
    errors.surveyDate = 'Select a valid survey date.';
  }
  if (!draft.testedBy.trim()) {
    errors.testedBy = 'Enter the operator name (Tested By).';
  }

  if (rawInputs?.nominalCoverRaw !== undefined) {
    const res = parseNonNegativeMm(rawInputs.nominalCoverRaw, 'Nominal cover');
    if (res.error) errors.nominalCoverMm = res.error;
  } else if (draft.nominalCoverMm !== null && draft.nominalCoverMm < 0) {
    errors.nominalCoverMm = 'Nominal cover cannot be negative.';
  }

  if (rawInputs?.deviationRaw !== undefined) {
    const res = parseNonNegativeMm(rawInputs.deviationRaw, 'Permitted negative deviation');
    if (res.error) errors.permittedNegativeDeviationMm = res.error;
  } else if (
    draft.permittedNegativeDeviationMm !== null &&
    draft.permittedNegativeDeviationMm < 0
  ) {
    errors.permittedNegativeDeviationMm = 'Permitted negative deviation cannot be negative.';
  }

  return errors;
}

export function countMissingRequiredSetupFields(draft: SurveyDraftInput): number {
  let missing = 0;
  if (!draft.projectName.trim()) missing += 1;
  if (!draft.testReference.trim()) missing += 1;
  if (!draft.assetId.trim()) missing += 1;
  if (!draft.surveyDate.trim()) missing += 1;
  if (!draft.testedBy.trim()) missing += 1;
  return missing;
}

export interface ReadingRawValidationInput {
  zoneId: string | null;
  xCoordRaw: string;
  yCoordRaw: string;
  assumedBarDiameterRaw: string;
  primaryCoverRaw: string;
  repeatCoverRaw: string;
  reliability: ReadingReliability;
}

export function validateCoverReadingRaw(
  input: ReadingRawValidationInput,
  options: { requireZone?: boolean } = {}
): ReadingFieldErrors {
  const { requireZone = true } = options;
  const errors: ReadingFieldErrors = {};

  if (requireZone && !(input.zoneId ?? '').trim()) {
    errors.zoneId = 'Select a survey zone.';
  }

  const xRes = parseSignedFiniteMm(input.xCoordRaw, 'X coordinate');
  if (xRes.error) errors.xCoordMm = xRes.error;

  const yRes = parseSignedFiniteMm(input.yCoordRaw, 'Y coordinate');
  if (yRes.error) errors.yCoordMm = yRes.error;

  const diaRes = parsePositiveMm(input.assumedBarDiameterRaw, 'Assumed bar diameter');
  if (diaRes.error) errors.assumedBarDiameterMm = diaRes.error;

  if (!input.primaryCoverRaw.trim()) {
    errors.primaryCoverMm = 'Enter the primary cover reading in mm.';
  } else {
    const primaryRes = parseNonNegativeMm(input.primaryCoverRaw, 'Primary cover');
    if (primaryRes.error) errors.primaryCoverMm = primaryRes.error;
  }

  const repeatRes = parseNonNegativeMm(input.repeatCoverRaw, 'Repeat cover');
  if (repeatRes.error) errors.repeatCoverMm = repeatRes.error;

  if (
    input.reliability !== 'reliable' &&
    input.reliability !== 'questionable' &&
    input.reliability !== 'unreliable'
  ) {
    errors.reliability = 'Select a valid reliability status.';
  }

  return errors;
}

export function validateZoneInput(
  input: SurveyZoneInput,
  existingZones: readonly SurveyZone[],
  editingZoneId?: string
): ZoneFieldErrors {
  const errors: ZoneFieldErrors = {};
  const trimmedCode = input.code.trim();
  const trimmedName = input.name.trim();

  if (!trimmedCode) {
    errors.code = 'Enter a zone code (e.g. A, B, E).';
  } else {
    const duplicate = existingZones.find(
      (z) =>
        z.id !== editingZoneId &&
        z.code.trim().toLowerCase() === trimmedCode.toLowerCase()
    );
    if (duplicate) {
      errors.code = `Zone code "${trimmedCode}" already exists in this survey.`;
    }
  }

  if (!trimmedName) {
    errors.name = 'Enter a zone name.';
  }

  return errors;
}

export interface DefectFieldErrors {
  zoneId?: string;
  defectType?: string;
  xCoordMm?: string;
  yCoordMm?: string;
  description?: string;
  crackWidthMm?: string;
  crackLengthMm?: string;
}

export interface DefectRawValidationInput {
  zoneId: string;
  defectType: DefectType;
  xCoordRaw: string;
  yCoordRaw: string;
  description: string;
  crackWidthRaw: string;
  crackLengthRaw: string;
  overReinforcement: OverReinforcementStatus;
  followUpStatus: DefectFollowUpStatus;
}

export function validateDefectRaw(input: DefectRawValidationInput): DefectFieldErrors {
  const errors: DefectFieldErrors = {};

  if (!input.zoneId.trim()) {
    errors.zoneId = 'Select a survey zone.';
  }

  const validTypes: DefectType[] = [
    'crack',
    'settlement',
    'spalling',
    'surface_defect',
    'other',
  ];
  if (!validTypes.includes(input.defectType)) {
    errors.defectType = 'Select a valid defect type.';
  }

  const xRes = parseSignedFiniteMm(input.xCoordRaw, 'X coordinate');
  if (xRes.error) errors.xCoordMm = xRes.error;

  const yRes = parseSignedFiniteMm(input.yCoordRaw, 'Y coordinate');
  if (yRes.error) errors.yCoordMm = yRes.error;

  if (!input.description.trim()) {
    errors.description = 'Enter a description or site observation.';
  }

  if (input.defectType === 'crack' || input.crackWidthRaw.trim() !== '') {
    const widthRes = parseNonNegativeMm(input.crackWidthRaw, 'Crack width');
    if (widthRes.error) errors.crackWidthMm = widthRes.error;
  }

  if (input.defectType === 'crack' || input.crackLengthRaw.trim() !== '') {
    const lengthRes = parseNonNegativeMm(input.crackLengthRaw, 'Crack length');
    if (lengthRes.error) errors.crackLengthMm = lengthRes.error;
  }

  return errors;
}

export function validateInstrumentVerification(
  input: InstrumentVerificationInput
): VerificationFieldErrors {
  const errors: VerificationFieldErrors = {};

  if (
    input.calibrationExpiryDate.trim() !== '' &&
    !isValidIsoDate(input.calibrationExpiryDate.trim())
  ) {
    errors.calibrationExpiryDate = 'Select a valid calibration expiry date.';
  }

  if (
    input.preSurveyCheck.date.trim() !== '' &&
    !isValidIsoDate(input.preSurveyCheck.date.trim())
  ) {
    errors.preSurveyDate = 'Select a valid pre-survey check date.';
  }

  if (
    input.preSurveyCheck.time.trim() !== '' &&
    !/^\d{2}:\d{2}$/.test(input.preSurveyCheck.time.trim())
  ) {
    errors.preSurveyTime = 'Enter a valid time (HH:MM).';
  }

  if (
    input.postSurveyCheck.date.trim() !== '' &&
    !isValidIsoDate(input.postSurveyCheck.date.trim())
  ) {
    errors.postSurveyDate = 'Select a valid post-survey check date.';
  }

  if (
    input.postSurveyCheck.time.trim() !== '' &&
    !/^\d{2}:\d{2}$/.test(input.postSurveyCheck.time.trim())
  ) {
    errors.postSurveyTime = 'Enter a valid time (HH:MM).';
  }

  return errors;
}

export function validateEngineeringReviewRaw(input: {
  reviewerName: string;
  reviewDate: string;
  outcome: EngineeringReviewOutcome;
  comments: string;
  followUpActions: string;
}): EngineeringReviewFieldErrors {
  const errors: EngineeringReviewFieldErrors = {};

  if (!input.reviewerName.trim()) {
    errors.reviewerName = 'Enter the reviewer name.';
  }

  if (!isValidIsoDate(input.reviewDate.trim())) {
    errors.reviewDate = 'Select a valid review date.';
  }

  const validOutcomes: EngineeringReviewOutcome[] = [
    'draft',
    'ready_for_review',
    'further_investigation_required',
    'reviewed',
  ];
  if (!validOutcomes.includes(input.outcome)) {
    errors.outcome = 'Select a valid review outcome.';
  }

  if (
    input.outcome === 'further_investigation_required' &&
    !input.comments.trim() &&
    !input.followUpActions.trim()
  ) {
    errors.comments =
      'Provide review comments or follow-up actions when further investigation is required.';
  }

  return errors;
}
