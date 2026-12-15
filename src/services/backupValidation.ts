import { CURRENT_SCHEMA_VERSION } from '../db/database';
import {
  CoverReading,
  Defect,
  DefectPhotoBackupItem,
  EngineeringReviewEntry,
  EngineeringReviewOutcome,
  InstrumentVerification,
  ReadingReliability,
  Survey,
  SurveyBackupPayload,
  SurveyMode,
  SurveyStatus,
  SurveyZone,
  VerificationCheckRecord,
  VerificationCheckStatus,
} from '../types/survey';
import { base64ToBlob } from '../utils/imageCompression';
import { isValidIsoDate } from '../utils/validation';

export type ValidatedSurveyBackup = Omit<
  SurveyBackupPayload,
  | 'surveys'
  | 'zones'
  | 'readings'
  | 'defects'
  | 'photos'
  | 'verifications'
  | 'engineeringReviews'
> & {
  surveys: Survey[];
  zones: SurveyZone[];
  readings: CoverReading[];
  defects: Defect[];
  photos: Array<DefectPhotoBackupItem & { blob: Blob }>;
  verifications: InstrumentVerification[];
  engineeringReviews: EngineeringReviewEntry[];
};

type JsonRecord = Record<string, unknown>;

const SURVEY_STATUSES: readonly SurveyStatus[] = [
  'draft',
  'review_pending',
  'ready_for_review',
  'further_investigation_required',
  'reviewed',
];
const SURVEY_MODES: readonly SurveyMode[] = ['quick', 'detailed'];
const RELIABILITIES: readonly ReadingReliability[] = [
  'reliable',
  'questionable',
  'unreliable',
];
const VERIFICATION_STATUSES: readonly VerificationCheckStatus[] = [
  'not_completed',
  'satisfactory',
  'unsatisfactory',
];
const REVIEW_OUTCOMES: readonly EngineeringReviewOutcome[] = [
  'draft',
  'ready_for_review',
  'further_investigation_required',
  'reviewed',
];

function fail(path: string, reason: string): never {
  throw new Error(`Backup validation failed at ${path}: ${reason}`);
}

function asRecord(value: unknown, path: string): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return fail(path, 'expected an object.');
  }
  return value as JsonRecord;
}

function stringValue(
  record: JsonRecord,
  key: string,
  path: string,
  defaultValue?: string
): string {
  const value = record[key];
  if (value === undefined && defaultValue !== undefined) return defaultValue;
  if (typeof value !== 'string') return fail(`${path}.${key}`, 'expected a string.');
  return value;
}

function nonEmptyString(record: JsonRecord, key: string, path: string): string {
  const value = stringValue(record, key, path);
  if (!value.trim()) return fail(`${path}.${key}`, 'must not be empty.');
  return value;
}

function finiteNumber(
  record: JsonRecord,
  key: string,
  path: string,
  minimum = -Infinity,
  integer = false
): number {
  const value = record[key];
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    (integer && !Number.isInteger(value))
  ) {
    return fail(
      `${path}.${key}`,
      `expected a finite${integer ? ' integer' : ''} number${Number.isFinite(minimum) ? ` >= ${minimum}` : ''}.`
    );
  }
  return value;
}

function nullableNumber(
  record: JsonRecord,
  key: string,
  path: string,
  minimum = -Infinity,
  optional = false
): number | null {
  const value = record[key];
  if (value === undefined && optional) return null;
  if (value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum
  ) {
    return fail(
      `${path}.${key}`,
      `expected null or a finite number${Number.isFinite(minimum) ? ` >= ${minimum}` : ''}.`
    );
  }
  return value;
}

function enumValue<T extends string>(
  value: unknown,
  values: readonly T[],
  path: string
): T {
  for (const allowed of values) {
    if (value === allowed) return allowed;
  }
  return fail(path, `unrecognised value ${JSON.stringify(value)}.`);
}

function isoDateValue(
  record: JsonRecord,
  key: string,
  path: string,
  allowEmpty = false
): string {
  const value = stringValue(record, key, path);
  if (allowEmpty && value === '') return value;
  if (!isValidIsoDate(value)) {
    return fail(`${path}.${key}`, 'expected a real calendar date in YYYY-MM-DD format.');
  }
  return value;
}

function timestampValue(record: JsonRecord, key: string, path: string): string {
  const value = stringValue(record, key, path);
  if (!isValidIsoDate(value.slice(0, 10)) || !Number.isFinite(Date.parse(value))) {
    return fail(`${path}.${key}`, 'expected a valid ISO date/time.');
  }
  return value;
}

