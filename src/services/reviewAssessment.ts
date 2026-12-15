import {
  CoverReading,
  Defect,
  DefectPhoto,
  EngineeringReviewEntry,
  InstrumentVerification,
  InstrumentVerificationInput,
  ReviewNavigationTarget,
  SurveyDraftInput,
  SurveyZone,
} from '../types/survey';
import {
  formatDefectTypeLabel,
  formatUkDate,
  getTodayIsoDate,
  normaliseSurveyMode,
} from '../utils/formatting';
import {
  assessCoverReading,
  calculateScreeningThreshold,
  ReadingSummary,
  summariseReadings,
} from './assessment';
import { isValidIsoDate } from '../utils/validation';

export type ReviewFindingSeverity = 'high' | 'medium' | 'low';

export type ReviewFindingCategory =
  | 'verification'
  | 'survey_info'
  | 'readings'
  | 'defects'
  | 'review_status';

export interface ReviewFinding {
  id: string;
  severity: ReviewFindingSeverity;
  category: ReviewFindingCategory;
  title: string;
  detail: string;
  actionLabel: string;
  target: ReviewNavigationTarget;
}

export interface InstrumentVerificationEvaluation {
  missingInstrumentFields: string[];
  missingCalibrationFields: string[];
  isCalibrationExpiredAtSurvey: boolean;
  isCalibrationExpiredNow: boolean;
  isCalibrationExpired: boolean;
  preSurveyHoldPointActive: boolean;
  preSurveyDetailsIncomplete: boolean;
  postSurveyNotCompleted: boolean;
  postSurveyUnsatisfactory: boolean;
  postSurveyDetailsIncomplete: boolean;
  preSurveyUnsatisfactory: boolean;
  hasAnyFlag: boolean;
}

export interface SurveyReviewSummary {
  currentFingerprint: string;
  latestReview: EngineeringReviewEntry | null;
  isLatestReviewStale: boolean;
  verificationEvaluation: InstrumentVerificationEvaluation;
  readingSummary: ReadingSummary;
  thresholdMm: number | null;
  findings: ReviewFinding[];
  countsBySeverity: {
    high: number;
    medium: number;
    low: number;
    total: number;
  };
  outstandingDefectActionsCount: number;
  furtherInvestigationDefectsCount: number;
}

function isIsoDate(value: string | null | undefined): value is string {
  return isValidIsoDate(value?.trim());
}

/**
 * Deterministic FNV-1a 64-bit-paired hash over canonical JSON so underlying survey edits
 * reliably flag previously recorded engineering reviews without storing huge snapshots.
 */
