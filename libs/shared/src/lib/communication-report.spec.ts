import { composeReason, OTHER_REASON, REPORT_REASONS, REPORT_TEXT_MAX } from './communication';

describe('report reasons (COM-006 FR .8 .14, BR .6)', () => {
  it('offers the three reasons, Otro motivo last', () => {
    expect(REPORT_REASONS).toEqual(['Lenguaje inapropiado', 'Acoso o amenazas', 'Otro motivo']);
    expect(OTHER_REASON).toBe('Otro motivo');
  });

  it('limits the free text to 500 characters', () => {
    expect(REPORT_TEXT_MAX).toBe(500);
  });

  it('sends the label alone without text', () => {
    expect(composeReason('Acoso o amenazas', '')).toBe('Acoso o amenazas');
    expect(composeReason('Acoso o amenazas', '   ')).toBe('Acoso o amenazas');
  });

  it('appends the trimmed text after ": "', () => {
    expect(composeReason('Otro motivo', '  Tono inadecuado ')).toBe('Otro motivo: Tono inadecuado');
  });

  it('always fits the API limit of 1000', () => {
    const longest = Math.max(...REPORT_REASONS.map((r) => r.length));
    expect(composeReason('Otro motivo', 'x'.repeat(REPORT_TEXT_MAX)).length).toBeLessThanOrEqual(1000);
    expect(longest + 2 + REPORT_TEXT_MAX).toBeLessThanOrEqual(1000);
  });
});
