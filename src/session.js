/* ========================================
   Session — Training session state machine
   ======================================== */

const Session = (() => {
  let _plan = [];         // Array of { type, durationSec, notes, actualDurationSec }
  let _currentStep = -1;
  let _sessionId = '';
  let _rating = null;
  let _sessionNotes = '';
  let _startTime = null;

  /**
   * Generate warm-up durations, scaled to the goal: warm-ups stay easy
   * wins between ~5% and ~50% of the goal duration, and never exceed
   * 30s by default no matter how long the goal gets. (Individual steps
   * can always be edited longer in the plan preview.)
   * @param {number} goalDuration - Goal step duration in seconds
   * @param {number} count - Number of warm-up steps
   * @param {string} mode - 'increasing' or 'randomized'
   * @returns {number[]} Array of warm-up durations in seconds
   */
  function generateWarmups(goalDuration, count, mode) {
    if (count <= 0) return [];

    const warmups = [];
    const cap = 30;
    const ceiling = Math.max(1, Math.min(cap, goalDuration / 2));
    const floor = Math.min(ceiling / 2, Math.max(1, goalDuration * 0.05));
    const clamp = dur => Math.max(1, Math.min(Math.ceil(ceiling), Math.round(dur)));

    if (mode === 'increasing') {
      // Exponential curve from floor toward ceiling
      for (let i = 1; i <= count; i++) {
        const t = i / (count + 1); // +1 so we don't hit the ceiling exactly
        warmups.push(clamp(floor * Math.pow(ceiling / floor, t)));
      }
    } else {
      // Randomized: uniform between floor and ceiling, shuffled below
      for (let i = 0; i < count; i++) {
        warmups.push(clamp(floor + Math.random() * (ceiling - floor)));
      }
      // Shuffle
      for (let i = warmups.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [warmups[i], warmups[j]] = [warmups[j], warmups[i]];
      }
    }

    return warmups;
  }

  /**
   * Build a full plan from settings.
   */
  function buildPlan(goalDuration, warmupCount, warmupMode) {
    const warmupDurations = generateWarmups(goalDuration, warmupCount, warmupMode);

    _plan = [];

    // Warm-up steps
    warmupDurations.forEach((dur) => {
      _plan.push({
        type: 'warmup',
        durationSec: dur,
        actualDurationSec: null,
        notes: '',
      });
    });

    // Goal step
    _plan.push({
      type: 'goal',
      durationSec: goalDuration,
      actualDurationSec: null,
      notes: '',
    });

    _currentStep = -1;
    _rating = null;
    _sessionNotes = '';
    _sessionId = _generateId();
    _startTime = null;

    return _plan;
  }

  function getPlan() { return _plan; }
  function setPlan(plan) { _plan = plan; }

  function updateStepDuration(index, newDuration) {
    if (_plan[index]) {
      _plan[index].durationSec = Math.max(1, newDuration);
    }
  }

  function getCurrentStepIndex() { return _currentStep; }

  function getCurrentStep() {
    if (_currentStep >= 0 && _currentStep < _plan.length) {
      return _plan[_currentStep];
    }
    return null;
  }

  function startSession() {
    _currentStep = 0;
    _startTime = new Date();
    // Regenerate the ID at actual start time: IDs are time-ordered
    // (UUIDv7), so same-day sessions sort chronologically by ID.
    _sessionId = _generateId();
  }

  function advanceStep() {
    if (_currentStep < _plan.length - 1) {
      _currentStep++;
      return _plan[_currentStep];
    }
    return null; // no more steps
  }

  function recordStepActual(durationSec) {
    if (_plan[_currentStep]) {
      _plan[_currentStep].actualDurationSec = durationSec;
    }
  }

  function setStepNotes(index, notes) {
    if (_plan[index]) {
      _plan[index].notes = notes;
    }
  }

  function isLastStep() {
    return _currentStep === _plan.length - 1;
  }

  function isComplete() {
    return _currentStep >= _plan.length - 1 &&
           _plan[_currentStep]?.actualDurationSec !== null;
  }

  function setRating(r) { _rating = r; }
  function getRating() { return _rating; }
  function setSessionNotes(n) { _sessionNotes = n; }
  function getSessionNotes() { return _sessionNotes; }
  function getSessionId() { return _sessionId; }

  function getGoalDuration() {
    const goalStep = _plan.find(s => s.type === 'goal');
    return goalStep ? goalStep.durationSec : 0;
  }

  function getGoalActualDuration() {
    const goalStep = _plan.find(s => s.type === 'goal');
    return goalStep ? goalStep.actualDurationSec : null;
  }

  /**
   * Export session data for storage.
   */
  function exportSession() {
    // Local calendar date (not UTC, which rolls over in the US evening)
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return {
      date: today,
      createdAt: (_startTime || now).toISOString(),
      sessionId: _sessionId,
      rating: _rating,
      sessionNotes: _sessionNotes,
      warmupMode: Settings.get('warmupMode'),
      warmupCount: Settings.get('warmupCount'),
      steps: _plan.map((step, i) => ({
        stepNumber: i + 1,
        stepType: step.type,
        plannedDurationSec: step.durationSec,
        actualDurationSec: step.actualDurationSec,
        notes: step.notes,
      })),
    };
  }

  /**
   * UUIDv7: a UUID whose first 48 bits are the creation timestamp in
   * milliseconds, so IDs sort chronologically as plain strings. Same
   * shape as the UUIDv4s used before and opaque to the sheet/Apps Script,
   * which makes this backwards compatible with existing data and sync.
   */
  function _generateId() {
    const now = Date.now();
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      // 48-bit big-endian millisecond timestamp
      let ts = now;
      for (let i = 5; i >= 0; i--) {
        bytes[i] = ts & 0xff;
        ts = Math.floor(ts / 256);
      }
      bytes[6] = 0x70 | (bytes[6] & 0x0f); // version 7
      bytes[8] = 0x80 | (bytes[8] & 0x3f); // variant 10xx
      const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    // Fallback: timestamp-prefixed, still string-sortable
    const rand = Math.random().toString(36).substring(2, 10);
    return `${now.toString(36).padStart(9, '0')}-${rand}`;
  }

  return {
    generateWarmups,
    buildPlan,
    getPlan,
    setPlan,
    updateStepDuration,
    getCurrentStepIndex,
    getCurrentStep,
    startSession,
    advanceStep,
    recordStepActual,
    setStepNotes,
    isLastStep,
    isComplete,
    setRating,
    getRating,
    setSessionNotes,
    getSessionNotes,
    getSessionId,
    getGoalDuration,
    getGoalActualDuration,
    exportSession,
    generateId: _generateId,
  };
})();
