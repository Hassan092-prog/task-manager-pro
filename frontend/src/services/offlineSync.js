/**
 * Offline changes.
 *
 * While the device is offline, task changes go into an outbox in localStorage and the
 * app keeps showing a local copy of the tasks. Back online, replayOutbox() sends them in
 * order. Tasks created offline get a temp_ id that is swapped for the server's id when
 * their CREATE goes through, including in later changes still waiting in the outbox.
 */

export const OUTBOX_STORAGE_KEY = 'taskmanager_outbox';
export const CACHED_TASKS_KEY = 'taskmanager_cached_tasks';
export const SCRATCHPAD_STORAGE_KEY = 'tm_scratchpad';
// Must match the runtime cacheName in vite.config.js
export const API_CACHE_NAME = 'api-tasks-cache';

// One replay at a time (a reconnect and a click can both ask for one)
let isSyncing = false;

/**
 * Generate a unique temporary ID for offline-created tasks.
 */
export const generateTempId = () => {
  return `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
};

/**
 * Check if an ID is a temporary client-generated offline ID.
 */
export const isTempId = (id) => {
  return typeof id === 'string' && id.startsWith('temp_');
};

/**
 * Check if an error was caused by a network disconnection or unreachable server.
 */
export const isNetworkError = (error) => {
  if (!error) return false;
  if (!error.response && error.request) return true;
  if (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED') return true;
  if (typeof error.message === 'string') {
    const msg = error.message.toLowerCase();
    if (msg.includes('network error') || msg.includes('failed to fetch') || msg.includes('offline')) {
      return true;
    }
  }
  return false;
};

/**
 * Read the current outbox mutation queue from localStorage.
 */
export const getOutbox = () => {
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Failed to parse outbox queue from localStorage:', err);
    return [];
  }
};

/**
 * Save the outbox mutation queue to localStorage and dispatch custom update event.
 */
export const saveOutbox = (queue) => {
  try {
    if (!queue || queue.length === 0) {
      localStorage.removeItem(OUTBOX_STORAGE_KEY);
    } else {
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(queue));
    }
  } catch (err) {
    console.error('Failed to save outbox queue to localStorage:', err);
  }

  // Notify listeners across components & tabs
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('taskmanager:outbox-updated', {
        detail: { count: queue ? queue.length : 0 }
      }));
    } catch {
      // Fallback for environments lacking CustomEvent support
    }
  }
};

/**
 * Clear the entire outbox queue.
 */
export const clearOutbox = () => {
  saveOutbox([]);
};

/**
 * Remove all queued mutations belonging to a temporary task ID.
 * Called when a temporary task is deleted before ever syncing to the backend.
 */
export const removeByTempId = (tempId) => {
  if (!tempId) return 0;
  const queue = getOutbox();
  const initialLength = queue.length;
  const filtered = queue.filter(op => op.tempId !== tempId && op.taskId !== tempId);
  if (filtered.length !== initialLength) {
    saveOutbox(filtered);
  }
  return initialLength - filtered.length;
};

/**
 * Enqueue a mutation into the outbox with optimization:
 * 1. If deleting a temp task: purges pending CREATE/UPDATE locally and does not enqueue DELETE.
 * 2. If consecutive updates for the same task: merges diffs to prevent queue bloat.
 */
export const enqueueMutation = (action) => {
  const { type, payload, tempId, taskId } = action;
  const queue = getOutbox();

  // Optimization 1: Deleting a task that was created offline and never synced cancels locally;
  // deleting a server-backed task prunes redundant prior UPDATEs for the same taskId.
  if (type === 'DELETE') {
    const targetId = taskId || tempId;
    if (isTempId(targetId)) {
      removeByTempId(targetId);
      return { cancelled: true, targetId };
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      const existing = queue[i];
      if ((existing.taskId === targetId || existing.tempId === targetId) && existing.type === 'UPDATE') {
        queue.splice(i, 1);
      }
    }
  }

  // Optimization 2: Coalesce consecutive updates for the same taskId
  if (type === 'UPDATE') {
    const targetId = taskId || tempId;
    for (let i = queue.length - 1; i >= 0; i--) {
      const existing = queue[i];
      if ((existing.taskId === targetId || existing.tempId === targetId) && existing.type === 'UPDATE') {
        existing.payload = { ...existing.payload, ...payload };
        existing.timestamp = Date.now();
        saveOutbox(queue);
        return existing;
      }
      // If there's a non-update operation intervening for the same task, stop coalescing
      if (existing.taskId === targetId || existing.tempId === targetId) {
        break;
      }
    }
  }

  // Standard Enqueue
  const record = {
    id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    payload,
    tempId: tempId || (isTempId(taskId) ? taskId : undefined),
    taskId: taskId || tempId,
    timestamp: Date.now()
  };

  queue.push(record);
  saveOutbox(queue);
  return record;
};

/**
 * Remove a specific operation from the queue by its record ID.
 */
export const dequeueMutation = (opId) => {
  const queue = getOutbox();
  const filtered = queue.filter(op => op.id !== opId);
  saveOutbox(filtered);
};

/**
 * Get cached tasks from localStorage.
 */
export const getCachedTasks = () => {
  try {
    const raw = localStorage.getItem(CACHED_TASKS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Failed to read cached tasks:', err);
    return [];
  }
};

/**
 * Cache tasks in localStorage to preserve offline-created items across page reloads.
 */
export const setCachedTasks = (tasks) => {
  try {
    if (!tasks) {
      localStorage.removeItem(CACHED_TASKS_KEY);
    } else {
      localStorage.setItem(CACHED_TASKS_KEY, JSON.stringify(tasks));
    }
  } catch (err) {
    console.error('Failed to save cached tasks:', err);
  }
};

/**
 * On sign-out: forget this account's outbox, task copy, scratchpad and the service
 * worker's cached /api/tasks, so the next person on this device can't see them.
 */
export const clearOfflineStorage = () => {
  try {
    localStorage.removeItem(OUTBOX_STORAGE_KEY);
    localStorage.removeItem(CACHED_TASKS_KEY);
    localStorage.removeItem(SCRATCHPAD_STORAGE_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('taskmanager:outbox-updated', { detail: { count: 0 } }));
    }
  } catch (err) {
    console.error('Failed to clear offline localStorage:', err);
  }

  if (typeof caches !== 'undefined' && typeof caches.delete === 'function') {
    caches.delete(API_CACHE_NAME).catch(() => {});
  }
};

/**
 * Determine whether an error during outbox replay is transient and should pause
 * the queue rather than permanently ejecting the user's mutation.
 */
export const isRetryableSyncError = (error) => {
  if (isNetworkError(error)) return true;
  const status = error?.response?.status;
  if (!status) return false;
  return status >= 500 || status === 429 || status === 408 || status === 401;
};

/**
 * Persist a tempId -> serverId translation across remaining queued outbox mutations
 * and cached tasks so partial replay failures never strand subsequent operations on temp IDs.
 */
const commitCreatedTempId = (opId, tempId, serverTask) => {
  const realId = serverTask?.id;
  const latestQueue = getOutbox();
  const stillQueued = latestQueue.some(item => item.id === opId);

  if (!stillQueued) {
    // Draft was deleted locally while CREATE was in flight; clean up orphan on server.
    if (realId) {
      enqueueMutation({ type: 'DELETE', taskId: realId });
    }
    return;
  }

  const nextQueue = latestQueue
    .filter(item => item.id !== opId)
    .map(item =>
      item.taskId === tempId || item.tempId === tempId
        ? {
            ...item,
            taskId: item.taskId === tempId ? realId : item.taskId,
            tempId: item.tempId === tempId ? undefined : item.tempId
          }
        : item
    );
  saveOutbox(nextQueue);

  const cached = getCachedTasks();
  if (cached.length > 0) {
    const nextCache = cached.map(t =>
      t.id === tempId
        ? { ...serverTask, ...t, id: realId, _isOffline: false }
        : t
    );
    setCachedTasks(nextCache);
  }
};

/**
 * Replay all pending operations in FIFO order with temporary ID mapping.
 *
 * Guarantees concurrency safety with an `isSyncing` mutex lock.
 * Stops cleanly if a network or transient server error occurs mid-queue.
 *
 * @param {object} taskService - Instance of taskService providing createTask, updateTask, deleteTask
 * @param {object} callbacks - Optional callbacks: { onSyncStart, onSyncProgress, onSyncComplete, onError }
 * @returns {Promise<{ processed: number, remaining: number, tempIdMap: object }>}
 */
export const replayOutbox = async (taskService, callbacks = {}) => {
  if (isSyncing) {
    return { inProgress: true };
  }

  const queue = getOutbox();
  if (queue.length === 0) {
    return { processed: 0, remaining: 0, tempIdMap: {} };
  }

  isSyncing = true;
  callbacks.onSyncStart?.();

  const tempIdMap = {};
  let processedCount = 0;

  try {
    // Oldest first; the outbox is re-read each time because it can change meanwhile
    while (true) {
      const currentQueue = getOutbox();
      if (currentQueue.length === 0) break;

      const op = currentQueue[0];
      const targetId = tempIdMap[op.taskId] || op.taskId;

      try {
        let alreadyDequeued = false;
        if (op.type === 'CREATE') {
          const result = await taskService.createTask(op.payload);
          const serverTask = result?.task || result;
          const realId = serverTask?.id;
          if (op.tempId && realId) {
            tempIdMap[op.tempId] = realId;
            commitCreatedTempId(op.id, op.tempId, serverTask);
            alreadyDequeued = true;
          }
        } else if (op.type === 'UPDATE') {
          await taskService.updateTask(targetId, op.payload);
        } else if (op.type === 'DELETE') {
          try {
            await taskService.deleteTask(targetId);
          } catch (deleteErr) {
            // Idempotent 404: Task was already deleted on server, treat as success
            if (deleteErr.response?.status !== 404) {
              throw deleteErr;
            }
          }
        }

        // Successfully executed: remove from outbox (unless CREATE already committed atomically)
        if (!alreadyDequeued) {
          dequeueMutation(op.id);
        }
        processedCount++;
        callbacks.onSyncProgress?.({ op, remaining: getOutbox().length, tempIdMap });

      } catch (opErr) {
        // Retryable network or transient server failure (5xx/429/408/401): pause queue drain cleanly
        if (isRetryableSyncError(opErr)) {
          console.warn('Transient error during outbox replay, pausing queue drain:', opErr?.message || opErr);
          break;
        }

        // Permanent client / validation error (HTTP 400, 403, 404 on update, 422, etc.):
        // Eject bad operation from queue so it doesn't block the rest of the queue indefinitely
        console.error(`Non-retryable error during ${op.type} (opId: ${op.id}):`, opErr);
        dequeueMutation(op.id);
        callbacks.onError?.(opErr, op);
      }
    }
  } finally {
    isSyncing = false;
  }

  const remaining = getOutbox().length;
  if (remaining === 0 && processedCount > 0) {
    callbacks.onSyncComplete?.(tempIdMap);
  }

  return {
    processed: processedCount,
    remaining,
    tempIdMap
  };
};

export const getIsSyncing = () => isSyncing;
