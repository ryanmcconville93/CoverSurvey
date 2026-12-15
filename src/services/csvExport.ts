import { strToU8, zipSync } from 'fflate';
import {
  formatDefectFollowUpStatusLabel,
  formatDefectTypeLabel,
  formatEngineeringReviewOutcomeLabel,
  formatOverReinforcementLabel,
  formatSurveyModeLabel,
  formatSurveyStatusLabel,
  formatUkDate,
  formatUkDateTime,
  formatVerificationCheckStatusLabel,
  normaliseSurveyMode,
} from '../utils/formatting';
import {
  assessCoverReading,
  formatAssessmentShortLabel,
  formatReliabilityLabel,
} from './assessment';
import { sanitiseFileSlug, SurveyExportBundle } from './surveyExportData';

export interface CsvFileArtifact {
  id:
    | 'survey'
    | 'zones'
    | 'readings'
    | 'defects'
    | 'verification'
    | 'reviews';
  label: string;
  filename: string;
  rowCount: number;
  content: string; // Includes UTF-8 BOM for Excel compatibility
}

export type CsvCellValue = string | number | boolean | null | undefined;

const FORMULA_TRIGGER_REGEX = /^[\t\r ]*[=+\-@]|^[\t\r]/;

/**
 * Neutralises potential spreadsheet formula injection payloads on string cells
 * while preserving signed numeric values (e.g. negative X/Y mm coordinates).
 */
