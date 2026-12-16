/* ========================================
   Sheets — Google Sheets sync layer
   ======================================== */

const Sheets = (() => {
  const SESSIONS_KEY = 'sa_trainer_sessions';
  const SYNC_QUEUE_KEY = 'sa_trainer_sync_queue';
  const DELETED_REGISTRY_KEY = 'sa_trainer_deleted_sessions';

  // Serialize push/pull so they can't interleave and clobber each other's
  // queue bookkeeping. Each operation runs after the previous settles.
  let _syncChain = Promise.resolve();
  function _serialize(fn) {
    const run = _syncChain.then(fn, fn);
    _syncChain = run.then(() => {}, () => {});
    return run;
  }

  function _localToday() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /**
   * Best-known creation timestamp (ms) for a session, or null for legacy
   * sessions that predate time-ordered IDs. Sources, in order: the local
   * createdAt field, then the timestamp embedded in a UUIDv7 sessionId
   * (which survives sync through the sheet, unlike createdAt).
   */
  function _sessionTimestamp(session) {
    if (session.createdAt) {
      const t = Date.parse(session.createdAt);
      if (!isNaN(t)) return t;
    }
    const m = /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-/i.exec(session.sessionId || '');
    if (m) return parseInt(m[1] + m[2], 16);
    return null;
  }

  /**
   * Newest first: by date, then by creation timestamp within the day.
   * Legacy sessions without a timestamp sort after timestamped ones on the
   * same day, then by sessionId for a stable order. This keeps old data
   * readable while new same-day sessions order chronologically.
   */
  function _compareSessionsDesc(a, b) {
    const dateCmp = String(b.date).localeCompare(String(a.date));
    if (dateCmp !== 0) return dateCmp;
    const ta = _sessionTimestamp(a);
    const tb = _sessionTimestamp(b);
    if (ta !== null && tb !== null && ta !== tb) return tb - ta;
    if (ta !== null && tb === null) return -1;
    if (ta === null && tb !== null) return 1;
    return String(b.sessionId).localeCompare(String(a.sessionId));
  }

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
    // Replace rather than duplicate if this session is saved twice
    // (e.g. a double-tap on Save).
    const existingIdx = sessions.findIndex(s => s.sessionId === sessionData.sessionId);
    if (existingIdx !== -1) sessions.splice(existingIdx, 1);
    sessions.push(sessionData);
    sessions.sort(_compareSessionsDesc);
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
    // Validate date: a real YYYY-MM-DD calendar date, not in the future.
    // The string is kept as-is (no Date round-trip) so timezones can't
    // shift it to a neighbouring day.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    if (!m) {
      console.warn('Invalid date for historical session:', date);
      return null;
    }
    const [, y, mo, da] = m.map(Number);
    const d = new Date(y, mo - 1, da);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da ||
        y < 1900 || y > 2100 || date > _localToday()) {
      console.warn('Invalid date for historical session:', date);
      return null;
    }
    const normalizedDate = date;

    // Time-ordered ID (UUIDv7). For backfilled sessions the timestamp is
    // when it was entered, so same-day backfills order by entry order —
    // enter oldest first.
    const sessionId = (typeof Session !== 'undefined' && Session.generateId)
      ? Session.generateId()
      : `${Date.now().toString(36).padStart(9, '0')}-${Math.random().toString(36).substring(2, 10)}`;

    const sessionData = {
      date: normalizedDate,
      createdAt: new Date().toISOString(),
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

    // Only let this session drive the suggestion if it's the most recent
    // one; backfilling an old session shouldn't overwrite newer state.
    const prevLast = getLastSession();
    saveSessionLocal(sessionData);
    if (!prevLast || normalizedDate >= prevLast.date) {
      Settings.setAll({ lastGoalDurationSec: goalDurationSec, lastRating: rating });
    }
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
      
      // Actual duration, matching History (0s actual stays 0s, not planned)
      const duration = goalStep.actualDurationSec ?? goalStep.plannedDurationSec;
      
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


  /** Sessions/deletions waiting to be pushed. */
  function getPendingCount() {
    try {
      const queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      return queue.length + _getDeletedRegistry().length;
    } catch (e) {
      return 0;
    }
  }

  // --- Google Sheets Sync ---

  function syncToSheets() {
    return _serialize(_syncToSheets);
  }

  async function _syncToSheets() {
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
          // Remove only what was actually sent. Anything queued while this
          // push was in flight (e.g. a session saved mid-sync) stays queued
          // for the next push instead of being silently dropped.
          const sentIds = new Set(queue.map(s => s.sessionId));
          const sentDeletions = new Set(deletions);
          const remainingQueue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]')
            .filter(s => !sentIds.has(s.sessionId));
          const remainingDeletions = _getDeletedRegistry()
            .filter(id => !sentDeletions.has(id));
          localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(remainingQueue));
          localStorage.setItem(DELETED_REGISTRY_KEY, JSON.stringify(remainingDeletions));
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

  function fetchFromSheets() {
    return _serialize(_fetchFromSheets);
  }

  async function _fetchFromSheets() {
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

      // Safety guard: an empty sheet must not wipe local history. This
      // happens if the URL points at the wrong/empty spreadsheet or the
      // Sessions tab was renamed. Queued (unsynced) sessions are safe
      // either way; previously-synced ones would be deleted by the merge.
      if (serverSessions.length === 0) {
        const queuedIds = new Set(syncQueue.map(s => s.sessionId));
        const atRisk = localSessions.filter(s => !queuedIds.has(s.sessionId));
        if (atRisk.length > 0) {
          return {
            success: false,
            error: `Pull stopped: the sheet returned no sessions, but this device has ${atRisk.length} session(s) that would be deleted. Check the Web App URL in Settings, or Push first if this sheet is correct.`
          };
        }
      }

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
          // The sheet only stores the goal step and no createdAt. Preserve
          // richer local detail for the same session instead of discarding
          // warm-up steps / creation time on every pull.
          const local = localSessions.find(s => s.sessionId === sid);
          if (local) {
            if (!serverSession.createdAt && local.createdAt) {
              serverSession.createdAt = local.createdAt;
            }
            if (local.steps && serverSession.steps &&
                local.steps.length > serverSession.steps.length) {
              serverSession.steps = local.steps;
            }
          }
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

      finalSessions.sort(_compareSessionsDesc);

      localStorage.setItem(SESSIONS_KEY, JSON.stringify(finalSessions));
      Settings.set('lastSyncTime', new Date().toISOString());

      return { success: true, message: `Loaded & merged ${finalSessions.length} session(s)` };
    } catch (e) {
      console.error('Fetch error:', e);
      return { success: false, error: 'Fetch failed: ' + e.message };
    }
  }

  /**
   * Push queued changes, then pull and merge. Used on app open, on
   * returning to the foreground, and when connectivity returns, so
   * offline sessions sync without manual intervention.
   */
  async function syncNow() {
    const push = await syncToSheets();
    const pull = await fetchFromSheets();
    return { push, pull, success: pull.success };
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
    syncToSheets,
    fetchFromSheets,
    syncNow,
    getPendingCount,
  };
})();
