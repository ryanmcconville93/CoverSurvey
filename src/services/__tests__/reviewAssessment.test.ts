import { describe, expect, it } from 'vitest';
import {
  CoverReading,
  Defect,
  EngineeringReviewEntry,
  InstrumentVerification,
  Survey,
  SurveyZone,
} from '../../types/survey';
import {
  computeSurveyDataFingerprint,
  evaluateInstrumentVerification,
  evaluateSurveyReview,
} from '../reviewAssessment';

function makeCompleteSurvey(overrides: Partial<Survey> = {}): Survey {
  return {
    id: 's-1',
    schemaVersion: 5,
    surveyMode: 'detailed',
    status: 'draft',
    projectName: 'Substation Concrete Base',
    testReference: 'CMS-001',
    assetId: 'Base B1',
    locationSection: 'North Plinth',
    pourReference: 'Pour P-01',
    drawingReference: 'DRG-101 Rev B',
    surveyDate: '2026-12-10',
    testedBy: 'J. Murphy Tech',
    checkedBy: 'A. Reviewer',
    surveyedFace: 'Top face',
    surfaceCondition: 'Dry, smooth formed',
    barArrangement: 'T16 @ 150 c/c',
    nominalCoverMm: 50,
    permittedNegativeDeviationMm: 10,
    notes: '',
    createdAt: '2026-12-10T08:00:00.000Z',
    updatedAt: '2026-12-10T09:00:00.000Z',
    ...overrides,
  };
}

function makeCompleteVerification(
  overrides: Partial<InstrumentVerification> = {}
): InstrumentVerification {
  return {
    surveyId: 's-1',
    manufacturer: 'Proceq',
    model: 'Profometer 630 AI',
    serialNumber: 'PF-10293',
    calibrationReference: 'CAL-2026-88',
    calibrationExpiryDate: '2027-06-30',
    calibrationNotes: 'Annual lab calibration',
    verificationBlockRef: 'BLK-40MM-01',
    preSurveyCheck: {
      status: 'satisfactory',
      date: '2026-12-10',
      time: '08:15',
      result: '40 mm on 40 mm block',
      observations: 'Zeroed cleanly',
    },
    postSurveyCheck: {
      status: 'satisfactory',
      date: '2026-12-10',
      time: '11:30',
      result: '40 mm on 40 mm block',
      observations: 'No drift',
    },
    updatedAt: '2026-12-10T11:35:00.000Z',
    ...overrides,
  };
}

const sampleZones: SurveyZone[] = [
  {
    id: 'z-a',
    surveyId: 's-1',
    code: 'A',
    name: 'Cracking',
    description: '',
    surveyedFace: 'Top face',
    coordinateOrigin: 'NW',
    sortOrder: 1,
    createdAt: '',
    updatedAt: '',
  },
];

const sampleReading: CoverReading = {
  id: 'r-1',
  surveyId: 's-1',
  zoneId: 'z-a',
  locationRef: '',
  readingRef: 'R001',
  barId: 'B1',
  barDirection: 'Horizontal',
  xCoordMm: 100,
  yCoordMm: 150,
  assumedBarDiameterMm: 16,
  primaryCoverMm: 45,
  repeatCoverMm: 45,
  reliability: 'reliable',
  interferenceNotes: '',
  createdAt: '',
  updatedAt: '',
};