export function sanitiseCsvFormulaInjection(value: string): string {
  if (value === '') return '';
  if (FORMULA_TRIGGER_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function formatCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  const safeText = sanitiseCsvFormulaInjection(String(value));
  if (
    safeText.includes(',') ||
    safeText.includes('"') ||
    safeText.includes('\n') ||
    safeText.includes('\r')
  ) {
    return `"${safeText.replace(/"/g, '""')}"`;
  }
  return safeText;
}

export function serialiseCsvTable(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): string {
  const headerLine = headers.map(formatCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(formatCsvCell).join(','));
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function buildSurveyCsvArtifacts(
  bundle: SurveyExportBundle
): CsvFileArtifact[] {
  const {
    survey,
    zones,
    readings,
    defects,
    photos,
    verification,
    reviews,
    reviewSummary,
    generatedAtIso,
    reportReference,
  } = bundle;

  const prefix = sanitiseFileSlug(
    survey.testReference || survey.assetId || 'cover-survey'
  );

  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const readingById = new Map(readings.map((r) => [r.id, r]));

  const linkedDefectsByReadingId = new Map<string, typeof defects>();
  for (const defect of defects) {
    for (const rid of defect.linkedReadingIds) {
      const list = linkedDefectsByReadingId.get(rid) ?? [];
      list.push(defect);
      linkedDefectsByReadingId.set(rid, list);
    }
  }

  const photosByDefectId = new Map<string, typeof photos>();
  for (const photo of photos) {
    const list = photosByDefectId.get(photo.defectId) ?? [];
    list.push(photo);
    photosByDefectId.set(photo.defectId, list);
  }

  const isQuickMode = normaliseSurveyMode(survey.surveyMode) === 'quick';
  const modeLabel = formatSurveyModeLabel(normaliseSurveyMode(survey.surveyMode));

  const readingCountByZoneId = new Map<string, number>();
  for (const reading of readings) {
    if (!reading.zoneId) continue;
    readingCountByZoneId.set(
      reading.zoneId,
      (readingCountByZoneId.get(reading.zoneId) ?? 0) + 1
    );
  }

  const defectCountByZoneId = new Map<string, number>();
  for (const defect of defects) {
    defectCountByZoneId.set(
      defect.zoneId,
      (defectCountByZoneId.get(defect.zoneId) ?? 0) + 1
    );
  }

  const { readingSummary, verificationEvaluation, thresholdMm } = reviewSummary;

  // 1. Survey Information CSV
  const surveyHeaders = isQuickMode
    ? [
        'survey_id',
        'report_reference',
        'exported_at_uk',
        'survey_mode',
        'survey_status',
        'project_name',
        'test_reference',
        'asset_id',
        'location_section',
        'drawing_reference',
        'survey_date_uk',
        'tested_by',
        'nominal_cover_mm',
        'permitted_negative_deviation_mm',
        'screening_threshold_mm',
        'total_readings',
        'reliable_readings',
        'questionable_readings',
        'unreliable_readings',
        'assessed_readings',
        'below_threshold_count',
        'at_or_above_threshold_count',
        'not_assessed_count',
        'min_assessed_cover_mm',
        'mean_assessed_cover_mm',
        'max_assessed_cover_mm',
        'pre_use_hold_point_active',
        'calibration_expired_flag',
        'notes',
        'created_at_uk',
        'updated_at_uk',
      ]
    : [
        'survey_id',
        'report_reference',
        'exported_at_uk',
        'survey_mode',
        'survey_status',
        'project_name',
        'test_reference',
        'asset_id',
        'location_section',
        'pour_reference',
        'drawing_reference',
        'survey_date_uk',
        'tested_by',
        'checked_by',
        'surveyed_face',
        'surface_condition',
        'bar_arrangement',
        'nominal_cover_mm',
        'permitted_negative_deviation_mm',
        'screening_threshold_mm',
        'total_readings',
        'reliable_readings',
        'questionable_readings',
        'unreliable_readings',
        'assessed_readings',
        'below_threshold_count',
        'at_or_above_threshold_count',
        'not_assessed_count',
        'min_assessed_cover_mm',
        'mean_assessed_cover_mm',
        'max_assessed_cover_mm',
        'total_defects',
        'total_photos',
        'pre_use_hold_point_active',
        'calibration_expired_flag',
        'latest_review_ref',
        'latest_review_outcome',
        'latest_review_outdated_flag',
        'notes',
        'created_at_uk',
        'updated_at_uk',
      ];

  const surveyRow: CsvCellValue[] = isQuickMode
    ? [
        survey.id,
        reportReference,
        formatUkDateTime(generatedAtIso),
        modeLabel,
        formatSurveyStatusLabel(survey.status),
        survey.projectName,
        survey.testReference,
        survey.assetId,
        survey.locationSection,
        survey.drawingReference,
        formatUkDate(survey.surveyDate),
        survey.testedBy,
        survey.nominalCoverMm,
        survey.permittedNegativeDeviationMm,
        thresholdMm,
        readingSummary.totalCount,
        readingSummary.reliableCount,
        readingSummary.questionableCount,
        readingSummary.unreliableCount,
        readingSummary.assessedCount,
        readingSummary.belowThresholdCount,
        readingSummary.atOrAboveThresholdCount,
        readingSummary.notAssessedCount,
        readingSummary.minAssessedCoverMm,
        readingSummary.meanAssessedCoverMm,
        readingSummary.maxAssessedCoverMm,
        verificationEvaluation.preSurveyHoldPointActive,
        verificationEvaluation.isCalibrationExpired,
        survey.notes,
        formatUkDateTime(survey.createdAt),
        formatUkDateTime(survey.updatedAt),
      ]
    : [
        survey.id,
        reportReference,
        formatUkDateTime(generatedAtIso),
        modeLabel,
        formatSurveyStatusLabel(survey.status),
        survey.projectName,
        survey.testReference,
        survey.assetId,
        survey.locationSection,
        survey.pourReference,
        survey.drawingReference,
        formatUkDate(survey.surveyDate),
        survey.testedBy,
        survey.checkedBy,
        survey.surveyedFace,
        survey.surfaceCondition,
        survey.barArrangement,
        survey.nominalCoverMm,
        survey.permittedNegativeDeviationMm,
        thresholdMm,
        readingSummary.totalCount,
        readingSummary.reliableCount,
        readingSummary.questionableCount,
        readingSummary.unreliableCount,
        readingSummary.assessedCount,
        readingSummary.belowThresholdCount,
        readingSummary.atOrAboveThresholdCount,
        readingSummary.notAssessedCount,
        readingSummary.minAssessedCoverMm,
        readingSummary.meanAssessedCoverMm,
        readingSummary.maxAssessedCoverMm,
        defects.length,
        photos.length,
        verificationEvaluation.preSurveyHoldPointActive,
        verificationEvaluation.isCalibrationExpired,
        reviewSummary.latestReview?.reviewRef ?? '',
        reviewSummary.latestReview
          ? formatEngineeringReviewOutcomeLabel(reviewSummary.latestReview.outcome)
          : '',
        reviewSummary.isLatestReviewStale,
        survey.notes,
        formatUkDateTime(survey.createdAt),
        formatUkDateTime(survey.updatedAt),
      ];

  // 2. Survey Zones CSV (Detailed Investigation only)
  const zoneHeaders = [
    'zone_id',
    'survey_id',
    'zone_code',
    'zone_name',
    'description',
    'surveyed_face',
    'coordinate_origin',
    'sort_order',
    'reading_count',
    'defect_count',
    'created_at_uk',
    'updated_at_uk',
  ];

  const zoneRows: CsvCellValue[][] = zones.map((zone) => [
    zone.id,
    zone.surveyId,
    zone.code,
    zone.name,
    zone.description,
    zone.surveyedFace,
    zone.coordinateOrigin,
    zone.sortOrder,
    readingCountByZoneId.get(zone.id) ?? 0,
    defectCountByZoneId.get(zone.id) ?? 0,
    formatUkDateTime(zone.createdAt),
    formatUkDateTime(zone.updatedAt),
  ]);

  // 3. Cover Measurements CSV
  const readingHeaders = isQuickMode
    ? [
        'reading_id',
        'survey_id',
        'reading_ref',
        'location_ref',
        'bar_id',
        'bar_direction',
        'x_coord_mm',
        'y_coord_mm',
        'assumed_bar_diameter_mm',
        'primary_cover_mm',
        'repeat_cover_mm',
        'repeat_difference_mm',
        'screening_threshold_mm',
        'reliability',
        'screening_assessment',
        'screening_note',
        'raw_below_threshold_flag',
        'interference_notes',
        'created_at_uk',
        'updated_at_uk',
      ]
    : [
        'reading_id',
        'survey_id',
        'reading_ref',
        'zone_id',
        'zone_code',
        'zone_name',
        'location_ref',
        'bar_id',
        'bar_direction',
        'x_coord_mm',
        'y_coord_mm',
        'assumed_bar_diameter_mm',
        'primary_cover_mm',
        'repeat_cover_mm',
        'repeat_difference_mm',
        'screening_threshold_mm',
        'reliability',
        'screening_assessment',
        'screening_note',
        'raw_below_threshold_flag',
        'linked_defect_refs',
        'linked_defect_ids',
        'interference_notes',
        'created_at_uk',
        'updated_at_uk',
      ];

  const readingRows: CsvCellValue[][] = readings.map((reading) => {
    const zone = reading.zoneId ? zoneById.get(reading.zoneId) : undefined;
    const assessment = assessCoverReading(reading, thresholdMm);
    const linkedDefects = linkedDefectsByReadingId.get(reading.id) ?? [];

    if (isQuickMode) {
      return [
        reading.id,
        reading.surveyId,
        reading.readingRef,
        reading.locationRef ?? '',
        reading.barId,
        reading.barDirection,
        reading.xCoordMm,
        reading.yCoordMm,
        reading.assumedBarDiameterMm,
        reading.primaryCoverMm,
        reading.repeatCoverMm,
        assessment.repeatDifferenceMm,
        thresholdMm,
        formatReliabilityLabel(reading.reliability),
        formatAssessmentShortLabel(assessment.status),
        assessment.reason,
        assessment.isRawBelowThreshold,
        reading.interferenceNotes,
        formatUkDateTime(reading.createdAt),
        formatUkDateTime(reading.updatedAt),
      ];
    }

    return [
      reading.id,
      reading.surveyId,
      reading.readingRef,
      reading.zoneId ?? '',
      zone?.code ?? '',
      zone?.name ?? '',
      reading.locationRef ?? '',
      reading.barId,
      reading.barDirection,
      reading.xCoordMm,
      reading.yCoordMm,
      reading.assumedBarDiameterMm,
      reading.primaryCoverMm,
      reading.repeatCoverMm,
      assessment.repeatDifferenceMm,
      thresholdMm,
      formatReliabilityLabel(reading.reliability),
      formatAssessmentShortLabel(assessment.status),
      assessment.reason,
      assessment.isRawBelowThreshold,
      linkedDefects.map((d) => d.defectRef).join('; '),
      linkedDefects.map((d) => d.id).join('; '),
      reading.interferenceNotes,
      formatUkDateTime(reading.createdAt),
      formatUkDateTime(reading.updatedAt),
    ];
  });

  // 4. Defects & Observations CSV
  const defectHeaders = [
    'defect_id',
    'survey_id',
    'defect_ref',
    'defect_type',
    'zone_id',
    'zone_code',
    'zone_name',
    'x_coord_mm',
    'y_coord_mm',
    'description',
    'crack_width_mm',
    'crack_length_mm',
    'crack_orientation',
    'over_reinforcement',
    'settlement_observations',
    'recommended_follow_up',
    'follow_up_status',
    'linked_reading_refs',
    'linked_reading_ids',
    'photo_count',
    'photo_refs',
    'created_at_uk',
    'updated_at_uk',
  ];

  const defectRows: CsvCellValue[][] = defects.map((defect) => {
    const zone = zoneById.get(defect.zoneId);
    const linkedReadings = defect.linkedReadingIds
      .map((rid) => readingById.get(rid))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    const defectPhotos = photosByDefectId.get(defect.id) ?? [];

    return [
      defect.id,
      defect.surveyId,
      defect.defectRef,
      formatDefectTypeLabel(defect.defectType),
      defect.zoneId,
      zone?.code ?? '',
      zone?.name ?? '',
      defect.xCoordMm,
      defect.yCoordMm,
      defect.description,
      defect.crackWidthMm,
      defect.crackLengthMm,
      defect.crackOrientation,
      formatOverReinforcementLabel(defect.overReinforcement),
      defect.settlementObservations,
      defect.recommendedFollowUp,
      formatDefectFollowUpStatusLabel(defect.followUpStatus),
      linkedReadings.map((r) => r.readingRef).join('; '),
      linkedReadings.map((r) => r.id).join('; '),
      defectPhotos.length,
      defectPhotos.map((p) => p.photoRef).join('; '),
      formatUkDateTime(defect.createdAt),
      formatUkDateTime(defect.updatedAt),
    ];
  });

  // 5. Instrument Verification CSV
  const verificationHeaders = [
    'survey_id',
    'manufacturer',
    'model',
    'serial_number',
    'calibration_reference',
    'calibration_expiry_date_uk',
    'calibration_expired_flag',
    'calibration_notes',
    'verification_block_ref',
    'pre_survey_status',
    'pre_survey_date_uk',
    'pre_survey_time',
    'pre_survey_result',
    'pre_survey_observations',
    'post_survey_status',
    'post_survey_date_uk',
    'post_survey_time',
    'post_survey_result',
    'post_survey_observations',
    'pre_use_hold_point_active',
    'updated_at_uk',
  ];

  const verificationRow: CsvCellValue[] = [
    verification.surveyId,
    verification.manufacturer,
    verification.model,
    verification.serialNumber,
    verification.calibrationReference,
    formatUkDate(verification.calibrationExpiryDate),
    verificationEvaluation.isCalibrationExpired,
    verification.calibrationNotes,
    verification.verificationBlockRef,
    formatVerificationCheckStatusLabel(verification.preSurveyCheck.status),
    formatUkDate(verification.preSurveyCheck.date),
    verification.preSurveyCheck.time,
    verification.preSurveyCheck.result,
    verification.preSurveyCheck.observations,
    formatVerificationCheckStatusLabel(verification.postSurveyCheck.status),
    formatUkDate(verification.postSurveyCheck.date),
    verification.postSurveyCheck.time,
    verification.postSurveyCheck.result,
    verification.postSurveyCheck.observations,
    verificationEvaluation.preSurveyHoldPointActive,
    formatUkDateTime(verification.updatedAt),
  ];

  // 6. Engineering Review History CSV
  const reviewHeaders = [
    'review_id',
    'survey_id',
    'review_ref',
    'reviewer_name',
    'review_date_uk',
    'outcome',
    'data_changed_since_review',
    'comments',
    'follow_up_actions',
    'created_at_uk',
    'updated_at_uk',
  ];

  const reviewRows: CsvCellValue[][] = reviews.map((entry) => [
    entry.id,
    entry.surveyId,
    entry.reviewRef,
    entry.reviewerName,
    formatUkDate(entry.reviewDate),
    formatEngineeringReviewOutcomeLabel(entry.outcome),
    entry.dataFingerprint !== reviewSummary.currentFingerprint,
    entry.comments,
    entry.followUpActions,
    formatUkDateTime(entry.createdAt),
    formatUkDateTime(entry.updatedAt),
  ]);

  if (isQuickMode) {
    return [
      {
        id: 'survey',
        label: 'Survey Information',
        filename: `${prefix}-01-survey-information.csv`,
        rowCount: 1,
        content: serialiseCsvTable(surveyHeaders, [surveyRow]),
      },
      {
        id: 'readings',
        label: 'Cover Measurements',
        filename: `${prefix}-02-cover-measurements.csv`,
        rowCount: readingRows.length,
        content: serialiseCsvTable(readingHeaders, readingRows),
      },
      {
        id: 'verification',
        label: 'Instrument Verification',
        filename: `${prefix}-03-instrument-verification.csv`,
        rowCount: 1,
        content: serialiseCsvTable(verificationHeaders, [verificationRow]),
      },
    ];
  }

  return [
    {
      id: 'survey',
      label: 'Survey Information',
      filename: `${prefix}-01-survey-information.csv`,
      rowCount: 1,
      content: serialiseCsvTable(surveyHeaders, [surveyRow]),
    },
    {
      id: 'zones',
      label: 'Survey Zones',
      filename: `${prefix}-02-survey-zones.csv`,
      rowCount: zoneRows.length,
      content: serialiseCsvTable(zoneHeaders, zoneRows),
    },
    {
      id: 'readings',
      label: 'Cover Measurements',
      filename: `${prefix}-03-cover-measurements.csv`,
      rowCount: readingRows.length,
      content: serialiseCsvTable(readingHeaders, readingRows),
    },
    {
      id: 'defects',
      label: 'Defects & Observations',
      filename: `${prefix}-04-defects-observations.csv`,
      rowCount: defectRows.length,
      content: serialiseCsvTable(defectHeaders, defectRows),
    },
    {
      id: 'verification',
      label: 'Instrument Verification',
      filename: `${prefix}-05-instrument-verification.csv`,
      rowCount: 1,
      content: serialiseCsvTable(verificationHeaders, [verificationRow]),
    },
    {
      id: 'reviews',
      label: 'Engineering Review History',
      filename: `${prefix}-06-engineering-review-history.csv`,
      rowCount: reviewRows.length,
      content: serialiseCsvTable(reviewHeaders, reviewRows),
    },
  ];
}

export function buildCsvZipArchive(bundle: SurveyExportBundle): {
  zipBytes: Uint8Array;
  zipFilename: string;
  artifacts: CsvFileArtifact[];
} {
  const artifacts = buildSurveyCsvArtifacts(bundle);
  const filesMap: Record<string, Uint8Array> = {};
  for (const artifact of artifacts) {
    filesMap[artifact.filename] = strToU8(artifact.content);
  }
  const zipBytes = zipSync(filesMap, { level: 6 });
  const prefix = sanitiseFileSlug(
    bundle.survey.testReference || bundle.survey.assetId || 'cover-survey'
  );
  const dateStamp = bundle.generatedAtIso.slice(0, 10);

  return {
    zipBytes,
    zipFilename: `${prefix}-csv-export-${dateStamp}.zip`,
    artifacts,
  };
}
