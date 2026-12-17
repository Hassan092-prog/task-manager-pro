import { describe, it, expect, beforeEach } from 'vitest';
import {
  THEME_COLORS,
  THEME_VARIABLES,
  buildPalette,
  contrast,
  normalizeTheme,
  loadLocalTheme,
  saveLocalTheme,
  isThemePending,
  applyTheme,
  adoptAccountTheme,
  resolveScheme,
} from '../utils/theme';

const everyColour = [...THEME_COLORS.map((c) => c.id), '#ffff00', '#000000', '#7f7f7f', '#00ffcc', '#ffffff'];

describe('theme palettes', () => {
  it('keeps the stylesheet colours for the default blue', () => {
    expect(buildPalette('blue', 'light')['accent-solid']).toBe('#3048e0');
    expect(buildPalette('blue', 'dark')['bg-app']).toBe('#111727');
  });

  it('builds every variable as a hex colour', () => {
    for (const color of everyColour) {
      for (const scheme of ['light', 'dark']) {
        const palette = buildPalette(color, scheme);
        expect(Object.keys(palette).sort()).toEqual([...THEME_VARIABLES].sort());
        Object.values(palette).forEach((value) => expect(value).toMatch(/^#[0-9a-f]{6}$/));
      }
    }
  });

  it('keeps text and buttons readable for any colour, even extreme custom ones', () => {
    for (const color of everyColour) {
      for (const scheme of ['light', 'dark']) {
        const p = buildPalette(color, scheme);
        expect(contrast(p['text-primary'], p['bg-app'])).toBeGreaterThanOrEqual(7);
        expect(contrast(p['text-secondary'], p['bg-surface'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p['accent-text'], p['accent-solid'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p['accent-ink'], p['bg-app'])).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('theme settings', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });

  it('accepts named and custom colours and rejects anything else', () => {
    expect(normalizeTheme({ mode: 'dark', color: 'teal' })).toEqual({ mode: 'dark', color: 'teal' });
    expect(normalizeTheme({ mode: 'light', color: '#AABBCC' })).toEqual({ mode: 'light', color: '#aabbcc' });
    expect(normalizeTheme({ mode: 'sepia', color: 'red; x: url(y)' })).toEqual({ mode: 'system', color: 'blue' });
    expect(normalizeTheme(null)).toEqual({ mode: 'system', color: 'blue' });
  });

  it('carries over the old light/dark setting', () => {
    localStorage.setItem('theme', 'light');
    expect(loadLocalTheme()).toEqual({ mode: 'light', color: 'blue' });
  });

  it('remembers a change as waiting to be saved to the account', () => {
    saveLocalTheme({ mode: 'dark', color: 'rose' }, { pending: true });
    expect(loadLocalTheme()).toEqual({ mode: 'dark', color: 'rose' });
    expect(isThemePending()).toBe(true);
    expect(localStorage.getItem('theme')).toBeNull();
  });

  it('follows the device in Match device mode', () => {
    expect(resolveScheme('system', true)).toBe('dark');
    expect(resolveScheme('system', false)).toBe('light');
    expect(resolveScheme('light', true)).toBe('light');
  });

  it('sets the colours on the page and clears them again for blue', () => {
    applyTheme({ mode: 'dark', color: 'green' }, 'dark');
    const root = document.documentElement;
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.getPropertyValue('--accent-solid')).toBe(buildPalette('green', 'dark')['accent-solid']);
    expect(JSON.parse(localStorage.getItem('theme-applied')).custom).toBe(true);

    applyTheme({ mode: 'light', color: 'blue' }, 'light');
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.style.getPropertyValue('--accent-solid')).toBe('');
  });

  it('takes the account theme after signing in', () => {
    saveLocalTheme({ mode: 'light', color: 'blue' }, { pending: true });
    adoptAccountTheme({ mode: 'dark', color: 'purple' });
    expect(loadLocalTheme()).toEqual({ mode: 'dark', color: 'purple' });
    expect(isThemePending()).toBe(false);
  });
});
