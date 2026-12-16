/* ========================================
   Settings — Persists user preferences
   ======================================== */

const Settings = (() => {
  const STORAGE_KEY = 'sa_trainer_settings';

  const DEFAULTS = {
    warmupCount: 4,
    warmupMode: 'increasing', // 'increasing' | 'randomized'
    lastGoalDurationSec: 30,
    lastRating: null,
    vibrationEnabled: true,
    wakeLockEnabled: true,
    sheetsWebAppUrl: '',
    lastSyncTime: null,
  };

  function load() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        return { ...DEFAULTS, ...JSON.parse(stored) };
      }
    } catch (e) {
      console.warn('Settings load failed:', e);
    }
    return { ...DEFAULTS };
  }

  function save(settings) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      console.warn('Settings save failed:', e);
    }
  }

  function get(key) {
    return load()[key];
  }

  function set(key, value) {
    const s = load();
    s[key] = value;
    save(s);
  }

  function getAll() {
    return load();
  }

  function setAll(partial) {
    const s = load();
    Object.assign(s, partial);
    save(s);
  }

  function getSuggestedGoalDuration() {
    const s = load();
    let last = s.lastGoalDurationSec || DEFAULTS.lastGoalDurationSec;
    let rating = s.lastRating;

    if (typeof Sheets !== 'undefined') {
      const lastSession = Sheets.getLastSession();
      if (lastSession) {
        const goalStep = lastSession.steps?.find(st => st.stepType === 'goal');
        if (goalStep) {
          const actualDur = goalStep.actualDurationSec;
          if (actualDur !== undefined && actualDur !== null && actualDur > 0) {
            last = actualDur;
          } else if (goalStep.plannedDurationSec !== undefined && goalStep.plannedDurationSec !== null) {
            last = goalStep.plannedDurationSec;
          }
        }
        if (lastSession.rating !== undefined && lastSession.rating !== null) {
          rating = lastSession.rating;
        }
      }
    }

    if (rating === null || rating === undefined) return last;

    const multipliers = {
      'amazing': 1.10,
      'good': 1.05,
      'too_hard': 0.90,
      // Fallback for legacy numeric ratings
      5: 1.10,
      4: 1.05,
      3: 1.0,
      2: 0.90,
      1: 0.75
    };
    const mult = multipliers[rating] || 1.0;
    const suggested = Math.round(last * mult);
    return Math.max(5, suggested); // minimum 5 seconds
  }

  return { load, save, get, set, getAll, setAll, getSuggestedGoalDuration, DEFAULTS };
})();
