import { describe, expect, it } from 'vitest';
import { confidenceBand, confidenceBandLabel } from '@/lib/confidence';
import { LOW_CONFIDENCE_THRESHOLD } from '@/lib/constants';

describe('confidenceBand', () => {
  it('marks scores under the map threshold as uncertain', () => {
    expect(confidenceBand(0)).toBe('uncertain');
    expect(confidenceBand(0.46)).toBe('uncertain');
    expect(confidenceBand(LOW_CONFIDENCE_THRESHOLD - 0.01)).toBe('uncertain');
  });

  it('marks the threshold and scores above it as high', () => {
    expect(confidenceBand(LOW_CONFIDENCE_THRESHOLD)).toBe('high');
    expect(confidenceBand(0.86)).toBe('high');
    expect(confidenceBand(1)).toBe('high');
  });

  it('labels the two bands in plain words', () => {
    expect(confidenceBandLabel('uncertain')).toBe('Uncertain');
    expect(confidenceBandLabel('high')).toBe('High');
  });
});
