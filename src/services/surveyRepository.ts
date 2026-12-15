import { CURRENT_SCHEMA_VERSION, db } from '../db/database';
import {
  CoverReading,
  CoverReadingInput,
  Defect,
  DefectInput,
  DefectPhoto,
  DefectPhotoBackupItem,
  EngineeringReviewEntry,
  EngineeringReviewInput,
  InstrumentVerification,
  InstrumentVerificationInput,
  Survey,
  SurveyBackupPayload,
  SurveyDraftInput,
  SurveyMode,
  SurveyZone,
  SurveyZoneInput,
  VerificationCheckRecord,
} from '../types/survey';
import {
  generateUuid,
  getTodayIsoDate,
  normaliseSurveyMode,
} from '../utils/formatting';
import {
  blobToBase64,
  isQuotaExceededError,
} from '../utils/imageCompression';
import { validateSurveyBackup } from './backupValidation';
import { computeSurveyDataFingerprint } from './reviewAssessment';

export const DEFAULT_ZONE_TEMPLATES: ReadonlyArray<{
  code: string;
  name: string;
  description: string;
}> = [
  { code: 'A', name: 'Cracking', description: 'Cracked or distressed region' },
  { code: 'B', name: 'Settlement', description: 'Settlement-affected region' },
  { code: 'C', name: 'Reference', description: 'Reference comparison area' },
  { code: 'D', name: 'Additional', description: 'Additional survey locations' },
];

export function createEmptySurveyDraft(
  surveyMode: SurveyMode = 'detailed'
): SurveyDraftInput {
  return {
    surveyMode: normaliseSurveyMode(surveyMode),
    status: 'draft',
    projectName: '',
    testReference: '',
    assetId: '',
    locationSection: '',
    pourReference: '',
    drawingReference: '',
    surveyDate: getTodayIsoDate(),
    testedBy: '',
    checkedBy: '',
    surveyedFace: '',
    surfaceCondition: '',
    barArrangement: '',
    nominalCoverMm: null,
    permittedNegativeDeviationMm: null,
    notes: '',
  };
}

export function formatReadingRef(sequenceNumber: number): string {
  const safeNum = Math.max(1, Math.floor(sequenceNumber));
  return `R${String(safeNum).padStart(3, '0')}`;
}

export function formatDefectRef(sequenceNumber: number): string {
  const safeNum = Math.max(1, Math.floor(sequenceNumber));
  return `D${String(safeNum).padStart(3, '0')}`;
}

export function formatPhotoRef(sequenceNumber: number): string {
  const safeNum = Math.max(1, Math.floor(sequenceNumber));
  return `P${String(safeNum).padStart(3, '0')}`;
}

export function formatReviewRef(sequenceNumber: number): string {
  const safeNum = Math.max(1, Math.floor(sequenceNumber));
  return `REV-${String(safeNum).padStart(3, '0')}`;
}

export function createEmptyVerificationCheck(): VerificationCheckRecord {
  return {
    status: 'not_completed',
    date: '',
    time: '',
    result: '',
    observations: '',
  };
}

export function createDefaultInstrumentVerification(
  surveyId: string
): InstrumentVerification {
  return {
    surveyId,
    manufacturer: '',
    model: '',
    serialNumber: '',
    calibrationReference: '',
    calibrationExpiryDate: '',
    calibrationNotes: '',
    verificationBlockRef: '',
    preSurveyCheck: createEmptyVerificationCheck(),
    postSurveyCheck: createEmptyVerificationCheck(),
    updatedAt: '',
  };
}

function extractRefNumber(ref: string, prefix: string): number {
  const regex = new RegExp(`^${prefix}(\\d+)$`, 'i');
  const match = regex.exec(ref.trim());
  return match ? Number(match[1]) : 0;
}

