import { describe, expect, it } from 'vitest';
import {
  assessCoverReading,
  calculateRepeatDifference,
  calculateScreeningThreshold,
  summariseReadings,
} from '../assessment';
import { CoverReading } from '../../types/survey';

function makeReading(
  overrides: Partial<CoverReading> = {}
): Pick<CoverReading, 'primaryCoverMm' | 'repeatCoverMm' | 'reliability'> {
  return {
    primaryCoverMm: 45,
    repeatCoverMm: null,
    reliability: 'reliable',
    ...overrides,
  };
}

describe('calculateScreeningThreshold', () => {
  it('subtracts permitted negative deviation from nominal cover when both are valid', () => {
    expect(calculateScreeningThreshold(50, 10)).toBe(40);
    expect(calculateScreeningThreshold(45.5, 5.2)).toBe(40.3);
    expect(calculateScreeningThreshold(35, 0)).toBe(35);
  });

  it('returns null when either value is missing or negative', () => {
    expect(calculateScreeningThreshold(null, 10)).toBeNull();
    expect(calculateScreeningThreshold(50, null)).toBeNull();
    expect(calculateScreeningThreshold(null, null)).toBeNull();
    expect(calculateScreeningThreshold(-5, 10)).toBeNull();
    expect(calculateScreeningThreshold(50, -2)).toBeNull();
    expect(calculateScreeningThreshold(Number.NaN, 10)).toBeNull();
  });
});

describe('calculateRepeatDifference', () => {
  it('returns absolute difference without averaging', () => {
    expect(calculateRepeatDifference(42, 45)).toBe(3);
    expect(calculateRepeatDifference(45, 42)).toBe(3);
    expect(calculateRepeatDifference(40.2, 40.7)).toBe(0.5);
    expect(calculateRepeatDifference(38, 38)).toBe(0);
  });

  it('returns null when repeat reading is omitted or invalid', () => {
    expect(calculateRepeatDifference(42, null)).toBeNull();
    expect(calculateRepeatDifference(42, undefined)).toBeNull();
    expect(calculateRepeatDifference(-1, 40)).toBeNull();
    expect(calculateRepeatDifference(40, -1)).toBeNull();
  });
});

describe('assessCoverReading', () => {
  it('flags reliable readings below, equal to, and above threshold', () => {
    const below = assessCoverReading(makeReading({ primaryCoverMm: 39.9 }), 40);
    expect(below.status).toBe('below_threshold');
    expect(below.isAssessed).toBe(true);
    expect(below.isRawBelowThreshold).toBe(true);

    const equal = assessCoverReading(makeReading({ primaryCoverMm: 40 }), 40);
    expect(equal.status).toBe('at_or_above_threshold');
    expect(equal.isAssessed).toBe(true);
    expect(equal.isRawBelowThreshold).toBe(false);

    const above = assessCoverReading(makeReading({ primaryCoverMm: 52 }), 40);
    expect(above.status).toBe('at_or_above_threshold');
    expect(above.isAssessed).toBe(true);
  });

  it('returns not_assessed when threshold is absent', () => {
    const res = assessCoverReading(makeReading({ primaryCoverMm: 25 }), null);
    expect(res.status).toBe('not_assessed');
    expect(res.isAssessed).toBe(false);
    expect(res.isRawBelowThreshold).toBe(false);
  });

  it('excludes questionable and unreliable readings from assessed status while retaining raw warning', () => {
    const questionable = assessCoverReading(
      makeReading({ primaryCoverMm: 30, reliability: 'questionable' }),
      40
    );
    expect(questionable.status).toBe('not_assessed');
    expect(questionable.isAssessed).toBe(false);
    expect(questionable.isRawBelowThreshold).toBe(true);

    const unreliable = assessCoverReading(
      makeReading({ primaryCoverMm: 55, reliability: 'unreliable' }),
      40
    );
    expect(unreliable.status).toBe('not_assessed');
    expect(unreliable.isAssessed).toBe(false);
    expect(unreliable.isRawBelowThreshold).toBe(false);
  });

  it('computes repeat difference alongside assessment without modifying primary cover', () => {
    const res = assessCoverReading(
      makeReading({ primaryCoverMm: 38, repeatCoverMm: 44 }),
      40
    );
    expect(res.status).toBe('below_threshold');
    expect(res.repeatDifferenceMm).toBe(6);
  });
});

describe('summariseReadings', () => {
  it('excludes questionable and unreliable readings from assessed min/max/mean and threshold counts', () => {
    const readings = [
      makeReading({ primaryCoverMm: 36, reliability: 'reliable' }),
      makeReading({ primaryCoverMm: 40, reliability: 'reliable' }),
      makeReading({ primaryCoverMm: 44, reliability: 'reliable' }),
      makeReading({ primaryCoverMm: 10, reliability: 'questionable' }),
      makeReading({ primaryCoverMm: 95, reliability: 'unreliable' }),
    ];

    const summary = summariseReadings(readings, 40);
    expect(summary.totalCount).toBe(5);
    expect(summary.reliableCount).toBe(3);
    expect(summary.questionableCount).toBe(1);
    expect(summary.unreliableCount).toBe(1);
    expect(summary.assessedCount).toBe(3);
    expect(summary.belowThresholdCount).toBe(1);
    expect(summary.atOrAboveThresholdCount).toBe(2);
    expect(summary.notAssessedCount).toBe(2);
    expect(summary.minAssessedCoverMm).toBe(36);
    expect(summary.maxAssessedCoverMm).toBe(44);
    expect(summary.meanAssessedCoverMm).toBe(40);
  });

  it('marks all readings as not assessed when threshold is null while retaining reliable range', () => {
    const readings = [
      makeReading({ primaryCoverMm: 35, reliability: 'reliable' }),
      makeReading({ primaryCoverMm: 45, reliability: 'reliable' }),
      makeReading({ primaryCoverMm: 20, reliability: 'unreliable' }),
    ];

    const summary = summariseReadings(readings, null);
    expect(summary.totalCount).toBe(3);
    expect(summary.assessedCount).toBe(0);
    expect(summary.belowThresholdCount).toBe(0);
    expect(summary.atOrAboveThresholdCount).toBe(0);
    expect(summary.notAssessedCount).toBe(3);
    expect(summary.minAssessedCoverMm).toBeNull();
    expect(summary.maxAssessedCoverMm).toBeNull();
    expect(summary.meanAssessedCoverMm).toBeNull();
    expect(summary.reliableMinCoverMm).toBe(35);
    expect(summary.reliableMaxCoverMm).toBe(45);
    expect(summary.reliableMeanCoverMm).toBe(40);
  });
});
