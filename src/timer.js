/* ========================================
   Timer — Countdown engine with Wake Lock
   ======================================== */

const Timer = (() => {
  let _remaining = 0;    // seconds remaining
  let _total = 0;        // total seconds for this countdown
  let _interval = null;
  let _wakeLock = null;
  let _state = 'idle';   // 'idle' | 'running' | 'paused' | 'done'
  let _onTick = null;
  let _onComplete = null;
  let _startWallTime = null;
  let _pauseElapsed = 0;

  function start(durationSec, { onTick, onComplete } = {}) {
    stop();
    _total = durationSec;
    _remaining = durationSec;
    _onTick = onTick;
    _onComplete = onComplete;
    _state = 'running';
    _pauseElapsed = 0;
    _startWallTime = Date.now();

    _acquireWakeLock();
    _tick();
    _interval = setInterval(_tick, 250); // tick every 250ms for accuracy
  }

  function _tick() {
    if (_state !== 'running') return;

    const elapsed = (Date.now() - _startWallTime) / 1000 + _pauseElapsed;
    _remaining = Math.max(0, _total - Math.floor(elapsed));

    if (_onTick) _onTick(_remaining, _total);

    if (_remaining <= 0) {
      _state = 'done';
      clearInterval(_interval);
      _interval = null;
      _playAlert();
      if (_onComplete) _onComplete();
    }
  }

  function pause() {
    if (_state !== 'running') return;
    _state = 'paused';
    _pauseElapsed += (Date.now() - _startWallTime) / 1000;
    clearInterval(_interval);
    _interval = null;
  }

  function resume() {
    if (_state !== 'paused') return;
    _state = 'running';
    _startWallTime = Date.now();
    _tick();
    _interval = setInterval(_tick, 250);
  }

  function stop() {
    _state = 'idle';
    clearInterval(_interval);
    _interval = null;
    _remaining = 0;
    _total = 0;
    _releaseWakeLock();
  }

  function getState() { return _state; }
  function getRemaining() { return _remaining; }
  function getTotal() { return _total; }
  function getElapsed() { return _total - _remaining; }

  // --- Wake Lock ---
  async function _acquireWakeLock() {
    if (!Settings.get('wakeLockEnabled')) return;
    try {
      if ('wakeLock' in navigator) {
        _wakeLock = await navigator.wakeLock.request('screen');
        _wakeLock.addEventListener('release', () => { _wakeLock = null; });
      }
    } catch (e) {
      console.warn('Wake Lock failed:', e);
    }
  }

  function _releaseWakeLock() {
    if (_wakeLock) {
      _wakeLock.release();
      _wakeLock = null;
    }
  }

  // --- Audio Alert ---
  function _playAlert() {
    if (!Settings.get('audioEnabled')) return;

    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      // Play a pleasant two-tone chime
      const playTone = (freq, startTime, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.3, startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      playTone(880, now, 0.15);
      playTone(1100, now + 0.18, 0.15);
      playTone(1320, now + 0.36, 0.25);
    } catch (e) {
      console.warn('Audio alert failed:', e);
    }

    // Vibration
    if (Settings.get('vibrationEnabled') && 'vibrate' in navigator) {
      navigator.vibrate([200, 100, 200]);
    }
  }

  return { start, pause, resume, stop, getState, getRemaining, getTotal, getElapsed };
})();
