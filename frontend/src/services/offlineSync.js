/**
 * Offline Sync Service — Task Manager Pro (Phase 10)
 * 
 * Manages an offline write mutation queue (outbox) in localStorage,
 * coalesces updates, handles client-side cancellation for unsynced temporary tasks,
 * translates temporary IDs during replay, and protects against concurrency race conditions.
 */

export const OUTBOX_STORAGE_KEY = 'taskmanager_outbox';
export const CACHED_TASKS_KEY = 'taskmanager_cached_tasks';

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

  // Optimization 1: Deleting a task that was created offline and never synced
  if (type === 'DELETE') {
    const targetId = taskId || tempId;
    if (isTempId(targetId)) {
      removeByTempId(targetId);
      return { cancelled: true, targetId };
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
 * Replay all pending operations in FIFO order with temporary ID mapping.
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
    // Process FIFO
    while (true) {
      const currentQueue = getOutbox();
      if (currentQueue.length === 0) break;

      const op = currentQueue[0];
      const targetId = tempIdMap[op.taskId] || op.taskId;

      try {
        if (op.type === 'CREATE') {
          const result = await taskService.createTask(op.payload);
          if (op.tempId && result?.task?.id) {
            tempIdMap[op.tempId] = result.task.id;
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

        // Successfully executed: remove from outbox
        dequeueMutation(op.id);
        processedCount++;
        callbacks.onSyncProgress?.({ op, remaining: getOutbox().length, tempIdMap });

      } catch (opErr) {
        // If network error occurred: stop drain and keep remaining queue for next reconnection
        if (isNetworkError(opErr)) {
          console.warn('Network error during outbox replay, pausing queue drain:', opErr.message);
          break;
        }

        // If client / validation error (HTTP 400, 422, etc.):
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

