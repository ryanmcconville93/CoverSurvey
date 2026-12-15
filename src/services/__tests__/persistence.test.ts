import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/database';
import type { Survey, SurveyBackupPayload } from '../../types/survey';
import {
  defectRepository,
  engineeringReviewRepository,
  formatDefectRef,
  formatPhotoRef,
  formatReadingRef,
  photoRepository,
  readingRepository,
  surveyRepository,
  verificationRepository,
  zoneRepository,
} from '../surveyRepository';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

function backupForSurvey(
  backup: SurveyBackupPayload,
  surveyId: string
): SurveyBackupPayload {
  return {
    ...backup,
    surveys: backup.surveys.filter((item) => item.id === surveyId),
    zones: (backup.zones ?? []).filter((item) => item.surveyId === surveyId),
    readings: (backup.readings ?? []).filter((item) => item.surveyId === surveyId),
    defects: (backup.defects ?? []).filter((item) => item.surveyId === surveyId),
    photos: (backup.photos ?? []).filter((item) => item.surveyId === surveyId),
    verifications: (backup.verifications ?? []).filter(
      (item) => item.surveyId === surveyId
    ),
    engineeringReviews: (backup.engineeringReviews ?? []).filter(
      (item) => item.surveyId === surveyId
    ),
  };
}

