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

  let _alertPlayed = false;

  function start(durationSec, { onTick, onComplete } = {}) {
    stop();
    _total = durationSec;
    _remaining = durationSec;
    _onTick = onTick;
    _onComplete = onComplete;
    _state = 'running';
    _pauseElapsed = 0;
    _startWallTime = Date.now();
    _alertPlayed = false;

    _acquireWakeLock();
    _tick();
    _interval = setInterval(_tick, 250); // tick every 250ms for accuracy
  }

  function _tick() {
    if (_state !== 'running') return;

    const elapsedRaw = (Date.now() - _startWallTime) / 1000 + _pauseElapsed;
    const elapsedFloor = Math.floor(elapsedRaw);
    
    _remaining = Math.max(0, _total - elapsedFloor);
    const overtime = Math.max(0, elapsedFloor - _total);

    if (_onTick) _onTick(_remaining, _total, overtime, elapsedFloor);

    // Alert exactly once when target is reached
    if (_remaining === 0 && !_alertPlayed) {
      _alertPlayed = true;
      _playAlert();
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
  function getElapsed() { 
    if (_state === 'idle') return 0;
    const current = (_state === 'running') ? (Date.now() - _startWallTime) / 1000 : 0;
    return Math.floor(current + _pauseElapsed);
  }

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

  // --- Alert (Vibration only) ---
  function _playAlert() {
    if (Settings.get('vibrationEnabled') && 'vibrate' in navigator) {
      navigator.vibrate([200, 100, 200]);
    }
  }

  return { start, pause, resume, stop, getState, getRemaining, getTotal, getElapsed };
})();
