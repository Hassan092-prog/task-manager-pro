// Appearance: a mode (light, dark or follow the device) and one colour.
// Every colour in the app comes from CSS variables, so a colour choice is a set of
// variables built from one seed colour, for the light and the dark scheme.

// Keep in step with THEME_COLORS in backend/auth.py
export const THEME_COLORS = [
  { id: 'blue', name: 'Blue', hex: '#3048e0' },
  { id: 'teal', name: 'Teal', hex: '#0e8fa8' },
  { id: 'green', name: 'Green', hex: '#16a37f' },
  { id: 'amber', name: 'Amber', hex: '#d4a106' },
  { id: 'rose', name: 'Rose', hex: '#c2417a' },
  { id: 'purple', name: 'Purple', hex: '#8b5cf6' },
  { id: 'slate', name: 'Slate', hex: '#5b6b82' },
  { id: 'brown', name: 'Brown', hex: '#9a5b34' },
];

export const THEME_MODES = ['light', 'dark', 'system'];
export const DEFAULT_THEME = { mode: 'system', color: 'blue' };

const SETTINGS_KEY = 'theme-settings';  // {mode, color} as chosen
const PENDING_KEY = 'theme-pending';    // '1' while a change hasn't reached the server
const APPLIED_KEY = 'theme-applied';    // finished colours, read by index.html and the unlock page
const LEGACY_KEY = 'theme';             // older versions stored just 'light' or 'dark'
const HEX = /^#[0-9a-f]{6}$/i;

// The stylesheet's own palettes (index.css). Blue uses these as they are.
const DEFAULT_PALETTES = {
  light: {
    'bg-app': '#f3f5f8', 'bg-sidebar': '#e9edf3', 'bg-surface': '#ffffff',
    'bg-surface-hover': '#e4e9f0', 'bg-input': '#ffffff',
    'border-subtle': '#dfe4ec', 'border-medium': '#c6cedb', 'border-focus': '#3048e0',
    'text-primary': '#18202e', 'text-secondary': '#4e5869', 'text-muted': '#6f798a',
    'accent-solid': '#3048e0', 'accent-solid-hover': '#2639c4', 'accent-text': '#ffffff',
    'accent-subtle': '#e3e8fd', 'accent-ink': '#2639c4',
    'dayline-track': '#d5dce6', 'prio-medium': '#3048e0',
  },
  dark: {
    'bg-app': '#111727', 'bg-sidebar': '#0d1220', 'bg-surface': '#182036',
    'bg-surface-hover': '#1f2842', 'bg-input': '#141b2e',
    'border-subtle': '#252f4a', 'border-medium': '#34405f', 'border-focus': '#7d90ff',
    'text-primary': '#e8ecf5', 'text-secondary': '#a9b3c9', 'text-muted': '#8590aa',
    'accent-solid': '#7d90ff', 'accent-solid-hover': '#96a6ff', 'accent-text': '#0d1220',
    'accent-subtle': '#232d52', 'accent-ink': '#9eacff',
    'dayline-track': '#2a3552', 'prio-medium': '#7d90ff',
  },
};

/** The CSS variables (without --) that a custom colour overrides. */
export const THEME_VARIABLES = Object.keys(DEFAULT_PALETTES.light);