describe('explicit JSON backup restore modes', () => {
  it('merges matching IDs while preserving unrelated surveys and omitted records', async () => {
    const target = await surveyRepository.create({
      projectName: 'Original project',
      testReference: 'MERGE-1',
      assetId: 'Base M1',
      testedBy: 'Tester',
    });
    const unrelated = await surveyRepository.create({
      projectName: 'Keep this project',
      testReference: 'KEEP-1',
      assetId: 'Base K1',
      testedBy: 'Tester',
    });
    const backup = backupForSurvey(await surveyRepository.exportBackup(), target.id);
    backup.surveys[0] = { ...backup.surveys[0], projectName: 'Backup project' };
    backup.zones?.pop();

    const result = await surveyRepository.importBackup(backup, 'merge');

    expect(result).toMatchObject({
      mode: 'merge',
      imported: 0,
      updated: 1,
      recordsValidated: 4,
      zonesRestored: 3,
    });
    expect((await surveyRepository.getById(target.id))?.projectName).toBe(
      'Backup project'
    );
    expect(await surveyRepository.getById(unrelated.id)).toBeDefined();
    expect(await zoneRepository.listBySurvey(target.id)).toHaveLength(4);
  });

  it('replaces all local records with the validated backup', async () => {
    const existing = await surveyRepository.create({
      projectName: 'Will be removed',
      testReference: 'OLD-1',
      assetId: 'Old base',
      testedBy: 'Tester',
    });
    const restored = await surveyRepository.create({
      projectName: 'Restored project',
      testReference: 'RESTORE-1',
      assetId: 'New base',
      testedBy: 'Tester',
    });
    const backup = backupForSurvey(await surveyRepository.exportBackup(), restored.id);

    const result = await surveyRepository.importBackup(backup, 'replace');

    expect(result.mode).toBe('replace');
    expect(result.imported).toBe(1);
    expect(await surveyRepository.getById(existing.id)).toBeUndefined();
    expect((await surveyRepository.listAll()).map((item) => item.id)).toEqual([
      restored.id,
    ]);
    expect(await zoneRepository.listBySurvey(restored.id)).toHaveLength(4);
  });

  it('rejects malformed, unsupported-version, duplicate and broken-reference backups before writing', async () => {
    const existing = await surveyRepository.create({
      projectName: 'Keep unchanged',
      testReference: 'KEEP-2',
      assetId: 'Base K2',
      testedBy: 'Tester',
    });
    const incoming = await surveyRepository.create({
      projectName: 'Incoming',
      testReference: 'IN-1',
      assetId: 'Base I1',
      testedBy: 'Tester',
    });
    const backup = backupForSurvey(await surveyRepository.exportBackup(), incoming.id);

    const malformed: SurveyBackupPayload = { ...backup };
    malformed.readings = [
      {
        id: 'bad-reading',
        surveyId: incoming.id,
        zoneId: 'bad-zone',
        locationRef: '',
        readingRef: 'R001',
        barId: '',
        barDirection: '',
        xCoordMm: null,
        yCoordMm: null,
        assumedBarDiameterMm: null,
        primaryCoverMm: -1,
        repeatCoverMm: null,
        reliability: 'reliable',
        interferenceNotes: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    await expect(
      surveyRepository.importBackup(malformed, 'replace')
    ).rejects.toThrow(/readings\[0\]\.primaryCoverMm/);

    const invalidDate: SurveyBackupPayload = {
      ...backup,
      surveys: backup.surveys.map((item) => ({
        ...item,
        surveyDate: '2026-02-30',
      })),
    };
    await expect(
      surveyRepository.importBackup(invalidDate, 'replace')
    ).rejects.toThrow(/surveys\[0\]\.surveyDate/);

    const unsupportedVersion = { ...backup, schemaVersion: 999 };
    await expect(
      surveyRepository.importBackup(unsupportedVersion, 'replace')
    ).rejects.toThrow(/newer than supported/);

    const incompleteCurrentBackup = { ...backup, readings: undefined };
    await expect(
      surveyRepository.importBackup(incompleteCurrentBackup, 'replace')
    ).rejects.toThrow(/readings.*required for backup schema version 5/);

    const duplicate = {
      ...backup,
      surveys: [...backup.surveys, { ...backup.surveys[0] }],
    };
    await expect(surveyRepository.importBackup(duplicate, 'replace')).rejects.toThrow(
      /surveys\[1\].*duplicates/
    );

    const brokenReference: SurveyBackupPayload = { ...backup };
    brokenReference.readings = [
      {
        id: 'bad-link',
        surveyId: incoming.id,
        zoneId: 'orphan-zone',
        locationRef: '',
        readingRef: 'R001',
        barId: '',
        barDirection: '',
        xCoordMm: null,
        yCoordMm: null,
        assumedBarDiameterMm: null,
        primaryCoverMm: 12,
        repeatCoverMm: null,
        reliability: 'reliable',
        interferenceNotes: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    await expect(
      surveyRepository.importBackup(brokenReference, 'replace')
    ).rejects.toThrow(/readings\[0\]\.zoneId/);

    expect(await surveyRepository.getById(existing.id)).toBeDefined();
    expect(await surveyRepository.getById(incoming.id)).toBeDefined();
  });

  it('rolls back a replace transaction if an IndexedDB write fails', async () => {
    const preserved = await surveyRepository.create({
      projectName: 'Must survive rollback',
      testReference: 'ROLLBACK-1',
      assetId: 'Base R1',
      testedBy: 'Tester',
    });
    const source = await surveyRepository.create({
      projectName: 'Backup source',
      testReference: 'ROLLBACK-2',
      assetId: 'Base R2',
      testedBy: 'Tester',
    });
    const [zone] = await zoneRepository.listBySurvey(source.id);
    await readingRepository.create(source.id, {
      zoneId: zone.id,
      barId: 'B1',
      barDirection: 'Horizontal',
      xCoordMm: null,
      yCoordMm: null,
      assumedBarDiameterMm: null,
      primaryCoverMm: 40,
      repeatCoverMm: null,
      reliability: 'reliable',
      interferenceNotes: '',
    });
    const backup = backupForSurvey(await surveyRepository.exportBackup(), source.id);
    await surveyRepository.remove(source.id);

    const failedWrite = vi
      .spyOn(db.readings, 'bulkPut')
      .mockRejectedValueOnce(new Error('forced IndexedDB write failure'));
    try {
      await expect(
        surveyRepository.importBackup(backup, 'replace')
      ).rejects.toThrow(/forced IndexedDB write failure/);
    } finally {
      failedWrite.mockRestore();
    }

    expect((await surveyRepository.listAll()).map((item) => item.id)).toEqual([
      preserved.id,
    ]);
  });
});

describe('Phase 2 persistence, zones, readings CRUD, and backup/restore', () => {
  it('creates default A-D zones automatically when creating a survey', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Substation Base',
      testReference: 'CMS-001',
      assetId: 'Base B1',
      surveyedFace: 'Top face',
      testedBy: 'R. Engineer',
    });

    const zones = await zoneRepository.listBySurvey(survey.id);
    expect(zones.map((z) => `${z.code}:${z.name}`)).toEqual([
      'A:Cracking',
      'B:Settlement',
      'C:Reference',
      'D:Additional',
    ]);
    expect(zones[0].surveyedFace).toBe('Top face');
  });

  it('preserves Phase 1 surveys without zones and lazily populates default A-D zones', async () => {
    const now = new Date().toISOString();
    await db.surveys.add({
      id: 'phase1-survey',
      schemaVersion: 1,
      status: 'draft',
      projectName: 'Legacy Phase 1 Project',
      testReference: 'CMS-P1',
      assetId: 'Base Legacy',
      locationSection: '',
      pourReference: '',
      drawingReference: '',
      surveyDate: '2026-12-01',
      testedBy: 'Technician',
      checkedBy: '',
      surveyedFace: 'North face',
      surfaceCondition: '',
      barArrangement: '',
      nominalCoverMm: 50,
      permittedNegativeDeviationMm: 10,
      notes: '',
      createdAt: now,
      updatedAt: now,
    } as unknown as Survey);

    const zones = await zoneRepository.ensureDefaultsForSurvey(
      'phase1-survey',
      'North face'
    );
    expect(zones).toHaveLength(4);
    expect(zones[0].surveyedFace).toBe('North face');

    const loadedSurvey = await surveyRepository.getById('phase1-survey');
    expect(loadedSurvey?.projectName).toBe('Legacy Phase 1 Project');
    expect(loadedSurvey?.surveyMode).toBe('detailed');
  });

  it('supports zone renaming, adding custom zones, and preventing deletion of non-empty zones', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Test',
      testReference: 'T1',
      assetId: 'A1',
      testedBy: 'Tester',
    });
    const zones = await zoneRepository.listBySurvey(survey.id);

    const renamed = await zoneRepository.update(zones[0].id, {
      name: 'Diagonal Crack Zone',
      coordinateOrigin: 'NW corner (0,0)',
    });
    expect(renamed.name).toBe('Diagonal Crack Zone');
    expect(renamed.coordinateOrigin).toBe('NW corner (0,0)');

    const custom = await zoneRepository.create(survey.id, {
      code: 'E',
      name: 'Plinth Edge',
      description: 'Perimeter check',
      surveyedFace: 'East elevation',
      coordinateOrigin: 'Base corner',
    });
    expect(custom.code).toBe('E');

    await readingRepository.create(survey.id, {
      zoneId: custom.id,
      barId: 'B1',
      barDirection: 'Horizontal',
      xCoordMm: 100,
      yCoordMm: 200,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 42,
      repeatCoverMm: 43,
      reliability: 'reliable',
      interferenceNotes: '',
    });

    await expect(zoneRepository.remove(custom.id)).rejects.toThrow(/Cannot delete/);
    await zoneRepository.remove(zones[3].id);
    const remainingZones = await zoneRepository.listBySurvey(survey.id);
    expect(remainingZones.some((z) => z.id === zones[3].id)).toBe(false);
  });

  it('generates sequential reading refs (R001, R002...), handles >200 readings, edit, and delete', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Bridge Pier',
      testReference: 'CMS-002',
      assetId: 'Pier P2',
      testedBy: 'Engineer',
    });
    const [zoneA] = await zoneRepository.listBySurvey(survey.id);

    const r1 = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'H1',
      barDirection: 'Horizontal',
      xCoordMm: 100,
      yCoordMm: 150,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 38,
      repeatCoverMm: 40,
      reliability: 'reliable',
      interferenceNotes: 'Near crack',
    });
    expect(r1.readingRef).toBe('R001');

    const r2 = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'H2',
      barDirection: 'Horizontal',
      xCoordMm: 200,
      yCoordMm: 150,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 44,
      repeatCoverMm: null,
      reliability: 'questionable',
      interferenceNotes: '',
    });
    expect(r2.readingRef).toBe('R002');

    await readingRepository.remove(r1.id);
    const r3 = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'H3',
      barDirection: 'Vertical',
      xCoordMm: 300,
      yCoordMm: 150,
      assumedBarDiameterMm: 12,
      primaryCoverMm: 48,
      repeatCoverMm: null,
      reliability: 'reliable',
      interferenceNotes: '',
    });
    // Does not collide with deleted R001 or existing R002
    expect(r3.readingRef).toBe('R003');

    const edited = await readingRepository.update(r2.id, {
      primaryCoverMm: 41,
      reliability: 'reliable',
    });
    expect(edited.readingRef).toBe('R002');
    expect(edited.primaryCoverMm).toBe(41);

    // Format helper handles >200 and >999 rows without arbitrary limit
    expect(formatReadingRef(205)).toBe('R205');
    expect(formatReadingRef(1024)).toBe('R1024');
  });

  it('exports and restores surveys, zones, and readings via JSON backup and cascades survey delete', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Backup Test Project',
      testReference: 'CMS-BK',
      assetId: 'Base BK',
      testedBy: 'Tester',
      nominalCoverMm: 50,
      permittedNegativeDeviationMm: 10,
    });
    const zones = await zoneRepository.listBySurvey(survey.id);
    await readingRepository.create(survey.id, {
      zoneId: zones[0].id,
      barId: 'T1',
      barDirection: 'Transverse',
      xCoordMm: 50,
      yCoordMm: 75,
      assumedBarDiameterMm: 20,
      primaryCoverMm: 37,
      repeatCoverMm: 39,
      reliability: 'reliable',
      interferenceNotes: 'Tie wire nearby',
    });

    const backup = await surveyRepository.exportBackup();
    expect(backup.surveys).toHaveLength(1);
    expect(backup.zones).toHaveLength(4);
    expect(backup.readings).toHaveLength(1);

    // Removing survey cascades to zones and readings
    await surveyRepository.remove(survey.id);
    expect(await surveyRepository.listAll()).toHaveLength(0);
    expect(await zoneRepository.listBySurvey(survey.id)).toHaveLength(0);
    expect(await readingRepository.listBySurvey(survey.id)).toHaveLength(0);

    // Restore from backup
    const restoreStats = await surveyRepository.importBackup(backup);
    expect(restoreStats).toEqual({
      mode: 'merge',
      imported: 1,
      updated: 0,
      recordsValidated: 6,
      zonesRestored: 4,
      readingsRestored: 1,
      defectsRestored: 0,
      photosRestored: 0,
      verificationsRestored: 0,
      reviewsRestored: 0,
    });

    const restoredReadings = await readingRepository.listBySurvey(survey.id);
    expect(restoredReadings).toHaveLength(1);
    expect(restoredReadings[0].readingRef).toBe('R001');
    expect(restoredReadings[0].primaryCoverMm).toBe(37);
  });
});