function hashStringDeterministic(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function computeSurveyDataFingerprint(params: {
  survey: Pick<
    SurveyDraftInput,
    | 'projectName'
    | 'testReference'
    | 'assetId'
    | 'locationSection'
    | 'pourReference'
    | 'drawingReference'
    | 'surveyDate'
    | 'testedBy'
    | 'checkedBy'
    | 'surveyedFace'
    | 'surfaceCondition'
    | 'barArrangement'
    | 'nominalCoverMm'
    | 'permittedNegativeDeviationMm'
    | 'notes'
  >;
  verification: InstrumentVerificationInput;
  zones: readonly SurveyZone[];
  readings: readonly CoverReading[];
  defects: readonly Defect[];
  photos: readonly Pick<DefectPhoto, 'id' | 'defectId' | 'photoRef' | 'caption' | 'sizeBytes'>[];
}): string {
  const canonical = {
    survey: {
      projectName: params.survey.projectName.trim(),
      testReference: params.survey.testReference.trim(),
      assetId: params.survey.assetId.trim(),
      locationSection: params.survey.locationSection.trim(),
      pourReference: params.survey.pourReference.trim(),
      drawingReference: params.survey.drawingReference.trim(),
      surveyDate: params.survey.surveyDate.trim(),
      testedBy: params.survey.testedBy.trim(),
      checkedBy: params.survey.checkedBy.trim(),
      surveyedFace: params.survey.surveyedFace.trim(),
      surfaceCondition: params.survey.surfaceCondition.trim(),
      barArrangement: params.survey.barArrangement.trim(),
      nominalCoverMm: params.survey.nominalCoverMm,
      permittedNegativeDeviationMm: params.survey.permittedNegativeDeviationMm,
      notes: params.survey.notes.trim(),
    },
    verification: {
      manufacturer: params.verification.manufacturer.trim(),
      model: params.verification.model.trim(),
      serialNumber: params.verification.serialNumber.trim(),
      calibrationReference: params.verification.calibrationReference.trim(),
      calibrationExpiryDate: params.verification.calibrationExpiryDate.trim(),
      calibrationNotes: params.verification.calibrationNotes.trim(),
      verificationBlockRef: params.verification.verificationBlockRef.trim(),
      preSurveyCheck: {
        status: params.verification.preSurveyCheck.status,
        date: params.verification.preSurveyCheck.date.trim(),
        time: params.verification.preSurveyCheck.time.trim(),
        result: params.verification.preSurveyCheck.result.trim(),
        observations: params.verification.preSurveyCheck.observations.trim(),
      },
      postSurveyCheck: {
        status: params.verification.postSurveyCheck.status,
        date: params.verification.postSurveyCheck.date.trim(),
        time: params.verification.postSurveyCheck.time.trim(),
        result: params.verification.postSurveyCheck.result.trim(),
        observations: params.verification.postSurveyCheck.observations.trim(),
      },
    },
    zones: [...params.zones]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((z) => ({
        id: z.id,
        code: z.code.trim(),
        name: z.name.trim(),
        description: z.description.trim(),
        surveyedFace: z.surveyedFace.trim(),
        coordinateOrigin: z.coordinateOrigin.trim(),
      })),
    readings: [...params.readings]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => ({
        id: r.id,
        zoneId: r.zoneId ?? null,
        locationRef: (r.locationRef ?? '').trim(),
        readingRef: r.readingRef,
        barId: r.barId.trim(),
        barDirection: r.barDirection.trim(),
        xCoordMm: r.xCoordMm,
        yCoordMm: r.yCoordMm,
        assumedBarDiameterMm: r.assumedBarDiameterMm,
        primaryCoverMm: r.primaryCoverMm,
        repeatCoverMm: r.repeatCoverMm,
        reliability: r.reliability,
        interferenceNotes: r.interferenceNotes.trim(),
      })),
    defects: [...params.defects]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((d) => ({
        id: d.id,
        defectRef: d.defectRef,
        defectType: d.defectType,
        zoneId: d.zoneId,
        xCoordMm: d.xCoordMm,
        yCoordMm: d.yCoordMm,
        description: d.description.trim(),
        crackWidthMm: d.crackWidthMm,
        crackLengthMm: d.crackLengthMm,
        crackOrientation: d.crackOrientation.trim(),
        overReinforcement: d.overReinforcement,
        settlementObservations: d.settlementObservations.trim(),
        recommendedFollowUp: d.recommendedFollowUp.trim(),
        followUpStatus: d.followUpStatus,
        linkedReadingIds: [...d.linkedReadingIds].sort(),
      })),
    photos: [...params.photos]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p) => ({
        id: p.id,
        defectId: p.defectId,
        photoRef: p.photoRef,
        caption: p.caption.trim(),
        sizeBytes: p.sizeBytes,
      })),
  };

  return hashStringDeterministic(JSON.stringify(canonical));
}

