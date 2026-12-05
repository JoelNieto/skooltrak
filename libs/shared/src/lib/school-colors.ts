/**
 * Colour helpers for school branding: the web app's school-theme.service.ts and sidebar crest, and the
 * mobile app's school branding (MOB-001-S02).
 * Plain functions so they can be unit tested without a DOM.
 */

/** The dark theme's raised surface (libs/ui theme.css --ui-p-night-raised): what the sidebar and cards sit on. */
const DARK_SURFACE = '#131f42';

export function isValidHex(s: string | null | undefined): s is string {
  if (!s || typeof s !== 'string') return false;
  return /^#[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$/.test(s);
}

function toRgb(hex: string): [number, number, number] {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
}

/** Relative luminance (0–1). Higher = lighter. */
export function getLuminance(hex: string): number {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = toRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [getLuminance(a), getLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Brand inks (libs/ui theme.css): Night, Paper and the dark theme's raised surface. */
const NIGHT = '#0b1530';
const PAPER = '#f4f6fb';
const WHITE = '#ffffff';
const MIN = 4.5;

/** White or Night, whichever reads on `hex` (white wins when both do). */
export function contentColorFor(hex: string): string {
  if (contrastRatio(WHITE, hex) >= MIN) return WHITE;
  return contrastRatio(NIGHT, hex) >= contrastRatio(WHITE, hex) ? NIGHT : WHITE;
}

// OKLCH <-> sRGB with the exact OKLab matrices (no colour library).
type Triple = [number, number, number];

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
}

function hexToOklch(hex: string): { l: number; c: number; h: number } {
  const [r, g, b] = toRgb(hex).map(srgbToLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

/** Linear sRGB for an OKLCH colour, unclamped (to test the gamut). */
function oklchToLinear(L: number, C: number, H: number): Triple {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** The OKLCH colour as hex, with chroma reduced (same L and H) until it fits sRGB. */
function oklchToHex(L: number, C: number, H: number): string {
  const inGamut = (c: number) => oklchToLinear(L, c, H).every((v) => v >= -0.0005 && v <= 1.0005);
  let c = C;
  if (!inGamut(c)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(mid)) lo = mid;
      else hi = mid;
    }
    c = lo;
  }
  return toHex(oklchToLinear(L, c, H).map(linearToSrgb) as Triple);
}

export interface SchoolRamp {
  /** Light theme: buttons, links, focus. The school's own colour when it already reads. */
  action: string;
  actionContent: string;
  /** Dark theme: the same hue, readable on the dark raised surface. */
  actionDark: string;
  actionDarkContent: string;
  /** Large fills (crests, tiles): a dark step with white text. */
  deep: string;
  deepContent: string;
}

const readsOnLight = (hex: string) => contrastRatio(hex, WHITE) >= MIN && contrastRatio(hex, PAPER) >= MIN;
const readsOnDark = (hex: string) => contrastRatio(hex, DARK_SURFACE) >= MIN && contrastRatio(NIGHT, hex) >= MIN;

/**
 * The first passing step, walking away from the raw lightness in both directions (the closest
 * lightness wins). `fallback` is used when nothing passes (cannot happen for the light and dark
 * roles, kept for safety).
 */
function nearestStep(
  base: { l: number; c: number; h: number },
  passes: (hex: string) => boolean,
  fallback: string,
): string {
  const step = 0.005;
  for (let i = 0; i <= 200; i++) {
    for (const dir of i === 0 ? [0] : [-1, 1]) {
      const l = base.l + dir * i * step;
      if (l < 0 || l > 1) continue;
      const hex = oklchToHex(l, base.c, base.h);
      if (passes(hex)) return hex;
    }
  }
  return fallback;
}

/**
 * A school's colour as a ramp (DSG-001-S02): the same OKLCH hue, chroma held inside sRGB, one step per
 * role so the colour reads in both themes and never fills a large area raw. Stored colours stay as
 * the school saved them (BR-DSG-001.2); only these derived shades differ.
 */
export function schoolRamp(hex: string): SchoolRamp {
  const raw = hexToOklch(hex);
  const rawHex = toHex(toRgb(hex));
  const action = readsOnLight(rawHex) ? rawHex : nearestStep(raw, readsOnLight, '#1d4ed8');
  const actionDark = readsOnDark(rawHex) ? rawHex : nearestStep(raw, readsOnDark, '#93c5fd');
  // Large fills: around L 0.40, lower when white text on it needs it.
  let deep = oklchToHex(0.4, raw.c, raw.h);
  for (let l = 0.4; contrastRatio(WHITE, deep) < MIN && l > 0; l -= 0.005) deep = oklchToHex(l, raw.c, raw.h);
  return {
    action,
    actionContent: contentColorFor(action),
    actionDark,
    actionDarkContent: contentColorFor(actionDark),
    deep,
    deepContent: WHITE,
  };
}

const SMALL_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'of', 'the', 'and']);

/** Two-letter monogram for a school without a logo: "Escuela Nuevo Horizonte" → "NH" (skips the school-type word when there are more). */
export function schoolInitials(name: string | null | undefined): string {
  const words = (name ?? '')
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()));
  if (!words.length) return '?';
  const pick = words.length > 2 ? words.slice(1, 3) : words.slice(0, 2);
  return pick
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}
