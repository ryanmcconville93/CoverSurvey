import Dexie, { Table } from 'dexie';
import {
  CoverReading,
  Defect,
  DefectPhoto,
  EngineeringReviewEntry,
  InstrumentVerification,
  Survey,
  SurveyZone,
} from '../types/survey';

export const CURRENT_SCHEMA_VERSION = 5;

export class CoverSurveyDatabase extends Dexie {
  surveys!: Table<Survey, string>;
  zones!: Table<SurveyZone, string>;
  readings!: Table<CoverReading, string>;
  defects!: Table<Defect, string>;
  photos!: Table<DefectPhoto, string>;
  verifications!: Table<InstrumentVerification, string>;
  engineeringReviews!: Table<EngineeringReviewEntry, string>;

  constructor() {
    super('murphy_cover_survey_db');

    // Preserve Phase 1 schema
    this.version(1).stores({
      surveys: 'id, status, surveyDate, updatedAt, assetId, projectName',
    });

    // Preserve Phase 2 schema
    this.version(2).stores({
      surveys: 'id, status, surveyDate, updatedAt, assetId, projectName',
      zones: 'id, surveyId, [surveyId+sortOrder], code',
      readings: 'id, surveyId, zoneId, [surveyId+readingRef], createdAt, reliability',
    });

    // Preserve Phase 3 schema
    this.version(3).stores({
      surveys: 'id, status, surveyDate, updatedAt, assetId, projectName',
      zones: 'id, surveyId, [surveyId+sortOrder], code',
      readings: 'id, surveyId, zoneId, [surveyId+readingRef], createdAt, reliability',
      defects:
        'id, surveyId, zoneId, [surveyId+defectRef], defectType, followUpStatus, createdAt',
      photos: 'id, surveyId, defectId, [surveyId+photoRef], createdAt',
    });

    // Preserve Phase 4 schema
    this.version(4).stores({
      surveys: 'id, status, surveyDate, updatedAt, assetId, projectName',
      zones: 'id, surveyId, [surveyId+sortOrder], code',
      readings: 'id, surveyId, zoneId, [surveyId+readingRef], createdAt, reliability',
      defects:
        'id, surveyId, zoneId, [surveyId+defectRef], defectType, followUpStatus, createdAt',
      photos: 'id, surveyId, defectId, [surveyId+photoRef], createdAt',
      verifications: 'surveyId, updatedAt',
      engineeringReviews:
        'id, surveyId, [surveyId+reviewRef], createdAt, reviewDate, outcome',
    });

    // Stage 7.1: Quick Survey Mode & optional zoneId/locationRef on readings
    this.version(CURRENT_SCHEMA_VERSION)
      .stores({
        surveys: 'id, surveyMode, status, surveyDate, updatedAt, assetId, projectName',
        zones: 'id, surveyId, [surveyId+sortOrder], code',
        readings: 'id, surveyId, zoneId, [surveyId+readingRef], createdAt, reliability',
        defects:
          'id, surveyId, zoneId, [surveyId+defectRef], defectType, followUpStatus, createdAt',
        photos: 'id, surveyId, defectId, [surveyId+photoRef], createdAt',
        verifications: 'surveyId, updatedAt',
        engineeringReviews:
          'id, surveyId, [surveyId+reviewRef], createdAt, reviewDate, outcome',
      })
      .upgrade(async (tx) => {
        await tx
          .table('surveys')
          .toCollection()
          .modify((survey: Partial<Survey>) => {
            if (survey.surveyMode !== 'quick' && survey.surveyMode !== 'detailed') {
              survey.surveyMode = 'detailed';
            }
          });
        await tx
          .table('readings')
          .toCollection()
          .modify((reading: Partial<CoverReading>) => {
            if (typeof reading.locationRef !== 'string') {
              reading.locationRef = '';
            }
            if (reading.zoneId === undefined) {
              reading.zoneId = null;
            }
          });
      });
  }
}

export const db = new CoverSurveyDatabase();