describe('Phase 3 defects, bidirectional reading links, photos, and backup/restore', () => {
  it('assigns sequential D001/P001 refs, maintains links on reading edit/delete, and cascades photo deletion', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Precast Base Investigation',
      testReference: 'CMS-003',
      assetId: 'Base B1',
      testedBy: 'Inspector',
    });
    const [zoneA, zoneB] = await zoneRepository.listBySurvey(survey.id);

    const r1 = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'B1',
      barDirection: 'Horizontal',
      xCoordMm: 100,
      yCoordMm: 100,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 35,
      repeatCoverMm: 36,
      reliability: 'reliable',
      interferenceNotes: '',
    });
    const r2 = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'B2',
      barDirection: 'Vertical',
      xCoordMm: 200,
      yCoordMm: 100,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 44,
      repeatCoverMm: null,
      reliability: 'reliable',
      interferenceNotes: '',
    });

    const d1 = await defectRepository.create(survey.id, {
      defectType: 'crack',
      zoneId: zoneA.id,
      xCoordMm: 110,
      yCoordMm: 105,
      description: 'Diagonal surface crack over top mat',
      crackWidthMm: 0.4,
      crackLengthMm: 620,
      crackOrientation: 'Diagonal',
      overReinforcement: 'yes',
      settlementObservations: '',
      recommendedFollowUp: 'Structural engineer review',
      followUpStatus: 'further_investigation',
      linkedReadingIds: [r1.id, r2.id, 'non-existent-id'],
    });
    expect(d1.defectRef).toBe('D001');
    expect(d1.linkedReadingIds).toEqual([r1.id, r2.id]);

    const d2 = await defectRepository.create(survey.id, {
      defectType: 'settlement',
      zoneId: zoneB.id,
      xCoordMm: 500,
      yCoordMm: 200,
      description: 'Edge settlement along plinth',
      crackWidthMm: null,
      crackLengthMm: null,
      crackOrientation: '',
      overReinforcement: 'unknown',
      settlementObservations: '10 mm vertical drop',
      recommendedFollowUp: 'Monitor monthly',
      followUpStatus: 'monitoring',
      linkedReadingIds: [],
    });
    expect(d2.defectRef).toBe('D002');

    // Syncing links from a reading updates defect.linkedReadingIds accurately
    await defectRepository.syncReadingLinks(survey.id, r2.id, [d1.id, d2.id]);
    const defectsAfterSync = await defectRepository.listBySurvey(survey.id);
    expect(defectsAfterSync.find((d) => d.id === d2.id)?.linkedReadingIds).toEqual([
      r2.id,
    ]);

    // Deleting r1 removes r1.id from d1.linkedReadingIds without touching r2.id
    await readingRepository.remove(r1.id);
    const defectsAfterDeleteR1 = await defectRepository.listBySurvey(survey.id);
    expect(
      defectsAfterDeleteR1.find((d) => d.id === d1.id)?.linkedReadingIds
    ).toEqual([r2.id]);

    // Add two photos to d1
    const sampleBlob = new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: 'image/jpeg',
    });
    const p1 = await photoRepository.addPhoto(survey.id, d1.id, {
      blob: sampleBlob,
      mimeType: 'image/jpeg',
      width: 800,
      height: 600,
      sizeBytes: 4,
      caption: 'Close up of crack',
    });
    const p2 = await photoRepository.addPhoto(survey.id, d1.id, {
      blob: sampleBlob,
      mimeType: 'image/jpeg',
      width: 800,
      height: 600,
      sizeBytes: 4,
      caption: 'Overview',
    });
    expect(p1.photoRef).toBe('P001');
    expect(p2.photoRef).toBe('P002');
    expect(formatDefectRef(12)).toBe('D012');
    expect(formatPhotoRef(12)).toBe('P012');

    await photoRepository.updateCaption(p1.id, 'Updated caption');
    expect((await photoRepository.listByDefect(d1.id))[0].caption).toBe(
      'Updated caption'
    );

    // Export full Phase 3 backup including photos, delete survey, then restore
    const backup = await surveyRepository.exportBackup();
    expect(backup.defects).toHaveLength(2);
    expect(backup.photos).toHaveLength(2);

    await surveyRepository.remove(survey.id);
    expect(await defectRepository.listBySurvey(survey.id)).toHaveLength(0);
    expect(await photoRepository.listBySurvey(survey.id)).toHaveLength(0);

    const restored = await surveyRepository.importBackup(backup);
    expect(restored).toEqual({
      mode: 'merge',
      imported: 1,
      updated: 0,
      recordsValidated: 10,
      zonesRestored: 4,
      readingsRestored: 1,
      defectsRestored: 2,
      photosRestored: 2,
      verificationsRestored: 0,
      reviewsRestored: 0,
    });

    const restoredPhotos = await photoRepository.listByDefect(d1.id);
    expect(restoredPhotos).toHaveLength(2);
    expect(restoredPhotos[0].caption).toBe('Updated caption');

    // Deleting defect removes its photos cleanly
    await defectRepository.remove(d1.id);
    expect(await photoRepository.listByDefect(d1.id)).toHaveLength(0);
    expect(await defectRepository.listBySurvey(survey.id)).toHaveLength(1);
  });

  it('remains backwards compatible with Phase 1 backups containing only surveys', async () => {
    const now = new Date().toISOString();
    const phase1Backup = {
      backupFormat: 'murphy-cover-survey-backup',
      schemaVersion: 1,
      exportedAt: now,
      surveys: [
        {
          id: 'p1-bk',
          schemaVersion: 1,
          status: 'draft',
          projectName: 'Phase 1 Backup',
          testReference: 'CMS-P1',
          assetId: 'Base 1',
          locationSection: '',
          pourReference: '',
          drawingReference: '',
          surveyDate: '2026-12-01',
          testedBy: 'Engineer',
          checkedBy: '',
          surveyedFace: '',
          surfaceCondition: '',
          barArrangement: '',
          nominalCoverMm: 45,
          permittedNegativeDeviationMm: 5,
          notes: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    const result = await surveyRepository.importBackup(phase1Backup);
    expect(result).toEqual({
      mode: 'merge',
      imported: 1,
      updated: 0,
      recordsValidated: 1,
      zonesRestored: 0,
      readingsRestored: 0,
      defectsRestored: 0,
      photosRestored: 0,
      verificationsRestored: 0,
      reviewsRestored: 0,
    });
    const restoredLegacy = await surveyRepository.getById('p1-bk');
    expect(restoredLegacy?.projectName).toBe('Phase 1 Backup');
    expect(restoredLegacy?.surveyMode).toBe('detailed');
  });
});

describe('Phase 4 instrument verification, review history, stale detection, and backup/restore', () => {
  it('persists instrument verification, records review history, detects post-review data mutations, and restores via backup', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Phase 4 Substation',
      testReference: 'CMS-004',
      assetId: 'Base P4',
      surveyDate: '2026-12-14',
      testedBy: 'Site Tech',
      checkedBy: 'Lead Eng',
      nominalCoverMm: 50,
      permittedNegativeDeviationMm: 10,
    });
    const [zoneA] = await zoneRepository.listBySurvey(survey.id);

    const reading = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'B1',
      barDirection: 'Horizontal',
      xCoordMm: 50,
      yCoordMm: 100,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 45,
      repeatCoverMm: 45,
      reliability: 'reliable',
      interferenceNotes: '',
    });

    const savedVer = await verificationRepository.upsert(survey.id, {
      manufacturer: 'Proceq',
      model: 'Profometer 630 AI',
      serialNumber: 'SN-4455',
      calibrationReference: 'CAL-900',
      calibrationExpiryDate: '2027-06-01',
      calibrationNotes: 'Checked in lab',
      verificationBlockRef: 'BLK-40',
      preSurveyCheck: {
        status: 'satisfactory',
        date: '2026-12-14',
        time: '08:30',
        result: '40 mm on 40 mm block',
        observations: 'OK',
      },
      postSurveyCheck: {
        status: 'satisfactory',
        date: '2026-12-14',
        time: '12:15',
        result: '40 mm on 40 mm block',
        observations: 'No drift',
      },
    });
    expect(savedVer.manufacturer).toBe('Proceq');
    expect(savedVer.preSurveyCheck.status).toBe('satisfactory');

    const rev1 = await engineeringReviewRepository.create(survey.id, {
      reviewerName: 'Lead Eng',
      reviewDate: '2026-12-14',
      outcome: 'ready_for_review',
      comments: 'Initial checks complete',
      followUpActions: 'Confirm drawing rev',
    });
    expect(rev1.reviewRef).toBe('REV-001');
    expect((await surveyRepository.getById(survey.id))?.status).toBe(
      'ready_for_review'
    );

    const rev2 = await engineeringReviewRepository.create(survey.id, {
      reviewerName: 'Senior Eng',
      reviewDate: '2026-12-14',
      outcome: 'reviewed',
      comments: 'Reviewed and accepted for reporting',
      followUpActions: '',
    });
    expect(rev2.reviewRef).toBe('REV-002');
    expect((await surveyRepository.getById(survey.id))?.status).toBe('reviewed');

    const history = await engineeringReviewRepository.listBySurvey(survey.id);
    expect(history).toHaveLength(2);
    expect(history.map((h) => h.reviewRef)).toContain('REV-001');
    expect(history.map((h) => h.reviewRef)).toContain('REV-002');

    // Editing a reading preserves rev2 in history with its original fingerprint
    await readingRepository.update(reading.id, { primaryCoverMm: 36 });
    const latestAfterEdit = (
      await engineeringReviewRepository.listBySurvey(survey.id)
    ).find((r) => r.reviewRef === 'REV-002');
    expect(latestAfterEdit?.dataFingerprint).toBe(rev2.dataFingerprint);

    // Export backup, delete survey (cascade), and restore
    const backup = await surveyRepository.exportBackup();
    expect(backup.verifications).toHaveLength(1);
    expect(backup.engineeringReviews).toHaveLength(2);

    await surveyRepository.remove(survey.id);
    expect(await verificationRepository.getBySurvey(survey.id)).toBeUndefined();
    expect(await engineeringReviewRepository.listBySurvey(survey.id)).toHaveLength(0);

    const restoreResult = await surveyRepository.importBackup(backup);
    expect(restoreResult).toEqual({
      mode: 'merge',
      imported: 1,
      updated: 0,
      recordsValidated: 9,
      zonesRestored: 4,
      readingsRestored: 1,
      defectsRestored: 0,
      photosRestored: 0,
      verificationsRestored: 1,
      reviewsRestored: 2,
    });

    const restoredVer = await verificationRepository.getBySurvey(survey.id);
    expect(restoredVer?.serialNumber).toBe('SN-4455');
    expect(await engineeringReviewRepository.listBySurvey(survey.id)).toHaveLength(2);
  });
});

