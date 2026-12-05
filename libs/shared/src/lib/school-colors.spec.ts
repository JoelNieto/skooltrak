import { contentColorFor, contrastRatio, isValidHex, schoolInitials, schoolRamp } from './school-colors';

describe('school colours', () => {
  it('accepts 3 and 6 digit hex only', () => {
    expect(isValidHex('#abc')).toBe(true);
    expect(isValidHex('#8a1c2b')).toBe(true);
    expect(isValidHex('8a1c2b')).toBe(false);
    expect(isValidHex('#8a1c2')).toBe(false);
    expect(isValidHex(null)).toBe(false);
  });

  it('picks white or Night content by contrast', () => {
    expect(contentColorFor('#facc15')).toBe('#0b1530');
    expect(contentColorFor('#8a1c2b')).toBe('#ffffff');
  });

  it('builds a two-letter monogram, skipping the school-type word and small words', () => {
    expect(schoolInitials('Escuela Nuevo Horizonte')).toBe('NH');
    expect(schoolInitials('Colegio San Martín de Porres')).toBe('SM');
    expect(schoolInitials('Academia Santa Lucía')).toBe('SL');
    expect(schoolInitials('Las Cumbres')).toBe('C');
    expect(schoolInitials('Lumen')).toBe('L');
    expect(schoolInitials('')).toBe('?');
  });
});

/** Hue (degrees) of a hex colour in OKLCH, for the "keeps the hue" check. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
}
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hue(a) - hue(b)) % 360;
  return Math.min(d, 360 - d);
};

describe('schoolRamp (DSG-001-S02)', () => {
  const NIGHT = '#0b1530';
  const NIGHT_RAISED = '#131f42';
  const PAPER = '#f4f6fb';
  const samples = {
    'pale yellow': '#fde047',
    'mid blue': '#2563eb',
    navy: '#1e3a8a',
    grey: '#808080',
    'pure red': '#ff0000',
    'green that passes': '#0a7d4f',
    white: '#ffffff',
    black: '#000000',
  };
  const chromatic = new Set(['pale yellow', 'mid blue', 'navy', 'pure red', 'green that passes']);

  for (const [name, hex] of Object.entries(samples)) {
    describe(`${name} ${hex}`, () => {
      const ramp = schoolRamp(hex);

      it('gives an action colour that reads on white and Paper, with readable content', () => {
        expect(contrastRatio(ramp.action, '#ffffff')).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ramp.action, PAPER)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ramp.actionContent, ramp.action)).toBeGreaterThanOrEqual(4.5);
      });

      it('gives a dark action colour that reads on Night-raised, with Night text on it', () => {
        expect(contrastRatio(ramp.actionDark, NIGHT_RAISED)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(NIGHT, ramp.actionDark)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ramp.actionDarkContent, ramp.actionDark)).toBeGreaterThanOrEqual(4.5);
      });

      it('gives a deep fill with white text on it', () => {
        expect(ramp.deepContent).toBe('#ffffff');
        expect(contrastRatio(ramp.deepContent, ramp.deep)).toBeGreaterThanOrEqual(4.5);
      });

      if (chromatic.has(name)) {
        it('keeps the hue within 10 degrees', () => {
          for (const role of [ramp.action, ramp.actionDark, ramp.deep])
            expect(hueGap(role, hex)).toBeLessThanOrEqual(10);
        });
      }
    });
  }

  it('uses a colour that already reads exactly as it is', () => {
    expect(schoolRamp('#0a7d4f').action).toBe('#0a7d4f');
  });

  it('moves a pale colour to a darker action step and keeps it for the dark theme', () => {
    const ramp = schoolRamp('#fde047');
    expect(ramp.action).not.toBe('#fde047');
    expect(ramp.actionDark).toBe('#fde047');
  });

  it('accepts three digit hex', () => {
    expect(schoolRamp('#0a7d4f')).toEqual(schoolRamp('#0a7d4f'.toUpperCase()));
    expect(schoolRamp('#fff').deep).toBe(schoolRamp('#ffffff').deep);
  });
});
