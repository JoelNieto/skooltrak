import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { COURSE_COLOR_KEYS } from '@/shared';

/**
 * Design tokens in theme.css (DSG-001-S01): contrast floors in both themes (BR-DSG-001.1), a palette
 * of our own (FR-DSG-001.1) and calmer dark statuses (FR-DSG-001.2). The CSS is read as text; colours
 * are converted OKLCH -> sRGB with the exact OKLab matrices, so no colour library is needed.
 */
type Rgb = [number, number, number]; // linear sRGB, 0..1
interface Lch {
  l: number; // 0..1
  c: number;
  h: number;
}

const css = readFileSync(resolve(__dirname, 'theme.css'), 'utf8');

const clamp = (v: number[]): Rgb => v.map((x) => Math.min(1, Math.max(0, x))) as Rgb;

function oklabToLinear(l: number, a: number, b: number): Rgb {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return clamp([
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ]);
}
function linearToOklab([r, g, b]: Rgb): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const fromLch = ({ l, c, h }: Lch): Rgb =>
  oklabToLinear(l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180));
const fromHex = (hex: string): Rgb =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
/** color-mix(in oklab, a p%, b) */
function mix(a: Rgb, b: Rgb, p: number): Rgb {
  const x = linearToOklab(a);
  const y = linearToOklab(b);
  const [l, aa, bb] = x.map((v, i) => v * p + y[i] * (1 - p));
  return oklabToLinear(l, aa, bb);
}
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The raw value of `--name: value;` (first definition in the file). */
const raw = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim() ?? '';
function lch(name: string): Lch {
  const m = raw(name).match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!m) throw new Error(`--${name} is not an oklch(L% C H) value: "${raw(name)}"`);
  return { l: +m[1] / 100, c: +m[2], h: +m[3] };
}
const rgbOf = (name: string): Rgb => (raw(name).startsWith('#') ? fromHex(raw(name)) : fromLch(lch(name)));

/** The semantic value, for the primitives a token points at via var(--ui-p-*). */
const themeBlock = (name: 'light' | 'dark') => {
  const start = css.indexOf(`name: '${name}'`);
  return css.slice(start, css.indexOf('}', start));
};
const themeToken = (theme: 'light' | 'dark', name: string): string =>
  themeBlock(theme)
    .match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]
    .trim() ?? '';
const themeRgb = (theme: 'light' | 'dark', name: string): Rgb => {
  const v = themeToken(theme, name);
  if (v.startsWith('#')) return fromHex(v);
  const m = v.match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!m) throw new Error(`--${name} (${theme}): "${v}"`);
  return fromLch({ l: +m[1] / 100, c: +m[2], h: +m[3] });
};
const themeLch = (theme: 'light' | 'dark', name: string): Lch => {
  const m = themeToken(theme, name).match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!m) throw new Error(`--${name} (${theme}) is not oklch`);
  return { l: +m[1] / 100, c: +m[2], h: +m[3] };
};

const SURFACES = {
  light: ['paper', 'white', 'paper-sunken'].map((n) => rgbOf(`ui-p-${n}`)),
  dark: ['night', 'night-raised', 'night-sunken'].map((n) => rgbOf(`ui-p-${n}`)),
};
const TINT = { light: 0.08, dark: 0.14 }; // --ui-action-subtle-amount
const THEMES = ['light', 'dark'] as const;
const STATUSES = ['info', 'success', 'warning', 'error'] as const;
const WHITE = fromHex('#ffffff');
const NIGHT = rgbOf('ui-p-night');

/** Tailwind default values these tokens used before DSG-001-S01. */
const OLD_TAILWIND = {
  'ui-p-track-blue': '#1d4ed8',
  'ui-p-track-blue-dark': '#93c5fd',
  'ui-p-runner-orange': '#f97316',
  'ui-p-runner-text': '#c2410c',
  'ui-p-runner-text-dark': '#fdba74',
};
const OLD_COURSE: Record<string, string> = {
  indigo: '#4338ca',
  teal: '#0f766e',
  rose: '#be185d',
  violet: '#6d28d9',
  amber: '#b45309',
  slate: '#334155',
  fuchsia: '#a21caf',
  green: '#15803d',
};
const OLD_STATUS = {
  light: { info: '#1d4ed8', success: '#15803d', warning: '#a16207', error: '#b91c1c' },
  dark: { info: '#93c5fd', success: '#4ade80', warning: '#facc15', error: '#f87171' },
};

