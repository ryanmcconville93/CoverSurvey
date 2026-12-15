import { describe, expect, it } from 'vitest';
import { SurveyZone } from '../../types/survey';
import {
  isValidIsoDate,
  parseNonNegativeMm,
  parsePositiveMm,
  parseSignedFiniteMm,
  validateCoverReadingRaw,
  validateDefectRaw,
  validateEngineeringReviewRaw,
  validateInstrumentVerification,
  validateZoneInput,
} from '../../utils/validation';

describe('ISO calendar dates', () => {
  it('accepts leap days only in leap years and rejects impossible dates', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-04-31')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('0000-01-01')).toBe(false);
  });
});

describe('numeric parsers', () => {
  it('accepts zero and decimals for non-negative mm values and rejects negative/malformed text', () => {
    expect(parseNonNegativeMm('0', 'Cover')).toEqual({ value: 0 });
    expect(parseNonNegativeMm('42.5', 'Cover')).toEqual({ value: 42.5 });
    expect(parseNonNegativeMm('', 'Cover')).toEqual({ value: null });
    expect(parseNonNegativeMm('-1', 'Cover').error).toBeDefined();
    expect(parseNonNegativeMm('42mm', 'Cover').error).toBeDefined();
  });

  it('allows signed finite numbers for X/Y coordinates', () => {
    expect(parseSignedFiniteMm('-150', 'X')).toEqual({ value: -150 });
    expect(parseSignedFiniteMm('0', 'X')).toEqual({ value: 0 });
    expect(parseSignedFiniteMm('250.5', 'X')).toEqual({ value: 250.5 });
    expect(parseSignedFiniteMm('abc', 'X').error).toBeDefined();
  });

  it('requires strictly positive values for bar diameter when provided', () => {
    expect(parsePositiveMm('', 'Bar diameter')).toEqual({ value: null });
    expect(parsePositiveMm('16', 'Bar diameter')).toEqual({ value: 16 });
    expect(parsePositiveMm('0', 'Bar diameter').error).toBeDefined();
    expect(parsePositiveMm('-12', 'Bar diameter').error).toBeDefined();
  });
});

describe('validateCoverReadingRaw', () => {
  it('passes valid reading input with optional fields omitted', () => {
    const errors = validateCoverReadingRaw({
      zoneId: 'zone-a',
      xCoordRaw: '',
      yCoordRaw: '',
      assumedBarDiameterRaw: '',
      primaryCoverRaw: '42',
      repeatCoverRaw: '',
      reliability: 'reliable',
    });
    expect(errors).toEqual({});
  });

  it('rejects missing zone, missing primary cover, negative cover, and invalid bar diameter', () => {
    const errors = validateCoverReadingRaw({
      zoneId: '',
      xCoordRaw: 'bad',
      yCoordRaw: '-50',
      assumedBarDiameterRaw: '0',
      primaryCoverRaw: '-5',
      repeatCoverRaw: 'bad',
      reliability: 'questionable',
    });
    expect(errors.zoneId).toBeDefined();
    expect(errors.xCoordMm).toBeDefined();
    expect(errors.yCoordMm).toBeUndefined();
    expect(errors.assumedBarDiameterMm).toBeDefined();
    expect(errors.primaryCoverMm).toBeDefined();
    expect(errors.repeatCoverMm).toBeDefined();
  });

  it('allows null or empty zoneId when requireZone is false (Quick Survey mode)', () => {
    const errors = validateCoverReadingRaw(
      {
        zoneId: null,
        xCoordRaw: '',
        yCoordRaw: '',
        assumedBarDiameterRaw: '16',
        primaryCoverRaw: '38',
        repeatCoverRaw: '40',
        reliability: 'reliable',
      },
      { requireZone: false }
    );
    expect(errors).toEqual({});

    const missingCover = validateCoverReadingRaw(
      {
        zoneId: null,
        xCoordRaw: '',
        yCoordRaw: '',
        assumedBarDiameterRaw: '',
        primaryCoverRaw: '',
        repeatCoverRaw: '',
        reliability: 'reliable',
      },
      { requireZone: false }
    );
    expect(missingCover.zoneId).toBeUndefined();
    expect(missingCover.primaryCoverMm).toBeDefined();
  });
});