export function evaluateInstrumentVerification(
  verification: InstrumentVerificationInput | InstrumentVerification,
  surveyDate: string,
  referenceDateIso?: string
): InstrumentVerificationEvaluation {
  const refDate = isIsoDate(referenceDateIso) ? referenceDateIso : getTodayIsoDate();

  const missingInstrumentFields: string[] = [];
  if (!verification.manufacturer.trim()) missingInstrumentFields.push('Manufacturer');
  if (!verification.model.trim()) missingInstrumentFields.push('Model');
  if (!verification.serialNumber.trim()) missingInstrumentFields.push('Serial number');
  if (!verification.verificationBlockRef.trim()) {
    missingInstrumentFields.push('Verification block / reference');
  }

  const missingCalibrationFields: string[] = [];
  if (!verification.calibrationReference.trim()) {
    missingCalibrationFields.push('Calibration certificate / reference');
  }
  if (!isIsoDate(verification.calibrationExpiryDate)) {
    missingCalibrationFields.push('Calibration expiry date');
  }

  const expiryDate = verification.calibrationExpiryDate.trim();
  const isCalibrationExpiredAtSurvey =
    isIsoDate(expiryDate) && isIsoDate(surveyDate) && expiryDate < surveyDate.trim();
  const isCalibrationExpiredNow = isIsoDate(expiryDate) && expiryDate < refDate;
  const isCalibrationExpired =
    isCalibrationExpiredAtSurvey || isCalibrationExpiredNow;

  const pre = verification.preSurveyCheck;
  const post = verification.postSurveyCheck;

  const preSurveyHoldPointActive = pre.status !== 'satisfactory';
  const preSurveyUnsatisfactory = pre.status === 'unsatisfactory';
  const preSurveyDetailsIncomplete =
    pre.status === 'satisfactory' &&
    (!isIsoDate(pre.date) || !pre.time.trim() || !pre.result.trim());

  const postSurveyNotCompleted = post.status === 'not_completed';
  const postSurveyUnsatisfactory = post.status === 'unsatisfactory';
  const postSurveyDetailsIncomplete =
    post.status === 'satisfactory' &&
    (!isIsoDate(post.date) || !post.time.trim() || !post.result.trim());

  const hasAnyFlag =
    missingInstrumentFields.length > 0 ||
    missingCalibrationFields.length > 0 ||
    isCalibrationExpired ||
    preSurveyHoldPointActive ||
    preSurveyDetailsIncomplete ||
    postSurveyNotCompleted ||
    postSurveyUnsatisfactory ||
    postSurveyDetailsIncomplete;

  return {
    missingInstrumentFields,
    missingCalibrationFields,
    isCalibrationExpiredAtSurvey,
    isCalibrationExpiredNow,
    isCalibrationExpired,
    preSurveyHoldPointActive,
    preSurveyDetailsIncomplete,
    postSurveyNotCompleted,
    postSurveyUnsatisfactory,
    postSurveyDetailsIncomplete,
    preSurveyUnsatisfactory,
    hasAnyFlag,
  };
}

