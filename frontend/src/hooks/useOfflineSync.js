import { useState, useEffect, useCallback } from 'react';
import { getOutbox, replayOutbox, getIsSyncing } from '../services/offlineSync';
import { taskService } from '../services/tasks';

/**
 * Custom React hook for managing offline synchronization,
 * tracking pending mutation count, and listening to network state changes.
 */
export const useOfflineSync = (onSyncCompleteCallback) => {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [outboxCount, setOutboxCount] = useState(() => getOutbox().length);
  const [isSyncing, setIsSyncing] = useState(() => getIsSyncing());
  const [syncToast, setSyncToast] = useState('');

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
          setSyncToast('All offline changes synchronized');
          setTimeout(() => setSyncToast(''), 4000);
          onSyncCompleteCallback?.(tempIdMap);
        },
        onError: (err, op) => {
          console.warn(`Sync warning on operation ${op.type}:`, err?.message || err);
          refreshCount();
        }
      });
      return result;
    } finally {
      setIsSyncing(false);
      refreshCount();
    }
  }, [refreshCount, onSyncCompleteCallback]);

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

    const handleStorage = (e) => {
      if (e.key === 'taskmanager_outbox') {
        refreshCount();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('taskmanager:outbox-updated', handleOutboxUpdated);
    window.addEventListener('storage', handleStorage);

    // Initial check on mount: if online and outbox has items, sync!
    if (navigator.onLine && getOutbox().length > 0) {
      triggerSync();
    }

    return () => {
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

