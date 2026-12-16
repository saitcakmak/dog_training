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
   * Generate warm-up durations.
   * @param {number} goalDuration - Goal step duration in seconds
   * @param {number} count - Number of warm-up steps
   * @param {string} mode - 'increasing' or 'randomized'
   * @returns {number[]} Array of warm-up durations in seconds
   */
  function generateWarmups(goalDuration, count, mode) {
    if (count <= 0) return [];

    const warmups = [];
    const MAX_WARMUP = 30; // Never exceed 30 seconds

    if (mode === 'increasing') {
      // Fixed exponential curve from 1s up to 30s, independent of goal
      const start = 1;
      const end = MAX_WARMUP;
      for (let i = 1; i <= count; i++) {
        const t = i / (count + 1); // +1 so we don't hit the cap exactly
        const dur = Math.round(start * Math.pow(end / start, t));
        warmups.push(Math.max(1, Math.min(MAX_WARMUP, dur)));
      }
    } else {
      // Randomized: short random durations between 1-20s
      for (let i = 0; i < count; i++) {
        warmups.push(Math.max(1, Math.round(1 + Math.random() * 19)));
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

  function _generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    // High-entropy fallback
    const rand = Math.random().toString(36).substring(2, 9);
    return `${new Date().toISOString().split('T')[0]}_${Date.now()}_${rand}`;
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
  };
})();