export function evaluateSurveyReview(params: {
  survey: SurveyDraftInput;
  verification: InstrumentVerificationInput | InstrumentVerification;
  zones: readonly SurveyZone[];
  readings: readonly CoverReading[];
  defects: readonly Defect[];
  photos: readonly Pick<DefectPhoto, 'id' | 'defectId' | 'photoRef' | 'caption' | 'sizeBytes'>[];
  reviews: readonly EngineeringReviewEntry[];
  referenceDateIso?: string;
}): SurveyReviewSummary {
  const {
    survey,
    verification,
    zones,
    readings,
    defects,
    photos,
    reviews,
    referenceDateIso,
  } = params;

  const isQuickMode = normaliseSurveyMode(survey.surveyMode) === 'quick';
  const verificationTarget: ReviewNavigationTarget = {
    tab: 'setup',
    section: 'instrument',
  };

  const thresholdMm = calculateScreeningThreshold(
    survey.nominalCoverMm,
    survey.permittedNegativeDeviationMm
  );
  const readingSummary = summariseReadings(readings, thresholdMm);
  const verificationEvaluation = evaluateInstrumentVerification(
    verification,
    survey.surveyDate,
    referenceDateIso
  );
  const currentFingerprint = computeSurveyDataFingerprint({
    survey,
    verification,
    zones,
    readings,
    defects,
    photos,
  });

  const sortedReviews = [...reviews].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const latestReview = sortedReviews[0] ?? null;
  const isLatestReviewStale = Boolean(
    !isQuickMode &&
      latestReview &&
      latestReview.dataFingerprint !== currentFingerprint
  );

  const findings: ReviewFinding[] = [];

  // 1. Stale review notice (High, Detailed Investigation only)
  if (!isQuickMode && latestReview && isLatestReviewStale) {
    findings.push({
      id: 'stale-review',
      severity: 'high',
      category: 'review_status',
      title: 'Underlying survey data changed since latest engineering review',
      detail: `Review ${latestReview.reviewRef} (${formatUkDate(
        latestReview.reviewDate
      )} by ${latestReview.reviewerName}) no longer matches the current survey setup, instrument checks, readings, defects, or photos. Re-check findings and record a new review entry.`,
      actionLabel: 'Log updated review',
      target: { tab: 'review', section: 'engineering-review' },
    });
  }

  // 2. Instrument Verification Checks (High / Medium)
  if (verification.preSurveyCheck.status === 'unsatisfactory') {
    findings.push({
      id: 'pre-check-unsatisfactory',
      severity: 'high',
      category: 'verification',
      title: 'Pre-survey verification check marked Unsatisfactory',
      detail:
        'Pre-use hold point failed. Recorded cover measurements remain stored for investigation, but quantitative screening results cannot be relied upon without satisfactory instrument verification.',
      actionLabel: 'Inspect pre-survey check',
      target: verificationTarget,
    });
  } else if (verification.preSurveyCheck.status === 'not_completed') {
    findings.push({
      id: 'pre-check-missing',
      severity: 'high',
      category: 'verification',
      title: 'Pre-survey verification check not completed (Hold point)',
      detail:
        'Record the pre-use cover meter verification block check before relying on quantitative cover assessments. Existing measurements are preserved.',
      actionLabel: 'Complete pre-survey check',
      target: verificationTarget,
    });
  }

  if (verificationEvaluation.postSurveyUnsatisfactory) {
    findings.push({
      id: 'post-check-unsatisfactory',
      severity: 'high',
      category: 'verification',
      title: 'Post-survey verification check marked Unsatisfactory',
      detail:
        'Post-survey check indicated drift or unsatisfactory verification. All recorded readings are preserved for engineering review.',
      actionLabel: 'Inspect post-survey check',
      target: verificationTarget,
    });
  }

  if (verificationEvaluation.isCalibrationExpired) {
    const expiryFormatted = formatUkDate(verification.calibrationExpiryDate);
    findings.push({
      id: 'calibration-expired',
      severity: 'high',
      category: 'verification',
      title: `Instrument calibration expired (${expiryFormatted})`,
      detail: verificationEvaluation.isCalibrationExpiredAtSurvey
        ? `Calibration expired on ${expiryFormatted}, prior to the survey date (${formatUkDate(
            survey.surveyDate
          )}). Readings are retained, but instrument traceability requires engineering review.`
        : `Calibration expired on ${expiryFormatted}. Verify certificate currency before issuing findings.`,
      actionLabel: 'Update calibration details',
      target: verificationTarget,
    });
  }

  // 3. Readings requiring engineer review (High / Medium)
  const belowThresholdReadings = readings.filter(
    (r) => assessCoverReading(r, thresholdMm).status === 'below_threshold'
  );
  if (belowThresholdReadings.length > 0) {
    const refs = belowThresholdReadings
      .slice(0, 6)
      .map((r) => `${r.readingRef} (${r.primaryCoverMm} mm)`)
      .join(', ');
    const overflow =
      belowThresholdReadings.length > 6
        ? ` +${belowThresholdReadings.length - 6} more`
        : '';
    findings.push({
      id: 'readings-below-threshold',
      severity: 'high',
      category: 'readings',
      title: `${belowThresholdReadings.length} cover reading${
        belowThresholdReadings.length === 1 ? '' : 's'
      } below screening threshold (${thresholdMm} mm)`,
      detail: `Engineer review required (not an automatic failure): ${refs}${overflow}.`,
      actionLabel:
        belowThresholdReadings.length === 1
          ? `Open ${belowThresholdReadings[0].readingRef}`
          : 'View below-threshold readings',
      target:
        belowThresholdReadings.length === 1
          ? {
              tab: 'readings',
              statusFilter: 'below_threshold',
              editingReadingId: belowThresholdReadings[0].id,
            }
          : { tab: 'readings', statusFilter: 'below_threshold' },
    });
  }

  const unreliableReadings = readings.filter((r) => r.reliability === 'unreliable');
  if (unreliableReadings.length > 0) {
    const refs = unreliableReadings
      .slice(0, 6)
      .map((r) => `${r.readingRef} (${r.primaryCoverMm} mm)`)
      .join(', ');
    const overflow =
      unreliableReadings.length > 6
        ? ` +${unreliableReadings.length - 6} more`
        : '';
    findings.push({
      id: 'readings-unreliable',
      severity: 'high',
      category: 'readings',
      title: `${unreliableReadings.length} unreliable cover reading${
        unreliableReadings.length === 1 ? '' : 's'
      } excluded from assessed statistics`,
      detail: `Retained in record for traceability: ${refs}${overflow}.`,
      actionLabel:
        unreliableReadings.length === 1
          ? `Open ${unreliableReadings[0].readingRef}`
          : 'View unreliable readings',
      target:
        unreliableReadings.length === 1
          ? {
              tab: 'readings',
              reliabilityFilter: 'unreliable',
              editingReadingId: unreliableReadings[0].id,
            }
          : { tab: 'readings', reliabilityFilter: 'unreliable' },
    });
  }

  // 4. Defects requiring further investigation (High, Detailed Investigation only)
  const furtherInvestigationDefects = isQuickMode
    ? []
    : defects.filter((d) => d.followUpStatus === 'further_investigation');
  if (furtherInvestigationDefects.length > 0) {
    const refs = furtherInvestigationDefects
      .slice(0, 5)
      .map((d) => `${d.defectRef} (${formatDefectTypeLabel(d.defectType)})`)
      .join(', ');
    const overflow =
      furtherInvestigationDefects.length > 5
        ? ` +${furtherInvestigationDefects.length - 5} more`
        : '';
    findings.push({
      id: 'defects-further-investigation',
      severity: 'high',
      category: 'defects',
      title: `${furtherInvestigationDefects.length} defect${
        furtherInvestigationDefects.length === 1 ? '' : 's'
      } marked Further investigation`,
      detail: `Requires structural review or follow-up testing: ${refs}${overflow}.`,
      actionLabel:
        furtherInvestigationDefects.length === 1
          ? `Open ${furtherInvestigationDefects[0].defectRef}`
          : 'View investigation defects',
      target:
        furtherInvestigationDefects.length === 1
          ? {
              tab: 'defects',
              statusFilter: 'further_investigation',
              editingDefectId: furtherInvestigationDefects[0].id,
            }
          : { tab: 'defects', statusFilter: 'further_investigation' },
    });
  }

  // 5. Medium severity: Missing survey setup / cover parameters / reinforcement context
  const missingRequiredSetup: string[] = [];
  if (!survey.projectName.trim()) missingRequiredSetup.push('Project Name');
  if (!survey.testReference.trim()) missingRequiredSetup.push('Test Reference');
  if (!survey.assetId.trim()) missingRequiredSetup.push('Asset / Base ID');
  if (!survey.surveyDate.trim()) missingRequiredSetup.push('Survey Date');
  if (!survey.testedBy.trim()) missingRequiredSetup.push('Tested By');

  if (missingRequiredSetup.length > 0) {
    findings.push({
      id: 'missing-required-setup',
      severity: 'medium',
      category: 'survey_info',
      title: `Missing ${missingRequiredSetup.length} required survey setup field${
        missingRequiredSetup.length === 1 ? '' : 's'
      }`,
      detail: `Complete in Survey Setup: ${missingRequiredSetup.join(', ')}.`,
      actionLabel: 'Complete Survey Setup',
      target: { tab: 'setup' },
    });
  }

  const missingTechnicalContext: string[] = [];
  if (survey.nominalCoverMm === null) missingTechnicalContext.push('Nominal Cover (mm)');
  if (survey.permittedNegativeDeviationMm === null) {
    missingTechnicalContext.push('Permitted Negative Deviation (mm)');
  }
  if (!isQuickMode && !survey.barArrangement.trim()) {
    missingTechnicalContext.push('Bar Arrangement');
  }
  if (!survey.drawingReference.trim()) {
    missingTechnicalContext.push('Drawing Reference');
  }
  if (!isQuickMode && !survey.surveyedFace.trim()) {
    missingTechnicalContext.push('Surveyed Face');
  }

  if (missingTechnicalContext.length > 0) {
    findings.push({
      id: 'missing-technical-context',
      severity: 'medium',
      category: 'survey_info',
      title: isQuickMode
        ? 'Incomplete cover specification or drawing reference'
        : 'Incomplete reinforcement or cover specification details',
      detail: `Missing context in Survey Setup: ${missingTechnicalContext.join(', ')}.`,
      actionLabel: 'Update Survey Setup',
      target: { tab: 'setup' },
    });
  }

  // Medium: Missing instrument details or calibration metadata or incomplete post-check
  if (
    verificationEvaluation.missingInstrumentFields.length > 0 ||
    verificationEvaluation.missingCalibrationFields.length > 0
  ) {
    const allMissing = [
      ...verificationEvaluation.missingInstrumentFields,
      ...verificationEvaluation.missingCalibrationFields,
    ];
    findings.push({
      id: 'missing-instrument-details',
      severity: 'medium',
      category: 'verification',
      title: 'Incomplete cover meter or calibration records',
      detail: `Missing: ${allMissing.join(', ')}.`,
      actionLabel: 'Edit instrument details',
      target: verificationTarget,
    });
  }

  if (verificationEvaluation.postSurveyNotCompleted) {
    findings.push({
      id: 'post-check-missing',
      severity: 'medium',
      category: 'verification',
      title: 'Post-survey verification check not completed',
      detail:
        'Record the post-survey verification block check upon completing site readings to confirm zero instrument drift.',
      actionLabel: 'Record post-survey check',
      target: verificationTarget,
    });
  }

  if (
    verificationEvaluation.preSurveyDetailsIncomplete ||
    verificationEvaluation.postSurveyDetailsIncomplete
  ) {
    const which = [
      verificationEvaluation.preSurveyDetailsIncomplete ? 'Pre-survey' : null,
      verificationEvaluation.postSurveyDetailsIncomplete ? 'Post-survey' : null,
    ]
      .filter(Boolean)
      .join(' and ');
    findings.push({
      id: 'check-metadata-incomplete',
      severity: 'medium',
      category: 'verification',
      title: `${which} check marked Satisfactory with missing date, time, or result`,
      detail: 'Complete date, time, and verification block result for audit traceability.',
      actionLabel: 'Complete check details',
      target: verificationTarget,
    });
  }

  // Medium: Questionable readings
  const questionableReadings = readings.filter(
    (r) => r.reliability === 'questionable'
  );
  if (questionableReadings.length > 0) {
    const refs = questionableReadings
      .slice(0, 6)
      .map((r) => `${r.readingRef} (${r.primaryCoverMm} mm)`)
      .join(', ');
    const overflow =
      questionableReadings.length > 6
        ? ` +${questionableReadings.length - 6} more`
        : '';
    findings.push({
      id: 'readings-questionable',
      severity: 'medium',
      category: 'readings',
      title: `${questionableReadings.length} questionable reading${
        questionableReadings.length === 1 ? '' : 's'
      } excluded from assessed statistics`,
      detail: `Review interference notes and repeat readings: ${refs}${overflow}.`,
      actionLabel:
        questionableReadings.length === 1
          ? `Open ${questionableReadings[0].readingRef}`
          : 'View questionable readings',
      target:
        questionableReadings.length === 1
          ? {
              tab: 'readings',
              reliabilityFilter: 'questionable',
              editingReadingId: questionableReadings[0].id,
            }
          : { tab: 'readings', reliabilityFilter: 'questionable' },
    });
  }

  // Medium: Outstanding defect follow-up actions (Detailed Investigation only)
  const openOrMonitoringDefects = isQuickMode
    ? []
    : defects.filter(
        (d) => d.followUpStatus === 'open' || d.followUpStatus === 'monitoring'
      );
  if (openOrMonitoringDefects.length > 0) {
    const refs = openOrMonitoringDefects
      .slice(0, 5)
      .map((d) =>
        d.recommendedFollowUp.trim()
          ? `${d.defectRef} (${d.recommendedFollowUp.trim()})`
          : d.defectRef
      )
      .join('; ');
    const overflow =
      openOrMonitoringDefects.length > 5
        ? ` +${openOrMonitoringDefects.length - 5} more`
        : '';
    findings.push({
      id: 'defects-open-followup',
      severity: 'medium',
      category: 'defects',
      title: `${openOrMonitoringDefects.length} defect${
        openOrMonitoringDefects.length === 1 ? '' : 's'
      } with open or monitoring follow-up status`,
      detail: refs + overflow,
      actionLabel:
        openOrMonitoringDefects.length === 1
          ? `Open ${openOrMonitoringDefects[0].defectRef}`
          : 'View Defect Log',
      target:
        openOrMonitoringDefects.length === 1
          ? {
              tab: 'defects',
              statusFilter: openOrMonitoringDefects[0].followUpStatus,
              editingDefectId: openOrMonitoringDefects[0].id,
            }
          : { tab: 'defects', statusFilter: 'open' },
    });
  }

  // Medium: No engineering review recorded yet when survey has data (Detailed Investigation only)
  if (
    !isQuickMode &&
    latestReview === null &&
    (readings.length > 0 || defects.length > 0)
  ) {
    findings.push({
      id: 'no-engineering-review',
      severity: 'medium',
      category: 'review_status',
      title: 'No engineering review entry recorded',
      detail:
        'Record an engineering review disposition (Draft, Ready for Review, Further Investigation Required, or Reviewed) once site checks are inspected.',
      actionLabel: 'Record engineering review',
      target: { tab: 'review', section: 'engineering-review' },
    });
  } else if (
    !isQuickMode &&
    latestReview &&
    latestReview.outcome === 'further_investigation_required' &&
    !isLatestReviewStale
  ) {
    findings.push({
      id: 'review-outcome-further-investigation',
      severity: 'medium',
      category: 'review_status',
      title: `Latest review (${latestReview.reviewRef}) requires further investigation`,
      detail:
        latestReview.followUpActions.trim() ||
        latestReview.comments.trim() ||
        'See Engineering Review history for follow-up requirements.',
      actionLabel: 'Update engineering review',
      target: { tab: 'review', section: 'engineering-review' },
    });
  }

  // 6. Low / Advisory notes
  if (readings.length === 0) {
    findings.push({
      id: 'no-readings-recorded',
      severity: 'low',
      category: 'readings',
      title: 'No cover readings recorded yet',
      detail: 'Add cover meter measurements in the Readings tab.',
      actionLabel: 'Go to Readings',
      target: { tab: 'readings' },
    });
  } else {
    const withoutRepeatCount = readings.filter((r) => r.repeatCoverMm === null).length;
    if (withoutRepeatCount === readings.length) {
      findings.push({
        id: 'no-repeat-readings',
        severity: 'low',
        category: 'readings',
        title: 'No repeat cover checks recorded',
        detail:
          'All readings currently contain primary cover values only without repeat confirmation readings.',
        actionLabel: 'Review Readings',
        target: { tab: 'readings' },
      });
    }
  }

  if (!isQuickMode && !survey.checkedBy.trim()) {
    findings.push({
      id: 'checked-by-missing',
      severity: 'low',
      category: 'survey_info',
      title: 'Checked By / Approver not named in Survey Setup',
      detail: 'Assign a reviewing engineer name in Survey Setup for report traceability.',
      actionLabel: 'Edit Survey Setup',
      target: { tab: 'setup' },
    });
  }

  const highCount = findings.filter((f) => f.severity === 'high').length;
  const mediumCount = findings.filter((f) => f.severity === 'medium').length;
  const lowCount = findings.filter((f) => f.severity === 'low').length;

  return {
    currentFingerprint,
    latestReview,
    isLatestReviewStale,
    verificationEvaluation,
    readingSummary,
    thresholdMm,
    findings,
    countsBySeverity: {
      high: highCount,
      medium: mediumCount,
      low: lowCount,
      total: findings.length,
    },
    outstandingDefectActionsCount: isQuickMode
      ? 0
      : defects.filter((d) => d.followUpStatus !== 'closed').length,
    furtherInvestigationDefectsCount: furtherInvestigationDefects.length,
  };
}