function timeValue(record: JsonRecord, key: string, path: string): string {
  const value = stringValue(record, key, path);
  if (value !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return fail(`${path}.${key}`, 'expected a time in HH:MM format.');
  }
  return value;
}

function parseSurvey(value: unknown, index: number, backupVersion: number): Survey {
  const path = `surveys[${index}]`;
  const record = asRecord(value, path);
  const recordVersion =
    record.schemaVersion === undefined
      ? backupVersion
      : finiteNumber(record, 'schemaVersion', path, 1, true);
  if (recordVersion > CURRENT_SCHEMA_VERSION) {
    return fail(`${path}.schemaVersion`, 'is newer than this application supports.');
  }
  if (recordVersion > backupVersion) {
    return fail(`${path}.schemaVersion`, 'cannot be newer than the backup schema version.');
  }

  const modeValue = record.surveyMode;
  const surveyMode =
    modeValue === undefined && recordVersion < 5
      ? 'detailed'
      : enumValue(modeValue, SURVEY_MODES, `${path}.surveyMode`);

  return {
    id: nonEmptyString(record, 'id', path),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    surveyMode,
    status: enumValue(record.status, SURVEY_STATUSES, `${path}.status`),
    projectName: stringValue(record, 'projectName', path),
    testReference: stringValue(record, 'testReference', path),
    assetId: stringValue(record, 'assetId', path),
    locationSection: stringValue(record, 'locationSection', path),
    pourReference: stringValue(record, 'pourReference', path),
    drawingReference: stringValue(record, 'drawingReference', path),
    surveyDate: isoDateValue(record, 'surveyDate', path),
    testedBy: stringValue(record, 'testedBy', path),
    checkedBy: stringValue(record, 'checkedBy', path),
    surveyedFace: stringValue(record, 'surveyedFace', path),
    surfaceCondition: stringValue(record, 'surfaceCondition', path),
    barArrangement: stringValue(record, 'barArrangement', path),
    nominalCoverMm: nullableNumber(record, 'nominalCoverMm', path, 0),
    permittedNegativeDeviationMm: nullableNumber(
      record,
      'permittedNegativeDeviationMm',
      path,
      0
    ),
    notes: stringValue(record, 'notes', path),
    createdAt: timestampValue(record, 'createdAt', path),
    updatedAt: timestampValue(record, 'updatedAt', path),
  };
}

function parseZone(value: unknown, index: number): SurveyZone {
  const path = `zones[${index}]`;
  const record = asRecord(value, path);
  return {
    id: nonEmptyString(record, 'id', path),
    surveyId: nonEmptyString(record, 'surveyId', path),
    code: nonEmptyString(record, 'code', path),
    name: nonEmptyString(record, 'name', path),
    description: stringValue(record, 'description', path),
    surveyedFace: stringValue(record, 'surveyedFace', path),
    coordinateOrigin: stringValue(record, 'coordinateOrigin', path),
    sortOrder: finiteNumber(record, 'sortOrder', path, 1, true),
    createdAt: timestampValue(record, 'createdAt', path),
    updatedAt: timestampValue(record, 'updatedAt', path),
  };
}

function parseReading(
  value: unknown,
  index: number,
  backupVersion: number
): CoverReading {
  const path = `readings[${index}]`;
  const record = asRecord(value, path);
  const legacyFields = backupVersion < 5;
  const zoneId = record.zoneId;
  if (
    zoneId !== undefined &&
    zoneId !== null &&
    (typeof zoneId !== 'string' || !zoneId.trim())
  ) {
    return fail(`${path}.zoneId`, 'expected a non-empty ID or null.');
  }
  if (zoneId === undefined && !legacyFields) {
    return fail(`${path}.zoneId`, 'is required in this backup version.');
  }

  return {
    id: nonEmptyString(record, 'id', path),
    surveyId: nonEmptyString(record, 'surveyId', path),
    zoneId: typeof zoneId === 'string' ? zoneId : null,
    locationRef: stringValue(
      record,
      'locationRef',
      path,
      legacyFields ? '' : undefined
    ),
    readingRef: nonEmptyString(record, 'readingRef', path),
    barId: stringValue(record, 'barId', path),
    barDirection: stringValue(record, 'barDirection', path),
    xCoordMm: nullableNumber(record, 'xCoordMm', path),
    yCoordMm: nullableNumber(record, 'yCoordMm', path),
    assumedBarDiameterMm: nullableNumber(record, 'assumedBarDiameterMm', path, 0.000001),
    primaryCoverMm: finiteNumber(record, 'primaryCoverMm', path, 0),
    repeatCoverMm: nullableNumber(record, 'repeatCoverMm', path, 0),
    reliability: enumValue(record.reliability, RELIABILITIES, `${path}.reliability`),
    interferenceNotes: stringValue(record, 'interferenceNotes', path),
    createdAt: timestampValue(record, 'createdAt', path),
    updatedAt: timestampValue(record, 'updatedAt', path),
  };
}

