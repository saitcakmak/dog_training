/* ========================================
   Sheets — Google Sheets sync layer
   ======================================== */

const Sheets = (() => {
  const SESSIONS_KEY = 'sa_trainer_sessions';
  const SYNC_QUEUE_KEY = 'sa_trainer_sync_queue';
  const DELETED_REGISTRY_KEY = 'sa_trainer_deleted_sessions';

  // --- Local Storage ---

  function getAllSessions() {
    try {
      const stored = localStorage.getItem(SESSIONS_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      console.warn('Failed to load sessions:', e);
      return [];
    }
  }

  function _getDeletedRegistry() {
    try {
      const stored = localStorage.getItem(DELETED_REGISTRY_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  }

  function _addToDeletedRegistry(sessionId) {
    try {
      const registry = _getDeletedRegistry();
      if (!registry.includes(sessionId)) {
        registry.push(sessionId);
        localStorage.setItem(DELETED_REGISTRY_KEY, JSON.stringify(registry));
      }
    } catch (e) {
      console.warn('Failed to update deletion registry:', e);
    }
  }

  function _addToSyncQueue(sessionData) {
    try {
      const queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      const idx = queue.findIndex(s => s.sessionId === sessionData.sessionId);
      if (idx !== -1) {
        queue[idx] = sessionData; // Update existing queued change
      } else {
        queue.push(sessionData); // Add new change
      }
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
    } catch (e) {
      console.warn('Sync queue failed:', e);
    }
  }

  function saveSessionLocal(sessionData) {
    const sessions = getAllSessions();
    sessions.push(sessionData);
    // Sort by date descending, then by sessionId descending (newest first on same date)
    sessions.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.sessionId.localeCompare(a.sessionId);
    });
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));

    // Add to sync queue
    _addToSyncQueue(sessionData);
  }

  function updateSessionLocal(sessionId, updatedData) {
    const sessions = getAllSessions();
    const idx = sessions.findIndex(s => s.sessionId === sessionId);
    if (idx !== -1) {
      const updatedSession = { ...sessions[idx], ...updatedData };
      sessions[idx] = updatedSession;
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));

      // Queue the update for sheets sync
      _addToSyncQueue(updatedSession);
    }
  }

  function deleteSessionLocal(sessionId) {
    // 1. Remove from local sessions list
    let sessions = getAllSessions();
    sessions = sessions.filter(s => s.sessionId !== sessionId);
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));

    // 2. Remove from local sync queue
    try {
      let queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      queue = queue.filter(s => s.sessionId !== sessionId);
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
    } catch (e) {}

    // 3. Register deletion locally
    _addToDeletedRegistry(sessionId);

    // 4. Trigger push in background (fire-and-forget)
    syncToSheets();
  }

  function addHistoricalSession(date, goalDurationSec, rating, notes) {
    // Validate date format (YYYY-MM-DD) and reasonableness
    const d = new Date(date + 'T12:00:00');
    if (isNaN(d.getTime()) || d.getFullYear() < 1900 || d.getFullYear() > 2100) {
      console.warn('Invalid date for historical session:', date);
      return null;
    }
    // Normalize to YYYY-MM-DD
    const normalizedDate = d.toISOString().split('T')[0];

    // Generate cryptographically secure UUIDv4
    let sessionId;
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      sessionId = crypto.randomUUID();
    } else {
      const rand = Math.random().toString(36).substring(2, 9);
      sessionId = `${normalizedDate}_hist_${Date.now()}_${rand}`;
    }

    const sessionData = {
      date: normalizedDate,
      sessionId: sessionId,
      rating: rating,
      sessionNotes: notes || '',
      warmupMode: null,
      warmupCount: null,
      steps: [{
        stepNumber: 1,
        stepType: 'goal',
        plannedDurationSec: goalDurationSec,
        actualDurationSec: goalDurationSec,
        notes: '',
      }],
    };

    saveSessionLocal(sessionData);
    // Update settings so suggestion logic stays in sync
    Settings.setAll({ lastGoalDurationSec: goalDurationSec, lastRating: rating });
    return sessionData;
  }

  /**
   * Get goal duration data for the progress chart.
   * Returns array of { date, duration, rating } sorted by date.
   */
  function getGoalDurationSeries() {
    const sessions = getAllSessions();
    const dataByDate = {};
    
    sessions.forEach(s => {
      const goalStep = s.steps?.find(st => st.stepType === 'goal');
      if (!goalStep) return;
      
      const duration = goalStep.actualDurationSec || goalStep.plannedDurationSec;
      
      if (!dataByDate[s.date] || duration > dataByDate[s.date].duration) {
        dataByDate[s.date] = {
          date: s.date,
          duration: duration,
          rating: s.rating,
        };
      }
    });

    return Object.values(dataByDate).sort((a, b) => a.date.localeCompare(b.date));
  }

  /**
   * Get the most recent session.
   */
  function getLastSession() {
    const sessions = getAllSessions();
    return sessions.length > 0 ? sessions[0] : null;
  }

  /**
   * Get total number of sessions.
   */
  function getSessionCount() {
    return getAllSessions().length;
  }

  /**
   * Get current training streak (consecutive days with sessions).
   */
  function getStreak() {
    const sessions = getAllSessions();
    if (sessions.length === 0) return 0;

    const dates = [...new Set(sessions.map(s => s.date))].sort().reverse();
    let streak = 1;
    const today = new Date().toISOString().split('T')[0];

    // Check if most recent session is today or yesterday
    const lastDate = new Date(dates[0]);
    const todayDate = new Date(today);
    const daysDiff = Math.floor((todayDate - lastDate) / 86400000);
    if (daysDiff > 1) return 0; // streak broken

    for (let i = 1; i < dates.length; i++) {
      const prev = new Date(dates[i - 1]);
      const curr = new Date(dates[i]);
      const diff = Math.floor((prev - curr) / 86400000);
      if (diff === 1) {
        streak++;
      } else {
        break;
      }
    }

    return streak;
  }

  // --- Google Sheets Sync ---

  async function syncToSheets() {
    const url = Settings.get('sheetsWebAppUrl');
    if (!url) return { success: false, error: 'No Google Sheets URL configured' };

    try {
      const queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      const deletions = _getDeletedRegistry();

      if (queue.length === 0 && deletions.length === 0) {
        return { success: true, message: 'Nothing to sync' };
      }

      // Use text/plain to avoid CORS preflight (OPTIONS) request which GAS doesn't handle natively
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'syncData',
          sessions: queue,
          deletions: deletions
        }),
      });

      if (response.ok) {
        const result = await response.json();
        if (result && result.success) {
          localStorage.setItem(SYNC_QUEUE_KEY, '[]');
          localStorage.setItem(DELETED_REGISTRY_KEY, '[]');
          Settings.set('lastSyncTime', new Date().toISOString());
          return {
            success: true,
            message: `Synced: upserted ${result.saved || 0}, deleted ${result.deleted || 0}`
          };
        } else {
          return { success: false, error: 'Sync failed: ' + (result?.error || 'Unknown server error') };
        }
      } else {
        return { success: false, error: 'Sync failed: ' + response.statusText };
      }
    } catch (e) {
      return { success: false, error: 'Sync failed: ' + e.message };
    }
  }

  async function fetchFromSheets() {
    const url = Settings.get('sheetsWebAppUrl');
    if (!url) return { success: false, error: 'No Google Sheets URL configured' };

    try {
      const sep = url.includes('?') ? '&' : '?';
      const fetchUrl = `${url}${sep}action=getSessions&_=${Date.now()}`; // cache-buster

      const response = await fetch(fetchUrl);
      if (!response.ok) {
        const text = await response.text();
        console.error('Fetch failed response:', text);
        return { success: false, error: `Fetch failed (${response.status})` };
      }

      const data = await response.json();
      if (!data || !data.sessions) {
        return { success: false, error: data?.error || 'Invalid server response' };
      }

      const serverSessions = data.sessions;
      const localSessions = getAllSessions();
      const syncQueue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      const deletedRegistry = _getDeletedRegistry();

      // Maps for quick key-based lookups
      const syncQueueMap = {};
      syncQueue.forEach(s => { syncQueueMap[s.sessionId] = s; });

      const deletedMap = {};
      deletedRegistry.forEach(id => { deletedMap[id] = true; });

      const mergedSessionsMap = {};

      // 1. Process server sessions (merge server changes)
      serverSessions.forEach(serverSession => {
        const sid = serverSession.sessionId;

        // Skip if deleted locally and waiting to push deletion
        if (deletedMap[sid]) return;

        // Ensure steps array exists (fallback reconstruction)
        if (!serverSession.steps || serverSession.steps.length === 0) {
          serverSession.steps = [{
            stepNumber: 1,
            stepType: 'goal',
            plannedDurationSec: serverSession.goal_planned_duration_sec || 30,
            actualDurationSec: serverSession.goal_actual_duration_sec || 30,
            notes: ''
          }];
        }

        // Local unsynced changes act as a lock; protect them from being overwritten
        if (syncQueueMap[sid]) {
          mergedSessionsMap[sid] = syncQueueMap[sid];
        } else {
          mergedSessionsMap[sid] = serverSession;
        }
      });

      // 2. Process local sessions (retain offline local-only additions)
      localSessions.forEach(localSession => {
        const sid = localSession.sessionId;

        // If already resolved, skip
        if (mergedSessionsMap[sid]) return;

        // If it's unsynced (in queue), retain it.
        // If it's NOT in the queue AND not in the server list, it was deleted on the server, so we delete it locally too.
        if (syncQueueMap[sid]) {
          mergedSessionsMap[sid] = localSession;
        }
      });

      // Convert merged map back to array
      const finalSessions = Object.values(mergedSessionsMap);

      // Sort date descending, sessionId descending
      finalSessions.sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return b.sessionId.localeCompare(a.sessionId);
      });

      localStorage.setItem(SESSIONS_KEY, JSON.stringify(finalSessions));
      Settings.set('lastSyncTime', new Date().toISOString());

      return { success: true, message: `Loaded & merged ${finalSessions.length} session(s)` };
    } catch (e) {
      console.error('Fetch error:', e);
      return { success: false, error: 'Fetch failed: ' + e.message };
    }
  }

  return {
    getAllSessions,
    saveSessionLocal,
    updateSessionLocal,
    deleteSessionLocal,
    addHistoricalSession,
    getGoalDurationSeries,
    getLastSession,
    getSessionCount,
    getStreak,
    syncToSheets,
    fetchFromSheets,
  };
})();
