import { useState, useEffect, useCallback, useRef } from 'react';
import { getOutbox, replayOutbox, getIsSyncing, OUTBOX_STORAGE_KEY } from '../services/offlineSync';
import { taskService } from '../services/tasks';

/**
 * Online/offline state, the number of changes waiting to be sent, and a short
 * "all synced" message. Sends the outbox on load and whenever the device comes back
 * online, then calls onSyncCompleteCallback so the caller can reload the tasks.
 */
export const useOfflineSync = (onSyncCompleteCallback) => {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [outboxCount, setOutboxCount] = useState(() => getOutbox().length);
  const [isSyncing, setIsSyncing] = useState(() => getIsSyncing());
  const [syncToast, setSyncToast] = useState('');
  const toastTimeoutRef = useRef(null);

  const showSyncToast = useCallback((message) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setSyncToast(message);
    toastTimeoutRef.current = setTimeout(() => {
      setSyncToast('');
      toastTimeoutRef.current = null;
    }, 4000);
  }, []);

  const refreshCount = useCallback(() => {
    setOutboxCount(getOutbox().length);
    setIsSyncing(getIsSyncing());
  }, []);

  const triggerSync = useCallback(async () => {
    if (!navigator.onLine || getOutbox().length === 0 || getIsSyncing()) {
      return;
    }

    setIsSyncing(true);
    try {
      const result = await replayOutbox(taskService, {
        onSyncStart: () => {
          setIsSyncing(true);
        },
        onSyncProgress: () => {
          refreshCount();
        },
        onSyncComplete: (tempIdMap) => {
          refreshCount();
          showSyncToast('All offline changes synchronized');
          onSyncCompleteCallback?.(tempIdMap);
        },
        onError: (err, op) => {
          console.warn(`Sync warning on operation ${op.type}:`, err?.message || err);
          refreshCount();
        }
      });
      // If queued ops were ejected (e.g. non-retryable 400), reconcile UI once queue empties.
      if (result && !result.inProgress && result.remaining === 0 && result.processed === 0) {
        onSyncCompleteCallback?.(result.tempIdMap);
      }
      return result;
    } finally {
      setIsSyncing(false);
      refreshCount();
    }
  }, [refreshCount, showSyncToast, onSyncCompleteCallback]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      triggerSync();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleOutboxUpdated = (e) => {
      if (e?.detail?.count !== undefined) {
        setOutboxCount(e.detail.count);
      } else {
        refreshCount();
      }
    };

    // Another tab changed the outbox
    const handleStorage = (e) => {
      if (e.key === OUTBOX_STORAGE_KEY) {
        refreshCount();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('taskmanager:outbox-updated', handleOutboxUpdated);
    window.addEventListener('storage', handleStorage);

    // Changes left over from the last visit
    if (navigator.onLine && getOutbox().length > 0) {
      triggerSync();
    }

    return () => {
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('taskmanager:outbox-updated', handleOutboxUpdated);
      window.removeEventListener('storage', handleStorage);
    };
  }, [triggerSync, refreshCount]);

  return {
    isOnline,
    outboxCount,
    isSyncing,
    syncToast,
    triggerSync,
    refreshCount
  };
};

export default useOfflineSync;