function parseDefect(value: unknown, index: number): Defect {
  const path = `defects[${index}]`;
  const record = asRecord(value, path);
  const defectTypes = ['crack', 'settlement', 'spalling', 'surface_defect', 'other'] as const;
  const overReinforcementValues = ['yes', 'no', 'unknown'] as const;
  const followUpStatuses = ['open', 'monitoring', 'further_investigation', 'closed'] as const;
  const linkedReadingIdsValue = record.linkedReadingIds;
  if (!Array.isArray(linkedReadingIdsValue)) {
    return fail(`${path}.linkedReadingIds`, 'expected an array of reading IDs.');
  }
  const linkedReadingIds = linkedReadingIdsValue.map((id, linkIndex) => {
    if (typeof id !== 'string' || !id.trim()) {
      return fail(`${path}.linkedReadingIds[${linkIndex}]`, 'expected a non-empty ID.');
    }
    return id;
  });
  if (new Set(linkedReadingIds).size !== linkedReadingIds.length) {
    return fail(`${path}.linkedReadingIds`, 'contains duplicate reading IDs.');
  }

  return {
    id: nonEmptyString(record, 'id', path),
    surveyId: nonEmptyString(record, 'surveyId', path),
    defectRef: nonEmptyString(record, 'defectRef', path),
    defectType: enumValue(record.defectType, defectTypes, `${path}.defectType`),
    zoneId: nonEmptyString(record, 'zoneId', path),
    xCoordMm: nullableNumber(record, 'xCoordMm', path),
    yCoordMm: nullableNumber(record, 'yCoordMm', path),
    description: stringValue(record, 'description', path),
    crackWidthMm: nullableNumber(record, 'crackWidthMm', path, 0),
    crackLengthMm: nullableNumber(record, 'crackLengthMm', path, 0),
    crackOrientation: stringValue(record, 'crackOrientation', path),
    overReinforcement: enumValue(
      record.overReinforcement,
      overReinforcementValues,
      `${path}.overReinforcement`
    ),
    settlementObservations: stringValue(record, 'settlementObservations', path),
    recommendedFollowUp: stringValue(record, 'recommendedFollowUp', path),
    followUpStatus: enumValue(
      record.followUpStatus,
      followUpStatuses,
      `${path}.followUpStatus`
    ),
    linkedReadingIds,
    createdAt: timestampValue(record, 'createdAt', path),
    updatedAt: timestampValue(record, 'updatedAt', path),
  };
}

function parsePhoto(
  value: unknown,
  index: number
): DefectPhotoBackupItem & { blob: Blob } {
  const path = `photos[${index}]`;
  const record = asRecord(value, path);
  const dataBase64 = stringValue(record, 'dataBase64', path);
  if (
    !dataBase64 ||
    dataBase64.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      dataBase64
    )
  ) {
    return fail(`${path}.dataBase64`, 'expected valid, non-empty base64 image data.');
  }
  const mimeType = nonEmptyString(record, 'mimeType', path);
  if (!mimeType.startsWith('image/')) {
    return fail(`${path}.mimeType`, 'expected an image MIME type.');
  }
  let blob: Blob;
  try {
    blob = base64ToBlob(dataBase64, mimeType);
  } catch {
    return fail(`${path}.dataBase64`, 'could not decode the image data.');
  }

  const sizeBytes = finiteNumber(record, 'sizeBytes', path, 1, true);
  if (blob.size !== sizeBytes) {
    return fail(`${path}.sizeBytes`, 'does not match the decoded image size.');
  }

  return {
    id: nonEmptyString(record, 'id', path),
    surveyId: nonEmptyString(record, 'surveyId', path),
    defectId: nonEmptyString(record, 'defectId', path),
    photoRef: nonEmptyString(record, 'photoRef', path),
    caption: stringValue(record, 'caption', path),
    mimeType,
    width: finiteNumber(record, 'width', path, 1, true),
    height: finiteNumber(record, 'height', path, 1, true),
    sizeBytes,
    dataBase64,
    createdAt: timestampValue(record, 'createdAt', path),
    updatedAt: timestampValue(record, 'updatedAt', path),
    blob,
  };
}