describe('Stage 7.1 Quick Survey Mode persistence, mode safety, and backup round-trip', () => {
  it('creates Quick Cover Surveys without default zones and persists unzoned readings with locationRef', async () => {
    const quick = await surveyRepository.create({
      surveyMode: 'quick',
      projectName: 'Routine Check',
      testReference: 'QCS-001',
      assetId: 'Plinth A',
      locationSection: 'Bay 2',
      surveyDate: '2026-12-14',
      testedBy: 'Operator 1',
      drawingReference: 'DRG-01 Rev A',
      nominalCoverMm: 45,
      permittedNegativeDeviationMm: 5,
      notes: 'Quick inspection',
    });

    expect(quick.surveyMode).toBe('quick');
    expect(await zoneRepository.listBySurvey(quick.id)).toHaveLength(0);

    const r1 = await readingRepository.create(quick.id, {
      zoneId: null,
      locationRef: 'Gridline A / East face',
      barId: 'B1',
      barDirection: 'Horizontal',
      xCoordMm: null,
      yCoordMm: null,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 36,
      repeatCoverMm: 38,
      reliability: 'reliable',
      interferenceNotes: '',
    });

    expect(r1.readingRef).toBe('R001');
    expect(r1.zoneId).toBeNull();
    expect(r1.locationRef).toBe('Gridline A / East face');

    const backup = await surveyRepository.exportBackup();
    await surveyRepository.remove(quick.id);
    const restoreStats = await surveyRepository.importBackup(backup);
    expect(restoreStats.imported).toBe(1);
    expect(restoreStats.zonesRestored).toBe(0);
    expect(restoreStats.readingsRestored).toBe(1);

    const restoredSurvey = await surveyRepository.getById(quick.id);
    expect(restoredSurvey?.surveyMode).toBe('quick');
    const restoredReadings = await readingRepository.listBySurvey(quick.id);
    expect(restoredReadings[0].zoneId).toBeNull();
    expect(restoredReadings[0].locationRef).toBe('Gridline A / East face');
  });

  it('prevents unsafe switching from Detailed Investigation to Quick Cover Survey when detailed records exist, while allowing safe Quick -> Detailed upgrade', async () => {
    const detailed = await surveyRepository.create({
      surveyMode: 'detailed',
      projectName: 'Full Investigation',
      testReference: 'CMS-999',
      assetId: 'Bridge Pier',
      testedBy: 'Engineer',
    });

    // Has default A-D zones -> switching to quick must fail safely
    await expect(
      surveyRepository.update(detailed.id, { surveyMode: 'quick' })
    ).rejects.toThrow(/Cannot switch/);

    const quick = await surveyRepository.create({
      surveyMode: 'quick',
      projectName: 'Upgradable Survey',
      testReference: 'QCS-002',
      assetId: 'Pad F1',
      testedBy: 'Engineer',
    });

    const upgraded = await surveyRepository.update(quick.id, {
      surveyMode: 'detailed',
    });
    expect(upgraded.surveyMode).toBe('detailed');
  });
});