describe('theme tokens: contrast floors (BR-DSG-001.1)', () => {
  describe.each(THEMES)('%s theme', (theme) => {
    const surfaces = SURFACES[theme];
    const content = theme === 'light' ? WHITE : NIGHT;

    it.each(STATUSES)('@BR-DSG-001.1 %s: text on every surface and on its own tint is at least 4.5:1', (status) => {
      const c = themeRgb(theme, `color-${status}`);
      for (const surface of surfaces) expect(contrast(c, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c, mix(c, surfaces[1], TINT[theme]))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(STATUSES)('@BR-DSG-001.1 %s: content on the fill is at least 4.5:1', (status) => {
      expect(themeToken(theme, `color-${status}-content`).toLowerCase()).toBe(
        theme === 'light' ? '#ffffff' : '#0b1530',
      );
      expect(contrast(themeRgb(theme, `color-${status}`), content)).toBeGreaterThanOrEqual(4.5);
    });

    it('@BR-DSG-001.1 action: text on surfaces, the tint and the content are at least 4.5:1; as an icon at least 3:1', () => {
      const action = rgbOf(theme === 'light' ? 'ui-p-track-blue' : 'ui-p-track-blue-dark');
      for (const surface of surfaces) expect(contrast(action, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(action, mix(action, surfaces[1], TINT[theme]))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(action, content)).toBeGreaterThanOrEqual(4.5);
    });

    it('@BR-DSG-001.1 new-text: Runner Orange text on every surface is at least 4.5:1', () => {
      const text = rgbOf(theme === 'light' ? 'ui-p-runner-text' : 'ui-p-runner-text-dark');
      for (const surface of surfaces) expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
    });

    it('@BR-DSG-001.1 status dots (uiStatus) are at least 3:1 on surface-1', () => {
      const dots: Record<string, Rgb> = {
        neutral: rgbOf(theme === 'light' ? 'ui-p-ink-muted' : 'ui-p-mist-muted'),
        action: rgbOf(theme === 'light' ? 'ui-p-track-blue' : 'ui-p-track-blue-dark'),
        info: themeRgb(theme, 'color-info'),
        success: themeRgb(theme, 'color-success'),
        warning: themeRgb(theme, 'color-warning'),
        danger: themeRgb(theme, 'color-error'),
      };
      for (const [tone, dot] of Object.entries(dots)) {
        expect({ tone, ratio: contrast(dot, surfaces[1]) >= 3 }).toEqual({ tone, ratio: true });
      }
    });

    it('@BR-DSG-001.1 control borders are at least 3:1 on surface-1', () => {
      expect(
        contrast(rgbOf(theme === 'light' ? 'ui-p-control' : 'ui-p-night-control'), surfaces[1]),
      ).toBeGreaterThanOrEqual(3);
    });
  });

  it('@BR-DSG-001.1 the Runner Orange fill has night ink at least 4.5:1', () => {
    expect(contrast(rgbOf('ui-p-runner-orange'), NIGHT)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(COURSE_COLOR_KEYS.map((k) => k.toLowerCase()))(
    '@BR-DSG-001.1 course %s: white text and icon are at least 4.5:1',
    (key) => {
      expect(raw(`color-course-${key}-content`).toLowerCase()).toBe('#ffffff');
      expect(contrast(rgbOf(`color-course-${key}`), WHITE)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(COURSE_COLOR_KEYS.map((k) => k.toLowerCase()))(
    '@BR-DSG-001.1 course %s deep shade: white text is at least 7:1, and it is darker than the base shade',
    (key) => {
      expect(contrast(rgbOf(`color-course-${key}-deep`), WHITE)).toBeGreaterThanOrEqual(7);
      expect(lch(`color-course-${key}-deep`).l).toBeLessThan(lch(`color-course-${key}`).l);
      expect(lch(`color-course-${key}-deep`).h).toBeCloseTo(lch(`color-course-${key}`).h, 0);
    },
  );
});

describe('theme tokens: a palette of our own (FR-DSG-001.1)', () => {
  it.each(Object.entries(OLD_TAILWIND))('@FR-DSG-001.1 %s moved off the Tailwind value', (name, old) => {
    expect(raw(name)).not.toBe(old);
    expect(raw(name)).toMatch(/^oklch\(/);
  });

  it.each(THEMES.flatMap((t) => STATUSES.map((s) => [t, s] as const)))(
    '@FR-DSG-001.1 %s %s moved off the Tailwind value',
    (theme, status) => {
      expect(themeToken(theme, `color-${status}`)).not.toBe(OLD_STATUS[theme][status]);
      expect(themeToken(theme, `color-${status}`)).toMatch(/^oklch\(/);
    },
  );

  it.each(Object.entries(OLD_COURSE))('@FR-DSG-001.1 course %s moved off the Tailwind value', (key, old) => {
    expect(raw(`color-course-${key}`)).not.toBe(old);
    expect(raw(`color-course-${key}`)).toMatch(/^oklch\(/);
  });

  it('@FR-DSG-001.1 the eight course colours share one lightness, and the seven hued ones one chroma (within 0.03)', () => {
    const all = COURSE_COLOR_KEYS.map((k) => lch(`color-course-${k.toLowerCase()}`));
    const hued = COURSE_COLOR_KEYS.filter((k) => k !== 'SLATE').map((k) => lch(`color-course-${k.toLowerCase()}`));
    const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
    expect(spread(all.map((c) => c.l))).toBeLessThanOrEqual(0.03);
    expect(spread(hued.map((c) => c.c))).toBeLessThanOrEqual(0.03);
    expect(lch('color-course-slate').c).toBeLessThan(0.05);
  });

  it('@FR-DSG-001.1 warning stays yellow, apart from Runner Orange', () => {
    const warning = themeLch('light', 'color-warning');
    const orange = lch('ui-p-runner-orange');
    expect(warning.h).toBeGreaterThan(70);
    expect(Math.abs(warning.h - orange.h)).toBeGreaterThanOrEqual(20);
  });
});

describe('theme tokens: calmer dark statuses (FR-DSG-001.2)', () => {
  it.each(STATUSES)('@FR-DSG-001.2 %s: the dark theme has lower chroma than the light theme', (status) => {
    expect(themeLch('dark', `color-${status}`).c).toBeLessThan(themeLch('light', `color-${status}`).c);
  });
});

describe('theme tokens: tabular figures utility (FR-DSG-001.3)', () => {
  it('@FR-DSG-001.3 defines type-num as tabular-nums', () => {
    expect(css).toMatch(/@utility type-num\s*{\s*font-variant-numeric:\s*tabular-nums;\s*}/);
  });
});
