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

  /**
   * Calculate suggested goal duration based on last session.
   * Rating 'amazing' / 5 → +10%, 'good' / 4 / 3 → +5%, 'too_hard' / 2 / 1 → −10%
   */
  function getSuggestedGoalDuration() {
    const s = load();
    const last = s.lastGoalDurationSec || DEFAULTS.lastGoalDurationSec;
    const rating = s.lastRating;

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
