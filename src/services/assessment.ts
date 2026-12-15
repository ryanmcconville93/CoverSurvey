import {
  CoverReading,
  ReadingReliability,
  ScreeningAssessmentStatus,
} from '../types/survey';

export interface ReadingAssessment {
  status: ScreeningAssessmentStatus;
  reason: string;
  isAssessed: boolean;
  isRawBelowThreshold: boolean;
  repeatDifferenceMm: number | null;
}

export interface ReadingSummary {
  totalCount: number;
  reliableCount: number;
  questionableCount: number;
  unreliableCount: number;
  assessedCount: number;
  belowThresholdCount: number;
  atOrAboveThresholdCount: number;
  notAssessedCount: number;
  minAssessedCoverMm: number | null;
  maxAssessedCoverMm: number | null;
  meanAssessedCoverMm: number | null;
  reliableMinCoverMm: number | null;
  reliableMaxCoverMm: number | null;
  reliableMeanCoverMm: number | null;
}

function roundToTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isValidNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Screening threshold (mm) = nominal cover - permitted negative deviation.
 * Calculated only when both inputs are supplied and valid non-negative numbers.
 */
export function calculateScreeningThreshold(
  nominalCoverMm: number | null | undefined,
  permittedNegativeDeviationMm: number | null | undefined
): number | null {
  if (
    !isValidNonNegativeNumber(nominalCoverMm) ||
    !isValidNonNegativeNumber(permittedNegativeDeviationMm)
  ) {
    return null;
  }
  return roundToTwoDecimals(nominalCoverMm - permittedNegativeDeviationMm);
}

/**
 * Repeat difference (mm) = |primary - repeat|.
 * Never silently averages primary and repeat readings.
 */
export function calculateRepeatDifference(
  primaryCoverMm: number | null | undefined,
  repeatCoverMm: number | null | undefined
): number | null {
  if (
    !isValidNonNegativeNumber(primaryCoverMm) ||
    !isValidNonNegativeNumber(repeatCoverMm)
  ) {
    return null;
  }
  return roundToTwoDecimals(Math.abs(primaryCoverMm - repeatCoverMm));
}

export function assessCoverReading(
  reading: Pick<CoverReading, 'primaryCoverMm' | 'repeatCoverMm' | 'reliability'>,
  thresholdMm: number | null
): ReadingAssessment {
  const repeatDifferenceMm = calculateRepeatDifference(
    reading.primaryCoverMm,
    reading.repeatCoverMm
  );
  const hasValidPrimary = isValidNonNegativeNumber(reading.primaryCoverMm);
  const hasValidThreshold =
    typeof thresholdMm === 'number' && Number.isFinite(thresholdMm);
  const isRawBelowThreshold =
    hasValidPrimary && hasValidThreshold
      ? reading.primaryCoverMm < thresholdMm
      : false;

  if (!hasValidPrimary) {
    return {
      status: 'not_assessed',
      reason: 'Primary cover reading missing or invalid',
      isAssessed: false,
      isRawBelowThreshold: false,
      repeatDifferenceMm,
    };
  }

  if (reading.reliability === 'questionable') {
    return {
      status: 'not_assessed',
      reason: 'Questionable reading — excluded from assessed results',
      isAssessed: false,
      isRawBelowThreshold,
      repeatDifferenceMm,
    };
  }

  if (reading.reliability === 'unreliable') {
    return {
      status: 'not_assessed',
      reason: 'Unreliable reading — excluded from assessed results',
      isAssessed: false,
      isRawBelowThreshold,
      repeatDifferenceMm,
    };
  }

  if (!hasValidThreshold) {
    return {
      status: 'not_assessed',
      reason: 'Screening threshold not set in Survey Setup',
      isAssessed: false,
      isRawBelowThreshold: false,
      repeatDifferenceMm,
    };
  }

  if (reading.primaryCoverMm < thresholdMm) {
    return {
      status: 'below_threshold',
      reason: 'Below screening threshold — engineer review required',
      isAssessed: true,
      isRawBelowThreshold: true,
      repeatDifferenceMm,
    };
  }

  return {
    status: 'at_or_above_threshold',
    reason: 'At/above screening threshold',
    isAssessed: true,
    isRawBelowThreshold: false,
    repeatDifferenceMm,
  };
}

function computeCoverStats(values: number[]): {
  minMm: number | null;
  maxMm: number | null;
  meanMm: number | null;
} {
  if (values.length === 0) {
    return { minMm: null, maxMm: null, meanMm: null };
  }
  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (const val of values) {
    if (val < min) min = val;
    if (val > max) max = val;
    sum += val;
  }
  return {
    minMm: roundToTwoDecimals(min),
    maxMm: roundToTwoDecimals(max),
    meanMm: roundToTwoDecimals(sum / values.length),
  };
}

export function summariseReadings(
  readings: readonly Pick<
    CoverReading,
    'primaryCoverMm' | 'repeatCoverMm' | 'reliability'
  >[],
  thresholdMm: number | null
): ReadingSummary {
  let reliableCount = 0;
  let questionableCount = 0;
  let unreliableCount = 0;
  let belowThresholdCount = 0;
  let atOrAboveThresholdCount = 0;
  let notAssessedCount = 0;

  const assessedValues: number[] = [];
  const reliableValues: number[] = [];

  for (const reading of readings) {
    if (reading.reliability === 'reliable') reliableCount += 1;
    else if (reading.reliability === 'questionable') questionableCount += 1;
    else if (reading.reliability === 'unreliable') unreliableCount += 1;

    if (
      reading.reliability === 'reliable' &&
      isValidNonNegativeNumber(reading.primaryCoverMm)
    ) {
      reliableValues.push(reading.primaryCoverMm);
    }

    const assessment = assessCoverReading(reading, thresholdMm);
    if (assessment.status === 'below_threshold') {
      belowThresholdCount += 1;
      assessedValues.push(reading.primaryCoverMm);
    } else if (assessment.status === 'at_or_above_threshold') {
      atOrAboveThresholdCount += 1;
      assessedValues.push(reading.primaryCoverMm);
    } else {
      notAssessedCount += 1;
    }
  }

  const assessedStats = computeCoverStats(assessedValues);
  const reliableStats = computeCoverStats(reliableValues);

  return {
    totalCount: readings.length,
    reliableCount,
    questionableCount,
    unreliableCount,
    assessedCount: assessedValues.length,
    belowThresholdCount,
    atOrAboveThresholdCount,
    notAssessedCount,
    minAssessedCoverMm: assessedStats.minMm,
    maxAssessedCoverMm: assessedStats.maxMm,
    meanAssessedCoverMm: assessedStats.meanMm,
    reliableMinCoverMm: reliableStats.minMm,
    reliableMaxCoverMm: reliableStats.maxMm,
    reliableMeanCoverMm: reliableStats.meanMm,
  };
}

export function formatReliabilityLabel(reliability: ReadingReliability): string {
  switch (reliability) {
    case 'reliable':
      return 'Reliable';
    case 'questionable':
      return 'Questionable';
    case 'unreliable':
      return 'Unreliable';
  }
}

export function formatAssessmentShortLabel(status: ScreeningAssessmentStatus): string {
  switch (status) {
    case 'below_threshold':
      return 'Below threshold';
    case 'at_or_above_threshold':
      return 'At/above threshold';
    case 'not_assessed':
      return 'Not assessed';
  }
}