/* ---------- colour maths ---------- */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** '#rrggbb' -> {h: 0-360, s: 0-1, l: 0-1}. */
export function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/** The reverse of hexToHsl; s and l are clamped to 0-1. */
export function hslToHex(h, s, l) {
  s = clamp(s, 0, 1);
  l = clamp(l, 0, 1);
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

// WCAG relative luminance (0 black, 1 white)
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** WCAG contrast ratio, 1 to 21. Body text needs at least 4.5. */
export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Move a colour's lightness one way until it reaches the contrast it needs.
function untilContrast(h, s, l, against, ratio, step) {
  let hex = hslToHex(h, s, l);
  for (let i = 0; i < 100 && contrast(hex, against) < ratio; i += 1) {
    l = clamp(l + step, 0, 1);
    hex = hslToHex(h, s, l);
  }
  return { hex, l };
}

/* ---------- palettes ---------- */

/** A named colour or custom hex -> '#rrggbb' (blue if it's neither). */
export function colorHex(color) {
  const preset = THEME_COLORS.find((c) => c.id === color);
  if (preset) return preset.hex;
  if (typeof color === 'string' && HEX.test(color)) return color.toLowerCase();
  return THEME_COLORS[0].hex;
}

export function isDefaultColor(color) {
  return colorHex(color) === THEME_COLORS[0].hex;
}

/**
 * All THEME_VARIABLES for one colour and scheme. Backgrounds and text get a faint tint
 * of the colour; the accent is lightened or darkened until text on it stays readable.
 */
export function buildPalette(color, scheme) {
  if (isDefaultColor(color)) return { ...DEFAULT_PALETTES[scheme] };
  const { h, s, l: seedL } = hexToHsl(colorHex(color));

  if (scheme === 'dark') {
    const t = clamp(s * 0.5, 0, 0.4);
    const bgApp = hslToHex(h, t, 0.11);
    const sidebar = hslToHex(h, t * 1.08, 0.09);
    // Light enough to read on the dark background, and to carry dark text
    const accent = untilContrast(h, s, Math.max(seedL, 0.62), bgApp, 6, 0.01);
    return {
      'bg-app': bgApp,
      'bg-sidebar': sidebar,
      'bg-surface': hslToHex(h, t * 0.97, 0.15),
      'bg-surface-hover': hslToHex(h, t * 0.92, 0.19),
      'bg-input': hslToHex(h, t, 0.13),
      'border-subtle': hslToHex(h, t * 0.85, 0.22),
      'border-medium': hslToHex(h, t * 0.75, 0.29),
      'border-focus': accent.hex,
      'text-primary': hslToHex(h, t, 0.93),
      'text-secondary': hslToHex(h, t * 0.55, 0.73),
      'text-muted': hslToHex(h, t * 0.45, 0.6),
      'accent-solid': accent.hex,
      'accent-solid-hover': hslToHex(h, s, accent.l + 0.06),
      'accent-text': sidebar,
      'accent-subtle': hslToHex(h, Math.min(s * 0.5, 0.4), 0.23),
      'accent-ink': hslToHex(h, s, Math.min(accent.l + 0.07, 0.9)),
      'dayline-track': hslToHex(h, t * 0.8, 0.24),
      'prio-medium': accent.hex,
    };
  }

  const t = clamp(s * 0.3, 0, 0.26);
  const bgApp = hslToHex(h, t, 0.96);
  const ink = hslToHex(h, Math.min(t * 1.3, 0.31), 0.14);
  const seed = hslToHex(h, s, seedL);
  let accent;
  let accentText;
  let hover;
  let accentInk;
  if (contrast(seed, '#ffffff') < 3 && contrast(seed, ink) >= 4.5) {
    // A light colour (amber, yellow): keep it bright and put dark text on it
    accent = { hex: seed, l: seedL };
    accentText = ink;
    hover = hslToHex(h, s, seedL - 0.05);
    accentInk = untilContrast(h, s, seedL, bgApp, 4.5, -0.01).hex;
  } else {
    // Dark enough to carry white text
    accent = untilContrast(h, s, Math.min(seedL, 0.5), '#ffffff', 4.5, -0.01);
    accentText = '#ffffff';
    hover = hslToHex(h, s, accent.l - 0.07);
    accentInk = hover;
  }
  return {
    'bg-app': bgApp,
    'bg-sidebar': hslToHex(h, t * 1.1, 0.93),
    'bg-surface': '#ffffff',
    'bg-surface-hover': hslToHex(h, t * 1.15, 0.92),
    'bg-input': '#ffffff',
    'border-subtle': hslToHex(h, t, 0.9),
    'border-medium': hslToHex(h, t * 0.85, 0.82),
    'border-focus': accent.hex,
    'text-primary': ink,
    'text-secondary': hslToHex(h, t * 0.6, 0.36),
    'text-muted': hslToHex(h, t * 0.45, 0.46),
    'accent-solid': accent.hex,
    'accent-solid-hover': hover,
    'accent-text': accentText,
    'accent-subtle': hslToHex(h, Math.min(s, 0.85), 0.94),
    'accent-ink': accentInk,
    'dayline-track': hslToHex(h, t * 0.9, 0.87),
    'prio-medium': accent.hex,
  };
}

/* ---------- settings ---------- */

/** Valid {mode, color} from anything, with defaults for missing or odd values. */
export function normalizeTheme(raw) {
  const mode = THEME_MODES.includes(raw?.mode) ? raw.mode : DEFAULT_THEME.mode;
  let color = DEFAULT_THEME.color;
  if (THEME_COLORS.some((c) => c.id === raw?.color)) color = raw.color;
  else if (typeof raw?.color === 'string' && HEX.test(raw.color)) color = raw.color.toLowerCase();
  return { mode, color };
}

export function sameTheme(a, b) {
  return a?.mode === b?.mode && a?.color === b?.color;
}

/** This browser's saved choice, including one made in older versions. */
export function loadLocalTheme() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (saved) return normalizeTheme(saved);
  } catch {
    // fall through to the older setting
  }
  const legacy = localStorage.getItem(LEGACY_KEY);
  if (legacy === 'light' || legacy === 'dark') return { ...DEFAULT_THEME, mode: legacy };
  return { ...DEFAULT_THEME };
}

/** Keep the choice in this browser; pending marks it as not yet saved to the account. */
export function saveLocalTheme(settings, { pending = false } = {}) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  localStorage.removeItem(LEGACY_KEY);
  if (pending) localStorage.setItem(PENDING_KEY, '1');
  else localStorage.removeItem(PENDING_KEY);
}

export const isThemePending = () => localStorage.getItem(PENDING_KEY) === '1';
export const clearThemePending = () => localStorage.removeItem(PENDING_KEY);

export function systemPrefersDark() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
}

/** 'light' or 'dark' for a mode ('system' follows the device). */
export function resolveScheme(mode, prefersDark = systemPrefersDark()) {
  if (mode === 'light' || mode === 'dark') return mode;
  return prefersDark ? 'dark' : 'light';
}

// Put a theme on the page, and remember the result so the first paint of the
// next visit (index.html, and the unlock page) can use it before the app loads.
export function applyTheme(settings, scheme = resolveScheme(settings.mode)) {
  const root = document.documentElement;
  root.setAttribute('data-theme', scheme);
  const custom = !isDefaultColor(settings.color);
  const palette = buildPalette(settings.color, scheme);
  THEME_VARIABLES.forEach((name) => {
    if (custom) root.style.setProperty(`--${name}`, palette[name]);
    else root.style.removeProperty(`--${name}`);
  });
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', palette['bg-app']);
  });
  try {
    localStorage.setItem(APPLIED_KEY, JSON.stringify({
      mode: settings.mode,
      custom,
      vars: { light: buildPalette(settings.color, 'light'), dark: buildPalette(settings.color, 'dark') },
    }));
  } catch {
    // storage full or blocked: the theme still applies for this visit
  }
}

// After signing in: the account's saved theme wins over this browser's.
export function adoptAccountTheme(theme) {
  clearThemePending();
  if (!theme) return;
  const settings = normalizeTheme(theme);
  saveLocalTheme(settings);
  applyTheme(settings);
}