function parseVerificationCheck(
  value: unknown,
  path: string
): VerificationCheckRecord {
  const record = asRecord(value, path);
  return {
    status: enumValue(
      record.status,
      VERIFICATION_STATUSES,
      `${path}.status`
    ),
    date: isoDateValue(record, 'date', path, true),
    time: timeValue(record, 'time', path),
    result: stringValue(record, 'result', path),
    observations: stringValue(record, 'observations', path),
  };
}

function parseVerification(value: unknown, index: number): InstrumentVerification {
  const path = `verifications[${index}]`;
  const record = asRecord(value, path);
  return {
    surveyId: nonEmptyString(record, 'surveyId', path),
    manufacturer: stringValue(record, 'manufacturer', path),
    model: stringValue(record, 'model', path),
    serialNumber: stringValue(record, 'serialNumber', path),
    calibrationReference: stringValue(record, 'calibrationReference', path),
    calibrationExpiryDate: isoDateValue(record, 'calibrationExpiryDate', path, true),
    calibrationNotes: stringValue(record, 'calibrationNotes', path),
    verificationBlockRef: stringValue(record, 'verificationBlockRef', path),
    preSurveyCheck: parseVerificationCheck(
      record.preSurveyCheck,
      `${path}.preSurveyCheck`
    ),
    postSurveyCheck: parseVerificationCheck(
      record.postSurveyCheck,
      `${path}.postSurveyCheck`
    ),
    updatedAt: timestampValue(record, 'updatedAt', path),
  };
}

function parseReview(value: unknown, index: number): EngineeringReviewEntry {
  const path = `engineeringReviews[${index}]`;
  const record = asRecord(value, path);
  return {
    id: nonEmptyString(record, 'id', path),
    surveyId: nonEmptyString(record, 'surveyId', path),
    reviewRef: nonEmptyString(record, 'reviewRef', path),
    reviewerName: nonEmptyString(record, 'reviewerName', path),
    reviewDate: isoDateValue(record, 'reviewDate', path),
    outcome: enumValue(record.outcome, REVIEW_OUTCOMES, `${path}.outcome`),
    comments: stringValue(record, 'comments', path),
    followUpActions: stringValue(record, 'followUpActions', path),
    dataFingerprint: stringValue(record, 'dataFingerprint', path),
    createdAt: timestampValue(record, 'createdAt', path),
    updatedAt: timestampValue(record, 'updatedAt', path),
  };
}

function parseCollection<T>(
  record: JsonRecord,
  name: keyof SurveyBackupPayload,
  minimumVersion: number,
  version: number,
  parse: (value: unknown, index: number) => T
): T[] {
  const value = record[name];
  if (value === undefined) {
    if (version >= minimumVersion) {
      return fail(String(name), `is required for backup schema version ${version}.`);
    }
    return [];
  }
  if (!Array.isArray(value)) return fail(String(name), 'expected an array.');
  return value.map((item, index) => parse(item, index));
}

function assertUnique<T>(
  items: readonly T[],
  path: string,
  key: (item: T) => string
): void {
  const seen = new Set<string>();
  for (let index = 0; index < items.length; index += 1) {
    const value = key(items[index]);
    if (seen.has(value)) fail(`${path}[${index}]`, `duplicates ${JSON.stringify(value)}.`);
    seen.add(value);
  }
}

