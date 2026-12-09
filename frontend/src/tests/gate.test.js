import { describe, it, expect, afterEach, vi } from 'vitest';
import { checkGate } from '../services/gate';

describe('checkGate (unlock check before the app renders)', () => {
  const originalLocation = window.location;
  let assignMock;

  const mockLocation = () => {
    assignMock = vi.fn();
    delete window.location;
    window.location = { pathname: '/app/inbox', search: '?view=week', assign: assignMock };
  };

  afterEach(() => {
    delete window.location;
    window.location = originalLocation;
    vi.useRealTimers();
  });

  it('starts the app when the device is unlocked (204)', async () => {
    mockLocation();
    const fetchImpl = vi.fn().mockResolvedValue({ status: 204 });

    await expect(checkGate({ fetchImpl })).resolves.toBe('unlocked');
    expect(fetchImpl).toHaveBeenCalledWith('/gate/verify', expect.objectContaining({
      credentials: 'same-origin',
      cache: 'no-store',
    }));
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('goes to the unlock page when locked (401), keeping the current path', async () => {
    mockLocation();
    const fetchImpl = vi.fn().mockResolvedValue({ status: 401 });

    await expect(checkGate({ fetchImpl })).resolves.toBe('locked');
    expect(assignMock).toHaveBeenCalledWith('/gate/login?next=/app/inbox?view=week');
  });

  it('keeps working offline (network error)', async () => {
    mockLocation();
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(checkGate({ fetchImpl })).resolves.toBe('offline');
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('gives up after the timeout and starts the cached app', async () => {
    mockLocation();
    vi.useFakeTimers();
    const fetchImpl = vi.fn((url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));

    const result = checkGate({ fetchImpl, timeoutMs: 50 });
    await vi.advanceTimersByTimeAsync(60);
    await expect(result).resolves.toBe('offline');
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('starts the app on unexpected answers (the API stays locked server-side)', async () => {
    mockLocation();
    const fetchImpl = vi.fn().mockResolvedValue({ status: 502 });

    await expect(checkGate({ fetchImpl })).resolves.toBe('unknown');
    expect(assignMock).not.toHaveBeenCalled();
  });
});