function buildDefaultZones(
  surveyId: string,
  defaultFace: string,
  timestamp: string
): SurveyZone[] {
  return DEFAULT_ZONE_TEMPLATES.map((tpl, idx) => ({
    id: generateUuid(),
    surveyId,
    code: tpl.code,
    name: tpl.name,
    description: tpl.description,
    surveyedFace: defaultFace,
    coordinateOrigin: '',
    sortOrder: idx + 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
}

function normaliseSurveyRecord(survey: Survey): Survey {
  return {
    ...survey,
    surveyMode: normaliseSurveyMode((survey as Partial<Survey>).surveyMode),
  };
}

function normaliseReadingRecord(reading: CoverReading): CoverReading {
  return {
    ...reading,
    zoneId:
      typeof reading.zoneId === 'string' && reading.zoneId.trim()
        ? reading.zoneId
        : null,
    locationRef: typeof reading.locationRef === 'string' ? reading.locationRef : '',
  };
}

export type BackupRestoreMode = 'merge' | 'replace';

export interface BackupRestoreResult {
  mode: BackupRestoreMode;
  imported: number;
  updated: number;
  recordsValidated: number;
  zonesRestored: number;
  readingsRestored: number;
  defectsRestored: number;
  photosRestored: number;
  verificationsRestored: number;
  reviewsRestored: number;
}

export const surveyRepository = {
  async listAll(): Promise<Survey[]> {
    const items = await db.surveys.orderBy('updatedAt').reverse().toArray();
    return items.map(normaliseSurveyRecord);
  },

  async getById(id: string): Promise<Survey | undefined> {
    const record = await db.surveys.get(id);
    return record ? normaliseSurveyRecord(record) : undefined;
  },

  async create(input?: Partial<SurveyDraftInput>): Promise<Survey> {
    const now = new Date().toISOString();
    const targetMode = normaliseSurveyMode(input?.surveyMode);
    const defaults = createEmptySurveyDraft(targetMode);
    const record: Survey = {
      ...defaults,
      ...input,
      surveyMode: targetMode,
      id: generateUuid(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
    };

    if (targetMode === 'detailed') {
      const defaultZones = buildDefaultZones(record.id, record.surveyedFace, now);
      await db.transaction('rw', db.surveys, db.zones, async () => {
        await db.surveys.add(record);
        await db.zones.bulkAdd(defaultZones);
      });
    } else {
      await db.surveys.add(record);
    }

    return record;
  },

  async update(id: string, patch: Partial<SurveyDraftInput>): Promise<Survey> {
    const existingRaw = await db.surveys.get(id);
    if (!existingRaw) {
      throw new Error('Survey record could not be found in local storage.');
    }
    const existing = normaliseSurveyRecord(existingRaw);
    const requestedMode =
      patch.surveyMode !== undefined
        ? normaliseSurveyMode(patch.surveyMode)
        : existing.surveyMode;

    if (existing.surveyMode === 'detailed' && requestedMode === 'quick') {
      const [zonesCount, zonedReadingsCount, defectsCount, reviewsCount] =
        await Promise.all([
          db.zones.where('surveyId').equals(id).count(),
          db.readings
            .where('surveyId')
            .equals(id)
            .filter((r) => Boolean(r.zoneId))
            .count(),
          db.defects.where('surveyId').equals(id).count(),
          db.engineeringReviews.where('surveyId').equals(id).count(),
        ]);

      if (
        zonesCount > 0 ||
        zonedReadingsCount > 0 ||
        defectsCount > 0 ||
        reviewsCount > 0
      ) {
        throw new Error(
          'Cannot switch a Detailed Investigation survey to Quick Cover Survey because zones, defects, or engineering review records already exist.'
        );
      }
    }

    const updated: Survey = {
      ...existing,
      ...patch,
      surveyMode: requestedMode,
      id: existing.id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    await db.surveys.put(updated);
    return updated;
  },

  async remove(id: string): Promise<void> {
    await db.transaction(
      'rw',
      [
        db.surveys,
        db.zones,
        db.readings,
        db.defects,
        db.photos,
        db.verifications,
        db.engineeringReviews,
      ],
      async () => {
        await db.engineeringReviews.where('surveyId').equals(id).delete();
        await db.verifications.where('surveyId').equals(id).delete();
        await db.photos.where('surveyId').equals(id).delete();
        await db.defects.where('surveyId').equals(id).delete();
        await db.readings.where('surveyId').equals(id).delete();
        await db.zones.where('surveyId').equals(id).delete();
        await db.surveys.delete(id);
      }
    );
  },

  async exportBackup(): Promise<SurveyBackupPayload> {
    const [
      surveysRaw,
      zones,
      readingsRaw,
      defects,
      photoRecords,
      verifications,
      engineeringReviews,
    ] = await db.transaction(
      'r',
      [
        db.surveys,
        db.zones,
        db.readings,
        db.defects,
        db.photos,
        db.verifications,
        db.engineeringReviews,
      ],
      async () =>
        Promise.all([
          db.surveys.orderBy('updatedAt').reverse().toArray(),
          db.zones.toArray(),
          db.readings.toArray(),
          db.defects.toArray(),
          db.photos.toArray(),
          db.verifications.toArray(),
          db.engineeringReviews.toArray(),
        ])
    );

    const surveys = surveysRaw.map(normaliseSurveyRecord);
    const readings = readingsRaw.map(normaliseReadingRecord);

    const photos: DefectPhotoBackupItem[] = await Promise.all(
      photoRecords.map(async (photo) => ({
        id: photo.id,
        surveyId: photo.surveyId,
        defectId: photo.defectId,
        photoRef: photo.photoRef,
        caption: photo.caption,
        mimeType: photo.mimeType,
        width: photo.width,
        height: photo.height,
        sizeBytes: photo.sizeBytes,
        dataBase64: await blobToBase64(photo.blob),
        createdAt: photo.createdAt,
        updatedAt: photo.updatedAt,
      }))
    );

    return {
      backupFormat: 'murphy-cover-survey-backup',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      surveys,
      zones,
      readings,
      defects,
      photos,
      verifications,
      engineeringReviews,
    };
  },

  async importBackup(
    payload: unknown,
    mode: BackupRestoreMode = 'merge'
  ): Promise<BackupRestoreResult> {
    if (mode !== 'merge' && mode !== 'replace') {
      throw new Error('Restore mode must be either merge or replace.');
    }

    const backup = validateSurveyBackup(payload);
    const photoRecords: DefectPhoto[] = backup.photos.map(
      ({ blob, dataBase64: _dataBase64, ...photo }) => ({
        ...photo,
        blob,
      })
    );
    const recordsValidated =
      backup.surveys.length +
      backup.zones.length +
      backup.readings.length +
      backup.defects.length +
      photoRecords.length +
      backup.verifications.length +
      backup.engineeringReviews.length;

    let imported = 0;
    let updated = 0;

    try {
      await db.transaction(
        'rw',
        [
          db.surveys,
          db.zones,
          db.readings,
          db.defects,
          db.photos,
          db.verifications,
          db.engineeringReviews,
        ],
        async () => {
          if (mode === 'merge') {
            const [existingSurveys, existingZones, existingReadings, existingDefects, existingPhotos, existingReviews] =
              await Promise.all([
                db.surveys.toArray(),
                db.zones.toArray(),
                db.readings.toArray(),
                db.defects.toArray(),
                db.photos.toArray(),
                db.engineeringReviews.toArray(),
              ]);

            const assertNoCrossSurveyIdCollision = <T extends { id: string; surveyId: string }>(
              incoming: readonly T[],
              existing: readonly T[],
              collectionName: string
            ): void => {
              const byId = new Map(existing.map((item) => [item.id, item]));
              for (const item of incoming) {
                const current = byId.get(item.id);
                if (current && current.surveyId !== item.surveyId) {
                  throw new Error(
                    `Cannot merge backup: ${collectionName} record ${item.id} already belongs to a different survey.`
                  );
                }
              }
            };

            assertNoCrossSurveyIdCollision(backup.zones, existingZones, 'Zone');
            assertNoCrossSurveyIdCollision(backup.readings, existingReadings, 'Reading');
            assertNoCrossSurveyIdCollision(backup.defects, existingDefects, 'Defect');
            assertNoCrossSurveyIdCollision(photoRecords, existingPhotos, 'Photo');
            assertNoCrossSurveyIdCollision(
              backup.engineeringReviews,
              existingReviews,
              'Engineering review'
            );
            const existingSurveyIds = new Set(existingSurveys.map((item) => item.id));
            imported = backup.surveys.filter((item) => !existingSurveyIds.has(item.id)).length;
            updated = backup.surveys.length - imported;
          }

          if (mode === 'replace') {
            await Promise.all([
              db.surveys.clear(),
              db.zones.clear(),
              db.readings.clear(),
              db.defects.clear(),
              db.photos.clear(),
              db.verifications.clear(),
              db.engineeringReviews.clear(),
            ]);
            imported = backup.surveys.length;
          }

          await Promise.all([
            backup.surveys.length ? db.surveys.bulkPut(backup.surveys) : undefined,
            backup.zones.length ? db.zones.bulkPut(backup.zones) : undefined,
            backup.readings.length ? db.readings.bulkPut(backup.readings) : undefined,
            backup.defects.length ? db.defects.bulkPut(backup.defects) : undefined,
            photoRecords.length ? db.photos.bulkPut(photoRecords) : undefined,
            backup.verifications.length
              ? db.verifications.bulkPut(backup.verifications)
              : undefined,
            backup.engineeringReviews.length
              ? db.engineeringReviews.bulkPut(backup.engineeringReviews)
              : undefined,
          ]);
        }
      );
    } catch (err) {
      if (isQuotaExceededError(err)) {
        throw new Error(
          'Browser storage quota exceeded while restoring the backup. No records were changed.'
        );
      }
      throw err;
    }

    return {
      mode,
      imported,
      updated,
      recordsValidated,
      zonesRestored: backup.zones.length,
      readingsRestored: backup.readings.length,
      defectsRestored: backup.defects.length,
      photosRestored: photoRecords.length,
      verificationsRestored: backup.verifications.length,
      reviewsRestored: backup.engineeringReviews.length,
    };
  },
};

export const zoneRepository = {
  async listBySurvey(surveyId: string): Promise<SurveyZone[]> {
    const zones = await db.zones.where('surveyId').equals(surveyId).toArray();
    return zones.sort((a, b) => a.sortOrder - b.sortOrder);
  },

  async ensureDefaultsForSurvey(
    surveyId: string,
    defaultFace = ''
  ): Promise<SurveyZone[]> {
    return db.transaction('rw', db.zones, async () => {
      const existing = await db.zones.where('surveyId').equals(surveyId).toArray();
      if (existing.length > 0) {
        return existing.sort((a, b) => a.sortOrder - b.sortOrder);
      }
      const now = new Date().toISOString();
      const defaults = buildDefaultZones(surveyId, defaultFace, now);
      await db.zones.bulkAdd(defaults);
      return defaults;
    });
  },

  async create(surveyId: string, input: SurveyZoneInput): Promise<SurveyZone> {
    const now = new Date().toISOString();
    return db.transaction('rw', db.zones, async () => {
      const existing = await db.zones.where('surveyId').equals(surveyId).toArray();
      const maxOrder = existing.reduce((max, item) => Math.max(max, item.sortOrder), 0);
      const zone: SurveyZone = {
        id: generateUuid(),
        surveyId,
        code: input.code.trim(),
        name: input.name.trim(),
        description: input.description.trim(),
        surveyedFace: input.surveyedFace.trim(),
        coordinateOrigin: input.coordinateOrigin.trim(),
        sortOrder: maxOrder + 1,
        createdAt: now,
        updatedAt: now,
      };
      await db.zones.add(zone);
      return zone;
    });
  },

  async update(zoneId: string, patch: Partial<SurveyZoneInput>): Promise<SurveyZone> {
    const existing = await db.zones.get(zoneId);
    if (!existing) {
      throw new Error('Survey zone could not be found.');
    }
    const updated: SurveyZone = {
      ...existing,
      code: patch.code !== undefined ? patch.code.trim() : existing.code,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      description:
        patch.description !== undefined ? patch.description.trim() : existing.description,
      surveyedFace:
        patch.surveyedFace !== undefined ? patch.surveyedFace.trim() : existing.surveyedFace,
      coordinateOrigin:
        patch.coordinateOrigin !== undefined
          ? patch.coordinateOrigin.trim()
          : existing.coordinateOrigin,
      updatedAt: new Date().toISOString(),
    };
    await db.zones.put(updated);
    return updated;
  },

  async remove(zoneId: string): Promise<void> {
    const [linkedReadingsCount, linkedDefectsCount] = await Promise.all([
      db.readings.where('zoneId').equals(zoneId).count(),
      db.defects.where('zoneId').equals(zoneId).count(),
    ]);
    if (linkedReadingsCount > 0 || linkedDefectsCount > 0) {
      throw new Error(
        `Cannot delete this zone because it has ${linkedReadingsCount} cover reading${
          linkedReadingsCount === 1 ? '' : 's'
        } and ${linkedDefectsCount} defect${
          linkedDefectsCount === 1 ? '' : 's'
        } assigned to it.`
      );
    }
    await db.zones.delete(zoneId);
  },
};

export const readingRepository = {
  async listBySurvey(surveyId: string): Promise<CoverReading[]> {
    const items = await db.readings.where('surveyId').equals(surveyId).toArray();
    return items
      .map(normaliseReadingRecord)
      .sort((a, b) => {
        const numDiff =
          extractRefNumber(a.readingRef, 'R') - extractRefNumber(b.readingRef, 'R');
        if (numDiff !== 0) return numDiff;
        return a.createdAt.localeCompare(b.createdAt);
      });
  },

  async getNextReadingRef(surveyId: string): Promise<string> {
    const items = await db.readings.where('surveyId').equals(surveyId).toArray();
    const maxNum = items.reduce(
      (max, item) => Math.max(max, extractRefNumber(item.readingRef, 'R')),
      0
    );
    return formatReadingRef(maxNum + 1);
  },

  async create(surveyId: string, input: CoverReadingInput): Promise<CoverReading> {
    const now = new Date().toISOString();
    return db.transaction('rw', db.readings, db.surveys, async () => {
      const existing = await db.readings.where('surveyId').equals(surveyId).toArray();
      const maxNum = existing.reduce(
        (max, item) => Math.max(max, extractRefNumber(item.readingRef, 'R')),
        0
      );
      const reading: CoverReading = {
        ...input,
        zoneId:
          typeof input.zoneId === 'string' && input.zoneId.trim()
            ? input.zoneId.trim()
            : null,
        locationRef: (input.locationRef ?? '').trim(),
        barId: input.barId.trim(),
        barDirection: input.barDirection.trim(),
        interferenceNotes: input.interferenceNotes.trim(),
        id: generateUuid(),
        surveyId,
        readingRef: formatReadingRef(maxNum + 1),
        createdAt: now,
        updatedAt: now,
      };
      await db.readings.add(reading);

      const survey = await db.surveys.get(surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
      return reading;
    });
  },

  async update(
    readingId: string,
    patch: Partial<CoverReadingInput>
  ): Promise<CoverReading> {
    const existingRaw = await db.readings.get(readingId);
    if (!existingRaw) {
      throw new Error('Cover reading could not be found.');
    }
    const existing = normaliseReadingRecord(existingRaw);
    const now = new Date().toISOString();
    const nextZoneId =
      patch.zoneId !== undefined
        ? typeof patch.zoneId === 'string' && patch.zoneId.trim()
          ? patch.zoneId.trim()
          : null
        : existing.zoneId;
    const updated: CoverReading = {
      ...existing,
      ...patch,
      zoneId: nextZoneId,
      locationRef:
        patch.locationRef !== undefined
          ? patch.locationRef.trim()
          : existing.locationRef,
      barId: patch.barId !== undefined ? patch.barId.trim() : existing.barId,
      barDirection:
        patch.barDirection !== undefined ? patch.barDirection.trim() : existing.barDirection,
      interferenceNotes:
        patch.interferenceNotes !== undefined
          ? patch.interferenceNotes.trim()
          : existing.interferenceNotes,
      id: existing.id,
      surveyId: existing.surveyId,
      readingRef: existing.readingRef,
      createdAt: existing.createdAt,
      updatedAt: now,
    };

    await db.transaction('rw', db.readings, db.surveys, async () => {
      await db.readings.put(updated);
      const survey = await db.surveys.get(existing.surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
    });

    return updated;
  },

  async remove(readingId: string): Promise<void> {
    const existing = await db.readings.get(readingId);
    if (!existing) return;
    const now = new Date().toISOString();
    await db.transaction('rw', db.readings, db.defects, db.surveys, async () => {
      // Remove reading reference from any linked defects in this survey
      const defects = await db.defects
        .where('surveyId')
        .equals(existing.surveyId)
        .toArray();
      for (const defect of defects) {
        if (defect.linkedReadingIds.includes(readingId)) {
          await db.defects.put({
            ...defect,
            linkedReadingIds: defect.linkedReadingIds.filter((id) => id !== readingId),
            updatedAt: now,
          });
        }
      }

      await db.readings.delete(readingId);
      const survey = await db.surveys.get(existing.surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
    });
  },
};

export const defectRepository = {
  async listBySurvey(surveyId: string): Promise<Defect[]> {
    const items = await db.defects.where('surveyId').equals(surveyId).toArray();
    return items.sort((a, b) => {
      const numDiff =
        extractRefNumber(a.defectRef, 'D') - extractRefNumber(b.defectRef, 'D');
      if (numDiff !== 0) return numDiff;
      return a.createdAt.localeCompare(b.createdAt);
    });
  },

  async getNextDefectRef(surveyId: string): Promise<string> {
    const items = await db.defects.where('surveyId').equals(surveyId).toArray();
    const maxNum = items.reduce(
      (max, item) => Math.max(max, extractRefNumber(item.defectRef, 'D')),
      0
    );
    return formatDefectRef(maxNum + 1);
  },

  async create(surveyId: string, input: DefectInput): Promise<Defect> {
    const now = new Date().toISOString();
    return db.transaction('rw', db.defects, db.readings, db.surveys, async () => {
      const [existingDefects, surveyReadings] = await Promise.all([
        db.defects.where('surveyId').equals(surveyId).toArray(),
        db.readings.where('surveyId').equals(surveyId).toArray(),
      ]);
      const validReadingIds = new Set(surveyReadings.map((r) => r.id));
      const cleanLinks = Array.from(
        new Set(input.linkedReadingIds.filter((id) => validReadingIds.has(id)))
      );

      const maxNum = existingDefects.reduce(
        (max, item) => Math.max(max, extractRefNumber(item.defectRef, 'D')),
        0
      );

      const defect: Defect = {
        ...input,
        description: input.description.trim(),
        crackOrientation: input.crackOrientation.trim(),
        settlementObservations: input.settlementObservations.trim(),
        recommendedFollowUp: input.recommendedFollowUp.trim(),
        linkedReadingIds: cleanLinks,
        id: generateUuid(),
        surveyId,
        defectRef: formatDefectRef(maxNum + 1),
        createdAt: now,
        updatedAt: now,
      };

      await db.defects.add(defect);
      const survey = await db.surveys.get(surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
      return defect;
    });
  },

  async update(defectId: string, patch: Partial<DefectInput>): Promise<Defect> {
    const existing = await db.defects.get(defectId);
    if (!existing) {
      throw new Error('Defect record could not be found.');
    }
    const now = new Date().toISOString();

    return db.transaction('rw', db.defects, db.readings, db.surveys, async () => {
      let cleanLinks = existing.linkedReadingIds;
      if (patch.linkedReadingIds !== undefined) {
        const surveyReadings = await db.readings
          .where('surveyId')
          .equals(existing.surveyId)
          .toArray();
        const validReadingIds = new Set(surveyReadings.map((r) => r.id));
        cleanLinks = Array.from(
          new Set(patch.linkedReadingIds.filter((id) => validReadingIds.has(id)))
        );
      }

      const updated: Defect = {
        ...existing,
        ...patch,
        description:
          patch.description !== undefined
            ? patch.description.trim()
            : existing.description,
        crackOrientation:
          patch.crackOrientation !== undefined
            ? patch.crackOrientation.trim()
            : existing.crackOrientation,
        settlementObservations:
          patch.settlementObservations !== undefined
            ? patch.settlementObservations.trim()
            : existing.settlementObservations,
        recommendedFollowUp:
          patch.recommendedFollowUp !== undefined
            ? patch.recommendedFollowUp.trim()
            : existing.recommendedFollowUp,
        linkedReadingIds: cleanLinks,
        id: existing.id,
        surveyId: existing.surveyId,
        defectRef: existing.defectRef,
        createdAt: existing.createdAt,
        updatedAt: now,
      };

      await db.defects.put(updated);
      const survey = await db.surveys.get(existing.surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
      return updated;
    });
  },

  async remove(defectId: string): Promise<void> {
    const existing = await db.defects.get(defectId);
    if (!existing) return;
    const now = new Date().toISOString();

    await db.transaction('rw', db.defects, db.photos, db.surveys, async () => {
      await db.photos.where('defectId').equals(defectId).delete();
      await db.defects.delete(defectId);
      const survey = await db.surveys.get(existing.surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
    });
  },

  async syncReadingLinks(
    surveyId: string,
    readingId: string,
    linkedDefectIds: readonly string[]
  ): Promise<void> {
    const now = new Date().toISOString();
    const targetDefectSet = new Set(linkedDefectIds);

    await db.transaction('rw', db.defects, db.surveys, async () => {
      const defects = await db.defects.where('surveyId').equals(surveyId).toArray();
      for (const defect of defects) {
        const currentlyLinked = defect.linkedReadingIds.includes(readingId);
        const shouldBeLinked = targetDefectSet.has(defect.id);
        if (currentlyLinked === shouldBeLinked) continue;

        const nextLinks = shouldBeLinked
          ? [...defect.linkedReadingIds, readingId]
          : defect.linkedReadingIds.filter((id) => id !== readingId);
        await db.defects.put({
          ...defect,
          linkedReadingIds: nextLinks,
          updatedAt: now,
        });
      }

      const survey = await db.surveys.get(surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
    });
  },
};

export const photoRepository = {
  async listBySurvey(surveyId: string): Promise<DefectPhoto[]> {
    const items = await db.photos.where('surveyId').equals(surveyId).toArray();
    return items.sort((a, b) => {
      const numDiff =
        extractRefNumber(a.photoRef, 'P') - extractRefNumber(b.photoRef, 'P');
      if (numDiff !== 0) return numDiff;
      return a.createdAt.localeCompare(b.createdAt);
    });
  },

  async listByDefect(defectId: string): Promise<DefectPhoto[]> {
    const items = await db.photos.where('defectId').equals(defectId).toArray();
    return items.sort((a, b) => {
      const numDiff =
        extractRefNumber(a.photoRef, 'P') - extractRefNumber(b.photoRef, 'P');
      if (numDiff !== 0) return numDiff;
      return a.createdAt.localeCompare(b.createdAt);
    });
  },

  async addPhoto(
    surveyId: string,
    defectId: string,
    input: {
      blob: Blob;
      mimeType: string;
      width: number;
      height: number;
      sizeBytes: number;
      caption?: string;
    }
  ): Promise<DefectPhoto> {
    const now = new Date().toISOString();
    try {
      return await db.transaction('rw', db.photos, db.surveys, async () => {
        const existing = await db.photos.where('surveyId').equals(surveyId).toArray();
        const maxNum = existing.reduce(
          (max, item) => Math.max(max, extractRefNumber(item.photoRef, 'P')),
          0
        );
        const photo: DefectPhoto = {
          id: generateUuid(),
          surveyId,
          defectId,
          photoRef: formatPhotoRef(maxNum + 1),
          caption: (input.caption ?? '').trim(),
          mimeType: input.mimeType,
          width: input.width,
          height: input.height,
          sizeBytes: input.sizeBytes,
          blob: input.blob,
          createdAt: now,
          updatedAt: now,
        };
        await db.photos.add(photo);
        const survey = await db.surveys.get(surveyId);
        if (survey) {
          await db.surveys.put({ ...survey, updatedAt: now });
        }
        return photo;
      });
    } catch (err) {
      if (isQuotaExceededError(err)) {
        throw new Error(
          'Device storage quota is full. Export a JSON backup and delete unused records or photos before adding more.'
        );
      }
      throw err;
    }
  },

  async updateCaption(photoId: string, caption: string): Promise<DefectPhoto> {
    const existing = await db.photos.get(photoId);
    if (!existing) {
      throw new Error('Photograph record could not be found.');
    }
    const now = new Date().toISOString();
    const updated: DefectPhoto = {
      ...existing,
      caption: caption.trim(),
      updatedAt: now,
    };
    await db.photos.put(updated);
    return updated;
  },

  async remove(photoId: string): Promise<void> {
    const existing = await db.photos.get(photoId);
    if (!existing) return;
    const now = new Date().toISOString();
    await db.transaction('rw', db.photos, db.surveys, async () => {
      await db.photos.delete(photoId);
      const survey = await db.surveys.get(existing.surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
    });
  },
};

export const verificationRepository = {
  async getBySurvey(surveyId: string): Promise<InstrumentVerification | undefined> {
    return db.verifications.get(surveyId);
  },

  async getOrDefault(surveyId: string): Promise<InstrumentVerification> {
    const existing = await db.verifications.get(surveyId);
    return existing ?? createDefaultInstrumentVerification(surveyId);
  },

  async upsert(
    surveyId: string,
    input: InstrumentVerificationInput
  ): Promise<InstrumentVerification> {
    const now = new Date().toISOString();
    const record: InstrumentVerification = {
      surveyId,
      manufacturer: input.manufacturer.trim(),
      model: input.model.trim(),
      serialNumber: input.serialNumber.trim(),
      calibrationReference: input.calibrationReference.trim(),
      calibrationExpiryDate: input.calibrationExpiryDate.trim(),
      calibrationNotes: input.calibrationNotes.trim(),
      verificationBlockRef: input.verificationBlockRef.trim(),
      preSurveyCheck: {
        status: input.preSurveyCheck.status,
        date: input.preSurveyCheck.date.trim(),
        time: input.preSurveyCheck.time.trim(),
        result: input.preSurveyCheck.result.trim(),
        observations: input.preSurveyCheck.observations.trim(),
      },
      postSurveyCheck: {
        status: input.postSurveyCheck.status,
        date: input.postSurveyCheck.date.trim(),
        time: input.postSurveyCheck.time.trim(),
        result: input.postSurveyCheck.result.trim(),
        observations: input.postSurveyCheck.observations.trim(),
      },
      updatedAt: now,
    };

    await db.transaction('rw', db.verifications, db.surveys, async () => {
      await db.verifications.put(record);
      const survey = await db.surveys.get(surveyId);
      if (survey) {
        await db.surveys.put({ ...survey, updatedAt: now });
      }
    });

    return record;
  },
};

export const engineeringReviewRepository = {
  async listBySurvey(surveyId: string): Promise<EngineeringReviewEntry[]> {
    const items = await db.engineeringReviews
      .where('surveyId')
      .equals(surveyId)
      .toArray();
    return items.sort((a, b) => {
      const timeDiff = b.createdAt.localeCompare(a.createdAt);
      if (timeDiff !== 0) return timeDiff;
      return (
        extractRefNumber(b.reviewRef, 'REV-') -
        extractRefNumber(a.reviewRef, 'REV-')
      );
    });
  },

  async create(
    surveyId: string,
    input: EngineeringReviewInput
  ): Promise<EngineeringReviewEntry> {
    const now = new Date().toISOString();
    return db.transaction(
      'rw',
      [
        db.surveys,
        db.zones,
        db.readings,
        db.defects,
        db.photos,
        db.verifications,
        db.engineeringReviews,
      ],
      async () => {
        const [
          survey,
          verification,
          zones,
          readings,
          defects,
          photos,
          existingReviews,
        ] = await Promise.all([
          db.surveys.get(surveyId),
          db.verifications.get(surveyId),
          db.zones.where('surveyId').equals(surveyId).toArray(),
          db.readings.where('surveyId').equals(surveyId).toArray(),
          db.defects.where('surveyId').equals(surveyId).toArray(),
          db.photos.where('surveyId').equals(surveyId).toArray(),
          db.engineeringReviews.where('surveyId').equals(surveyId).toArray(),
        ]);

        if (!survey) {
          throw new Error('Survey record could not be found in local storage.');
        }

        const effectiveVerification =
          verification ?? createDefaultInstrumentVerification(surveyId);

        const dataFingerprint = computeSurveyDataFingerprint({
          survey,
          verification: effectiveVerification,
          zones,
          readings,
          defects,
          photos,
        });

        const maxNum = existingReviews.reduce(
          (max, item) => Math.max(max, extractRefNumber(item.reviewRef, 'REV-')),
          0
        );

        const entry: EngineeringReviewEntry = {
          id: generateUuid(),
          surveyId,
          reviewRef: formatReviewRef(maxNum + 1),
          reviewerName: input.reviewerName.trim(),
          reviewDate: input.reviewDate.trim(),
          outcome: input.outcome,
          comments: input.comments.trim(),
          followUpActions: input.followUpActions.trim(),
          dataFingerprint,
          createdAt: now,
          updatedAt: now,
        };

        await db.engineeringReviews.add(entry);
        await db.surveys.put({
          ...survey,
          status: input.outcome,
          updatedAt: now,
        });

        return entry;
      }
    );
  },
};
