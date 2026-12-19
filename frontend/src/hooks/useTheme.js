import { useCallback, useEffect, useRef, useState } from 'react';
import { themeService } from '../services/theme';
import {
  applyTheme,
  clearThemePending,
  isThemePending,
  loadLocalTheme,
  normalizeTheme,
  resolveScheme,
  sameTheme,
  saveLocalTheme,
  systemPrefersDark,
} from '../utils/theme';

const SAVE_DELAY_MS = 500;

// The signed-in user's appearance: shown at once, kept in this browser, and saved
// to the account shortly after each change so other devices pick it up.
export function useTheme() {
  const [settings, setSettings] = useState(loadLocalTheme);
  const [prefersDark, setPrefersDark] = useState(systemPrefersDark);
  const settingsRef = useRef(settings);
  const saveTimer = useRef(null);

  const scheme = resolveScheme(settings.mode, prefersDark);

  useEffect(() => {
    applyTheme(settings, scheme);
  }, [settings, scheme]);

  // Follow the device when the mode is "Match device"
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!query?.addEventListener) return undefined;
    const onChange = (event) => setPrefersDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // Save to the account. Pending is only cleared if nothing newer was chosen meanwhile.
  const push = useCallback((next) => {
    themeService.save(next)
      .then(() => {
        if (sameTheme(settingsRef.current, next)) clearThemePending();
      })
      .catch(() => {
        // Offline or failed: it stays pending and is sent on the next visit
      });
  }, []);

  // On load: send a change that never reached the server, or take the account's theme
  useEffect(() => {
    let cancelled = false;
    if (isThemePending()) {
      push(settingsRef.current);
    } else {
      themeService.get()
        .then((remote) => {
          if (cancelled || !remote || isThemePending()) return;
          const next = normalizeTheme(remote);
          saveLocalTheme(next);
          if (!sameTheme(next, settingsRef.current)) {
            settingsRef.current = next;
            setSettings(next);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      clearTimeout(saveTimer.current);
    };
  }, [push]);

  // Apply a change now; save it once the choices settle (colour pickers fire constantly)
  const updateTheme = useCallback((patch) => {
    const next = normalizeTheme({ ...settingsRef.current, ...patch });
    if (sameTheme(next, settingsRef.current)) return;
    settingsRef.current = next;
    setSettings(next);
    saveLocalTheme(next, { pending: true });
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => push(next), SAVE_DELAY_MS);
  }, [push]);

  // The topbar's sun/moon button
  const toggleScheme = useCallback(() => {
    updateTheme({ mode: scheme === 'dark' ? 'light' : 'dark' });
  }, [scheme, updateTheme]);

  return { settings, scheme, updateTheme, toggleScheme };
}
