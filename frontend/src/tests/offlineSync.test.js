import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  generateTempId,
  isTempId,
  isNetworkError,
  getOutbox,
  saveOutbox,
  clearOutbox,
  clearOfflineStorage,
  isRetryableSyncError,
  enqueueMutation,
  dequeueMutation,
  removeByTempId,
  getCachedTasks,
  setCachedTasks,
  replayOutbox,
  OUTBOX_STORAGE_KEY,
  CACHED_TASKS_KEY,
  SCRATCHPAD_STORAGE_KEY
} from '../services/offlineSync';
import { authService } from '../services/auth';

describe('Offline Sync Service (Phase 10)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('ID and Error Utilities', () => {
    it('generates unique temporary IDs with temp_ prefix', () => {
      const id1 = generateTempId();
      const id2 = generateTempId();
      expect(isTempId(id1)).toBe(true);
      expect(isTempId(id2)).toBe(true);
      expect(id1).not.toBe(id2);
      expect(isTempId(123)).toBe(false);
      expect(isTempId('456')).toBe(false);
    });

    it('identifies network errors accurately', () => {
      expect(isNetworkError(null)).toBe(false);
      expect(isNetworkError({ code: 'ERR_NETWORK' })).toBe(true);
      expect(isNetworkError({ request: {}, response: null })).toBe(true);
      expect(isNetworkError(new Error('Network Error'))).toBe(true);
      expect(isNetworkError(new Error('Failed to fetch'))).toBe(true);
      expect(isNetworkError({ response: { status: 400, data: { error: 'Bad Request' } } })).toBe(false);
    });
  });

  describe('Outbox Queue Management', () => {
    it('enqueues and retrieves mutations in FIFO order', () => {
      const op1 = enqueueMutation({ type: 'CREATE', payload: { title: 'Task 1' } });
      const op2 = enqueueMutation({ type: 'UPDATE', taskId: 10, payload: { status: 'done' } });

      const outbox = getOutbox();
      expect(outbox).toHaveLength(2);
      expect(outbox[0].id).toBe(op1.id);
      expect(outbox[1].id).toBe(op2.id);
    });

    it('dequeues specific mutations by operation ID', () => {
      const op1 = enqueueMutation({ type: 'CREATE', payload: { title: 'Task 1' } });
      const op2 = enqueueMutation({ type: 'CREATE', payload: { title: 'Task 2' } });

      dequeueMutation(op1.id);
      const outbox = getOutbox();
      expect(outbox).toHaveLength(1);
      expect(outbox[0].id).toBe(op2.id);
    });

    it('cancels unsynced temporary tasks locally when deleted offline', () => {
      const tempId = generateTempId();
      // Enqueue CREATE and UPDATE for the temp task
      enqueueMutation({ type: 'CREATE', tempId, payload: { title: 'Draft' } });
      enqueueMutation({ type: 'UPDATE', taskId: tempId, payload: { priority: 'high' } });

      expect(getOutbox()).toHaveLength(2);

      // Enqueue DELETE for the temp task
      const result = enqueueMutation({ type: 'DELETE', taskId: tempId });
      expect(result.cancelled).toBe(true);

      // Both CREATE, UPDATE and DELETE should be purged; outbox must be empty!
      expect(getOutbox()).toHaveLength(0);
    });

    it('coalesces consecutive updates for the same taskId', () => {
      enqueueMutation({ type: 'UPDATE', taskId: 55, payload: { title: 'New Title' } });
      enqueueMutation({ type: 'UPDATE', taskId: 55, payload: { priority: 'urgent' } });

      const outbox = getOutbox();
      expect(outbox).toHaveLength(1);
      expect(outbox[0].payload).toEqual({
        title: 'New Title',
        priority: 'urgent'
      });
    });

    it('supports direct outbox save, clear, and temp id removal', () => {
      saveOutbox([{ id: 'op_custom', type: 'CREATE', tempId: 'temp_99' }]);
      expect(getOutbox()).toHaveLength(1);

      removeByTempId('temp_99');
      expect(getOutbox()).toHaveLength(0);

      saveOutbox([{ id: 'op_another' }]);
      expect(getOutbox()).toHaveLength(1);
      clearOutbox();
      expect(getOutbox()).toHaveLength(0);
    });

    it('persists and clears cached tasks', () => {
      const sampleTasks = [{ id: 1, title: 'Persisted Task' }];
      setCachedTasks(sampleTasks);
      expect(getCachedTasks()).toEqual(sampleTasks);

      setCachedTasks(null);
      expect(getCachedTasks()).toEqual([]);
    });
  });

  describe('Outbox Replay Engine', () => {
    it('replays CREATE, translates tempId, and executes subsequent UPDATE with real ID', async () => {
      const tempId = generateTempId();
      enqueueMutation({ type: 'CREATE', tempId, payload: { title: 'Offline Task' } });
      enqueueMutation({ type: 'UPDATE', taskId: tempId, payload: { status: 'done' } });

      const mockTaskService = {
        createTask: vi.fn().mockResolvedValue({ task: { id: 99, title: 'Offline Task' } }),
        updateTask: vi.fn().mockResolvedValue({ task: { id: 99, status: 'done' } }),
        deleteTask: vi.fn().mockResolvedValue({})
      };

      const onSyncComplete = vi.fn();
      const result = await replayOutbox(mockTaskService, { onSyncComplete });

      expect(mockTaskService.createTask).toHaveBeenCalledWith({ title: 'Offline Task' });
      expect(mockTaskService.updateTask).toHaveBeenCalledWith(99, { status: 'done' });
      expect(result.processed).toBe(2);
      expect(result.remaining).toBe(0);
      expect(result.tempIdMap).toEqual({ [tempId]: 99 });
      expect(onSyncComplete).toHaveBeenCalledWith({ [tempId]: 99 });
      expect(getOutbox()).toHaveLength(0);
    });

    it('treats 404 on DELETE as idempotent success and dequeues', async () => {
      enqueueMutation({ type: 'DELETE', taskId: 123 });

      const error404 = new Error('Not Found');
      error404.response = { status: 404 };

      const mockTaskService = {
        createTask: vi.fn(),
        updateTask: vi.fn(),
        deleteTask: vi.fn().mockRejectedValue(error404)
      };

      const result = await replayOutbox(mockTaskService);
      expect(result.processed).toBe(1);
      expect(result.remaining).toBe(0);
      expect(getOutbox()).toHaveLength(0);
    });

    it('pauses queue drain on network error and preserves remaining mutations', async () => {
      enqueueMutation({ type: 'CREATE', payload: { title: 'First' } });
      enqueueMutation({ type: 'CREATE', payload: { title: 'Second' } });

      const netErr = new Error('Network Error');
      netErr.code = 'ERR_NETWORK';

      const mockTaskService = {
        createTask: vi.fn().mockRejectedValue(netErr),
        updateTask: vi.fn(),
        deleteTask: vi.fn()
      };

      const result = await replayOutbox(mockTaskService);
      expect(result.processed).toBe(0);
      expect(result.remaining).toBe(2);
      expect(getOutbox()).toHaveLength(2);
    });

    it('ejects non-retryable 400 validation error to prevent queue deadlock', async () => {
      enqueueMutation({ type: 'CREATE', payload: { title: '' } });
      enqueueMutation({ type: 'CREATE', payload: { title: 'Valid Task' } });

      const error400 = new Error('Bad Request');
      error400.response = { status: 400, data: { error: 'Title cannot be blank' } };

      const mockTaskService = {
        createTask: vi.fn()
          .mockRejectedValueOnce(error400)
          .mockResolvedValueOnce({ task: { id: 2, title: 'Valid Task' } }),
        updateTask: vi.fn(),
        deleteTask: vi.fn()
      };

      const onError = vi.fn();
      const result = await replayOutbox(mockTaskService, { onError });

      expect(onError).toHaveBeenCalled();
      expect(mockTaskService.createTask).toHaveBeenCalledTimes(2);
      expect(result.processed).toBe(1);
      expect(result.remaining).toBe(0);
      expect(getOutbox()).toHaveLength(0);
    });

    it('pauses queue drain on transient 503/500/429 errors without ejecting mutations', async () => {
      enqueueMutation({ type: 'CREATE', tempId: 'temp_503', payload: { title: 'Retry Later' } });

      const err503 = new Error('Service Unavailable');
      err503.response = { status: 503 };
      expect(isRetryableSyncError(err503)).toBe(true);
      expect(isRetryableSyncError({ response: { status: 429 } })).toBe(true);
      expect(isRetryableSyncError({ response: { status: 422 } })).toBe(false);

      const mockTaskService = {
        createTask: vi.fn().mockRejectedValue(err503),
        updateTask: vi.fn(),
        deleteTask: vi.fn()
      };
      const onError = vi.fn();

      const result = await replayOutbox(mockTaskService, { onError });
      expect(result.processed).toBe(0);
      expect(result.remaining).toBe(1);
      expect(onError).not.toHaveBeenCalled();
      expect(getOutbox()).toHaveLength(1);
    });

    it('persists tempId -> serverId translation across partial replay failure and resumes cleanly', async () => {
      const tempId = generateTempId();
      setCachedTasks([{ id: tempId, title: 'Offline Draft', status: 'todo', _isOffline: true }]);
      enqueueMutation({ type: 'CREATE', tempId, payload: { title: 'Offline Draft' } });
      enqueueMutation({ type: 'UPDATE', taskId: tempId, payload: { title: 'Offline Edited' } });

      const netErr = new Error('Network Error');
      netErr.code = 'ERR_NETWORK';

      const mockTaskService = {
        createTask: vi.fn().mockResolvedValue({ task: { id: 99, title: 'Offline Draft', status: 'todo' } }),
        updateTask: vi.fn()
          .mockRejectedValueOnce(netErr)
          .mockResolvedValueOnce({ task: { id: 99, title: 'Offline Edited', status: 'todo' } }),
        deleteTask: vi.fn()
      };

      // First sync creates task 99, then fails UPDATE due to network drop
      const firstRun = await replayOutbox(mockTaskService);
      expect(firstRun.processed).toBe(1);
      expect(firstRun.remaining).toBe(1);

      // Persisted outbox item & cached task must already be rewritten to ID 99
      const remainingQueue = getOutbox();
      expect(remainingQueue[0].taskId).toBe(99);
      expect(getCachedTasks()[0].id).toBe(99);
      expect(getCachedTasks()[0]._isOffline).toBe(false);

      // Second sync after reconnect must use real ID 99
      const secondRun = await replayOutbox(mockTaskService);
      expect(secondRun.processed).toBe(1);
      expect(secondRun.remaining).toBe(0);
      expect(mockTaskService.updateTask).toHaveBeenLastCalledWith(99, { title: 'Offline Edited' });
    });
  });

  describe('Multi-Tenant Hygiene & Queue Pruning', () => {
    it('prunes prior pending UPDATEs when queueing a DELETE for a server task', () => {
      enqueueMutation({ type: 'UPDATE', taskId: 55, payload: { title: 'Edit 1' } });
      enqueueMutation({ type: 'UPDATE', taskId: 55, payload: { priority: 'high' } });
      enqueueMutation({ type: 'DELETE', taskId: 55 });

      const outbox = getOutbox();
      expect(outbox).toHaveLength(1);
      expect(outbox[0].type).toBe('DELETE');
      expect(outbox[0].taskId).toBe(55);
    });

    it('clears outbox, cached tasks, scratchpad, and Workbox cache on clearOfflineStorage and logout', () => {
      localStorage.setItem('access_token', 'tok');
      localStorage.setItem('refresh_token', 'ref');
      localStorage.setItem('user', JSON.stringify({ id: 1 }));
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify([{ id: 'op_1' }]));
      localStorage.setItem(CACHED_TASKS_KEY, JSON.stringify([{ id: 1, title: 'Secret Task' }]));
      localStorage.setItem(SCRATCHPAD_STORAGE_KEY, 'Private scratchpad notes');

      const deleteMock = vi.fn().mockResolvedValue(true);
      vi.stubGlobal('caches', { delete: deleteMock });

      authService.logout();

      expect(localStorage.getItem('access_token')).toBeNull();
      expect(localStorage.getItem(OUTBOX_STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem(CACHED_TASKS_KEY)).toBeNull();
      expect(localStorage.getItem(SCRATCHPAD_STORAGE_KEY)).toBeNull();
      expect(deleteMock).toHaveBeenCalledWith('api-tasks-cache');

      vi.unstubAllGlobals();
      clearOfflineStorage();
    });
  });
});
