/* ========================================
   Sheets — Google Sheets sync layer
   ======================================== */

const Sheets = (() => {
  const SESSIONS_KEY = 'sa_trainer_sessions';
  const SYNC_QUEUE_KEY = 'sa_trainer_sync_queue';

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
      sessions[idx] = { ...sessions[idx], ...updatedData };
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
    }
  }

  function deleteSessionLocal(sessionId) {
    let sessions = getAllSessions();
    sessions = sessions.filter(s => s.sessionId !== sessionId);
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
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

    const sessionData = {
      date: normalizedDate,
      sessionId: `${normalizedDate}_hist_${Math.floor(Math.random() * 1000)}`,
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

  function _addToSyncQueue(sessionData) {
    try {
      const queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      queue.push(sessionData);
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
    } catch (e) {
      console.warn('Sync queue failed:', e);
    }
  }

  async function syncToSheets() {
    const url = Settings.get('sheetsWebAppUrl');
    if (!url) return { success: false, error: 'No Google Sheets URL configured' };

    try {
      const queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
      if (queue.length === 0) {
        return { success: true, message: 'Nothing to sync' };
      }

      // Use text/plain to avoid CORS preflight (OPTIONS) request which GAS doesn't handle natively
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'saveSessions', sessions: queue }),
      });

      if (response.ok) {
        localStorage.setItem(SYNC_QUEUE_KEY, '[]');
        Settings.set('lastSyncTime', new Date().toISOString());
        return { success: true, message: `Synced ${queue.length} session(s)` };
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
      // Handle URL parameter concatenation correctly
      const sep = url.includes('?') ? '&' : '?';
      const fetchUrl = `${url}${sep}action=getSessions&_=${Date.now()}`; // cache-buster

      const response = await fetch(fetchUrl);
      if (response.ok) {
        const data = await response.json();
        if (data && data.sessions) {
          localStorage.setItem(SESSIONS_KEY, JSON.stringify(data.sessions));
          Settings.set('lastSyncTime', new Date().toISOString());
          return { success: true, message: `Loaded ${data.sessions.length} session(s)` };
        } else if (data && data.error) {
          return { success: false, error: 'Server error: ' + data.error };
        }
      } else {
        const text = await response.text();
        console.error('Fetch failed response:', text);
        return { success: false, error: `Fetch failed (${response.status})` };
      }
      return { success: false, error: 'Fetch failed: Invalid response' };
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
