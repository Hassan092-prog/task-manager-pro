import { redirectToGate } from './api';

const GATE_TIMEOUT_MS = 4000;

/**
 * Ask the unlock gate whether this device is unlocked, before the app renders.
 *
 * - 204 -> 'unlocked': start the app.
 * - 401 -> 'locked': go to the unlock page (the app is not rendered).
 * - network error / timeout -> 'offline': start the cached app (offline mode).
 * - anything else -> 'unknown': start the app; /api stays locked server-side anyway.
 */
export async function checkGate({ fetchImpl = globalThis.fetch, timeoutMs = GATE_TIMEOUT_MS } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl('/gate/verify', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (res.status === 401) {
      redirectToGate();
      return 'locked';
    }
    return res.status === 204 ? 'unlocked' : 'unknown';
  } catch {
    return 'offline';
  } finally {
    if (timer) clearTimeout(timer);
  }
}