export function validateSurveyBackup(payload: unknown): ValidatedSurveyBackup {
  const record = asRecord(payload, 'backup');
  if (record.backupFormat !== 'murphy-cover-survey-backup') {
    return fail('backup.backupFormat', 'unrecognised backup format.');
  }

  const version = finiteNumber(record, 'schemaVersion', 'backup', 1, true);
  if (version > CURRENT_SCHEMA_VERSION) {
    return fail(
      'backup.schemaVersion',
      `version ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}.`
    );
  }
  const exportedAt = stringValue(record, 'exportedAt', 'backup');
  if (!isValidIsoDate(exportedAt.slice(0, 10)) || !Number.isFinite(Date.parse(exportedAt))) {
    return fail('backup.exportedAt', 'expected a valid ISO date/time.');
  }

  const surveysValue = record.surveys;
  if (!Array.isArray(surveysValue)) {
    return fail('surveys', 'expected an array.');
  }
  const surveys = surveysValue.map((item, index) =>
    parseSurvey(item, index, version)
  );
  const zones = parseCollection(record, 'zones', 2, version, parseZone);
  const readings = parseCollection(record, 'readings', 2, version, (item, index) =>
    parseReading(item, index, version)
  );
  const defects = parseCollection(record, 'defects', 3, version, parseDefect);
  const photos = parseCollection(record, 'photos', 3, version, parsePhoto);
  const verifications = parseCollection(
    record,
    'verifications',
    4,
    version,
    parseVerification
  );
  const engineeringReviews = parseCollection(
    record,
    'engineeringReviews',
    4,
    version,
    parseReview
  );

  assertUnique(surveys, 'surveys', (item) => item.id);
  assertUnique(zones, 'zones', (item) => item.id);
  assertUnique(readings, 'readings', (item) => item.id);
  assertUnique(defects, 'defects', (item) => item.id);
  assertUnique(photos, 'photos', (item) => item.id);
  assertUnique(verifications, 'verifications', (item) => item.surveyId);
  assertUnique(engineeringReviews, 'engineeringReviews', (item) => item.id);

  const surveyById = new Map(surveys.map((item) => [item.id, item]));
  const zoneById = new Map(zones.map((item) => [item.id, item]));
  const readingById = new Map(readings.map((item) => [item.id, item]));
  const defectById = new Map(defects.map((item) => [item.id, item]));

  const assertSurveyReference = (surveyId: string, path: string): void => {
    if (!surveyById.has(surveyId)) {
      fail(path, `references survey ${JSON.stringify(surveyId)} not present in the backup.`);
    }
  };

  zones.forEach((zone, index) => {
    assertSurveyReference(zone.surveyId, `zones[${index}].surveyId`);
  });
  readings.forEach((reading, index) => {
    assertSurveyReference(reading.surveyId, `readings[${index}].surveyId`);
    if (reading.zoneId) {
      const zone = zoneById.get(reading.zoneId);
      if (!zone || zone.surveyId !== reading.surveyId) {
        fail(`readings[${index}].zoneId`, 'references a zone missing from this survey.');
      }
    } else if (surveyById.get(reading.surveyId)?.surveyMode !== 'quick') {
      fail(`readings[${index}].zoneId`, 'is required for detailed surveys.');
    }
  });
  defects.forEach((defect, index) => {
    assertSurveyReference(defect.surveyId, `defects[${index}].surveyId`);
    const zone = zoneById.get(defect.zoneId);
    if (!zone || zone.surveyId !== defect.surveyId) {
      fail(`defects[${index}].zoneId`, 'references a zone missing from this survey.');
    }
    defect.linkedReadingIds.forEach((readingId, linkIndex) => {
      if (readingById.get(readingId)?.surveyId !== defect.surveyId) {
        fail(
          `defects[${index}].linkedReadingIds[${linkIndex}]`,
          'references a reading missing from this survey.'
        );
      }
    });
  });
  photos.forEach((photo, index) => {
    assertSurveyReference(photo.surveyId, `photos[${index}].surveyId`);
    if (defectById.get(photo.defectId)?.surveyId !== photo.surveyId) {
      fail(`photos[${index}].defectId`, 'references a defect missing from this survey.');
    }
  });
  verifications.forEach((item, index) => {
    assertSurveyReference(item.surveyId, `verifications[${index}].surveyId`);
  });
  engineeringReviews.forEach((item, index) => {
    assertSurveyReference(item.surveyId, `engineeringReviews[${index}].surveyId`);
  });

  assertUnique(zones, 'zones', (item) => `${item.surveyId}:${item.code.trim().toLowerCase()}`);
  assertUnique(readings, 'readings', (item) => `${item.surveyId}:${item.readingRef}`);
  assertUnique(defects, 'defects', (item) => `${item.surveyId}:${item.defectRef}`);
  assertUnique(photos, 'photos', (item) => `${item.surveyId}:${item.photoRef}`);
  assertUnique(
    engineeringReviews,
    'engineeringReviews',
    (item) => `${item.surveyId}:${item.reviewRef}`
  );

  return {
    backupFormat: 'murphy-cover-survey-backup',
    schemaVersion: version,
    exportedAt,
    surveys,
    zones,
    readings,
    defects,
    photos,
    verifications,
    engineeringReviews,
  };
}
