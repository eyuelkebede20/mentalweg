export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const DEFAULT_ACCENT = '#214335';

export function hexToRgb(hex: string): RgbColor | null {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r, g, b };
  }
  return null;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex({ r, g, b }: RgbColor): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map(v => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mix(c1: RgbColor, c2: RgbColor, weight: number): RgbColor {
  const w = Math.max(0, Math.min(1, weight));
  return {
    r: clampByte(c1.r * (1 - w) + c2.r * w),
    g: clampByte(c1.g * (1 - w) + c2.g * w),
    b: clampByte(c1.b * (1 - w) + c2.b * w),
  };
}

const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const BLACK: RgbColor = { r: 0, g: 0, b: 0 };

function getLuminance({ r, g, b }: RgbColor): number {
  const [rs, gs, bs] = [r, g, b].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function ensureMaxLuminance(rgb: RgbColor, maxLum: number): RgbColor {
  let curr = rgb;
  for (let i = 0; i < 12 && getLuminance(curr) > maxLum; i++) {
    curr = mix(curr, BLACK, 0.14);
  }
  return curr;
}

function ensureMinLuminance(rgb: RgbColor, minLum: number): RgbColor {
  let curr = rgb;
  for (let i = 0; i < 14 && getLuminance(curr) < minLum; i++) {
    curr = mix(curr, WHITE, 0.14);
  }
  return curr;
}

function rgba({ r, g, b }: RgbColor, alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Generates and applies all public portal & landing page CSS tokens
 * from the selected practice accent color in both light and dark modes.
 */
export function applyPublicAccentPalette(rawHex: string | undefined | null, isDark: boolean) {
  if (typeof document === 'undefined') return;
  const parsed = hexToRgb(rawHex || DEFAULT_ACCENT) || hexToRgb(DEFAULT_ACCENT)!;
  const root = document.documentElement;

  const accentLight = ensureMaxLuminance(parsed, 0.24);
  const accentLightHex = toHex(accentLight);
  const accentDark = ensureMinLuminance(parsed, 0.26);
  const accentDarkHex = toHex(accentDark);

  const metaTheme = document.querySelector("meta[name='theme-color']") as HTMLMetaElement | null;
  if (metaTheme) {
    metaTheme.content = isDark ? toHex(mix({ r: 13, g: 16, b: 21 }, parsed, 0.18)) : accentLightHex;
  }

  if (isDark) {
    const sand50 = mix({ r: 12, g: 14, b: 18 }, parsed, 0.14);
    const sand100 = mix({ r: 17, g: 20, b: 26 }, parsed, 0.18);
    const sand200 = mix({ r: 24, g: 28, b: 36 }, parsed, 0.22);
    const sand300 = mix({ r: 34, g: 40, b: 50 }, parsed, 0.26);
    const cardBg = mix({ r: 18, g: 22, b: 28 }, parsed, 0.18);
    const cardBgElevated = mix({ r: 24, g: 29, b: 37 }, parsed, 0.22);
    const cardBgSubtle = mix({ r: 14, g: 18, b: 23 }, parsed, 0.16);
    const muted = mix({ r: 152, g: 160, b: 170 }, accentDark, 0.16);
    const subtle = mix({ r: 160, g: 168, b: 178 }, accentDark, 0.16);

    const vars: Record<string, string> = {
      '--primary': accentDarkHex,
      '--acc': accentDarkHex,
      '--acc-hover': toHex(mix(accentDark, WHITE, 0.14)),
      '--accbg': rgba(parsed, 0.24),
      '--acct': toHex(mix(accentDark, WHITE, 0.78)),
      '--acc-glow': rgba(accentDark, 0.35),
      '--acc-rgb': `${accentDark.r}, ${accentDark.g}, ${accentDark.b}`,

      '--btn-forest-top': toHex(mix(accentLight, WHITE, 0.10)),
      '--btn-forest-bottom': toHex(mix(accentLight, BLACK, 0.18)),
      '--btn-forest-hover-top': toHex(mix(accentLight, WHITE, 0.18)),
      '--btn-forest-hover-bottom': toHex(mix(accentLight, BLACK, 0.10)),
      '--btn-shadow-primary': '0 1px 2px rgba(0, 0, 0, 0.25), 0 8px 24px -4px rgba(0, 0, 0, 0.55)',
      '--btn-shadow-primary-hover': `0 4px 8px rgba(0, 0, 0, 0.35), 0 16px 32px -4px ${rgba(accentDark, 0.42)}`,

      '--emerald-600': accentDarkHex,
      '--emerald-500': toHex(mix(accentDark, WHITE, 0.12)),
      '--emerald-400': toHex(mix(accentDark, WHITE, 0.26)),
      '--emerald-300': toHex(mix(accentDark, WHITE, 0.48)),
      '--emerald-100': toHex(mix(accentLight, BLACK, 0.58)),
      '--emerald-50': toHex(mix(accentLight, BLACK, 0.72)),

      '--sand-50': toHex(sand50),
      '--sand-100': toHex(sand100),
      '--sand-200': toHex(sand200),
      '--sand-300': toHex(sand300),
      '--forest-950': '#ffffff',
      '--forest-900': '#f3f5f7',
      '--forest-800': toHex(mix(accentDark, WHITE, 0.72)),
      '--forest-700': toHex(mix(accentDark, WHITE, 0.56)),
      '--muted-text': toHex(muted),
      '--subtle-text': toHex(subtle),
      '--card-bg': toHex(cardBg),
      '--card-bg-elevated': toHex(cardBgElevated),
      '--card-bg-subtle': toHex(cardBgSubtle),
      '--nav-bg': rgba(sand50, 0.92),
      '--input-bg': toHex(cardBgSubtle),
      '--card': toHex(cardBg),
      '--ink': '#f3f5f7',
      '--mut': toHex(muted),
      '--off': toHex(cardBgSubtle),

      '--brand-tile-bg': toHex(mix(accentLight, BLACK, 0.34)),
      '--brand-tile-subtle': toHex(mix(accentLight, BLACK, 0.64)),
      '--brand-tile-hover': toHex(mix(accentLight, BLACK, 0.52)),
      '--brand-tile-selected': toHex(mix(accentLight, BLACK, 0.44)),
      '--brand-tile-accent-text': toHex(mix(accentDark, WHITE, 0.56)),
    };

    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    return;
  }

  // Light mode
  const vars: Record<string, string> = {
    '--primary': accentLightHex,
    '--acc': accentLightHex,
    '--acc-hover': toHex(mix(accentLight, BLACK, 0.16)),
    '--accbg': rgba(accentLight, 0.12),
    '--acct': toHex(mix(accentLight, BLACK, 0.48)),
    '--acc-glow': rgba(accentLight, 0.22),
    '--acc-rgb': `${accentLight.r}, ${accentLight.g}, ${accentLight.b}`,

    '--btn-forest-top': accentLightHex,
    '--btn-forest-bottom': toHex(mix(accentLight, BLACK, 0.28)),
    '--btn-forest-hover-top': toHex(mix(accentLight, WHITE, 0.10)),
    '--btn-forest-hover-bottom': toHex(mix(accentLight, BLACK, 0.18)),
    '--btn-shadow-primary': `0 1px 2px ${rgba(accentLight, 0.10)}, 0 8px 22px -4px ${rgba(accentLight, 0.26)}`,
    '--btn-shadow-primary-hover': `0 3px 6px ${rgba(accentLight, 0.14)}, 0 14px 28px -4px ${rgba(accentLight, 0.34)}`,

    '--emerald-600': accentLightHex,
    '--emerald-500': toHex(mix(accentLight, WHITE, 0.16)),
    '--emerald-400': toHex(mix(accentLight, WHITE, 0.32)),
    '--emerald-300': toHex(mix(accentLight, WHITE, 0.62)),
    '--emerald-100': toHex(mix(accentLight, WHITE, 0.88)),
    '--emerald-50': toHex(mix(accentLight, WHITE, 0.94)),

    '--sand-50': '#fbfaf8',
    '--sand-100': '#f5f3ef',
    '--sand-200': '#e8e5de',
    '--sand-300': '#d6d1c4',
    '--forest-950': '#11161c',
    '--forest-900': '#171f26',
    '--forest-800': toHex(mix(accentLight, BLACK, 0.22)),
    '--forest-700': toHex(mix(accentLight, BLACK, 0.10)),
    '--muted-text': '#5a6670',
    '--subtle-text': '#505e68',
    '--card-bg': '#ffffff',
    '--card-bg-elevated': '#ffffff',
    '--card-bg-subtle': toHex(mix(accentLight, WHITE, 0.96)),
    '--nav-bg': 'rgba(251, 250, 248, 0.88)',
    '--input-bg': '#ffffff',
    '--card': '#ffffff',
    '--ink': '#171f26',
    '--mut': '#5a6670',
    '--off': toHex(mix(accentLight, WHITE, 0.96)),

    '--brand-tile-bg': toHex(mix(accentLight, BLACK, 0.18)),
    '--brand-tile-subtle': toHex(mix(accentLight, WHITE, 0.94)),
    '--brand-tile-hover': toHex(mix(accentLight, WHITE, 0.89)),
    '--brand-tile-selected': toHex(mix(accentLight, WHITE, 0.86)),
    '--brand-tile-accent-text': toHex(mix(accentLight, WHITE, 0.72)),
  };

  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
}
