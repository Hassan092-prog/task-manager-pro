import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useTheme } from '../hooks/useTheme';
import { themeService } from '../services/theme';
import { saveLocalTheme, isThemePending, loadLocalTheme } from '../utils/theme';

vi.mock('../services/theme', () => ({
  themeService: { get: vi.fn(), save: vi.fn() },
}));

describe('useTheme', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    themeService.get.mockResolvedValue(null);
    themeService.save.mockImplementation((s) => Promise.resolve(s));
  });

  it('takes the theme saved on the account', async () => {
    themeService.get.mockResolvedValue({ mode: 'dark', color: 'green' });
    const { result } = renderHook(() => useTheme());
    await waitFor(() => expect(result.current.settings).toEqual({ mode: 'dark', color: 'green' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(loadLocalTheme()).toEqual({ mode: 'dark', color: 'green' });
  });

  it('saves a change to the account shortly after it is made', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useTheme());
    act(() => result.current.updateTheme({ color: 'amber' }));
    act(() => result.current.updateTheme({ color: 'rose' }));
    expect(isThemePending()).toBe(true);
    expect(themeService.save).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(themeService.save).toHaveBeenCalledTimes(1);
    expect(themeService.save).toHaveBeenCalledWith({ mode: 'system', color: 'rose' });
    expect(isThemePending()).toBe(false);
  });

  it('keeps an unsaved change and sends it on the next visit', async () => {
    saveLocalTheme({ mode: 'light', color: 'slate' }, { pending: true });
    themeService.get.mockResolvedValue({ mode: 'dark', color: 'green' });
    const { result } = renderHook(() => useTheme());
    await waitFor(() => expect(themeService.save).toHaveBeenCalledWith({ mode: 'light', color: 'slate' }));
    expect(themeService.get).not.toHaveBeenCalled();
    expect(result.current.settings).toEqual({ mode: 'light', color: 'slate' });
  });

  it('stays pending when saving fails', async () => {
    vi.useFakeTimers();
    themeService.save.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useTheme());
    act(() => result.current.updateTheme({ mode: 'dark' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(isThemePending()).toBe(true);
  });

  it('toggles between light and dark', () => {
    saveLocalTheme({ mode: 'light', color: 'blue' });
    const { result } = renderHook(() => useTheme());
    act(() => result.current.toggleScheme());
    expect(result.current.settings.mode).toBe('dark');
    expect(result.current.scheme).toBe('dark');
  });
});