describe('validateZoneInput', () => {
  const existing: SurveyZone[] = [
    {
      id: 'z1',
      surveyId: 's1',
      code: 'A',
      name: 'Cracking',
      description: '',
      surveyedFace: 'Top',
      coordinateOrigin: '',
      sortOrder: 1,
      createdAt: '',
      updatedAt: '',
    },
  ];

  it('rejects duplicate zone codes case-insensitively on creation', () => {
    const errors = validateZoneInput(
      {
        code: 'a',
        name: 'Another',
        description: '',
        surveyedFace: '',
        coordinateOrigin: '',
      },
      existing
    );
    expect(errors.code).toBeDefined();
  });

  it('allows keeping the same zone code when editing that zone', () => {
    const errors = validateZoneInput(
      {
        code: 'A',
        name: 'Cracking renamed',
        description: '',
        surveyedFace: '',
        coordinateOrigin: '',
      },
      existing,
      'z1'
    );
    expect(errors).toEqual({});
  });
});

describe('validateDefectRaw', () => {
  it('passes valid crack defect with dimensions and negative coordinate offset', () => {
    const errors = validateDefectRaw({
      zoneId: 'zone-a',
      defectType: 'crack',
      xCoordRaw: '-120',
      yCoordRaw: '450',
      description: 'Diagonal crack radiating from anchor bolt',
      crackWidthRaw: '0.4',
      crackLengthRaw: '650',
      overReinforcement: 'yes',
      followUpStatus: 'open',
    });
    expect(errors).toEqual({});
  });

  it('rejects missing zone, missing description, and negative crack dimensions', () => {
    const errors = validateDefectRaw({
      zoneId: '',
      defectType: 'crack',
      xCoordRaw: 'abc',
      yCoordRaw: '10',
      description: '   ',
      crackWidthRaw: '-0.2',
      crackLengthRaw: 'bad',
      overReinforcement: 'unknown',
      followUpStatus: 'further_investigation',
    });
    expect(errors.zoneId).toBeDefined();
    expect(errors.xCoordMm).toBeDefined();
    expect(errors.yCoordMm).toBeUndefined();
    expect(errors.description).toBeDefined();
    expect(errors.crackWidthMm).toBeDefined();
    expect(errors.crackLengthMm).toBeDefined();
  });
});

describe('validateInstrumentVerification & validateEngineeringReviewRaw', () => {
  it('validates date and time formats on instrument verification', () => {
    const validErrors = validateInstrumentVerification({
      manufacturer: 'Proceq',
      model: 'Profometer 630 AI',
      serialNumber: 'SN-1',
      calibrationReference: 'CAL-1',
      calibrationExpiryDate: '2027-01-01',
      calibrationNotes: '',
      verificationBlockRef: 'BLK-1',
      preSurveyCheck: {
        status: 'satisfactory',
        date: '2026-12-14',
        time: '08:30',
        result: '40 mm on 40 mm block',
        observations: '',
      },
      postSurveyCheck: {
        status: 'not_completed',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });
    expect(validErrors).toEqual({});

    const invalidErrors = validateInstrumentVerification({
      manufacturer: '',
      model: '',
      serialNumber: '',
      calibrationReference: '',
      calibrationExpiryDate: '2026-02-30',
      calibrationNotes: '',
      verificationBlockRef: '',
      preSurveyCheck: {
        status: 'satisfactory',
        date: '2026-02-29',
        time: '8am',
        result: '',
        observations: '',
      },
      postSurveyCheck: {
        status: 'unsatisfactory',
        date: '',
        time: '99',
        result: '',
        observations: '',
      },
    });
    expect(invalidErrors.calibrationExpiryDate).toBeDefined();
    expect(invalidErrors.preSurveyDate).toBeDefined();
    expect(invalidErrors.preSurveyTime).toBeDefined();
    expect(invalidErrors.postSurveyTime).toBeDefined();

    const leapDayErrors = validateInstrumentVerification({
      manufacturer: '',
      model: '',
      serialNumber: '',
      calibrationReference: '',
      calibrationExpiryDate: '2024-02-29',
      calibrationNotes: '',
      verificationBlockRef: '',
      preSurveyCheck: {
        status: 'satisfactory',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
      postSurveyCheck: {
        status: 'not_completed',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });
    expect(leapDayErrors.calibrationExpiryDate).toBeUndefined();
  });

  it('requires reviewer, date, and rationale when outcome is Further Investigation Required', () => {
    const invalid = validateEngineeringReviewRaw({
      reviewerName: ' ',
      reviewDate: '2026-02-30',
      outcome: 'further_investigation_required',
      comments: '',
      followUpActions: '',
    });
    expect(invalid.reviewerName).toBeDefined();
    expect(invalid.reviewDate).toBeDefined();
    expect(invalid.comments).toBeDefined();

    const valid = validateEngineeringReviewRaw({
      reviewerName: 'S. Structural Eng',
      reviewDate: '2026-12-14',
      outcome: 'reviewed',
      comments: 'Findings noted',
      followUpActions: '',
    });
    expect(valid).toEqual({});
  });
});
