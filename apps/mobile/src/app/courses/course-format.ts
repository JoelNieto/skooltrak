import { HomeGradeBand } from '@/shared';
import type { MeterTone } from '#/ui/meter';

/** The average's bar takes the band's colour (BR-HOM-001.1): excellent, passing, below the pass mark. */
export function bandMeterTone(band: HomeGradeBand | null): MeterTone {
  if (band === 'EXCELLENT') return 'success';
  if (band === 'BELOW') return 'danger';
  return 'action';
}