describe('evaluateInstrumentVerification', () => {
  it('flags missing pre-survey check as hold point without invalidating data', () => {
    const ver = makeCompleteVerification({
      preSurveyCheck: {
        status: 'not_completed',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });
    const res = evaluateInstrumentVerification(ver, '2026-12-10', '2026-12-14');
    expect(res.preSurveyHoldPointActive).toBe(true);
    expect(res.preSurveyUnsatisfactory).toBe(false);
    expect(res.isCalibrationExpired).toBe(false);
    expect(res.hasAnyFlag).toBe(true);
  });

  it('flags expired calibration against survey date or current reference date', () => {
    const ver = makeCompleteVerification({
      calibrationExpiryDate: '2026-12-01',
    });
    const res = evaluateInstrumentVerification(ver, '2026-12-10', '2026-12-14');
    expect(res.isCalibrationExpiredAtSurvey).toBe(true);
    expect(res.isCalibrationExpiredNow).toBe(true);
    expect(res.isCalibrationExpired).toBe(true);
  });

  it('flags unsatisfactory pre and post survey checks and incomplete satisfactory metadata', () => {
    const ver = makeCompleteVerification({
      preSurveyCheck: {
        status: 'unsatisfactory',
        date: '2026-12-10',
        time: '08:15',
        result: '35 mm on 40 mm block',
        observations: 'Out of tolerance',
      },
      postSurveyCheck: {
        status: 'satisfactory',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });
    const res = evaluateInstrumentVerification(ver, '2026-12-10', '2026-12-14');
    expect(res.preSurveyHoldPointActive).toBe(true);
    expect(res.preSurveyUnsatisfactory).toBe(true);
    expect(res.postSurveyDetailsIncomplete).toBe(true);
  });
});

describe('evaluateSurveyReview & data fingerprinting', () => {
  it('groups missing info, verification flags, flagged readings, and defects by severity with deep-link targets', () => {
    const survey = makeCompleteSurvey({
      drawingReference: '',
      checkedBy: '',
    });
    const verification = makeCompleteVerification({
      calibrationExpiryDate: '2026-11-01',
      postSurveyCheck: {
        status: 'not_completed',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });
    const readings: CoverReading[] = [
      { ...sampleReading, id: 'r-low', readingRef: 'R001', primaryCoverMm: 34 },
      {
        ...sampleReading,
        id: 'r-q',
        readingRef: 'R002',
        primaryCoverMm: 42,
        reliability: 'questionable',
      },
      {
        ...sampleReading,
        id: 'r-u',
        readingRef: 'R003',
        primaryCoverMm: 30,
        reliability: 'unreliable',
      },
    ];
    const defects: Defect[] = [
      {
        id: 'd-1',
        surveyId: 's-1',
        defectRef: 'D001',
        defectType: 'crack',
        zoneId: 'z-a',
        xCoordMm: 100,
        yCoordMm: 100,
        description: 'Crack over bar',
        crackWidthMm: 0.4,
        crackLengthMm: 500,
        crackOrientation: 'Diagonal',
        overReinforcement: 'yes',
        settlementObservations: '',
        recommendedFollowUp: 'Break out check',
        followUpStatus: 'further_investigation',
        linkedReadingIds: ['r-low'],
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'd-2',
        surveyId: 's-1',
        defectRef: 'D002',
        defectType: 'settlement',
        zoneId: 'z-a',
        xCoordMm: 200,
        yCoordMm: 200,
        description: 'Edge settlement',
        crackWidthMm: null,
        crackLengthMm: null,
        crackOrientation: '',
        overReinforcement: 'unknown',
        settlementObservations: '8 mm drop',
        recommendedFollowUp: 'Survey levels monthly',
        followUpStatus: 'monitoring',
        linkedReadingIds: [],
        createdAt: '',
        updatedAt: '',
      },
    ];

    const summary = evaluateSurveyReview({
      survey,
      verification,
      zones: sampleZones,
      readings,
      defects,
      photos: [],
      reviews: [],
      referenceDateIso: '2026-12-14',
    });

    const highIds = summary.findings
      .filter((f) => f.severity === 'high')
      .map((f) => f.id);
    const mediumIds = summary.findings
      .filter((f) => f.severity === 'medium')
      .map((f) => f.id);
    const lowIds = summary.findings
      .filter((f) => f.severity === 'low')
      .map((f) => f.id);

    expect(highIds).toEqual(
      expect.arrayContaining([
        'calibration-expired',
        'readings-below-threshold',
        'readings-unreliable',
        'defects-further-investigation',
      ])
    );
    expect(mediumIds).toEqual(
      expect.arrayContaining([
        'missing-technical-context',
        'post-check-missing',
        'readings-questionable',
        'defects-open-followup',
        'no-engineering-review',
      ])
    );
    expect(lowIds).toContain('checked-by-missing');

    // Deep-link target checks
    const calibrationFinding = summary.findings.find(
      (f) => f.id === 'calibration-expired'
    );
    expect(calibrationFinding?.target).toEqual({
      tab: 'setup',
      section: 'instrument',
    });

    const postCheckFinding = summary.findings.find(
      (f) => f.id === 'post-check-missing'
    );
    expect(postCheckFinding?.target).toEqual({
      tab: 'setup',
      section: 'instrument',
    });

    const belowFinding = summary.findings.find(
      (f) => f.id === 'readings-below-threshold'
    );
    expect(belowFinding?.target).toEqual({
      tab: 'readings',
      statusFilter: 'below_threshold',
      editingReadingId: 'r-low',
    });

    const defectFinding = summary.findings.find(
      (f) => f.id === 'defects-further-investigation'
    );
    expect(defectFinding?.target).toEqual({
      tab: 'defects',
      statusFilter: 'further_investigation',
      editingDefectId: 'd-1',
    });
  });

  it('flags latest engineering review when underlying survey data changes, but ignores survey.status changes', () => {
    const survey = makeCompleteSurvey();
    const verification = makeCompleteVerification();
    const initialFingerprint = computeSurveyDataFingerprint({
      survey,
      verification,
      zones: sampleZones,
      readings: [sampleReading],
      defects: [],
      photos: [],
    });

    const review: EngineeringReviewEntry = {
      id: 'rev-1',
      surveyId: 's-1',
      reviewRef: 'REV-001',
      reviewerName: 'A. Reviewer',
      reviewDate: '2026-12-12',
      outcome: 'reviewed',
      comments: 'All checks verified.',
      followUpActions: '',
      dataFingerprint: initialFingerprint,
      createdAt: '2026-12-12T10:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
    };

    // Changing only survey.status does NOT mark review stale
    const unchangedSummary = evaluateSurveyReview({
      survey: { ...survey, status: 'reviewed' },
      verification,
      zones: sampleZones,
      readings: [sampleReading],
      defects: [],
      photos: [],
      reviews: [review],
      referenceDateIso: '2026-12-14',
    });
    expect(unchangedSummary.isLatestReviewStale).toBe(false);
    expect(unchangedSummary.findings).toHaveLength(0);

    // Changing a reading cover value DOES flag the review as stale
    const changedSummary = evaluateSurveyReview({
      survey: { ...survey, status: 'reviewed' },
      verification,
      zones: sampleZones,
      readings: [{ ...sampleReading, primaryCoverMm: 36 }],
      defects: [],
      photos: [],
      reviews: [review],
      referenceDateIso: '2026-12-14',
    });
    expect(changedSummary.isLatestReviewStale).toBe(true);
    expect(changedSummary.findings.some((f) => f.id === 'stale-review')).toBe(
      true
    );
  });

  it('omits defect, engineering review, and detailed-only findings in Quick Cover Survey mode while preserving verification and screening flags', () => {
    const quickSurvey = makeCompleteSurvey({
      surveyMode: 'quick',
      checkedBy: '',
      surveyedFace: '',
      barArrangement: '',
    });
    const verification = makeCompleteVerification({
      preSurveyCheck: {
        status: 'not_completed',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });
    const quickReading: CoverReading = {
      ...sampleReading,
      zoneId: null,
      locationRef: 'Gridline A',
      primaryCoverMm: 32, // below 40 mm threshold
    };

    const summary = evaluateSurveyReview({
      survey: quickSurvey,
      verification,
      zones: [],
      readings: [quickReading],
      defects: [],
      photos: [],
      reviews: [],
      referenceDateIso: '2026-12-14',
    });

    const ids = summary.findings.map((f) => f.id);
    expect(ids).toContain('pre-check-missing');
    expect(ids).toContain('readings-below-threshold');
    expect(ids).not.toContain('no-engineering-review');
    expect(ids).not.toContain('checked-by-missing');
    expect(ids).not.toContain('missing-technical-context');

    const holdPointFinding = summary.findings.find(
      (f) => f.id === 'pre-check-missing'
    );
    expect(holdPointFinding?.target).toEqual({
      tab: 'setup',
      section: 'instrument',
    });
  });
});
