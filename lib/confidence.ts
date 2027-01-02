import { LOW_CONFIDENCE_THRESHOLD } from '@/lib/constants';

export type ConfidenceBand = 'high' | 'uncertain';

/**
 * High vs uncertain from the assignment confidence already stored on the note.
 * The cutoff is the same 60% line the map uses for a dashed ring.
 */
export function confidenceBand(confidence: number): ConfidenceBand {
  return confidence < LOW_CONFIDENCE_THRESHOLD ? 'uncertain' : 'high';
}

export function confidenceBandLabel(band: ConfidenceBand): string {
  return band === 'uncertain' ? 'Uncertain' : 'High';
}
